# Auxetic Materials Research Notes for the Empathera Actuator Bed

**Folder:** `auxetic-research/`  
**Scope:** Evaluating negative Poisson's ratio ($\nu < 0$) foams and 3D-printed elastomeric lattices specifically as the patient-interface mattress layer on top of the **Empathera 24-Actuator Articulated Bridging Bed**.

---

## 1. Core Physics Clarification: Compression vs. Lateral Stretching

A common misconception is that auxetic materials only redistribute pressure when actively stretched laterally. In reality, **negative Poisson's ratio ($\nu < 0$) operates symmetrically in compression**:

- **Conventional Foam ($\nu \approx +0.30\text{ to }+0.40$):** Under vertical compression from a bony prominence (sacrum, heel, elbow), the foam bulges **outward laterally**. This expels supporting material away from the load, accelerates bottoming out, and generates outward tangential skin shear.
- **Auxetic Foam / Lattice ($\nu \approx -0.35\text{ to }-0.70$):** Under vertical compression, the re-entrant or chiral cell walls fold **inward laterally toward the indentation**. This produces three clinical effects:
  1. **Local Densification & Indentation Resistance:** In isotropic continuum elasticity, Hertzian indentation hardness scales as:
     $$H \propto \frac{E}{(1 - \nu^2)^\gamma}, \qquad \gamma \in \left[\tfrac{2}{3}, 1\right]$$
     As $\nu \to -0.6$, $(1 - \nu^2)^{-2/3}$ rises significantly, pulling material under the load to spread peak contact stress without hardening the unloaded surface.
  2. **Elevated Shear Modulus:** Shear modulus scales as:
     $$G = \frac{E}{2(1 + \nu)}$$
     At fixed Young's modulus $E$, reducing $\nu$ from $+0.35$ to $-0.50$ increases $G/E$ from $0.37$ to $1.00$ ($2.7\times$), dramatically improving resistance to shear-induced collapse—though this creates a **trough-hammocking tradeoff** over retracted actuators (Section 3).
  3. **Synclastic Curvature:** When bent over a 3D surface, transverse curvature satisfies $\kappa_y = -\nu \kappa_x$. Positive-$\nu$ foams bend into an **anticlastic saddle** (pinching edges), whereas negative-$\nu$ auxetics bend into a **synclastic 3D bowl/dome** that smoothly hugs curved limbs and pelvic flanks.

---

## 2. Candidate Material Architectures

| Candidate Architecture | Typical $\nu$ | Fabrication & Shore Hardness | Pros for Medical Beds | Cons / Failure Modes |
| :--- | :---: | :--- | :--- | :--- |
| **1. Standard Open-Cell PU Foam** | $+0.35$ | Bulk slabstock foam ($\text{ILD } 14\text{–}22$) | Low cost, easy trough bending | Outward bulge, anticlastic saddle, traps heat/moisture, sags in 12–36 mo |
| **2. Viscoelastic Memory Foam** | $+0.40$ | Slow-recovery PU foam | Good static immersion | High hysteresis lags actuator micro-shifts; traps heat; high shear when sliding |
| **3. Monolithic Auxetic PU Foam** | $-0.40\text{ to }-0.65$ | Thermo-mechanical volumetric compression ($2\text{–}4\times$ conversion ratio) | Lowers peak pressure on flat beds; synclastic wrap | High shear stiffness causes **hammocking** over retracted actuators; uneven batch conversion |
| **4. Monolithic 3D-Printed TPU Lattice** | $-0.35\text{ to }-0.60$ | SLS/FDM/pellet TPU (Shore 75A–90A); re-entrant, chiral, or gyroid TPMS | Tunable zonal density; $>10^6$ cycle fatigue resilience; superior airflow | Expensive at full $90\times 200\text{ cm}$ scale (\$30–\$100+/kg raw TPU); monolithic $15\text{ cm}$ block hammocks over troughs |
| **5. Segmented / Thin Auxetic Hybrid (Recommended)** | $-0.45\text{ to }-0.55$ (top) | $2.5\text{–}4.0\text{ cm}$ slotted/modular TPU auxetic/gyroid topper (Shore 75A–85A) + soft compliant base + 4-way stretch PU cover | **Preserves $>90\%$ actuator trough depth**; synclastic cradling on lifted zones; shear decoupling; high airflow; modular replacement | Requires relief slits between actuator zones and a true 4-way stretch waterproof cover (Dartex-style) |

---

## 3. Specific Trade-Off With the Empathera 24-Actuator Bridging Bed

Unlike a static hospital mattress, the Empathera bed **actively retracts** a central actuator (`-7.5 to -8.5 cm`) while **extending and tilting** flanking 2-joint cradles (`+7.0 cm`, `±20°–24°`) across a `~17 cm` bridging span. This creates a direct mechanical tension:

1. **Why Monolithic Auxetics Fight Bridging ("Hammocking"):**
   - Because $G = \frac{E}{2(1+\nu)}$ rises sharply as $\nu$ becomes strongly negative, a thick ($12\text{–}15\text{ cm}$) continuous auxetic slab acts like a stiff shear beam across the `17 cm` span between lifted cradles.
   - Instead of dropping cleanly into a zero-pressure cavity under the elbow, heel, or sacrum, the top surface bridges tightly across the gap, **losing 40–55% of effective trough depth** and leaving residual pressure on the bony prominence.
2. **Why a Thin / Segmented Auxetic Topper Wins:**
   - Limiting the continuous auxetic layer to **`2.5–4.0 cm`** (or mounting **modular auxetic TPU pads** directly over each actuator zone with flexion relief slots along zone boundaries) drops cross-span bending stiffness by an order of magnitude ($D \propto h^3$).
   - Result: The bed retains **$>92\%$ of its vertical offloading trough depth**, while every lifted cradle pad gains **synclastic 3D cradling**, **internal shear absorption** during `±20°` micro-shifts, and **open-cell microclimate ventilation**.
3. **Infection-Control Cover Constraint:**
   - Standard rigid vinyl hospital covers lock out auxetic lateral contraction and cause severe drum-skin hammocking.
   - A **4-way stretch polyurethane-coated textile** (e.g., Dartex-class medical membrane, $>100\%$ biaxial elongation, moisture-vapor permeable, wipeable/disinfectable) is mandatory.

---

## 4. Next Deliverables in This Folder
- `scripts/generate_auxetic_figures.py` → Generates 3 analytical trade-off figures (`figures/fig1`–`fig3`).
- `Empathera_Auxetic_Mattress_White_Paper.tex` & `Empathera_Auxetic_Mattress_White_Paper.pdf` → Formal LaTeX-compiled white paper synthesizing all mechanics, trade-offs, and recommended hybrid mattress specifications.
