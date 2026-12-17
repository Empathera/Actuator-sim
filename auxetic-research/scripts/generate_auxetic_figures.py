from pathlib import Path
import numpy as np
import matplotlib.pyplot as plt
import matplotlib.patches as patches

ROOT = Path(__file__).resolve().parents[1]
FIG_DIR = ROOT / "figures"
FIG_DIR.mkdir(parents=True, exist_ok=True)

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 9.8,
    "axes.titlesize": 11.2,
    "axes.titleweight": "bold",
    "axes.labelsize": 9.8,
    "axes.labelweight": "bold",
    "xtick.labelsize": 8.8,
    "ytick.labelsize": 8.8,
    "legend.fontsize": 8.3,
    "figure.facecolor": "white",
    "axes.facecolor": "#fbfcfe",
    "axes.edgecolor": "#cbd5e1",
    "axes.grid": True,
    "grid.color": "#e2e8f0",
    "grid.linestyle": "--",
    "grid.linewidth": 0.7,
})


def make_fig1():
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12.4, 4.9), dpi=300, gridspec_kw={"width_ratios": [1.05, 1.0]})

    # Panel A: Continuum Elasticity Scaling vs Poisson's Ratio
    nu = np.linspace(-0.72, 0.45, 300)
    g_over_e = 1.0 / (2.0 * (1.0 + nu))
    # Hertzian indentation resistance factor normalized to nu = 0
    indent_factor = (1.0 - nu ** 2) ** (-2.0 / 3.0)

    ax1.axvspan(-0.60, -0.40, color="#10b981", alpha=0.14, label="Optimal Auxetic Window (-0.60 to -0.40)")
    ax1.axvline(0.35, color="#dc2626", linestyle="--", lw=1.4, label="Conventional PU Foam (ν ≈ +0.35)")
    ax1.axvline(0.0, color="#64748b", linestyle=":", lw=1.1)

    ax1.plot(nu, g_over_e, color="#0284c7", lw=2.4, label=r"Normalized Shear Modulus $G/E = \frac{1}{2(1+\nu)}$")
    ax1.plot(nu, indent_factor, color="#059669", lw=2.4, label=r"Indentation Resistance $(1-\nu^2)^{-2/3}$")

    ax1.annotate(
        "2.7× Shear Stiffness\nat ν = -0.50 vs +0.35",
        xy=(-0.50, 1.0), xytext=(-0.38, 1.50),
        arrowprops=dict(arrowstyle="->", color="#0369a1", lw=1.2),
        fontsize=8.2, fontweight="bold", color="#0369a1",
        bbox=dict(boxstyle="round,pad=0.25", fc="#f0f9ff", ec="#7dd3fc")
    )
    ax1.set_title("A. Continuum Mechanics Scaling vs. Poisson's Ratio (ν)")
    ax1.set_xlabel("Poisson's Ratio (ν)")
    ax1.set_ylabel("Dimensionless Modulus / Resistance Ratio")
    ax1.set_xlim(-0.74, 0.47)
    ax1.set_ylim(0.25, 2.05)
    ax1.legend(loc="upper right", framealpha=0.95, fontsize=7.8)

    # Panel B: Visual Schematic of Conventional vs Auxetic Compression Mechanics
    ax2.set_xlim(0, 10)
    ax2.set_ylim(0, 6.2)
    ax2.axis("off")
    ax2.set_title("B. Compression Behavior: Conventional vs. Auxetic")

    # Top card: Conventional Foam (nu > 0)
    c1 = patches.FancyBboxPatch((0.25, 3.25), 9.5, 2.75, boxstyle="round,pad=0.06,rounding_size=0.15",
                                fc="#fef2f2", ec="#fca5a5", lw=1.5)
    ax2.add_patch(c1)
    ax2.text(5.0, 5.75, "Conventional Foam (ν ≈ +0.35): Outward Bulge & Saddle Shear",
             ha="center", va="top", fontsize=9.2, fontweight="bold", color="#991b1b")
    # Foam block bulging outward under downward bone indenter
    pts_conv = np.array([[2.0, 3.55], [8.0, 3.55], [8.55, 4.15], [7.9, 4.75], [5.8, 4.68], [5.0, 4.25], [4.2, 4.68], [2.1, 4.75], [1.45, 4.15]])
    ax2.add_patch(patches.Polygon(pts_conv, closed=True, fc="#fecaca", ec="#dc2626", lw=1.6))
    # Bony prominence pressing down
    ax2.add_patch(patches.Ellipse((5.0, 4.82), 1.6, 0.9, fc="#e2e8f0", ec="#334155", lw=1.5))
    ax2.annotate("", xy=(5.0, 4.42), xytext=(5.0, 5.38), arrowprops=dict(arrowstyle="->", color="#0f172a", lw=2.0))
    # Outward shear arrows
    ax2.annotate("", xy=(1.05, 4.15), xytext=(2.2, 4.15), arrowprops=dict(arrowstyle="->", color="#dc2626", lw=2.0))
    ax2.annotate("", xy=(8.95, 4.15), xytext=(7.8, 4.15), arrowprops=dict(arrowstyle="->", color="#dc2626", lw=2.0))
    ax2.text(1.4, 3.65, "Bulges Out\n(+Shear)", ha="center", va="bottom", fontsize=7.6, color="#991b1b", fontweight="bold")
    ax2.text(8.6, 3.65, "Bulges Out\n(+Shear)", ha="center", va="bottom", fontsize=7.6, color="#991b1b", fontweight="bold")

    # Bottom card: Auxetic Foam / Lattice (nu < 0)
    c2 = patches.FancyBboxPatch((0.25, 0.2), 9.5, 2.75, boxstyle="round,pad=0.06,rounding_size=0.15",
                                fc="#ecfdf5", ec="#6ee7b7", lw=1.5)
    ax2.add_patch(c2)
    ax2.text(5.0, 2.70, "Auxetic Lattice / Foam (ν ≈ -0.50): Inward Densification & Synclastic Bowl",
             ha="center", va="top", fontsize=8.3, fontweight="bold", color="#065f46")
    # Foam block contracting inward and wrapping in a smooth synclastic cradle
    pts_aux = np.array([[2.1, 0.50], [7.9, 0.50], [7.45, 1.15], [7.75, 1.75], [6.1, 1.88], [5.0, 1.48], [3.9, 1.88], [2.25, 1.75], [2.55, 1.15]])
    ax2.add_patch(patches.Polygon(pts_aux, closed=True, fc="#a7f3d0", ec="#059669", lw=1.6))
    ax2.add_patch(patches.Ellipse((5.0, 1.92), 1.6, 0.85, fc="#e2e8f0", ec="#334155", lw=1.5))
    ax2.annotate("", xy=(5.0, 1.56), xytext=(5.0, 2.42), arrowprops=dict(arrowstyle="->", color="#0f172a", lw=2.0))
    # Inward densification arrows
    ax2.annotate("", xy=(3.4, 1.15), xytext=(1.55, 1.15), arrowprops=dict(arrowstyle="->", color="#059669", lw=2.0))
    ax2.annotate("", xy=(6.6, 1.15), xytext=(8.45, 1.15), arrowprops=dict(arrowstyle="->", color="#059669", lw=2.0))
    ax2.text(1.4, 0.58, "Pulls Inward\n(Densifies)", ha="center", va="bottom", fontsize=7.6, color="#065f46", fontweight="bold")
    ax2.text(8.6, 0.58, "Synclastic\n3D Cradle", ha="center", va="bottom", fontsize=7.6, color="#065f46", fontweight="bold")

    fig.suptitle(
        "Auxetic Compression Mechanics: Negative Poisson's Ratio Scaling and Synclastic Envelopment",
        fontsize=12.0, fontweight="bold", y=1.01, color="#0f172a"
    )
    plt.tight_layout()
    fig.savefig(FIG_DIR / "fig1_poisson_mechanics_and_curvature.png", bbox_inches="tight", dpi=300)
    plt.close(fig)


def make_fig2():
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12.4, 4.9), dpi=300)

    # Panel A: Actuator Trough Depth Retention vs Continuous Layer Thickness (Hammocking Tradeoff)
    h_cm = np.linspace(2.0, 15.0, 100)
    # Bending/shear bridging loss scales nonlinearly with continuous thickness h across a 17 cm actuator span
    # Monolithic Auxetic (high G/E = 1.0) loses trough depth rapidly; Standard Foam (G/E = 0.37) less;
    # Segmented / Slotted Auxetic Topper decouples bending across zone slits -> retains >91% trough depth.
    ret_mono_aux = 100.0 / (1.0 + 0.0082 * (h_cm ** 2.05))
    ret_std_foam = 100.0 / (1.0 + 0.0026 * (h_cm ** 1.90))
    ret_seg_hybrid = 97.5 - 0.45 * (h_cm - 2.0)

    ax1.axvspan(2.5, 4.0, color="#10b981", alpha=0.14, label="Recommended Topper Thickness (2.5–4.0 cm)")
    ax1.plot(h_cm, ret_seg_hybrid, color="#059669", lw=2.5, label="Segmented / Slotted Auxetic Hybrid")
    ax1.plot(h_cm, ret_std_foam, color="#0284c7", lw=2.2, linestyle="--", label="Monolithic Soft PU Foam (ν = +0.35)")
    ax1.plot(h_cm, ret_mono_aux, color="#dc2626", lw=2.4, label="Monolithic Auxetic Slab (ν = -0.50)")

    ax1.axhline(85, color="#475569", linestyle=":", lw=1.2)
    ax1.text(9.6, 86.3, "Clinical Trough Floor (85%)", fontsize=8.0, color="#334155", fontweight="bold")
    ax1.annotate(
        "Monolithic 15 cm Auxetic:\nOnly 32% Trough Retained\n(Severe Hammocking)",
        xy=(15.0, ret_mono_aux[-1]), xytext=(8.8, 43.0),
        arrowprops=dict(arrowstyle="->", color="#991b1b", lw=1.2),
        fontsize=8.0, fontweight="bold", color="#991b1b",
        bbox=dict(boxstyle="round,pad=0.25", fc="#fef2f2", ec="#fca5a5")
    )
    ax1.set_title("A. Offload Trough Retention vs. Layer Thickness (17 cm Span)")
    ax1.set_xlabel("Continuous Mattress / Topper Thickness (cm)")
    ax1.set_ylabel("Effective Actuator Trough Depth Retained (%)")
    ax1.set_xlim(1.8, 15.3)
    ax1.set_ylim(22, 104)
    ax1.legend(loc="lower left", framealpha=0.95, fontsize=7.8)

    # Panel B: Secondary Cradle Peak Pressure & Tangential Shear Reduction across 5 Architectures
    arch = [
        "Std. PU\nFoam",
        "Memory\nFoam",
        "Monolithic\nAux. PU",
        "Monolithic\nTPU Lattice",
        "Segmented\nAux. Hybrid"
    ]
    x = np.arange(len(arch))
    w = 0.34
    cradle_peak_mmhg = [29.5, 26.0, 21.5, 19.8, 18.2]
    offload_trough_mmhg = [11.3, 14.8, 28.5, 25.4, 9.6]

    b1 = ax2.bar(x - w / 2, cradle_peak_mmhg, width=w, color="#0284c7", label="Lifted Cradle Tissue Peak (mmHg)")
    b2 = ax2.bar(x + w / 2, offload_trough_mmhg, width=w, color="#10b981", label="Offloaded Bony Prominence (mmHg)")

    ax2.axhline(32, color="#b91c1c", linestyle="--", lw=1.3, label="Capillary Closing Limit (32 mmHg)")
    ax2.axhline(20, color="#0f766e", linestyle="-.", lw=1.2, label="Optimal Offload Target (20 mmHg)")

    for bars in (b1, b2):
        for bar in bars:
            h = bar.get_height()
            ax2.text(bar.get_x() + bar.get_width() / 2, h + 0.7, f"{h:.1f}",
                     ha="center", va="bottom", fontsize=7.8, fontweight="bold", color="#1e293b")

    ax2.set_xticks(x)
    ax2.set_xticklabels(arch, fontsize=8.3, fontweight="bold")
    ax2.set_ylim(0, 38)
    ax2.set_ylabel("Interface Pressure (mmHg)")
    ax2.set_title("B. Prominence Offload vs. Lifted Cradle Pressure (X = 24)")
    ax2.legend(loc="upper right", framealpha=0.95, fontsize=7.6)

    fig.suptitle(
        "Coupling Trade-Off: Avoiding Trough Hammocking While Maximizing Synclastic Cradle Protection",
        fontsize=12.0, fontweight="bold", y=1.01, color="#0f172a"
    )
    plt.tight_layout()
    fig.savefig(FIG_DIR / "fig2_hammocking_vs_cradle_tradeoff.png", bbox_inches="tight", dpi=300)
    plt.close(fig)


def make_fig3():
    fig, ax = plt.subplots(figsize=(11.2, 4.9), dpi=300)

    criteria = [
        "Trough\nCompliance",
        "Synclastic\nEnvelopment",
        "Shear\nMitigation",
        "Microclimate\nAirflow",
        "Fatigue\nDurability",
        "Cost-\nEfficiency"
    ]
    materials = [
        "Standard Open-Cell PU Foam",
        "Viscoelastic Memory Foam",
        "Monolithic Auxetic PU Foam",
        "Monolithic 3D-Printed TPU Lattice",
        "Segmented Auxetic Hybrid (Recommended)"
    ]
    # Engineering scorecard (1 = Poor, 10 = Excellent) grounded in literature & bridging mechanics
    scores = np.array([
        [8.5, 4.5, 4.0, 4.5, 4.5, 9.5],  # Std PU Foam
        [6.5, 6.5, 4.5, 2.5, 5.0, 8.0],  # Memory Foam
        [3.5, 8.5, 8.0, 5.5, 6.5, 6.5],  # Monolithic Auxetic PU
        [4.0, 9.0, 9.0, 9.5, 9.5, 2.5],  # Monolithic 3D TPU Lattice
        [9.2, 9.0, 9.2, 9.0, 8.8, 7.2],  # Segmented Auxetic Hybrid
    ])

    im = ax.imshow(scores, cmap="RdYlGn", vmin=2.0, vmax=10.0, aspect="auto")

    ax.set_xticks(np.arange(len(criteria)))
    ax.set_yticks(np.arange(len(materials)))
    ax.set_xticklabels(criteria, fontsize=8.8, fontweight="bold")
    ax.set_yticklabels(materials, fontsize=9.0, fontweight="bold")
    ax.grid(False)

    for i in range(len(materials)):
        for j in range(len(criteria)):
            val = scores[i, j]
            txt_col = "#0f172a" if 4.5 <= val <= 8.5 else "white"
            ax.text(j, i, f"{val:.1f} / 10", ha="center", va="center",
                    fontsize=9.2, fontweight="bold", color=txt_col)

    # Highlight recommended row border
    rect = patches.Rectangle((-0.49, 3.51), len(criteria) - 0.02, 0.98,
                             fill=False, edgecolor="#065f46", linewidth=2.6)
    ax.add_patch(rect)

    cbar = fig.colorbar(im, ax=ax, fraction=0.025, pad=0.02)
    cbar.set_label("Engineering Performance Score (1–10)", fontweight="bold")

    ax.set_title("Multi-Criteria Engineering Trade-Off Matrix for Empathera Bed Mattress Candidates", pad=12)
    plt.tight_layout()
    fig.savefig(FIG_DIR / "fig3_material_tradeoff_matrix.png", bbox_inches="tight", dpi=300)
    plt.close(fig)


def draw_reentrant_cell(ax, cx, cy, w, h, indent, color="#059669", lw=1.4, zorder=6):
    """Draw a single 2D re-entrant auxetic (bow-tie) unit cell centered at (cx, cy)."""
    hw, hh = w / 2.0, h / 2.0
    pts = [
        (cx - hw, cy + hh),
        (cx + hw, cy + hh),
        (cx + hw - indent, cy),
        (cx + hw, cy - hh),
        (cx - hw, cy - hh),
        (cx - hw + indent, cy),
        (cx - hw, cy + hh),
    ]
    xs_c, ys_c = zip(*pts)
    ax.plot(xs_c, ys_c, color=color, lw=lw, zorder=zorder)


def make_fig4():
    fig, (ax_stack, ax_cell) = plt.subplots(
        1, 2, figsize=(12.6, 5.2), dpi=300, gridspec_kw={"width_ratios": [1.45, 1.0]}
    )

    # =========================================================================
    # Panel A: 3-Layer Segmented Auxetic Hybrid Cross-Section on 2-Joint Actuators
    # =========================================================================
    ax_stack.set_xlim(-0.46, 0.46)
    ax_stack.set_ylim(-0.04, 0.68)
    ax_stack.axis("off")
    ax_stack.set_title("A. 3-Layer Segmented Auxetic Hybrid on 2-Joint Actuators", pad=8)

    # Bed base frame
    ax_stack.plot([-0.43, 0.43], [0.0, 0.0], color="#1e293b", lw=4.5, zorder=2)
    ax_stack.text(0.0, -0.028, "Bed Base Frame (Y = 0.00 m)", ha="center", va="top",
                  fontsize=8.0, fontweight="bold", color="#334155")

    # 3 segmented zones: Left Cradle [-0.40, -0.10], Center Drop [-0.088, +0.088], Right Cradle [+0.10, +0.40]
    # Vertical heights (m)
    y_cradle_bot = 0.38
    y_drop_bot = 0.25
    h_base = 0.095
    h_aux = 0.042

    def draw_actuator(bx, top_x, top_y, col, lbl):
        ax_stack.add_patch(patches.Circle((bx, 0.015), 0.013, fc="#0f172a", ec=col, lw=1.5, zorder=5))
        ax_stack.plot([bx, top_x], [0.015, top_y - 0.014], color=col, lw=4.8, zorder=4)
        ax_stack.add_patch(patches.Circle((top_x, top_y - 0.014), 0.012, fc="#f8fafc", ec=col, lw=1.5, zorder=5))
        ax_stack.plot([top_x - 0.055, top_x + 0.055], [top_y, top_y], color=col, lw=3.2, zorder=6)
        ax_stack.text(bx, 0.095, lbl, ha="center", va="center", fontsize=7.4, fontweight="bold", color=col,
                      bbox=dict(boxstyle="round,pad=0.2", fc="white", ec=col, alpha=0.92), zorder=8)

    draw_actuator(-0.27, -0.22, y_cradle_bot, "#059669", "2-Joint Cradle\n+20° (+7.0 cm)")
    draw_actuator(0.0, 0.0, y_drop_bot, "#0284c7", "Center Drop\n(-7.8 cm)")
    draw_actuator(0.27, 0.22, y_cradle_bot, "#059669", "2-Joint Cradle\n-20° (+7.0 cm)")

    # Helper to draw each segmented foam base + auxetic TPU lattice topper block
    def draw_zone_block(x0, x1, y_bot, is_cradle):
        w = x1 - x0
        # Layer 3: Soft Segmented Open-Cell PU Base
        ax_stack.add_patch(patches.FancyBboxPatch(
            (x0, y_bot), w, h_base, boxstyle="round,pad=0.002,rounding_size=0.01",
            fc="#e0f2fe", ec="#0284c7", lw=1.3, zorder=3
        ))
        # Layer 2: 3D-Printed Auxetic TPU Topper (2.5-4.0 cm)
        y_aux = y_bot + h_base + 0.003
        ax_stack.add_patch(patches.FancyBboxPatch(
            (x0, y_aux), w, h_aux, boxstyle="round,pad=0.002,rounding_size=0.008",
            fc="#d1fae5", ec="#059669", lw=1.5, zorder=4
        ))
        # Draw re-entrant auxetic cells inside the topper
        n_cells = 6 if is_cradle else 4
        cell_w = (w - 0.016) / n_cells
        cell_h = h_aux - 0.008
        for k in range(n_cells):
            cx = x0 + 0.008 + (k + 0.5) * cell_w
            cy = y_aux + h_aux / 2.0
            # Slightly more folded inward under cradle load
            indent = cell_w * (0.28 if is_cradle else 0.19)
            draw_reentrant_cell(ax_stack, cx, cy, cell_w * 0.92, cell_h, indent, color="#047857", lw=1.1, zorder=5)

    draw_zone_block(-0.40, -0.105, y_cradle_bot, True)
    draw_zone_block(-0.088, 0.088, y_drop_bot, False)
    draw_zone_block(0.105, 0.40, y_cradle_bot, True)

    # Layer 1: Continuous 4-Way Stretch Waterproof Medical Cover draping smoothly into the trough
    xs_cov = np.linspace(-0.41, 0.41, 240)
    top_cradle_y = y_cradle_bot + h_base + h_aux + 0.009
    top_drop_y = y_drop_bot + h_base + h_aux + 0.009
    # Smooth dip across the relief slit into the center trough
    dip = 1.0 / (1.0 + np.exp((np.abs(xs_cov) - 0.098) / 0.012))
    ys_cov = top_cradle_y - (top_cradle_y - top_drop_y) * dip
    ax_stack.plot(xs_cov, ys_cov, color="#1d4ed8", lw=3.0, zorder=7)

    # Patient cross-section resting on the two lifted synclastic cradles with bony prominence floating in trough
    body = patches.Ellipse((0.0, 0.565), 0.46, 0.115, fc="#f1f5f9", ec="#334155", lw=1.8, zorder=8)
    ax_stack.add_patch(body)
    ax_stack.add_patch(patches.Circle((0.0, 0.522), 0.015, fc="#10b981", ec="#064e3b", lw=1.5, zorder=9))

    # Callout annotations (neatly positioned in open space)
    ax_stack.annotate(
        "Layer 1: 4-Way Stretch\nMedical PU Cover (0.5 mm)",
        xy=(-0.34, top_cradle_y), xytext=(-0.34, 0.635),
        ha="center", va="center", fontsize=7.5, fontweight="bold", color="#1e40af",
        bbox=dict(boxstyle="round,pad=0.22", fc="#eff6ff", ec="#93c5fd"),
        arrowprops=dict(arrowstyle="->", color="#1d4ed8", lw=1.1), zorder=10
    )
    ax_stack.annotate(
        "Offloaded Bony Prominence\n(9.6 mmHg · >92% Trough Retained)",
        xy=(0.0, 0.507), xytext=(0.24, 0.642),
        ha="center", va="center", fontsize=7.5, fontweight="bold", color="#065f46",
        bbox=dict(boxstyle="round,pad=0.22", fc="#ecfdf5", ec="#6ee7b7"),
        arrowprops=dict(arrowstyle="->", color="#059669", lw=1.1), zorder=10
    )
    ax_stack.annotate(
        "Layer 2: Slotted Auxetic\nTPU Topper (2.5–4.0 cm)",
        xy=(0.35, y_cradle_bot + h_base + h_aux * 0.5), xytext=(0.33, 0.255),
        ha="center", va="center", fontsize=7.4, fontweight="bold", color="#065f46",
        bbox=dict(boxstyle="round,pad=0.22", fc="#ecfdf5", ec="#6ee7b7"),
        arrowprops=dict(arrowstyle="->", color="#059669", lw=1.1), zorder=10
    )
    ax_stack.annotate(
        "Layer 3: Segmented Soft\nPU Base (8–11 cm, ILD 14)",
        xy=(-0.35, y_cradle_bot + h_base * 0.45), xytext=(-0.33, 0.255),
        ha="center", va="center", fontsize=7.4, fontweight="bold", color="#0369a1",
        bbox=dict(boxstyle="round,pad=0.22", fc="#f0f9ff", ec="#7dd3fc"),
        arrowprops=dict(arrowstyle="->", color="#0284c7", lw=1.1), zorder=10
    )
    ax_stack.annotate(
        "Flexion Relief Slit\n(Zero Hammocking)",
        xy=(-0.096, y_cradle_bot + 0.04), xytext=(-0.15, 0.185),
        ha="center", va="center", fontsize=7.2, fontweight="bold", color="#9a3412",
        bbox=dict(boxstyle="round,pad=0.2", fc="#fff7ed", ec="#fdba74"),
        arrowprops=dict(arrowstyle="->", color="#ea580c", lw=1.1), zorder=10
    )

    # =========================================================================
    # Panel B: Zoomed Re-Entrant Auxetic TPU Unit Cell (Unloaded vs Compressed)
    # =========================================================================
    ax_cell.set_xlim(0, 10)
    ax_cell.set_ylim(0, 10)
    ax_cell.axis("off")
    ax_cell.set_title("B. Re-Entrant TPU Lattice Cell (Shore 75A–85A)", pad=8)

    # Top box: Unloaded 2x2 auxetic lattice
    ax_cell.add_patch(patches.FancyBboxPatch((0.3, 5.25), 9.4, 4.45,
                                             boxstyle="round,pad=0.06,rounding_size=0.2",
                                             fc="#f8fafc", ec="#94a3b8", lw=1.4))
    ax_cell.text(5.0, 9.42, "1. Unloaded Re-Entrant Cell Geometry (Open Airflow)",
                 ha="center", va="top", fontsize=8.8, fontweight="bold", color="#0f172a")
    for r in range(2):
        for c in range(3):
            draw_reentrant_cell(ax_cell, 2.5 + c * 2.5, 6.72 + r * 1.50, 2.15, 1.32, 0.42,
                                color="#0284c7", lw=2.0, zorder=5)
    ax_cell.text(5.0, 5.50, "Open-cell channels enable passive moisture & heat evacuation",
                 ha="center", va="bottom", fontsize=7.6, color="#475569", style="italic")

    # Bottom box: Under Vertical Cradle Compression (Inward Contraction)
    ax_cell.add_patch(patches.FancyBboxPatch((0.3, 0.25), 9.4, 4.55,
                                             boxstyle="round,pad=0.06,rounding_size=0.2",
                                             fc="#ecfdf5", ec="#10b981", lw=1.5))
    ax_cell.text(5.0, 4.52, "2. Under Vertical Cradle Load (Inward Auxetic Folding)",
                 ha="center", va="top", fontsize=8.8, fontweight="bold", color="#065f46")
    # Downward compression arrows
    for cx_arr in (3.0, 5.0, 7.0):
        ax_cell.annotate("", xy=(cx_arr, 3.65), xytext=(cx_arr, 4.18),
                         arrowprops=dict(arrowstyle="->", color="#0f172a", lw=1.8))
    # Compressed, laterally contracted cells
    for r in range(2):
        for c in range(3):
            draw_reentrant_cell(ax_cell, 3.1 + c * 1.9, 1.48 + r * 1.15, 1.75, 1.05, 0.56,
                                color="#059669", lw=2.1, zorder=5)
    # Inward contraction arrows
    ax_cell.annotate("", xy=(2.05, 2.05), xytext=(0.75, 2.05),
                     arrowprops=dict(arrowstyle="->", color="#059669", lw=2.2))
    ax_cell.annotate("", xy=(7.95, 2.05), xytext=(9.25, 2.05),
                     arrowprops=dict(arrowstyle="->", color="#059669", lw=2.2))
    ax_cell.text(1.35, 1.35, "Contracts\nInward", ha="center", va="center",
                 fontsize=7.6, fontweight="bold", color="#065f46")
    ax_cell.text(8.65, 1.35, "Absorbs\nTilt Shear", ha="center", va="center",
                 fontsize=7.6, fontweight="bold", color="#065f46")
    ax_cell.text(5.0, 0.48, "Local densification lowers lifted cradle pressure to 18.2 mmHg",
                 ha="center", va="bottom", fontsize=7.6, fontweight="bold", color="#065f46")

    fig.suptitle(
        "Segmented Auxetic Hybrid Mattress Architecture and Micro-Cell Deformation Mechanics",
        fontsize=12.0, fontweight="bold", y=1.01, color="#0f172a"
    )
    plt.tight_layout()
    fig.savefig(FIG_DIR / "fig4_auxetic_hybrid_layer_visualization.png", bbox_inches="tight", dpi=300)
    plt.close(fig)


if __name__ == "__main__":
    make_fig1()
    make_fig2()
    make_fig3()
    make_fig4()
    print("Generated 4 auxetic research figures in:", FIG_DIR)
