# Empathera — Pressure Ulcer Prevention Actuator Bed Simulator

Interactive 3D digital twin, biomechanical optimization research, auxetic mattress analysis, and Phase 1 V&V benchmark suite for the **Empathera Articulated Auxetic Bed**.

## Quick Start

```bash
npm install
npm run dev
```

Open **http://localhost:5173/** in your browser:
- **Left-drag:** Orbit 360° around the bed and under-bed actuators
- **Right-drag:** Pan · **Scroll:** Zoom in/out
- Adjust **Actuator Count (`X`: 4–36)**, **Ball & Joint Count (1 / 2 / 3)**, **Mattress Architecture (`Std. Foam` | `Mono. Auxetic` | `Auxetic Hybrid`)**, **PhysioNet PMD Subject Profiles**, and **Custom Ulcer Development Sequences**.

## Repository Structure

```text
├── index.html                          # Main simulator application shell
├── src/
│   ├── main.js                         # Simulation loop & module bootstrap
│   ├── styles.css                      # Dashboard styling
│   ├── simulation/
│   │   ├── patientBiometrics.js        # 8 supine high-risk zones & clinical presets
│   │   ├── pmatDataset.js              # Extracted PhysioNet PMD v1.0.0 profiles (S1–S13)
│   │   └── actuatorEngine.js           # Bridging kinematics, auxetic physics & DTI risk
│   ├── scene/
│   │   ├── bedScene.js                 # Three.js deformable mattress, auxetic topper & 2-joint actuators
│   │   └── patientMesh.js              # Articulated 3D supine patient rig & risk markers
│   └── ui/
│       ├── controls.js                 # Hardware, sequence builder & telemetry controls
│       └── crossSection2D.js           # Live 2D cross-section inspector
├── docs/                               # Core biomechanics & actuator optimization white paper (LaTeX + PDF)
├── auxetic-research/                   # Auxetic mattress trade-off research & white paper (LaTeX + PDF)
├── benchmark/                          # ANSI/RESNA SS-1 & IEC 60601-2-52 V&V protocol, Phase 1 runner & PDF report
└── scripts/
    └── extract_pmat_profiles.py        # PhysioNet PMD v1.0.0 ingestion script (raw dataset not committed)
```

## Running Automated Phase 1 Benchmarks

```bash
node benchmark/scripts/run_phase1_benchmark.mjs
```

## Data Attribution

Calibrated real-human pressure profiles in `src/simulation/pmatDataset.js` are derived from PhysioNet's *A Pressure Map Dataset for In-bed Posture Classification* (PMD v1.0.0, Pouyan et al., 2017, DOI: `10.13026/C2W09K`, ODC-By 1.0). Raw dataset files are excluded from this repository.
