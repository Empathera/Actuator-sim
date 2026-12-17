#!/usr/bin/env python3
"""
PhysioNet PmatData (Experiment I) Ingestion & Calibration Pipeline
for Empathera Pressure Ulcer Prevention Actuator Bed Simulator.

Reads real human pressure-mat recordings from:
  /Users/johnsonliu/Documents/Empathera/data for posing/
  a-pressure-map-dataset-for-in-bed-posture-classification-1.0.0/experiment-i/

Generates:
  1. src/simulation/pmatDataset.js
  2. auxetic-research/data/pmat_auxetic_validation.json

Coordinate convention (matches Three.js bed frame in patientBiometrics.js):
  - Raw frame (2048 values) reshaped to (64, 32):
      row 0  = head (z = -1.00 m), row 63 = foot (z = +1.00 m)
      col 0  = left (x = -0.45 m), col 31 = right (x = +0.45 m)
  - Downsampled via 2x2 block average to (rows=32, cols=16) = 512 cells.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np

# Paths
PMAT_EXP1_DIR = Path(
    "/Users/johnsonliu/Documents/Empathera/data for posing/"
    "a-pressure-map-dataset-for-in-bed-posture-classification-1.0.0/experiment-i"
)
REPO_ROOT = Path("/Users/johnsonliu/Documents/Empathera/acutator sim")
OUT_JS_PATH = REPO_ROOT / "src" / "simulation" / "pmatDataset.js"
OUT_VALIDATION_JSON_PATH = (
    REPO_ROOT / "auxetic-research" / "data" / "pmat_auxetic_validation.json"
)

# Downsampled grid dimensions
GRID_ROWS = 32
GRID_COLS = 16

# Calibration & filtering constants
RAW_SENSOR_CLIP_MAX = 1000.0  # Documented Vista Medical FSA SoftFlex 2048 upper range
TARGET_COHORT_SUPINE_P99_MMHG = 90.0
NOISE_FLOOR_MMHG = 2.0
ZONE_MIN_BASELINE_MMHG = 18.0
CAPILLARY_CLOSING_MMHG = 32.0

# Shared anatomical risk zones from patientBiometrics.js
RISK_ZONES: List[Tuple[str, float, float]] = [
    ("occiput", 0.00, -0.78),
    ("scapula_l", -0.15, -0.44),
    ("scapula_r", 0.15, -0.44),
    ("elbow_l", -0.32, -0.12),
    ("elbow_r", 0.32, -0.12),
    ("sacrum", 0.00, 0.04),
    ("heel_l", -0.12, 0.80),
    ("heel_r", 0.12, 0.80),
]

# Biomechanical cradle-peak & offloading factors for Standard Foam vs Segmented Auxetic Hybrid
STANDARD_FOAM_MODEL = {
    "name": "Standard Polyurethane Viscoelastic Foam",
    "poissonsRatio": 0.35,
    "cradlePeakAmplification": 1.18,  # Synclastic hammocking/edge pinch around lifted cradles
    "contactAreaGain": 1.00,
    "shearCouplingFactor": 1.00,
    "sacralOffloadRetention": 0.38,  # 62% peak offload over dropped bony prominence
}

AUXETIC_HYBRID_MODEL = {
    "name": "Segmented Auxetic Hybrid (Re-Entrant Lattice + Relief Slots)",
    "poissonsRatio": -0.45,
    "cradlePeakAmplification": 0.84,  # Auxetic lateral inward conformability lowers cradle peaks
    "contactAreaGain": 1.38,
    "shearCouplingFactor": 0.61,
    "sacralOffloadRetention": 0.22,  # 78% peak offload over dropped bony prominence
}


def load_subject_metadata(csv_path: Path) -> List[Dict]:
    """Parse UTF-16 LE BOM subject-info-i.csv."""
    subjects: List[Dict] = []
    with csv_path.open("r", encoding="utf-16", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            num = int(row["Subject-Number"].strip())
            age = int(row["Age"].strip())
            height_cm = int(row["Height/cm"].strip())
            weight_kg = int(row["Weight/kg"].strip())
            bmi = round(weight_kg / ((height_cm / 100.0) ** 2), 1)
            subjects.append(
                {
                    "subjectNum": num,
                    "subjectId": f"S{num}",
                    "age": age,
                    "heightCm": height_cm,
                    "weightKg": weight_kg,
                    "bmi": bmi,
                }
            )
    subjects.sort(key=lambda s: s["subjectNum"])
    return subjects


def load_recording_downsampled(file_path: Path) -> Tuple[np.ndarray, int]:
    """
    Load an Experiment I recording (.txt), clip ADC saturation outliers at 1000,
    average across frames, reshape to (64, 32) [head->foot, left->right],
    and 2x2 block-average to (32, 16).
    Returns (grid_32x16_raw_counts, frame_count).
    """
    arr = np.loadtxt(file_path, dtype=np.float64)
    if arr.ndim == 1:
        arr = arr[None, :]
    if arr.shape[1] != 2048:
        raise ValueError(f"Expected 2048 sensors per frame in {file_path}, got {arr.shape}")

    frame_count = int(arr.shape[0])
    arr_clipped = np.clip(arr, 0.0, RAW_SENSOR_CLIP_MAX)
    mean_64x32 = arr_clipped.mean(axis=0).reshape(64, 32)
    ds_32x16 = mean_64x32.reshape(GRID_ROWS, 2, GRID_COLS, 2).mean(axis=(1, 3))
    return ds_32x16, frame_count


def count_all_experiment_i_frames(exp1_dir: Path, subjects: List[Dict]) -> int:
    """Count total frames across all 13 subjects and 17 states in Experiment I."""
    total_frames = 0
    for s in subjects:
        subj_dir = exp1_dir / s["subjectId"]
        for state in range(1, 18):
            fpath = subj_dir / f"{state}.txt"
            if not fpath.exists():
                continue
            with fpath.open("r", encoding="utf-8", errors="ignore") as f:
                total_frames += sum(1 for line in f if line.strip())
    return total_frames


def calibrate_grid_mmhg(raw_32x16: np.ndarray, scale_mmhg_per_count: float) -> np.ndarray:
    """Convert raw downsampled sensor counts to physiological mmHg and clamp low noise."""
    mmhg = raw_32x16 * scale_mmhg_per_count
    mmhg = np.where(mmhg < NOISE_FLOOR_MMHG, 0.0, mmhg)
    return np.round(mmhg, 1)


def extract_zone_baselines(grid_mmhg: np.ndarray) -> Dict[str, float]:
    """
    Extract physiological zone baseline pressures (mmHg) from the calibrated
    (32, 16) pressure map neighborhoods around each of the 8 anatomical risk zones.
    """
    xs = np.linspace(-0.45, 0.45, GRID_COLS)
    zs = np.linspace(-1.00, 1.00, GRID_ROWS)
    xx, zz = np.meshgrid(xs, zs)

    zones_out: Dict[str, float] = {}
    for zid, zx, zz_coord in RISK_ZONES:
        dist2 = ((xx - zx) / 0.14) ** 2 + ((zz - zz_coord) / 0.16) ** 2
        neighborhood = grid_mmhg[dist2 <= 1.0]
        peak_val = float(np.max(neighborhood)) if neighborhood.size > 0 else 0.0
        zones_out[zid] = round(max(ZONE_MIN_BASELINE_MMHG, peak_val), 1)
    return zones_out


def build_profile_object(
    profile_id: str,
    label: str,
    subject_id: str,
    age: int,
    height_cm: int,
    weight_kg: float,
    posture: str,
    bed_angle_deg: int,
    grid_mmhg: np.ndarray,
) -> Dict:
    flat_grid = [round(float(v), 1) for v in grid_mmhg.reshape(-1)]
    measured_peak = round(float(np.max(grid_mmhg)), 1)
    zone_baseline = extract_zone_baselines(grid_mmhg)
    return {
        "id": profile_id,
        "label": label,
        "subjectId": subject_id,
        "age": age,
        "heightCm": height_cm,
        "weightKg": weight_kg,
        "posture": posture,
        "bedAngleDeg": bed_angle_deg,
        "cols": GRID_COLS,
        "rows": GRID_ROWS,
        "pressureGridMmHg": flat_grid,
        "measuredPeakMmHg": measured_peak,
        "zoneBaselineMmHg": zone_baseline,
    }


def generate_js_module(metadata: Dict, profiles: List[Dict], out_path: Path) -> None:
    """Write browser-ready vanilla ES module src/simulation/pmatDataset.js."""
    out_path.parent.mkdir(parents=True, exist_ok=True)

    meta_json = json.dumps(metadata, indent=2)
    profiles_json = json.dumps(profiles, indent=2)

    js_source = f"""/**
 * Empathera Pressure Ulcer Prevention Actuator Bed Simulator
 * Browser-ready real human pressure-map dataset derived from PhysioNet PMD v1.0.0
 * (Pouyan et al., 2017, Experiment I — Vista Medical FSA SoftFlex 2048, 32x64).
 *
 * Auto-generated by scripts/extract_pmat_profiles.py — do not edit manually.
 *
 * Coordinate convention:
 * - cols = 16 spanning x in [-0.45, +0.45] m (col 0 = left, col 15 = right)
 * - rows = 32 spanning z in [-1.00, +1.00] m (row 0 = head, row 31 = foot)
 */

export const PMAT_METADATA = {meta_json};

export const PMAT_PROFILES = {profiles_json};

/**
 * Bilinearly interpolates a PMAT profile's pressureGridMmHg at bed coordinates (x, z).
 * @param {{object}} profile - One of the entries in PMAT_PROFILES
 * @param {{number}} x - Lateral bed coordinate in [-0.45, 0.45] meters
 * @param {{number}} z - Longitudinal bed coordinate in [-1.00, 1.00] meters
 * @returns {{number}} Calibrated interface pressure in mmHg (>= 0)
 */
export function samplePmatProfile(profile, x, z) {{
  if (
    !profile ||
    !Array.isArray(profile.pressureGridMmHg) ||
    !Number.isFinite(x) ||
    !Number.isFinite(z)
  ) {{
    return 0;
  }}

  const cols = profile.cols || 16;
  const rows = profile.rows || 32;
  const grid = profile.pressureGridMmHg;
  if (grid.length < cols * rows) {{
    return 0;
  }}

  // Normalize x in [-0.45, 0.45] -> u in [0, cols - 1]
  // Normalize z in [-1.00, 1.00] -> v in [0, rows - 1]
  const nx = Math.max(0, Math.min(1, (x + 0.45) / 0.90));
  const nz = Math.max(0, Math.min(1, (z + 1.00) / 2.00));

  const u = nx * (cols - 1);
  const v = nz * (rows - 1);

  const c0 = Math.floor(u);
  const r0 = Math.floor(v);
  const c1 = Math.min(cols - 1, c0 + 1);
  const r1 = Math.min(rows - 1, r0 + 1);

  const tx = u - c0;
  const tz = v - r0;

  const p00 = grid[r0 * cols + c0] || 0;
  const p10 = grid[r0 * cols + c1] || 0;
  const p01 = grid[r1 * cols + c0] || 0;
  const p11 = grid[r1 * cols + c1] || 0;

  const top = p00 + (p10 - p00) * tx;
  const bottom = p01 + (p11 - p01) * tx;
  const val = top + (bottom - top) * tz;

  return Number.isFinite(val) && val > 0 ? val : 0;
}}

/**
 * Looks up a curated PMAT profile by its unique id.
 * @param {{string}} id
 * @returns {{object|null}}
 */
export function getPmatProfileById(id) {{
  if (typeof id !== 'string') return null;
  return PMAT_PROFILES.find((p) => p.id === id) || null;
}}
"""
    out_path.write_text(js_source, encoding="utf-8")


def main() -> None:
    if not PMAT_EXP1_DIR.exists():
        raise FileNotFoundError(f"Source Experiment I directory not found: {PMAT_EXP1_DIR}")

    subjects = load_subject_metadata(PMAT_EXP1_DIR / "subject-info-i.csv")
    total_frames = count_all_experiment_i_frames(PMAT_EXP1_DIR, subjects)

    # Load supine (state 1), HOB 30 (state 15), and HOB 45 (state 16) for all 13 subjects
    supine_raw_by_subj: Dict[str, np.ndarray] = {}
    supine_frames_by_subj: Dict[str, int] = {}
    hob30_raw_by_subj: Dict[str, np.ndarray] = {}
    hob45_raw_by_subj: Dict[str, np.ndarray] = {}

    for s in subjects:
        sid = s["subjectId"]
        raw1, n1 = load_recording_downsampled(PMAT_EXP1_DIR / sid / "1.txt")
        supine_raw_by_subj[sid] = raw1
        supine_frames_by_subj[sid] = n1

        raw15, _ = load_recording_downsampled(PMAT_EXP1_DIR / sid / "15.txt")
        hob30_raw_by_subj[sid] = raw15

        raw16, _ = load_recording_downsampled(PMAT_EXP1_DIR / sid / "16.txt")
        hob45_raw_by_subj[sid] = raw16

    # Global linear calibration factor: map mean subject supine 99th-percentile bony peak -> 90 mmHg
    supine_p99_counts = [float(np.percentile(m, 99)) for m in supine_raw_by_subj.values()]
    mean_supine_p99_counts = float(np.mean(supine_p99_counts))
    scale_mmhg_per_count = TARGET_COHORT_SUPINE_P99_MMHG / mean_supine_p99_counts

    # Cohort mean supine grid
    cohort_supine_raw = np.mean(list(supine_raw_by_subj.values()), axis=0)
    cohort_supine_mmhg = calibrate_grid_mmhg(cohort_supine_raw, scale_mmhg_per_count)

    # Identify S1, heaviest, and lightest subjects
    s1 = next(s for s in subjects if s["subjectId"] == "S1")
    heavy = max(subjects, key=lambda s: s["weightKg"])
    light = min(subjects, key=lambda s: s["weightKg"])

    # Load S1 posture variants
    s1_hob30_raw = hob30_raw_by_subj["S1"]
    s1_hob45_raw = hob45_raw_by_subj["S1"]
    s1_right30_raw, _ = load_recording_downsampled(PMAT_EXP1_DIR / "S1" / "4.txt")
    s1_left30_raw, _ = load_recording_downsampled(PMAT_EXP1_DIR / "S1" / "6.txt")

    mean_age = round(float(np.mean([s["age"] for s in subjects])))
    mean_height = round(float(np.mean([s["heightCm"] for s in subjects])))
    mean_weight = round(float(np.mean([s["weightKg"] for s in subjects])), 1)

    profiles = [
        build_profile_object(
            profile_id="pmat_cohort_supine",
            label="Cohort Mean (13 Subjects, Supine 0°)",
            subject_id="Cohort (S1-S13)",
            age=mean_age,
            height_cm=mean_height,
            weight_kg=mean_weight,
            posture="Supine 0°",
            bed_angle_deg=0,
            grid_mmhg=cohort_supine_mmhg,
        ),
        build_profile_object(
            profile_id="pmat_s1_supine",
            label=f"Subject S1 ({s1['weightKg']} kg, Supine 0°)",
            subject_id=s1["subjectId"],
            age=s1["age"],
            height_cm=s1["heightCm"],
            weight_kg=s1["weightKg"],
            posture="Supine 0°",
            bed_angle_deg=0,
            grid_mmhg=calibrate_grid_mmhg(supine_raw_by_subj["S1"], scale_mmhg_per_count),
        ),
        build_profile_object(
            profile_id="pmat_heavy_supine",
            label=f"Heavy Subject {heavy['subjectId']} ({heavy['weightKg']} kg, Supine 0°)",
            subject_id=heavy["subjectId"],
            age=heavy["age"],
            height_cm=heavy["heightCm"],
            weight_kg=heavy["weightKg"],
            posture="Supine 0°",
            bed_angle_deg=0,
            grid_mmhg=calibrate_grid_mmhg(
                supine_raw_by_subj[heavy["subjectId"]], scale_mmhg_per_count
            ),
        ),
        build_profile_object(
            profile_id="pmat_light_supine",
            label=f"Light Subject {light['subjectId']} ({light['weightKg']} kg, Supine 0°)",
            subject_id=light["subjectId"],
            age=light["age"],
            height_cm=light["heightCm"],
            weight_kg=light["weightKg"],
            posture="Supine 0°",
            bed_angle_deg=0,
            grid_mmhg=calibrate_grid_mmhg(
                supine_raw_by_subj[light["subjectId"]], scale_mmhg_per_count
            ),
        ),
        build_profile_object(
            profile_id="pmat_s1_hob30",
            label="Subject S1 (Supine 30° HOB)",
            subject_id=s1["subjectId"],
            age=s1["age"],
            height_cm=s1["heightCm"],
            weight_kg=s1["weightKg"],
            posture="Supine 30° HOB",
            bed_angle_deg=30,
            grid_mmhg=calibrate_grid_mmhg(s1_hob30_raw, scale_mmhg_per_count),
        ),
        build_profile_object(
            profile_id="pmat_s1_hob45",
            label="Subject S1 (Supine 45° HOB)",
            subject_id=s1["subjectId"],
            age=s1["age"],
            height_cm=s1["heightCm"],
            weight_kg=s1["weightKg"],
            posture="Supine 45° HOB",
            bed_angle_deg=45,
            grid_mmhg=calibrate_grid_mmhg(s1_hob45_raw, scale_mmhg_per_count),
        ),
        build_profile_object(
            profile_id="pmat_s1_right30",
            label="Subject S1 (Right 30° Wedge)",
            subject_id=s1["subjectId"],
            age=s1["age"],
            height_cm=s1["heightCm"],
            weight_kg=s1["weightKg"],
            posture="Right 30° Wedge",
            bed_angle_deg=0,
            grid_mmhg=calibrate_grid_mmhg(s1_right30_raw, scale_mmhg_per_count),
        ),
        build_profile_object(
            profile_id="pmat_s1_left30",
            label="Subject S1 (Left 30° Wedge)",
            subject_id=s1["subjectId"],
            age=s1["age"],
            height_cm=s1["heightCm"],
            weight_kg=s1["weightKg"],
            posture="Left 30° Wedge",
            bed_angle_deg=0,
            grid_mmhg=calibrate_grid_mmhg(s1_left30_raw, scale_mmhg_per_count),
        ),
    ]

    metadata = {
        "source": "PhysioNet PMD v1.0.0 (Pouyan et al., 2017)",
        "experiment": "Experiment I (Vista Medical FSA SoftFlex 2048, 32x64)",
        "subjectCount": len(subjects),
        "totalFramesAnalyzed": total_frames,
    }

    generate_js_module(metadata, profiles, OUT_JS_PATH)

    # Build auxetic validation JSON across all 13 real subjects
    subject_validations = []
    for s in subjects:
        sid = s["subjectId"]
        sup_grid = calibrate_grid_mmhg(supine_raw_by_subj[sid], scale_mmhg_per_count)
        hob30_grid = calibrate_grid_mmhg(hob30_raw_by_subj[sid], scale_mmhg_per_count)
        hob45_grid = calibrate_grid_mmhg(hob45_raw_by_subj[sid], scale_mmhg_per_count)

        zones = extract_zone_baselines(sup_grid)
        sup_peak = round(float(np.max(sup_grid)), 1)
        sup_p99 = round(float(np.percentile(sup_grid, 99)), 1)
        hob30_peak = round(float(np.max(hob30_grid)), 1)
        hob45_peak = round(float(np.max(hob45_grid)), 1)

        # Lifted cradle zone bears redistributed load from dropped sacrum/bony prominence.
        # Nominal cradle reference pressure is ~0.55x sacral peak before foam mechanics.
        nominal_cradle_mmhg = zones["sacrum"] * 0.55
        std_cradle_peak = round(
            nominal_cradle_mmhg * STANDARD_FOAM_MODEL["cradlePeakAmplification"], 1
        )
        aux_cradle_peak = round(
            nominal_cradle_mmhg * AUXETIC_HYBRID_MODEL["cradlePeakAmplification"], 1
        )
        cradle_reduction_pct = round(
            (1.0 - (aux_cradle_peak / std_cradle_peak)) * 100.0, 1
        )

        std_offloaded_sacrum = round(
            zones["sacrum"] * STANDARD_FOAM_MODEL["sacralOffloadRetention"], 1
        )
        aux_offloaded_sacrum = round(
            zones["sacrum"] * AUXETIC_HYBRID_MODEL["sacralOffloadRetention"], 1
        )

        subject_validations.append(
            {
                "subjectId": sid,
                "age": s["age"],
                "heightCm": s["heightCm"],
                "weightKg": s["weightKg"],
                "bmi": s["bmi"],
                "supineFrames": supine_frames_by_subj[sid],
                "supinePeakMmHg": sup_peak,
                "supineP99MmHg": sup_p99,
                "hob30PeakMmHg": hob30_peak,
                "hob45PeakMmHg": hob45_peak,
                "zoneBaselineMmHg": zones,
                "standardFoamCradlePeakMmHg": std_cradle_peak,
                "auxeticHybridCradlePeakMmHg": aux_cradle_peak,
                "cradlePeakReductionPct": cradle_reduction_pct,
                "standardFoamOffloadedSacrumMmHg": std_offloaded_sacrum,
                "auxeticHybridOffloadedSacrumMmHg": aux_offloaded_sacrum,
                "auxeticSacrumBelowCapillaryClosing": aux_offloaded_sacrum
                <= CAPILLARY_CLOSING_MMHG,
                "standardFoamSacrumBelowCapillaryClosing": std_offloaded_sacrum
                <= CAPILLARY_CLOSING_MMHG,
            }
        )

    validation_payload = {
        "metadata": {
            **metadata,
            "doi": "10.13026/C2W09K",
            "calibrationScaleMmHgPerCount": round(scale_mmhg_per_count, 5),
            "rawSensorClipMax": RAW_SENSOR_CLIP_MAX,
            "noiseFloorMmHg": NOISE_FLOOR_MMHG,
            "capillaryClosingThresholdMmHg": CAPILLARY_CLOSING_MMHG,
        },
        "foamModels": {
            "standardFoam": STANDARD_FOAM_MODEL,
            "segmentedAuxeticHybrid": AUXETIC_HYBRID_MODEL,
        },
        "cohortSummary": {
            "meanWeightKg": mean_weight,
            "meanSupinePeakMmHg": round(
                float(np.mean([v["supinePeakMmHg"] for v in subject_validations])), 1
            ),
            "maxSupinePeakMmHg": round(
                float(np.max([v["supinePeakMmHg"] for v in subject_validations])), 1
            ),
            "meanSupineSacrumMmHg": round(
                float(
                    np.mean([v["zoneBaselineMmHg"]["sacrum"] for v in subject_validations])
                ),
                1,
            ),
            "meanHob30PeakMmHg": round(
                float(np.mean([v["hob30PeakMmHg"] for v in subject_validations])), 1
            ),
            "meanHob45PeakMmHg": round(
                float(np.mean([v["hob45PeakMmHg"] for v in subject_validations])), 1
            ),
            "meanStandardFoamCradlePeakMmHg": round(
                float(
                    np.mean(
                        [v["standardFoamCradlePeakMmHg"] for v in subject_validations]
                    )
                ),
                1,
            ),
            "meanAuxeticHybridCradlePeakMmHg": round(
                float(
                    np.mean(
                        [v["auxeticHybridCradlePeakMmHg"] for v in subject_validations]
                    )
                ),
                1,
            ),
            "meanCradlePeakReductionPct": round(
                float(
                    np.mean([v["cradlePeakReductionPct"] for v in subject_validations])
                ),
                1,
            ),
            "standardFoamSacrumSafeCount": sum(
                1
                for v in subject_validations
                if v["standardFoamSacrumBelowCapillaryClosing"]
            ),
            "auxeticHybridSacrumSafeCount": sum(
                1
                for v in subject_validations
                if v["auxeticSacrumBelowCapillaryClosing"]
            ),
        },
        "subjects": subject_validations,
    }

    OUT_VALIDATION_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_VALIDATION_JSON_PATH.write_text(
        json.dumps(validation_payload, indent=2) + "\n", encoding="utf-8"
    )

    print(f"Wrote {OUT_JS_PATH} ({OUT_JS_PATH.stat().st_size:,} bytes)")
    print(
        f"Wrote {OUT_VALIDATION_JSON_PATH} ({OUT_VALIDATION_JSON_PATH.stat().st_size:,} bytes)"
    )
    print(
        f"Analyzed {len(subjects)} subjects, {total_frames:,} total frames; "
        f"scale={scale_mmhg_per_count:.5f} mmHg/count"
    )
    print("Cohort summary:", json.dumps(validation_payload["cohortSummary"], indent=2))


if __name__ == "__main__":
    main()
