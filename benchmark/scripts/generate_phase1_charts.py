#!/usr/bin/env python3
"""
Generate publication-grade 300-DPI Phase 1 Benchmark Results figures
from benchmark/results/phase1_results.json.

Outputs:
  - benchmark/figures/phase1_fig1_mattress_and_cohort.png
  - benchmark/figures/phase1_fig2_drift_and_faults.png
"""

from pathlib import Path
import json
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Patch
from matplotlib.lines import Line2D

# Paths
ROOT = Path(__file__).resolve().parents[1]
RESULTS_PATH = ROOT / "results" / "phase1_results.json"
FIGURES_DIR = ROOT / "figures"
FIGURES_DIR.mkdir(parents=True, exist_ok=True)

# Empathera clinical visual palette
NAVY = "#14365D"
TEAL = "#1B6B7A"
STEEL = "#3B82A6"
SLATE = "#4A5568"
MUTED = "#94A3B8"
CRIMSON = "#B91C1C"
CRIMSON_LIGHT = "#DC2626"
AMBER = "#B45309"
GREEN = "#15803D"
BG_FAIL = "#FEE2E2"
GRID_COLOR = "#E2E8F0"

plt.rcParams.update({
    "font.family": "sans-serif",
    "font.sans-serif": ["Helvetica", "Arial", "DejaVu Sans"],
    "font.size": 9.5,
    "axes.titlesize": 10.5,
    "axes.titleweight": "bold",
    "axes.labelsize": 9.5,
    "axes.labelcolor": "#1E293B",
    "xtick.color": "#334155",
    "ytick.color": "#334155",
    "axes.edgecolor": "#CBD5E1",
    "axes.linewidth": 0.8,
    "figure.facecolor": "white",
    "axes.facecolor": "white",
    "savefig.dpi": 300,
})


def load_results():
    with open(RESULTS_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def style_axes(ax, grid_axis="y"):
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.grid(axis=grid_axis, linestyle="--", linewidth=0.6, color=GRID_COLOR, alpha=0.9)
    ax.set_axisbelow(True)


def make_fig1(data):
    """
    2-panel figure:
      Panel A: Suite 1 Mattress Architecture Comparison (X=24)
      Panel B: Suite 3 PhysioNet PmatData Real-Human Cohort & Weight Extremes
    """
    bm1 = data["suites"]["BM_P1"]["comparisonTable"]
    bm3a = data["suites"]["BM_P3A"]["profileTable"]

    fig, (ax_a, ax_b) = plt.subplots(
        1, 2, figsize=(13.6, 5.4), gridspec_kw={"width_ratios": [1.0, 1.28]}
    )

    # ------------------------------------------------------------------
    # PANEL A: Suite 1 Mattress Architecture Comparison (X=24)
    # ------------------------------------------------------------------
    arch_labels = [
        "Standard\nPU Foam\n(v = +0.35)",
        "Monolithic\nAuxetic\n(v = -0.50)",
        "Auxetic\nHybrid\n(v = -0.50)",
    ]
    # Use proper Greek nu
    arch_labels = [
        "Standard\nPU Foam\n(\u03bd = +0.35)",
        "Monolithic\nAuxetic\n(\u03bd = \u22120.50)",
        "Auxetic\nHybrid\n(\u03bd = \u22120.50)",
    ]
    ppi_vals = [row["peakActivePressureMmHg"] for row in bm1]
    cradle_vals = [row["cradlePeakMmHg"] for row in bm1]
    dti_vals = [row["maxDtiRisk"] for row in bm1]

    x = np.arange(len(arch_labels))
    w = 0.25

    bars_ppi = ax_a.bar(
        x - w, ppi_vals, width=w, color=NAVY, edgecolor="white", linewidth=0.6,
        label="Offloaded PPI (mmHg)", zorder=3
    )
    bars_cradle = ax_a.bar(
        x, cradle_vals, width=w, color=TEAL, edgecolor="white", linewidth=0.6,
        label="Lifted Cradle Peak (mmHg)", zorder=3
    )
    bars_dti = ax_a.bar(
        x + w, dti_vals, width=w, color=CRIMSON_LIGHT, edgecolor="white", linewidth=0.6,
        hatch="///", label="8-Hr DTI Risk (%)", zorder=3
    )

    style_axes(ax_a, grid_axis="y")
    ax_a.set_ylim(0, 82)
    ax_a.set_xticks(x)
    ax_a.set_xticklabels(arch_labels, fontsize=8.8)
    ax_a.set_ylabel("Interface Pressure (mmHg)", fontweight="bold", color=NAVY)
    ax_a.set_title("A. Suite 1: Mattress Architecture Comparison (X = 24)", pad=12, loc="left", color=NAVY)

    # Twin axis for DTI (%) with matched 0-82 scale
    ax_a2 = ax_a.twinx()
    ax_a2.set_ylim(0, 82)
    ax_a2.set_ylabel("8-Hr Cumulative DTI Risk (%)", fontweight="bold", color=CRIMSON)
    ax_a2.spines["top"].set_visible(False)
    ax_a2.spines["left"].set_visible(False)
    ax_a2.spines["right"].set_color(CRIMSON)
    ax_a2.tick_params(axis="y", colors=CRIMSON)

    # Clinical threshold reference lines
    ax_a.axhline(32.0, color=CRIMSON, linestyle="--", linewidth=1.2, zorder=2)
    ax_a.axhline(20.0, color=GREEN, linestyle=":", linewidth=1.3, zorder=2)

    ax_a.text(
        2.48, 33.4, "32 mmHg Capillary Limit",
        color=CRIMSON, fontsize=7.8, fontweight="bold", ha="right", va="bottom",
        bbox=dict(boxstyle="round,pad=0.18", facecolor="white", edgecolor="none", alpha=0.88)
    )
    ax_a.text(
        2.32, 18.8, "20 mmHg\nOptimal",
        color=GREEN, fontsize=7.8, fontweight="bold", ha="center", va="top",
        bbox=dict(boxstyle="round,pad=0.18", facecolor="white", edgecolor="none", alpha=0.88)
    )
    ax_a.set_xlim(-0.52, 2.58)

    # Bar value labels
    for bar, val in zip(bars_ppi, ppi_vals):
        ax_a.text(
            bar.get_x() + bar.get_width() / 2, val + 1.3, f"{val:.1f}",
            ha="center", va="bottom", fontsize=8.0, fontweight="bold", color=NAVY
        )
    for bar, val in zip(bars_cradle, cradle_vals):
        ax_a.text(
            bar.get_x() + bar.get_width() / 2, val + 1.3, f"{val:.1f}",
            ha="center", va="bottom", fontsize=8.0, fontweight="bold", color=TEAL
        )
    for bar, val in zip(bars_dti, dti_vals):
        lbl = f"{val:.1f}%" if val > 0 else "0%"
        ax_a.text(
            bar.get_x() + bar.get_width() / 2, val + 1.3, lbl,
            ha="center", va="bottom", fontsize=8.0, fontweight="bold",
            color=CRIMSON if val > 0 else GREEN
        )

    ax_a.legend(
        loc="upper left", frameon=True, facecolor="white", edgecolor="#CBD5E1",
        fontsize=8.0, framealpha=0.95
    )

    # ------------------------------------------------------------------
    # PANEL B: Suite 3 PhysioNet PmatData Cohort & Weight Extremes
    # ------------------------------------------------------------------
    short_labels = {
        "pmat_cohort_supine": "Cohort Mean (80.5 kg)",
        "pmat_s1_supine": "S1 Supine (87 kg)",
        "pmat_heavy_supine": "S3 Heavy (100 kg)*",
        "pmat_light_supine": "S8 Light (63 kg)",
        "pmat_s1_hob30": "S1 30\u00b0 HOB (87 kg)",
        "pmat_s1_hob45": "S1 45\u00b0 HOB (87 kg)",
        "pmat_s1_right30": "S1 Right 30\u00b0 Wedge",
        "pmat_s1_left30": "S1 Left 30\u00b0 Wedge",
        "synthetic_48kg_cachectic": "Synthetic 48 kg",
        "synthetic_120kg_bariatric": "Synthetic 120 kg*",
    }

    labels_b = [short_labels[row["id"]] for row in bm3a]
    ppi_b = [row["peakActivePressureMmHg"] for row in bm3a]
    cradle_b = [row["cradlePeakMmHg"] for row in bm3a]
    statuses_b = [row["status"] for row in bm3a]

    y = np.arange(len(labels_b))
    h = 0.36

    bars_b_ppi = ax_b.barh(
        y - h / 2, ppi_b, height=h, color=NAVY, edgecolor="white", linewidth=0.5,
        label="Peak Active Pressure (mmHg)", zorder=3
    )
    bars_b_cradle = ax_b.barh(
        y + h / 2, cradle_b, height=h, color=TEAL, edgecolor="white", linewidth=0.5,
        label="Lifted Cradle Peak (mmHg)", zorder=3
    )

    # Subtle highlight for MARGINAL load profiles (100 kg & 120 kg)
    for idx, st in enumerate(statuses_b):
        if st == "MARGINAL":
            ax_b.axhspan(idx - 0.46, idx + 0.46, color="#FEF3C7", alpha=0.55, zorder=1)

    style_axes(ax_b, grid_axis="x")
    ax_b.set_xlim(0, 39.0)
    ax_b.set_yticks(y)
    ax_b.set_yticklabels(labels_b, fontsize=8.4)
    ax_b.invert_yaxis()
    ax_b.set_xlabel("Interface Pressure (mmHg)", fontweight="bold", color=NAVY)
    ax_b.set_title(
        "B. Suite 3: PhysioNet PmatData Cohort & Weight Extremes (X = 24)",
        pad=26, loc="left", color=NAVY
    )

    # 32 mmHg capillary closing limit & 20 mmHg optimal reference
    ax_b.axvline(32.0, color=CRIMSON, linestyle="--", linewidth=1.3, zorder=4)
    ax_b.axvline(20.0, color=GREEN, linestyle=":", linewidth=1.1, zorder=2)

    ax_b.text(
        32.5, 0.15, "32 mmHg\nCapillary\nLimit",
        color=CRIMSON, fontsize=7.6, fontweight="bold", ha="left", va="top",
        bbox=dict(boxstyle="round,pad=0.18", facecolor="white", edgecolor="none", alpha=0.88)
    )

    # Value labels to right of each bar
    for bar, val in zip(bars_b_ppi, ppi_b):
        ax_b.text(
            val + 0.45, bar.get_y() + bar.get_height() / 2, f"{val:.1f}",
            ha="left", va="center", fontsize=7.5, fontweight="bold", color=NAVY
        )
    for bar, val in zip(bars_b_cradle, cradle_b):
        ax_b.text(
            val + 0.45, bar.get_y() + bar.get_height() / 2, f"{val:.1f}",
            ha="left", va="center", fontsize=7.5, color=TEAL, fontweight="bold"
        )

    legend_handles_b = [
        Patch(facecolor=NAVY, edgecolor="white", label="Peak Active Pressure (PPI)"),
        Patch(facecolor=TEAL, edgecolor="white", label="Lifted Cradle Peak"),
        Patch(facecolor="#FEF3C7", edgecolor="#D97706", linewidth=0.6, label="*MARGINAL: Load > 125 N"),
    ]
    ax_b.legend(
        handles=legend_handles_b, loc="lower left", bbox_to_anchor=(0.0, 1.005),
        ncol=3, frameon=True, facecolor="white", edgecolor="#CBD5E1",
        fontsize=7.3, columnspacing=0.9, handletextpad=0.45, framealpha=0.95
    )

    fig.tight_layout(w_pad=2.6)
    out_path = FIGURES_DIR / "phase1_fig1_mattress_and_cohort.png"
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)
    print(f"Saved: {out_path}")


def make_fig2(data):
    """
    2-panel figure:
      Panel A: Suite 4 Patient Off-Center Drift Stress Test (X=24 vs X=30)
      Panel B: Suite 5 Single-Actuator Fault Injection (N-1 Redundancy, X=24 vs X=30)
    """
    drift = data["suites"]["BM_P3B"]["driftMatrix"]
    faults = data["suites"]["BM_P5"]["faultTable"]

    fig, (ax_a, ax_b) = plt.subplots(
        1, 2, figsize=(13.6, 5.2), gridspec_kw={"width_ratios": [1.08, 1.0]}
    )

    # ------------------------------------------------------------------
    # PANEL A: Suite 4 Patient Off-Center Drift Stress Test
    # ------------------------------------------------------------------
    drift_x24 = [r for r in drift if r["actuatorCount"] == 24]
    drift_x30 = [r for r in drift if r["actuatorCount"] == 30]

    drift_labels = [
        "Centered\n(0 cm)",
        "Right\n+5 cm X",
        "Left\n\u22125 cm X",
        "Right\n+10 cm X",
        "Footward\n+5 cm Z",
        "Footward\n+10 cm Z",
    ]
    vals_24 = [r["peakActivePressureMmHg"] for r in drift_x24]
    vals_30 = [r["peakActivePressureMmHg"] for r in drift_x30]

    x = np.arange(len(drift_labels))
    w = 0.34

    b24 = ax_a.bar(
        x - w / 2, vals_24, width=w, color=NAVY, edgecolor="white", linewidth=0.6,
        label="X = 24 Actuators (Standard)", zorder=3
    )
    b30 = ax_a.bar(
        x + w / 2, vals_30, width=w, color=TEAL, edgecolor="white", linewidth=0.6,
        label="X = 30 Actuators (ICU Density)", zorder=3
    )

    style_axes(ax_a, grid_axis="y")
    ax_a.set_ylim(0, 38)
    ax_a.set_xticks(x)
    ax_a.set_xticklabels(drift_labels, fontsize=8.5)
    ax_a.set_ylabel("Peak Active Pressure — PPI (mmHg)", fontweight="bold", color=NAVY)
    ax_a.set_title("A. Suite 4: Patient Off-Center Drift Stress Test (X = 24 vs X = 30)", pad=12, loc="left", color=NAVY)

    ax_a.axhline(32.0, color=CRIMSON, linestyle="--", linewidth=1.3, zorder=2)
    ax_a.axhline(20.0, color=GREEN, linestyle=":", linewidth=1.3, zorder=2)

    ax_a.text(
        5.42, 32.7, "32 mmHg Capillary Limit (All 12 PASS)",
        color=CRIMSON, fontsize=7.9, fontweight="bold", ha="right", va="bottom",
        bbox=dict(boxstyle="round,pad=0.16", facecolor="white", edgecolor="none", alpha=0.88)
    )
    ax_a.text(
        5.42, 20.6, "20 mmHg Optimal Target",
        color=GREEN, fontsize=7.9, fontweight="bold", ha="right", va="bottom",
        bbox=dict(boxstyle="round,pad=0.16", facecolor="white", edgecolor="none", alpha=0.88)
    )

    for bar, val in zip(b24, vals_24):
        ax_a.text(
            bar.get_x() + bar.get_width() / 2, val + 0.65, f"{val:.1f}",
            ha="center", va="bottom", fontsize=7.9, fontweight="bold", color=NAVY
        )
    for bar, val in zip(b30, vals_30):
        ax_a.text(
            bar.get_x() + bar.get_width() / 2, val + 0.65, f"{val:.1f}",
            ha="center", va="bottom", fontsize=7.9, fontweight="bold", color=TEAL
        )

    ax_a.legend(
        loc="upper left", frameon=True, facecolor="white", edgecolor="#CBD5E1",
        fontsize=8.2, framealpha=0.95
    )

    # ------------------------------------------------------------------
    # PANEL B: Suite 5 Single-Actuator Fault Injection (N-1 Redundancy)
    # ------------------------------------------------------------------
    f24 = [r for r in faults if r["actuatorCount"] == 24]
    f30 = [r for r in faults if r["actuatorCount"] == 30]

    fault_labels = [
        "#1 Sacrum\nDrop",
        "#3 Sacrum\nCradle",
        "#10 Heel\nDrop",
        "#6 Calf\nBridge",
        "#16 Elbow\nDrop",
    ]
    fvals_24 = [r["targetZonePressureMmHg"] for r in f24]
    fvals_30 = [r["targetZonePressureMmHg"] for r in f30]

    xf = np.arange(len(fault_labels))
    wf = 0.34

    # Color #1 Sacrum Drop in crimson to highlight SPOF, others in navy/teal
    colors_24 = [CRIMSON if i == 0 else NAVY for i in range(len(fault_labels))]
    colors_30 = ["#991B1B" if i == 0 else TEAL for i in range(len(fault_labels))]

    # Danger zone shading behind #1 Sacrum Drop
    ax_b.axvspan(-0.48, 0.48, color=BG_FAIL, alpha=0.65, zorder=1)

    bf24 = ax_b.bar(
        xf - wf / 2, fvals_24, width=wf, color=colors_24, edgecolor="white",
        linewidth=0.6, zorder=3
    )
    bf30 = ax_b.bar(
        xf + wf / 2, fvals_30, width=wf, color=colors_30, edgecolor="white",
        linewidth=0.6, hatch="//", zorder=3
    )

    style_axes(ax_b, grid_axis="y")
    ax_b.set_ylim(0, 66)
    ax_b.set_xticks(xf)
    ax_b.set_xticklabels(fault_labels, fontsize=8.5)
    ax_b.set_ylabel("Faulted Target Zone Pressure (mmHg)", fontweight="bold", color=NAVY)
    ax_b.set_title("B. Suite 5: Single-Actuator Fault Injection (N\u22121 Redundancy)", pad=12, loc="left", color=NAVY)

    ax_b.axhline(32.0, color=CRIMSON, linestyle="--", linewidth=1.3, zorder=2)
    ax_b.text(
        4.42, 33.1, "32 mmHg Capillary Limit",
        color=CRIMSON, fontsize=7.9, fontweight="bold", ha="right", va="bottom",
        bbox=dict(boxstyle="round,pad=0.16", facecolor="white", edgecolor="none", alpha=0.88)
    )

    # SPOF callout badge above #1
    ax_b.annotate(
        "SINGLE POINT OF FAILURE\n(FAIL: > 52 mmHg)",
        xy=(0.0, 56.5), xytext=(1.55, 57.5),
        fontsize=8.0, fontweight="bold", color=CRIMSON, ha="center", va="center",
        bbox=dict(boxstyle="round,pad=0.32", facecolor="#FEF2F2", edgecolor=CRIMSON, linewidth=1.0),
        arrowprops=dict(arrowstyle="->", color=CRIMSON, lw=1.2, connectionstyle="arc3,rad=0.08"),
        zorder=5
    )

    # Safe zone annotation for actuators #3, #10, #6, #16
    ax_b.text(
        2.5, 23.0, "All Non-Sacral Faults N\u22121 Safe (< 17 mmHg)",
        color=GREEN, fontsize=8.0, fontweight="bold", ha="center", va="center",
        bbox=dict(boxstyle="round,pad=0.25", facecolor="#F0FDF4", edgecolor=GREEN, linewidth=0.8)
    )

    for idx, (bar, val) in enumerate(zip(bf24, fvals_24)):
        ax_b.text(
            bar.get_x() + bar.get_width() / 2, val + 1.0, f"{val:.1f}",
            ha="center", va="bottom", fontsize=7.9, fontweight="bold",
            color=CRIMSON if idx == 0 else NAVY
        )
    for idx, (bar, val) in enumerate(zip(bf30, fvals_30)):
        ax_b.text(
            bar.get_x() + bar.get_width() / 2, val + 1.0, f"{val:.1f}",
            ha="center", va="bottom", fontsize=7.9, fontweight="bold",
            color="#991B1B" if idx == 0 else TEAL
        )

    legend_handles_b = [
        Patch(facecolor=NAVY, edgecolor="white", label="X = 24 (N\u22121 Safe)"),
        Patch(facecolor=TEAL, edgecolor="white", hatch="//", label="X = 30 (N\u22121 Safe)"),
        Patch(facecolor=CRIMSON, edgecolor="white", label="X = 24 / X = 30 (SPOF FAIL)"),
    ]
    ax_b.legend(
        handles=legend_handles_b, loc="upper right", frameon=True, facecolor="white",
        edgecolor="#CBD5E1", fontsize=7.9, framealpha=0.95
    )

    fig.tight_layout(w_pad=2.4)
    out_path = FIGURES_DIR / "phase1_fig2_drift_and_faults.png"
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)
    print(f"Saved: {out_path}")


if __name__ == "__main__":
    results = load_results()
    make_fig1(results)
    make_fig2(results)
