import json
import math
from pathlib import Path
import numpy as np
import matplotlib.pyplot as plt
import matplotlib.patches as patches
from matplotlib.lines import Line2D

ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "data" / "sweep_results.json"
FIG_DIR = ROOT / "figures"
FIG_DIR.mkdir(parents=True, exist_ok=True)

with open(DATA_PATH, "r", encoding="utf-8") as f:
    DATA = json.load(f)

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 10,
    "axes.titlesize": 11.5,
    "axes.titleweight": "bold",
    "axes.labelsize": 10,
    "axes.labelweight": "bold",
    "xtick.labelsize": 9,
    "ytick.labelsize": 9,
    "legend.fontsize": 8.5,
    "figure.facecolor": "white",
    "axes.facecolor": "#fbfcfe",
    "axes.edgecolor": "#cbd5e1",
    "axes.grid": True,
    "grid.color": "#e2e8f0",
    "grid.linestyle": "--",
    "grid.linewidth": 0.7,
})

COLORS = {
    "elbow-demo": "#0284c7",
    "supine-classic": "#059669",
    "icu-cascade": "#dc2626",
}


def make_fig1():
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12.2, 4.9), dpi=300)

    for key, label in [
        ("elbow-demo", "Elbow Offload Sequence"),
        ("supine-classic", "Classic Supine Progression (Sacrum + Heels + Scapulae)"),
        ("icu-cascade", "High-Risk ICU Multi-Site Stress Test (All 8 Zones)"),
    ]:
        rows = DATA["actuatorSweep"][key]["rows"]
        xs = [r["actuatorCount"] for r in rows]
        scores = [r["meanProtectionScore"] for r in rows]
        peaks = [r["peakActivePressureMmHg"] for r in rows]
        ax1.plot(xs, scores, marker="o", markersize=4.5, linewidth=2.2, color=COLORS[key], label=label)
        ax2.plot(xs, peaks, marker="s", markersize=4.2, linewidth=2.2, color=COLORS[key], label=label)

    # Panel 1 annotations
    ax1.axvline(24, color="#059669", linestyle=":", linewidth=1.4, alpha=0.8)
    ax1.axvline(30, color="#dc2626", linestyle=":", linewidth=1.4, alpha=0.8)
    ax1.annotate(
        "Optimal Knee (X = 24)\n99.5% Classic Supine",
        xy=(24, 99.5), xytext=(11.8, 84),
        arrowprops=dict(arrowstyle="->", color="#065f46", lw=1.2),
        fontsize=8.5, fontweight="bold", color="#065f46",
        bbox=dict(boxstyle="round,pad=0.3", fc="#ecfdf5", ec="#6ee7b7")
    )
    ax1.annotate(
        "ICU Full Offload (X = 30)\n98.2% Protection",
        xy=(30, 98.2), xytext=(24.5, 58),
        arrowprops=dict(arrowstyle="->", color="#991b1b", lw=1.2),
        fontsize=8.5, fontweight="bold", color="#991b1b",
        bbox=dict(boxstyle="round,pad=0.3", fc="#fef2f2", ec="#fca5a5")
    )
    ax1.set_title("A. Protection Score vs. Total Actuator Count (X)")
    ax1.set_xlabel("Total Bed Actuator Count (X)")
    ax1.set_ylabel("Mean Sequence Protection Score (%)")
    ax1.set_xlim(3, 37)
    ax1.set_ylim(-2, 107)
    ax1.set_xticks(range(4, 37, 4))
    ax1.legend(loc="lower right", framealpha=0.95)

    # Panel 2 annotations
    ax2.axhline(32, color="#b91c1c", linestyle="--", linewidth=1.5, label="Capillary Closing Threshold (32 mmHg)")
    ax2.axhline(20, color="#0f766e", linestyle="-.", linewidth=1.4, label="Optimal Offload Target (20 mmHg)")
    ax2.axhspan(0, 20, color="#10b981", alpha=0.07)
    ax2.axhspan(32, 105, color="#ef4444", alpha=0.05)

    ax2.annotate(
        "X = 24: 11.3 mmHg\n(Supine Classic)",
        xy=(24, 11.3), xytext=(11.5, 13.5),
        arrowprops=dict(arrowstyle="->", color="#065f46", lw=1.2),
        fontsize=8.3, fontweight="bold", color="#065f46",
        bbox=dict(boxstyle="round,pad=0.25", fc="#ecfdf5", ec="#6ee7b7")
    )
    ax2.set_title("B. Peak Active-Zone Interface Pressure vs. Actuator Count (X)")
    ax2.set_xlabel("Total Bed Actuator Count (X)")
    ax2.set_ylabel("Peak Active Interface Pressure (mmHg)")
    ax2.set_xlim(3, 37)
    ax2.set_ylim(0, 102)
    ax2.set_xticks(range(4, 37, 4))
    ax2.legend(loc="upper right", framealpha=0.95, fontsize=8)

    fig.suptitle(
        "Actuator Count Optimization Curve Across Three Clinical Offloading Sequences (72 kg, 2 Joints/Actuator)",
        fontsize=12.5, fontweight="bold", y=1.01, color="#0f172a"
    )
    plt.tight_layout()
    fig.savefig(FIG_DIR / "fig1_actuator_optimization_curve.png", bbox_inches="tight", dpi=300)
    plt.close(fig)


def make_fig2():
    fig, (ax_sch, ax_bar) = plt.subplots(1, 2, figsize=(12.6, 5.2), dpi=300, gridspec_kw={"width_ratios": [1.12, 1.0]})

    # Left panel: Kinematic schematic of 1 Joint vs 2 Joints (Optimal) vs 3+ Serial Joints
    ax_sch.set_xlim(0, 9)
    ax_sch.set_ylim(0, 5.4)
    ax_sch.axis("off")
    ax_sch.set_title("A. Actuator Joint Architecture & Mechanical Tradeoffs", pad=10)

    # Helper to draw a configuration column
    def draw_joint_column(cx, title, subtitle, bg_col, border_col, mode):
        card = patches.FancyBboxPatch(
            (cx - 1.32, 0.2), 2.64, 4.95,
            boxstyle="round,pad=0.06,rounding_size=0.14",
            facecolor=bg_col, edgecolor=border_col, linewidth=1.6
        )
        ax_sch.add_patch(card)
        ax_sch.text(cx, 4.92, title, ha="center", va="top", fontsize=9.5, fontweight="bold", color="#0f172a")
        ax_sch.text(cx, 4.58, subtitle, ha="center", va="top", fontsize=7.8, color="#475569")

        # Base plate
        ax_sch.plot([cx - 0.85, cx + 0.85], [1.15, 1.15], color="#334155", lw=3.5)

        if mode == 1:
            # Rigid base + vertical strut + 1 top ball joint + tilted curved skin line causing shear
            ax_sch.add_patch(patches.Rectangle((cx - 0.16, 1.15), 0.32, 0.16, fc="#64748b", ec="#1e293b"))
            ax_sch.plot([cx, cx], [1.31, 3.05], color="#475569", lw=6)
            ax_sch.plot([cx, cx], [2.2, 3.15], color="#94a3b8", lw=3)
            ax_sch.add_patch(patches.Circle((cx, 3.15), 0.11, fc="#f59e0b", ec="#0f172a", lw=1.2, zorder=5))
            # Pad stays flat while limb curves -> edge pinch + shear arrow
            ax_sch.add_patch(patches.Rectangle((cx - 0.55, 3.26), 1.1, 0.12, fc="#64748b", ec="#0f172a"))
            xs_c = np.linspace(cx - 0.9, cx + 0.9, 40)
            ys_c = 3.50 + 0.25 * (xs_c - cx) + 0.14 * (xs_c - cx) ** 2
            ax_sch.plot(xs_c, ys_c, color="#2563eb", lw=2.5)
            ax_sch.annotate("", xy=(cx + 0.65, 3.56), xytext=(cx - 0.45, 3.44),
                            arrowprops=dict(arrowstyle="->", color="#dc2626", lw=1.8))
            ax_sch.text(cx, 4.08, "High Edge Shear\n(+7 mmHg, Max 14°)", ha="center", va="center",
                        fontsize=8, fontweight="bold", color="#b91c1c")
            ax_sch.text(cx, 0.65, "1 Joint (Top Only)\n1 Motor · No Tilt Reach", ha="center", va="center",
                        fontsize=7.8, color="#334155")

        elif mode == 2:
            # Base 2-DOF gimbal/ball joint + tilted piston + top ball joint + self-aligned pad
            ax_sch.add_patch(patches.Circle((cx - 0.2, 1.26), 0.12, fc="#10b981", ec="#0f172a", lw=1.2, zorder=5))
            # Tilted strut leaning 22 deg
            top_x, top_y = cx + 0.35, 3.15
            ax_sch.plot([cx - 0.2, (cx - 0.2 + top_x) / 2], [1.26, 2.25], color="#0f766e", lw=6.5)
            ax_sch.plot([(cx - 0.2 + top_x) / 2, top_x], [2.25, top_y], color="#34d399", lw=3.2)
            ax_sch.add_patch(patches.Circle((top_x, top_y), 0.11, fc="#10b981", ec="#0f172a", lw=1.2, zorder=5))
            # Tilted pad flush with curved contour
            pad_ang = -18
            rect = patches.Rectangle((top_x - 0.55, top_y + 0.08), 1.1, 0.12, fc="#059669", ec="#0f172a")
            t = plt.matplotlib.transforms.Affine2D().rotate_deg_around(top_x, top_y + 0.12, pad_ang) + ax_sch.transData
            rect.set_transform(t)
            ax_sch.add_patch(rect)
            xs_c = np.linspace(cx - 0.85, cx + 0.95, 40)
            ys_c = 3.36 - 0.28 * (xs_c - top_x) + 0.10 * (xs_c - top_x) ** 2
            ax_sch.plot(xs_c, ys_c, color="#2563eb", lw=2.5)
            ax_sch.text(cx, 4.08, "Zero Shear · Flush Fit\n(±24° Tilt, No Buckling)", ha="center", va="center",
                        fontsize=8, fontweight="bold", color="#065f46")
            ax_sch.text(cx, 0.65, "Base Gimbal + Top Ball\n2–3 DOFs · Optimal", ha="center", va="center",
                        fontsize=7.8, fontweight="bold", color="#065f46")

        else:
            # 3+ Serial Ball Joints: zigzag column showing buckling risk
            pts = [(cx, 1.26), (cx + 0.34, 1.92), (cx - 0.28, 2.58), (cx + 0.18, 3.18)]
            for i in range(len(pts) - 1):
                ax_sch.plot([pts[i][0], pts[i + 1][0]], [pts[i][1], pts[i + 1][1]], color="#7c3aed", lw=4.5)
            for px, py in pts:
                ax_sch.add_patch(patches.Circle((px, py), 0.10, fc="#c4b5fd", ec="#4c1d95", lw=1.2, zorder=5))
            ax_sch.add_patch(patches.Rectangle((pts[-1][0] - 0.50, pts[-1][1] + 0.08), 1.0, 0.12, fc="#8b5cf6", ec="#0f172a"))
            # Downward load arrow + buckle arrows
            ax_sch.annotate("", xy=(pts[-1][0], 3.35), xytext=(pts[-1][0], 3.88),
                            arrowprops=dict(arrowstyle="->", color="#dc2626", lw=1.8))
            ax_sch.text(cx, 4.02, "Buckles if Passive\n5+ Motors if Active", ha="center", va="center",
                        fontsize=8, fontweight="bold", color="#5b21b6")
            ax_sch.text(cx, 0.65, "3+ Joints in Series\nHigh Cost / Low Gain", ha="center", va="center",
                        fontsize=7.8, color="#4c1d95")

    draw_joint_column(1.50, "1 Joint (Rigid Base)", "Insufficient Reach", "#f8fafc", "#94a3b8", 1)
    draw_joint_column(4.50, "2 Joints (OPTIMAL)", "Base + Self-Aligning Tip", "#ecfdf5", "#10b981", 2)
    draw_joint_column(7.50, "3+ Serial Joints", "Over-Articulated Chain", "#f5f3ff", "#a78bfa", 3)

    # Right panel: Ablation metrics at X=24 across 1, 2, 3 joints (Classic Supine + ICU)
    ab_supine = DATA["jointAblation"]["supine-classic"]
    ab_icu = DATA["jointAblation"]["icu-cascade"]

    labels = ["1 Joint\n(Rigid)", "2 Joints\n(Optimal)", "3 Joints\n(Multi-Link)"]
    x = np.arange(len(labels))
    w = 0.25

    supine_p = [r["peakActivePressureMmHg"] for r in ab_supine]
    icu_dti = [r["maxFinalDtiRisk"] for r in ab_icu]
    perf_sup = [r["meanPerfusionPct"] for r in ab_supine]
    # Cost/Complexity index normalized to 100 scale (1 motor=20, 3 motors=60, 5 motors=100)
    complexity = [20, 60, 100]

    b1 = ax_bar.bar(x - w, supine_p, width=w, color="#ef4444", label="Supine Peak Pressure (mmHg)")
    b2 = ax_bar.bar(x, perf_sup, width=w, color="#10b981", label="Mean Tissue Perfusion (%)")
    b3 = ax_bar.bar(x + w, complexity, width=w, color="#6366f1", label="Actuator Complexity Index (%)")

    ax_bar.axhline(32, color="#b91c1c", linestyle="--", lw=1.2, label="32 mmHg Capillary Limit")
    ax_bar.set_xticks(x)
    ax_bar.set_xticklabels(labels, fontweight="bold")
    ax_bar.set_ylim(0, 118)
    ax_bar.set_ylabel("Metric Value (mmHg / %)")
    ax_bar.set_title("B. Quantitative Joint Ablation (X = 24 Actuators)")

    for bars in (b1, b2, b3):
        for bar in bars:
            h = bar.get_height()
            ax_bar.text(bar.get_x() + bar.get_width() / 2, h + 1.8, f"{h:.0f}",
                        ha="center", va="bottom", fontsize=8, fontweight="bold", color="#1e293b")

    ax_bar.legend(loc="upper left", fontsize=7.8, framealpha=0.95)

    fig.suptitle(
        "Kinematic & Biomechanical Comparison of 1, 2, and 3+ Ball-and-Joints per Actuator",
        fontsize=12.5, fontweight="bold", y=1.01, color="#0f172a"
    )
    plt.tight_layout()
    fig.savefig(FIG_DIR / "fig2_joint_kinematics_comparison.png", bbox_inches="tight", dpi=300)
    plt.close(fig)


def make_fig3():
    fig, ax = plt.subplots(figsize=(11.8, 5.2), dpi=300)
    # Bed horizontal (Z along X-axis of plot: -100 to +100 cm; X width along Y-axis: -45 to +45 cm)
    bed = patches.FancyBboxPatch((-100, -45), 200, 90, boxstyle="round,pad=0.3,rounding_size=3",
                                 fc="#f8fafc", ec="#334155", lw=2.0)
    ax.add_patch(bed)

    # Subtle supine human body silhouette (cm)
    # Head
    ax.add_patch(patches.Ellipse((-78, 0), 22, 17, fc="#e2e8f0", ec="#94a3b8", lw=1.2, alpha=0.75))
    # Torso + Pelvis
    ax.add_patch(patches.FancyBboxPatch((-60, -20), 76, 40, boxstyle="round,pad=0.5,rounding_size=8",
                                        fc="#e2e8f0", ec="#94a3b8", lw=1.2, alpha=0.7))
    # Left & Right Arms (at y = -28 and +28 cm)
    ax.add_patch(patches.FancyBboxPatch((-48, -36), 60, 11, boxstyle="round,pad=0.2,rounding_size=4",
                                        fc="#e2e8f0", ec="#94a3b8", lw=1.0, alpha=0.7))
    ax.add_patch(patches.FancyBboxPatch((-48, 25), 60, 11, boxstyle="round,pad=0.2,rounding_size=4",
                                        fc="#e2e8f0", ec="#94a3b8", lw=1.0, alpha=0.7))
    # Left & Right Legs (at y = -12 and +12 cm)
    ax.add_patch(patches.FancyBboxPatch((16, -20), 70, 15, boxstyle="round,pad=0.2,rounding_size=5",
                                        fc="#e2e8f0", ec="#94a3b8", lw=1.0, alpha=0.7))
    ax.add_patch(patches.FancyBboxPatch((16, 5), 70, 15, boxstyle="round,pad=0.2,rounding_size=5",
                                        fc="#e2e8f0", ec="#94a3b8", lw=1.0, alpha=0.7))

    # Plot 8 high-risk bony prominences as dashed red rings with clean non-overlapping callouts
    callout_coords = {
        "occiput": (-78, 22),
        "scapula_r": (-44, 37.5),
        "scapula_l": (-44, -37.5),
        "elbow_r": (-12, 41),
        "elbow_l": (-12, -41),
        "sacrum": (38, 0),
        "heel_r": (80, 34),
        "heel_l": (80, -34),
    }
    for z_def in DATA["riskZones"]:
        zx_cm = z_def["z"] * 100.0
        zy_cm = z_def["x"] * 100.0
        r_cm = z_def["radius"] * 100.0
        ring = patches.Circle((zx_cm, zy_cm), r_cm, fc="#fee2e2", ec="#dc2626", lw=1.5, ls="--", alpha=0.55, zorder=3)
        ax.add_patch(ring)
        tx, ty = callout_coords[z_def["id"]]
        ax.annotate(
            f"{z_def['shortName']} ({z_def['basePressureMmHg']} mmHg)",
            xy=(zx_cm, zy_cm), xytext=(tx, ty),
            ha="center", va="center", fontsize=7.5, fontweight="bold", color="#991b1b",
            bbox=dict(boxstyle="round,pad=0.22", fc="#fff1f2", ec="#fca5a5", alpha=0.95),
            arrowprops=dict(arrowstyle="-", color="#ef4444", lw=0.9, shrinkA=2, shrinkB=4),
            zorder=7
        )

    # Plot 36 actuator sites by deployment tier
    tier_styles = {
        "1-8": ("#059669", "o", "Tier 1 (Actuators 1–8): Core Sacral & Calcaneal"),
        "9-16": ("#0284c7", "s", "Tier 2 (Actuators 9–16): Heel/Scapula/Elbow Drops"),
        "17-24": ("#7c3aed", "^", "Tier 3 (Actuators 17–24): Full Supine Cradle Completion (Optimal X=24)"),
        "25-36": ("#d97706", "D", "Tier 4 (Actuators 25–36): High-Risk ICU Multi-Site Coverage"),
    }

    for site in DATA["placementSites"]:
        sx_cm = site["z"] * 100.0
        sy_cm = site["x"] * 100.0
        col, mk, _ = tier_styles[site["tier"]]
        ax.scatter(sx_cm, sy_cm, c=col, marker=mk, s=75, edgecolors="#0f172a", linewidths=0.9, zorder=5)
        ax.text(sx_cm, sy_cm - 3.6, f"#{site['id']}", ha="center", va="top", fontsize=6.8, color="#0f172a", fontweight="bold", zorder=6)

    handles = [
        Line2D([0], [0], marker=mk, color="w", label=lbl, markerfacecolor=col, markeredgecolor="#0f172a", markersize=8)
        for col, mk, lbl in tier_styles.values()
    ]
    handles.append(patches.Patch(fc="#fee2e2", ec="#dc2626", ls="--", label="High-Risk Bony Prominence Target Zone"))

    ax.legend(handles=handles, loc="upper center", bbox_to_anchor=(0.5, -0.14), ncol=2, frameon=True, fontsize=8.5)
    ax.set_xlim(-106, 106)
    ax.set_ylim(-52, 52)
    ax.set_aspect("equal")
    ax.set_xlabel("Longitudinal Bed Axis Z (cm) — Head (-100 cm) to Foot (+100 cm)")
    ax.set_ylabel("Lateral Bed Axis X (cm)")
    ax.set_title("Anatomically Clustered Bed Actuator Placement Blueprint (90 cm × 200 cm, X = 4–36 Tiered Deployment)",
                 pad=12)

    plt.tight_layout()
    fig.savefig(FIG_DIR / "fig3_anatomical_placement_map.png", bbox_inches="tight", dpi=300)
    plt.close(fig)


def make_fig4():
    fig, (ax_cs, ax_dti) = plt.subplots(1, 2, figsize=(12.4, 4.9), dpi=300)

    # Panel A: Bridging Cross-Section Mechanics (Elbow / Limb / Sacrum concept)
    ax_cs.set_xlim(-0.46, 0.46)
    ax_cs.set_ylim(-0.06, 0.65)
    ax_cs.set_title("A. Bridging Offload Cross-Section (2-Joint Angled Cradles)")
    ax_cs.set_xlabel("Lateral Position X (m)")
    ax_cs.set_ylabel("Vertical Height Y (m)")

    # Bed base
    ax_cs.plot([-0.44, 0.44], [0.0, 0.0], color="#1e293b", lw=4)
    ax_cs.text(0.0, -0.022, "Bed Base Frame (Y = 0.00 m)", ha="center", va="top", fontsize=8, color="#334155", fontweight="bold")

    # Mattress displacement curve across X
    xs = np.linspace(-0.44, 0.44, 200)
    # Center drop at x=0 (-0.075 m), flanking lifts at x=+-0.17 m (+0.072 m)
    dy = (-0.078 * np.exp(-(xs / 0.085) ** 2)
          + 0.072 * np.exp(-((xs + 0.17) / 0.095) ** 2)
          + 0.072 * np.exp(-((xs - 0.17) / 0.095) ** 2))
    bot_y = 0.34 + dy
    top_y = 0.49 + dy

    ax_cs.fill_between(xs, bot_y, top_y, color="#bae6fd", alpha=0.6, label="Flexible Foam Mattress (15 cm)")
    ax_cs.plot(xs, top_y, color="#0284c7", lw=2.2)
    ax_cs.plot(xs, bot_y, color="#0369a1", lw=1.4)

    # Draw 3 actuators: Left Cradle (+20 deg inward), Center Drop (-7.8 cm), Right Cradle (-20 deg inward)
    def draw_2j_actuator(bx, top_x, top_h, col, label, label_x, label_y):
        ax_cs.add_patch(patches.Circle((bx, 0.015), 0.013, fc="#0f172a", ec=col, lw=1.5, zorder=5))
        ax_cs.plot([bx, top_x], [0.015, top_h - 0.015], color=col, lw=4.5, zorder=4)
        ax_cs.add_patch(patches.Circle((top_x, top_h - 0.015), 0.012, fc="#f8fafc", ec=col, lw=1.5, zorder=5))
        ax_cs.plot([top_x - 0.045, top_x + 0.045], [top_h, top_h], color=col, lw=3.2, zorder=6)
        ax_cs.text(label_x, label_y, label, ha="center", va="center", fontsize=7.6, fontweight="bold", color=col,
                   bbox=dict(boxstyle="round,pad=0.22", fc="white", ec=col, alpha=0.92), zorder=8)

    draw_2j_actuator(-0.22, -0.16, 0.34 + 0.072, "#059669", "Lift Cradle\n+20° (+7.2 cm)", -0.33, 0.17)
    draw_2j_actuator(0.0, 0.0, 0.34 - 0.078, "#0284c7", "Center Drop\n(-7.8 cm)", 0.0, 0.12)
    draw_2j_actuator(0.22, 0.16, 0.34 + 0.072, "#059669", "Lift Cradle\n-20° (+7.2 cm)", 0.33, 0.17)

    # Patient cross-section bridging above trough
    body = patches.Ellipse((0.0, 0.56), 0.42, 0.11, fc="#e2e8f0", ec="#334155", lw=1.8, zorder=7)
    ax_cs.add_patch(body)
    ax_cs.add_patch(patches.Circle((0.0, 0.515), 0.014, fc="#10b981", ec="#064e3b", lw=1.4, zorder=8))
    ax_cs.annotate(
        "Offloaded Bony Prominence\n(< 12 mmHg · Floating Gap)",
        xy=(0.0, 0.49), xytext=(0.14, 0.59),
        arrowprops=dict(arrowstyle="->", color="#065f46", lw=1.2),
        fontsize=7.8, fontweight="bold", color="#065f46",
        bbox=dict(boxstyle="round,pad=0.25", fc="#ecfdf5", ec="#6ee7b7"),
        zorder=9
    )

    # Panel B: 8-Hour DTI Risk Trajectory (Static Mattress vs Empathera X=8, 16, 24)
    ts = DATA["timeSeries8hr"]
    t_hrs = [r["timeHrs"] for r in ts["staticMattress"]]
    ax_dti.plot(t_hrs, [r["maxZoneDtiRisk"] for r in ts["staticMattress"]],
                color="#dc2626", lw=2.5, linestyle="--", label="Static Hospital Mattress (No Offload)")
    ax_dti.plot(t_hrs, [r["maxZoneDtiRisk"] for r in ts["x8"]],
                color="#f59e0b", lw=2.2, label="Empathera X = 8 (Insufficient)")
    ax_dti.plot(t_hrs, [r["maxZoneDtiRisk"] for r in ts["x16"]],
                color="#0284c7", lw=2.2, label="Empathera X = 16 (Partial Relief)")
    ax_dti.plot(t_hrs, [r["maxZoneDtiRisk"] for r in ts["x24"]],
                color="#059669", lw=2.6, label="Empathera X = 24 (Optimal: 0.0% DTI)")

    ax_dti.axhspan(50, 105, color="#ef4444", alpha=0.06)
    ax_dti.axhline(50, color="#b91c1c", linestyle=":", lw=1.1)
    ax_dti.text(0.25, 53.0, "Severe DTI Danger Zone (>50%)", fontsize=8, color="#991b1b", fontweight="bold")

    ax_dti.set_title("B. 8-Hour Cumulative Deep Tissue Injury (DTI) Risk")
    ax_dti.set_xlabel("Elapsed Bedrest Time (hours)")
    ax_dti.set_ylabel("Peak Cumulative DTI Risk Index (%)")
    ax_dti.set_xlim(0, 7.8)
    ax_dti.set_ylim(-2, 105)
    ax_dti.legend(loc="center right", bbox_to_anchor=(0.98, 0.34), framealpha=0.95, fontsize=8.0)

    fig.suptitle(
        "Bridging Offloading Mechanics and 8-Hour Tissue Injury Prevention Comparison",
        fontsize=12.5, fontweight="bold", y=1.01, color="#0f172a"
    )
    plt.tight_layout()
    fig.savefig(FIG_DIR / "fig4_bridging_cross_section_and_dti.png", bbox_inches="tight", dpi=300)
    plt.close(fig)


if __name__ == "__main__":
    make_fig1()
    make_fig2()
    make_fig3()
    make_fig4()
    print("Generated 4 figures in:", FIG_DIR)
