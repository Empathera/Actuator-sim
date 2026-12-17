import { DEFAULT_PATIENT, RISK_ZONES, PRESET_SEQUENCES } from './patientBiometrics.js';
import { PMAT_PROFILES, samplePmatProfile, getPmatProfileById } from './pmatDataset.js';

const DEG_TO_RAD = Math.PI / 180;

export const MATTRESS_PROFILES = {
  standard_foam: {
    id: 'standard_foam',
    label: 'Standard PU Foam (ν=+0.35)',
    poissonRatio: 0.35,
    troughRetention: 1.0,
    cradlePressureFactor: 1.0,
    hammockPenaltyMmHg: 0.0,
    shearModifierMmHg: 3.5,
    shearReductionPct: 0
  },
  monolithic_auxetic: {
    id: 'monolithic_auxetic',
    label: 'Monolithic Auxetic Slab (15 cm, ν=-0.50)',
    poissonRatio: -0.50,
    troughRetention: 0.38,
    cradlePressureFactor: 0.76,
    hammockPenaltyMmHg: 16.5,
    shearModifierMmHg: -1.5,
    shearReductionPct: 55
  },
  auxetic_hybrid: {
    id: 'auxetic_hybrid',
    label: 'Segmented Auxetic Hybrid (3 cm TPU, ν=-0.50)',
    poissonRatio: -0.50,
    troughRetention: 0.94,
    cradlePressureFactor: 0.64,
    hammockPenaltyMmHg: 0.0,
    shearModifierMmHg: -2.8,
    shearReductionPct: 78
  }
};

const JOINT_PROFILES = {
  1: { maxTiltDeg: 14, alignmentEfficiency: 0.74, shearPenaltyMmHg: 7.0 },
  2: { maxTiltDeg: 24, alignmentEfficiency: 1.00, shearPenaltyMmHg: 0.0 },
  3: { maxTiltDeg: 28, alignmentEfficiency: 1.04, shearPenaltyMmHg: -1.5 }
};

/**
 * Anatomically prioritized symmetric actuator site catalog (36 sites).
 * All coordinates are inside bed actuator bounds: x in [-0.38, 0.38], z in [-0.88, 0.90],
 * with >= 0.115 m center-to-center spacing to prevent head collisions.
 */
const ANATOMICAL_SITE_PRIORITY = [
  // 1-4: Primary pelvic/sacral triad + thoracic bridge
  { x: 0.00, z: 0.04 },
  { x: -0.17, z: 0.04 },
  { x: 0.17, z: 0.04 },
  { x: 0.00, z: -0.44 },

  // 5-8: Bilateral calf bridges (heel offload), lumbar ramp, occiput drop
  { x: -0.12, z: 0.64 },
  { x: 0.12, z: 0.64 },
  { x: 0.00, z: -0.13 },
  { x: 0.00, z: -0.78 },

  // 9-12: Bilateral heel & scapula drops
  { x: -0.12, z: 0.80 },
  { x: 0.12, z: 0.80 },
  { x: -0.15, z: -0.44 },
  { x: 0.15, z: -0.44 },

  // 13-16: Proximal thigh ramps (sacrum) + bilateral elbow drops
  { x: -0.12, z: 0.22 },
  { x: 0.12, z: 0.22 },
  { x: -0.32, z: -0.12 },
  { x: 0.32, z: -0.12 },

  // 17-20: Heel lateral cradles + occipital mastoid cradles
  { x: -0.22, z: 0.74 },
  { x: 0.22, z: 0.74 },
  { x: -0.14, z: -0.74 },
  { x: 0.14, z: -0.74 },

  // 21-24: Proximal elbow / inferolateral scapula bridges + lateral scapula cradles
  { x: -0.28, z: -0.28 },
  { x: 0.28, z: -0.28 },
  { x: -0.29, z: -0.43 },
  { x: 0.29, z: -0.43 },

  // 25-28: Cervical ramp, mid-thoracic bridge, medial elbow flank bolsters
  { x: 0.00, z: -0.63 },
  { x: 0.00, z: -0.29 },
  { x: -0.20, z: -0.11 },
  { x: 0.20, z: -0.11 },

  // 29-32: Distal forearm ramps + superior scapula cradles
  { x: -0.30, z: 0.03 },
  { x: 0.30, z: 0.03 },
  { x: -0.15, z: -0.59 },
  { x: 0.15, z: -0.59 },

  // 33-36: Inferior scapula ramps + mid-thigh popliteal supports
  { x: -0.14, z: -0.28 },
  { x: 0.14, z: -0.28 },
  { x: -0.16, z: 0.43 },
  { x: 0.16, z: 0.43 }
];

const ZONE_BY_ID = new Map(RISK_ZONES.map((z) => [z.id, z]));

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Computes smooth supine human body footprint weight factor in [0, 1] at bed coords (x, z).
 * Used for realistic mattress indentation, actuator axial loading, and 3D pressure heatmap.
 */
function evaluateBodyFootprint(x, z) {
  // Elliptical Gaussian regions approximating a 170 cm supine adult
  let density = 0;

  // Head
  const dHead = ((x * x) / 0.011) + (((z + 0.78) * (z + 0.78)) / 0.014);
  if (dHead < 4.5) density = Math.max(density, Math.exp(-dHead));

  // Upper/mid torso & shoulders
  const dTorso = ((x * x) / 0.048) + (((z + 0.32) * (z + 0.32)) / 0.095);
  if (dTorso < 4.5) density = Math.max(density, Math.exp(-dTorso));

  // Pelvis / hips
  const dPelvis = ((x * x) / 0.042) + (((z - 0.04) * (z - 0.04)) / 0.040);
  if (dPelvis < 4.5) density = Math.max(density, Math.exp(-dPelvis));

  // Left & right arms (extending laterally toward elbows at +/-0.32, z = -0.12)
  const absX = Math.abs(x);
  const armCenterX = 0.27 + 0.05 * clamp((z + 0.42) / 0.30, 0, 1);
  const dArm = (((absX - armCenterX) * (absX - armCenterX)) / 0.0042) + (((z + 0.16) * (z + 0.16)) / 0.075);
  if (dArm < 4.5) density = Math.max(density, 0.72 * Math.exp(-dArm));

  // Left & right thighs & lower legs
  const legCenterX = 0.115;
  const dThigh = (((absX - legCenterX) * (absX - legCenterX)) / 0.0065) + (((z - 0.34) * (z - 0.34)) / 0.075);
  if (dThigh < 4.5) density = Math.max(density, 0.88 * Math.exp(-dThigh));

  const dCalf = (((absX - 0.12) * (absX - 0.12)) / 0.0040) + (((z - 0.68) * (z - 0.68)) / 0.036);
  if (dCalf < 4.5) density = Math.max(density, 0.78 * Math.exp(-dCalf));

  return clamp(density, 0, 1);
}

export class ActuatorSimulationEngine {
  constructor({
    actuatorCount = 24,
    jointsPerActuator = 2,
    patientWeightKg = 72,
    sequence = PRESET_SEQUENCES[1].stages,
    mattressType = 'auxetic_hybrid',
    dataSource = 'pmat_cohort_supine'
  } = {}) {
    this.simTimeHrs = 0;
    this.activeStageIndex = 0;
    this.actuatorCount = 24;
    this.jointsPerActuator = 2;
    this.patientWeightKg = DEFAULT_PATIENT.weightKg;
    this.mattressType = MATTRESS_PROFILES[mattressType] ? mattressType : 'auxetic_hybrid';
    this.dataSource = 'synthetic';
    this.activePmatProfile = null;
    this.cradlePeakMmHg = 0;
    this.troughRetentionPct = Math.round(MATTRESS_PROFILES[this.mattressType].troughRetention * 100);
    this.shearReductionPct = MATTRESS_PROFILES[this.mattressType].shearReductionPct;
    this.sequence = [];
    this.totalDurationHrs = 1;
    this.actuators = [];
    this.zones = RISK_ZONES.map((z) => ({
      id: z.id,
      name: z.name,
      shortName: z.shortName,
      x: z.x,
      z: z.z,
      isActiveRisk: false,
      pressureMmHg: z.basePressureMmHg,
      baselineMmHg: z.basePressureMmHg,
      dtiRisk: 0,
      perfusionPct: 100,
      localSupportCount: 0,
      isAdequatelyOffloaded: false
    }));
    this.minRecommendedActuators = 0;
    this.feasibility = 'optimal';
    this.overallProtectionScore = 100;

    this._initSequence(sequence);
    this.setJointsPerActuator(jointsPerActuator);
    this.setPatientWeight(patientWeightKg);
    this.setMattressType(mattressType);
    this.setDataSource(dataSource);
    this.setActuatorCount(actuatorCount);
    this.reset();
  }

  _initSequence(sequenceInput) {
    const raw = Array.isArray(sequenceInput)
      ? sequenceInput
      : (Array.isArray(sequenceInput?.stages) ? sequenceInput.stages : PRESET_SEQUENCES[1].stages);

    this.sequence = raw.length > 0
      ? raw.map((stage, idx) => ({
          label: stage.label || `Stage ${idx + 1}`,
          zones: Array.isArray(stage.zones) ? stage.zones.filter((id) => ZONE_BY_ID.has(id)) : [],
          durationHrs: Math.max(0.25, Number(stage.durationHrs) || 2.0)
        }))
      : PRESET_SEQUENCES[1].stages.map((s) => ({ ...s, zones: [...s.zones] }));

    this.totalDurationHrs = this.sequence.reduce((sum, s) => sum + s.durationHrs, 0);
  }

  setActuatorCount(count) {
    const clamped = clamp(Math.round(Number(count) || 24), 4, 36);
    const prevByCoord = new Map(
      this.actuators.map((a) => [`${a.x.toFixed(2)},${a.z.toFixed(2)}`, a])
    );

    this.actuatorCount = clamped;
    this.actuators = ANATOMICAL_SITE_PRIORITY.slice(0, clamped).map((pos, idx) => {
      const key = `${pos.x.toFixed(2)},${pos.z.toFixed(2)}`;
      const prev = prevByCoord.get(key);
      return {
        id: idx + 1,
        x: pos.x,
        z: pos.z,
        extension: prev ? prev.extension : 0,
        targetExtension: 0,
        velocity: 0,
        isAdjusting: false,
        tiltXDeg: prev ? prev.tiltXDeg : 0,
        tiltZDeg: prev ? prev.tiltZDeg : 0,
        targetTiltXDeg: 0,
        targetTiltZDeg: 0,
        role: 'neutral',
        loadN: 0,
        auxeticContraction: prev ? (prev.auxeticContraction || 0) : 0,
        zoneId: null
      };
    });

    this._updateStageTargets();
    this._recomputeBiomechanics(0);
  }

  setJointsPerActuator(joints) {
    this.jointsPerActuator = clamp(Math.round(Number(joints) || 2), 1, 3);
    this._updateStageTargets();
    this._recomputeBiomechanics(0);
  }

  setPatientWeight(kg) {
    this.patientWeightKg = clamp(Number(kg) || DEFAULT_PATIENT.weightKg, 45, 130);
    this._recomputeBiomechanics(0);
  }

  setMattressType(type) {
    const resolved = MATTRESS_PROFILES[type] ? type : 'auxetic_hybrid';
    this.mattressType = resolved;
    const profile = MATTRESS_PROFILES[resolved];
    this.troughRetentionPct = Math.round(profile.troughRetention * 100);
    this.shearReductionPct = profile.shearReductionPct;
    this._updateStageTargets();
    this._recomputeBiomechanics(0);
  }

  setDataSource(sourceId) {
    if (!sourceId || sourceId === 'synthetic') {
      this.dataSource = 'synthetic';
      this.activePmatProfile = null;
    } else {
      const profile = getPmatProfileById(sourceId) ||
        (Array.isArray(PMAT_PROFILES) ? PMAT_PROFILES.find((p) => p.id === sourceId) || null : null);
      if (profile) {
        this.dataSource = profile.id;
        this.activePmatProfile = profile;
        if (Number.isFinite(profile.weightKg)) {
          this.patientWeightKg = clamp(profile.weightKg, 45, 130);
        }
      } else {
        this.dataSource = 'synthetic';
        this.activePmatProfile = null;
      }
    }
    this._recomputeBiomechanics(0);
  }

  setSequence(stages) {
    this._initSequence(stages);
    this.simTimeHrs = clamp(this.simTimeHrs, 0, this.totalDurationHrs);
    this._syncStageIndex();
    this._updateStageTargets();
    this._recomputeBiomechanics(0);
  }

  reset() {
    this.simTimeHrs = 0;
    this.activeStageIndex = 0;
    for (const z of this.zones) {
      z.dtiRisk = 0;
    }
    for (const act of this.actuators) {
      act.extension = 0;
      act.velocity = 0;
      act.isAdjusting = false;
      act.tiltXDeg = 0;
      act.tiltZDeg = 0;
      act.auxeticContraction = 0;
    }
    this._updateStageTargets();
    this._recomputeBiomechanics(0);
  }

  setTime(hrs) {
    const targetHrs = clamp(Number(hrs) || 0, 0, this.totalDurationHrs);
    this.simTimeHrs = 0;
    this.activeStageIndex = 0;
    for (const z of this.zones) {
      z.dtiRisk = 0;
    }
    for (const act of this.actuators) {
      act.extension = 0;
      act.velocity = 0;
      act.isAdjusting = false;
      act.tiltXDeg = 0;
      act.tiltZDeg = 0;
      act.auxeticContraction = 0;
    }

    if (targetHrs <= 0) {
      this._updateStageTargets();
      this._recomputeBiomechanics(0);
      return;
    }

    // Integrate in deterministic 0.1-hr slices so DTI risk matches forward playback
    const slice = 0.1;
    let remaining = targetHrs;
    while (remaining > 1e-6) {
      const dt = Math.min(slice, remaining);
      this.simTimeHrs += dt;
      this._syncStageIndex();
      this._updateStageTargets();
      this._snapActuatorsToTargets();
      this._recomputeBiomechanics(dt);
      remaining -= dt;
    }
  }

  step(dtSimHours) {
    const dt = Math.max(0, Number(dtSimHours) || 0);
    if (dt > 0) {
      const nextTime = this.simTimeHrs + dt;
      if (nextTime >= this.totalDurationHrs) {
        // Wrap cleanly into the next clinical cycle
        this.simTimeHrs = nextTime % this.totalDurationHrs;
        for (const z of this.zones) {
          z.dtiRisk = 0;
        }
      } else {
        this.simTimeHrs = nextTime;
      }
    }

    this._syncStageIndex();
    this._updateStageTargets();

    // Smooth actuator articulation toward targets (time constant ~0.22 sim hours for visible motion)
    const alpha = dt > 0 ? clamp(1 - Math.exp(-dt / 0.22), 0, 1) : 0;
    if (alpha > 0) {
      for (const act of this.actuators) {
        const prevExt = act.extension;
        act.extension = lerp(act.extension, act.targetExtension, alpha);
        act.tiltXDeg = lerp(act.tiltXDeg, act.targetTiltXDeg, alpha);
        act.tiltZDeg = lerp(act.tiltZDeg, act.targetTiltZDeg, alpha);
        act.velocity = (act.extension - prevExt) / Math.max(dt, 1e-4);
        act.isAdjusting =
          Math.abs(act.targetExtension - act.extension) > 0.003 ||
          Math.abs(act.targetTiltZDeg - act.tiltZDeg) > 1.0 ||
          Math.abs(act.targetTiltXDeg - act.tiltXDeg) > 1.0;
      }
    } else {
      for (const act of this.actuators) {
        act.velocity = 0;
        act.isAdjusting = false;
      }
    }

    this._recomputeBiomechanics(dt);
  }

  _snapActuatorsToTargets() {
    for (const act of this.actuators) {
      act.extension = act.targetExtension;
      act.tiltXDeg = act.targetTiltXDeg;
      act.tiltZDeg = act.targetTiltZDeg;
    }
  }

  _syncStageIndex() {
    let elapsed = 0;
    for (let i = 0; i < this.sequence.length; i++) {
      elapsed += this.sequence[i].durationHrs;
      if (this.simTimeHrs < elapsed || i === this.sequence.length - 1) {
        this.activeStageIndex = i;
        return;
      }
    }
    this.activeStageIndex = 0;
  }

  _updateStageTargets() {
    const stage = this.sequence[this.activeStageIndex] || { zones: [] };
    const activeSet = new Set(stage.zones);
    const activeZones = RISK_ZONES.filter((z) => activeSet.has(z.id));
    const jointProfile = JOINT_PROFILES[this.jointsPerActuator];

    const phase = this.simTimeHrs * Math.PI * 2 * 1.15;

    for (const act of this.actuators) {
      act.role = 'neutral';
      act.zoneId = null;
      const wave = Math.sin(phase - act.z * 3.2);
      const maxTilt = jointProfile.maxTiltDeg;
      act.targetExtension = clamp(wave * 0.014, -0.02, 0.02);
      act.targetTiltXDeg = clamp(Math.cos(phase - act.z * 3.2) * 4.5, -maxTilt, maxTilt);
      act.targetTiltZDeg = clamp((act.x >= 0 ? 1 : -1) * wave * 4.0, -maxTilt, maxTilt);
    }

    const assignedActuators = new Set();
    const zoneAssignedCount = new Map(activeZones.map((z) => [z.id, 0]));

    // Pass 1: Assign primary 'drop' actuator directly under each active bony prominence
    for (const zone of activeZones) {
      let bestAct = null;
      let bestDist = Infinity;
      const dropRadius = Math.max(zone.radius * 1.25, 0.11);

      for (const act of this.actuators) {
        if (assignedActuators.has(act.id)) continue;
        const dist = Math.hypot(act.x - zone.x, act.z - zone.z);
        if (dist <= dropRadius && dist < bestDist) {
          bestDist = dist;
          bestAct = act;
        }
      }

      if (bestAct) {
        assignedActuators.add(bestAct.id);
        zoneAssignedCount.set(zone.id, 1);
        bestAct.role = 'drop';
        bestAct.zoneId = zone.id;
        // Deeper retraction for heavier pelvic/calcaneal prominences + gentle trough breathing
        const depthScale = clamp((zone.basePressureMmHg - 45) / 55, 0.25, 1.0);
        const dropBreath = Math.sin(phase + bestAct.id * 0.9) * 0.008;
        bestAct.targetExtension = clamp(-(0.072 + 0.016 * depthScale) + dropBreath, -0.085, -0.055);
        bestAct.targetTiltXDeg = 0;
        bestAct.targetTiltZDeg = 0;
      }
    }

    // Pass 2: Urgency-balanced greedy assignment of 'lift_cradle' and 'lift_ramp' actuators
    const candidates = [];
    for (const act of this.actuators) {
      if (assignedActuators.has(act.id)) continue;

      for (const zone of activeZones) {
        const dx = act.x - zone.x;
        const dz = act.z - zone.z;
        const dist = Math.hypot(dx, dz);
        const minR = zone.radius * 0.72;
        const maxR = zone.radius + 0.18;

        if (dist < minR || dist > maxR) continue;

        // Check fit against anatomical liftOffsets for role and tilt angles
        let bestOffset = null;
        let bestOffsetDist = Infinity;
        for (const off of zone.liftOffsets) {
          const dOff = Math.hypot(dx - off.dx, dz - off.dz);
          if (dOff < bestOffsetDist) {
            bestOffsetDist = dOff;
            bestOffset = off;
          }
        }

        const idealRingDist = zone.radius + 0.08;
        const ringPenalty = Math.abs(dist - idealRingDist);
        const offsetBonus = bestOffsetDist < 0.08 ? 0.12 : 0;
        const baseScore = 1.0 - ringPenalty * 2.2 - bestOffsetDist * 0.8 + offsetBonus;

        candidates.push({
          act,
          zone,
          dx,
          dz,
          dist,
          bestOffset,
          bestOffsetDist,
          baseScore
        });
      }
    }

    // Dynamically pick the highest-priority (actuator, zone) pairing, prioritizing under-supported zones
    while (candidates.length > 0) {
      let bestIdx = -1;
      let bestEffectiveScore = -Infinity;

      for (let i = 0; i < candidates.length; i++) {
        const cand = candidates[i];
        if (assignedActuators.has(cand.act.id)) continue;
        const currentCount = zoneAssignedCount.get(cand.zone.id) || 0;
        const deficit = cand.zone.recommendedLocalActuators - currentCount;
        // Skip once a zone already has +1 spare actuator beyond recommended
        if (deficit <= -1) continue;

        const urgencyBonus = deficit > 0
          ? 0.45 * (deficit / cand.zone.recommendedLocalActuators)
          : -0.35;
        const effectiveScore = cand.baseScore + urgencyBonus;
        if (effectiveScore > bestEffectiveScore) {
          bestEffectiveScore = effectiveScore;
          bestIdx = i;
        }
      }

      if (bestIdx === -1) break;
      const cand = candidates[bestIdx];
      const currentCount = zoneAssignedCount.get(cand.zone.id) || 0;

      assignedActuators.add(cand.act.id);
      zoneAssignedCount.set(cand.zone.id, currentCount + 1);

      const { act, zone, dx, dz, dist, bestOffset, bestOffsetDist } = cand;
      const useOffset = bestOffset && bestOffsetDist <= 0.11;
      const role = useOffset
        ? bestOffset.role
        : (Math.abs(dz) > Math.abs(dx) * 1.15 ? 'lift_ramp' : 'lift_cradle');

      let tiltXDeg = 0;
      let tiltZDeg = 0;
      if (useOffset) {
        tiltXDeg = bestOffset.tiltXDeg;
        tiltZDeg = bestOffset.tiltZDeg;
      } else {
        // Point support normal gently toward the cradled segment
        const nx = -dx / (dist || 1);
        const nz = -dz / (dist || 1);
        tiltXDeg = nz * zone.targetLiftAngleDeg;
        tiltZDeg = -nx * zone.targetLiftAngleDeg;
      }

      // Joint articulation limits how sharply the pad can self-align + alternating load-sharing micro-shift
      const maxTilt = jointProfile.maxTiltDeg;
      const liftScale = 0.72 + 0.28 * Math.min(1, jointProfile.alignmentEfficiency);
      const baseLift = (0.064 + 0.016 * (zone.targetLiftAngleDeg / 22)) * liftScale;
      const sidePhase = (act.x >= 0 ? 0 : Math.PI) + (act.id % 2 === 0 ? 0 : Math.PI * 0.5);
      const microShift = Math.sin(phase + sidePhase);
      const targetLift = baseLift + microShift * 0.018;

      act.role = role;
      act.zoneId = zone.id;
      act.targetExtension = clamp(targetLift, -0.085, 0.092);
      act.targetTiltXDeg = clamp(tiltXDeg + Math.cos(phase + sidePhase) * 5.0, -maxTilt, maxTilt);
      act.targetTiltZDeg = clamp(tiltZDeg + microShift * 6.5, -maxTilt, maxTilt);
    }
  }

  _recomputeBiomechanics(dtSimHours) {
    const stage = this.sequence[this.activeStageIndex] || { zones: [] };
    const activeSet = new Set(stage.zones);
    const jointProfile = JOINT_PROFILES[this.jointsPerActuator];
    const mattressProfile = MATTRESS_PROFILES[this.mattressType] || MATTRESS_PROFILES.auxetic_hybrid;
    const pmatProfile = this.activePmatProfile;
    const weightScale = Math.pow(this.patientWeightKg / DEFAULT_PATIENT.weightKg, 0.72);
    const totalPatientForceN = this.patientWeightKg * 9.81;

    this.troughRetentionPct = Math.round(mattressProfile.troughRetention * 100);
    this.shearReductionPct = mattressProfile.shearReductionPct;

    let minRecommended = 0;
    let activeZoneAdequateCount = 0;
    let activeZoneCount = 0;

    // Step 1: Compute per-zone offloading, pressure, perfusion, and DTI risk
    for (let i = 0; i < RISK_ZONES.length; i++) {
      const def = RISK_ZONES[i];
      const zState = this.zones[i];
      const isActive = activeSet.has(def.id);
      zState.isActiveRisk = isActive;

      if (pmatProfile && pmatProfile.zoneBaselineMmHg && Number.isFinite(pmatProfile.zoneBaselineMmHg[def.id])) {
        const profileWeight = Number.isFinite(pmatProfile.weightKg) && pmatProfile.weightKg > 0
          ? pmatProfile.weightKg
          : DEFAULT_PATIENT.weightKg;
        const manualWeightScale = Math.pow(this.patientWeightKg / profileWeight, 0.55);
        zState.baselineMmHg = Number((pmatProfile.zoneBaselineMmHg[def.id] * manualWeightScale).toFixed(1));
      } else {
        zState.baselineMmHg = Number((def.basePressureMmHg * weightScale).toFixed(1));
      }

      if (isActive) {
        minRecommended += def.recommendedLocalActuators;
        activeZoneCount += 1;
      }

      // Count supporting actuators directly assigned to this zone + shared midline spinal/pelvic bridges
      let hasDrop = false;
      let dropDepthRatio = 0;
      let cradleCount = 0;
      let cradleLiftSum = 0;
      let sharedCradleCredit = 0;

      for (const act of this.actuators) {
        const isAssigned = act.zoneId === def.id;
        const dist = Math.hypot(act.x - def.x, act.z - def.z);

        if (isAssigned && act.role === 'drop') {
          hasDrop = true;
          dropDepthRatio = Math.max(dropDepthRatio, clamp(-act.extension / 0.075, 0, 1.1));
        } else if (isAssigned && (act.role === 'lift_cradle' || act.role === 'lift_ramp')) {
          cradleCount += 1;
          cradleLiftSum += clamp(act.extension / 0.068, 0, 1.1);
        } else if (
          isActive &&
          !isAssigned &&
          Math.abs(act.x) <= 0.04 &&
          dist <= def.radius + 0.12 &&
          (act.role === 'lift_cradle' || act.role === 'lift_ramp')
        ) {
          // Midline paraspinal/cervical bridge provides genuine bilateral load-sharing support
          sharedCradleCredit += 1;
          cradleLiftSum += 0.85 * clamp(act.extension / 0.068, 0, 1.1);
        }
      }

      const effectiveCradles = cradleCount + sharedCradleCredit;
      const localSupportCount = (hasDrop ? 1 : 0) + effectiveCradles;
      zState.localSupportCount = localSupportCount;

      let pressureMmHg = zState.baselineMmHg;

      if (isActive) {
        const neededCradles = Math.max(1, def.recommendedLocalActuators - 1);
        const avgCradleLift = effectiveCradles > 0 ? cradleLiftSum / effectiveCradles : 0;
        const cradleCoverage = clamp(effectiveCradles / neededCradles, 0, 1.05);
        // Scale effective trough depth by mattress topper trough retention (monolithic auxetic hammocks)
        const effectiveDropDepth = dropDepthRatio * mattressProfile.troughRetention;

        let offloadFraction = 0;
        if (hasDrop && effectiveCradles > 0) {
          const suspensionQuality = clamp(0.42 * effectiveDropDepth + 0.58 * avgCradleLift, 0, 1.05);
          const supportRatio = clamp(localSupportCount / def.recommendedLocalActuators, 0, 1.08);
          offloadFraction = clamp(
            0.84 * suspensionQuality * Math.pow(supportRatio, 0.8) * jointProfile.alignmentEfficiency,
            0,
            0.89
          );
        } else if (hasDrop) {
          // Drop without surrounding cradles allows adjacent tissue to hammock inward
          offloadFraction = 0.26 * effectiveDropDepth * jointProfile.alignmentEfficiency;
        } else if (effectiveCradles > 0) {
          // Elevation without localized cavity drop gives only partial relief
          offloadFraction = 0.40 * avgCradleLift * cradleCoverage * jointProfile.alignmentEfficiency;
        }

        // Rigid 1-joint actuators retain shear penalty; mattress topper modifies interface shear & hammocking
        const hasLocalIntervention = effectiveCradles > 0 || hasDrop;
        const effectiveShear = hasLocalIntervention
          ? jointProfile.shearPenaltyMmHg + mattressProfile.shearModifierMmHg
          : 0;
        const hammockPenalty = hasDrop
          ? mattressProfile.hammockPenaltyMmHg * clamp(dropDepthRatio, 0, 1)
          : 0;
        pressureMmHg = clamp(
          zState.baselineMmHg * (1 - offloadFraction) + effectiveShear + hammockPenalty,
          6,
          zState.baselineMmHg * 1.15
        );
      }

      zState.pressureMmHg = Number(pressureMmHg.toFixed(1));

      // Perfusion via Hill microvascular occlusion curve centered near 38 mmHg
      const perfusion = 100 / (1 + Math.pow(pressureMmHg / 38, 3.2));
      zState.perfusionPct = Number(clamp(perfusion, 2, 100).toFixed(1));

      // Nonlinear Reswick-Rogers / Gefen DTI accumulation above 32 mmHg closing pressure
      if (dtSimHours > 0) {
        if (isActive) {
          if (pressureMmHg > DEFAULT_PATIENT.capillaryClosingMmHg) {
            const excess = (pressureMmHg - DEFAULT_PATIENT.capillaryClosingMmHg) / 28;
            const sigmoid = 1 / (1 + Math.exp(-(pressureMmHg - 48) / 10));
            const ratePerHr = (10 + 55 * sigmoid) * Math.pow(excess, 1.35);
            zState.dtiRisk = clamp(zState.dtiRisk + ratePerHr * dtSimHours, 0, 100);
          } else if (pressureMmHg < 20) {
            const recoveryPerHr = 8 * ((20 - pressureMmHg) / 20);
            zState.dtiRisk = clamp(zState.dtiRisk - recoveryPerHr * dtSimHours, 0, 100);
          } else {
            zState.dtiRisk = clamp(zState.dtiRisk - 1.0 * dtSimHours, 0, 100);
          }
        } else {
          // Non-focal resting stage permits gradual tissue recovery
          zState.dtiRisk = clamp(zState.dtiRisk - 6.0 * dtSimHours, 0, 100);
        }
      }
      zState.dtiRisk = Number(zState.dtiRisk.toFixed(1));

      const adequate = isActive
        ? (pressureMmHg <= DEFAULT_PATIENT.capillaryClosingMmHg && localSupportCount >= def.recommendedLocalActuators)
        : false;
      zState.isAdequatelyOffloaded = adequate;
      if (isActive && adequate) {
        activeZoneAdequateCount += 1;
      }
    }

    // Step 2: Distribute patient body weight across actuators as axial load (loadN)
    const rawWeights = new Array(this.actuators.length);
    let weightSum = 0;
    for (let i = 0; i < this.actuators.length; i++) {
      const act = this.actuators[i];
      const footprint = Math.max(0.08, evaluateBodyFootprint(act.x, act.z));
      let roleFactor = 1.0 + act.extension * 8.5;
      if (act.role === 'drop') {
        roleFactor = clamp(0.15 + (0.08 + act.extension) * 5.0, 0.02, 0.9);
      } else if (act.role === 'lift_cradle' || act.role === 'lift_ramp') {
        roleFactor = 1.25 + clamp(act.extension / 0.08, 0, 1.1) * 1.45;
      }
      const w = footprint * Math.max(0.02, roleFactor);
      rawWeights[i] = w;
      weightSum += w;
    }

    let activeCradleCount = 0;
    let totalActiveCradleLift = 0;
    const isAuxetic = mattressProfile.poissonRatio < 0;
    const avgLoadPerActuator = totalPatientForceN / Math.max(1, this.actuators.length);

    for (let i = 0; i < this.actuators.length; i++) {
      const act = this.actuators[i];
      const load = weightSum > 0 ? (rawWeights[i] / weightSum) * totalPatientForceN : 0;
      act.loadN = Number(load.toFixed(1));

      const isCradle = act.role === 'lift_cradle' || act.role === 'lift_ramp';
      if (isCradle) {
        activeCradleCount += 1;
        totalActiveCradleLift += clamp(act.extension / 0.068, 0, 1.15);
      }

      if (!isAuxetic) {
        act.auxeticContraction = 0;
      } else {
        const loadFactor = clamp(act.loadN / Math.max(25, avgLoadPerActuator * 1.6), 0, 1);
        const liftBonus = isCradle
          ? clamp(act.extension / 0.075, 0, 1) * 0.35
          : (act.role === 'drop' ? -0.25 : 0);
        const poissonGain = clamp(Math.abs(mattressProfile.poissonRatio) / 0.50, 0.5, 1.2);
        act.auxeticContraction = Number(clamp((loadFactor * 0.75 + liftBonus) * poissonGain, 0, 1).toFixed(3));
      }
    }

    // Lifted soft-tissue peak pressure on elevated cradles (auxetic densification reduces cradle peaks)
    const jointCradleFactor = this.jointsPerActuator === 1 ? 1.12 : 1.0;
    if (activeCradleCount > 0) {
      const cradlesPerActiveZone = activeZoneCount > 0 ? activeCradleCount / activeZoneCount : activeCradleCount;
      const distributionFactor = clamp(Math.pow(3.0 / Math.max(1, cradlesPerActiveZone), 0.25), 0.85, 1.32);
      const avgLiftFactor = clamp(0.65 + 0.35 * (totalActiveCradleLift / activeCradleCount), 0.65, 1.08);
      const rawCradlePeak =
        29.2 * weightScale * distributionFactor * avgLiftFactor * jointCradleFactor * mattressProfile.cradlePressureFactor;
      this.cradlePeakMmHg = Number(clamp(rawCradlePeak, 8, 85).toFixed(1));
    } else {
      this.cradlePeakMmHg = Number(clamp(16.0 * weightScale * mattressProfile.cradlePressureFactor, 6, 60).toFixed(1));
    }

    // Step 3: Stage feasibility & overall clinical protection score
    this.minRecommendedActuators = minRecommended;

    if (activeZoneCount === 0) {
      this.feasibility = 'optimal';
    } else if (
      this.actuatorCount >= minRecommended &&
      this.jointsPerActuator >= 2 &&
      activeZoneAdequateCount === activeZoneCount
    ) {
      this.feasibility = 'optimal';
    } else if (
      this.actuatorCount >= Math.ceil(minRecommended * 0.65) &&
      activeZoneAdequateCount >= Math.max(1, Math.floor(activeZoneCount * 0.4))
    ) {
      this.feasibility = 'marginal';
    } else if (this.jointsPerActuator === 1 && this.actuatorCount >= minRecommended) {
      this.feasibility = 'marginal';
    } else {
      this.feasibility = 'insufficient';
    }

    const evalZones = activeZoneCount > 0
      ? this.zones.filter((z) => z.isActiveRisk)
      : this.zones;

    let scoreSum = 0;
    for (const z of evalZones) {
      const pressureSub = clamp((48 - z.pressureMmHg) / 34, 0, 1);
      const perfusionSub = z.perfusionPct / 100;
      const dtiSub = (100 - z.dtiRisk) / 100;
      scoreSum += 100 * (0.50 * pressureSub + 0.30 * perfusionSub + 0.20 * dtiSub);
    }
    let overall = evalZones.length > 0 ? scoreSum / evalZones.length : 100;
    if (this.feasibility === 'marginal') overall -= 6;
    if (this.feasibility === 'insufficient') overall -= 14;
    this.overallProtectionScore = Number(clamp(overall, 0, 100).toFixed(1));
  }

  /**
   * Samples smooth mattress top-surface vertical displacement (dy, meters) and interface pressure (mmHg)
   * at any bed coordinate (x, z) using Gaussian RBF blending over actuators and body pressure peaks.
   */
  sampleMattressDisplacement(x, z) {
    const mattressProfile = MATTRESS_PROFILES[this.mattressType] || MATTRESS_PROFILES.auxetic_hybrid;
    const pmatProfile = this.activePmatProfile;

    let weightedDisp = 0;
    let sumWeight = 0;
    let cradleLoadPressure = 0;
    let cradleWeight = 0;

    const twoSigmaSq = 0.00925; // sigma = 0.068 m localized actuator foam dispersion radius

    for (let i = 0; i < this.actuators.length; i++) {
      const act = this.actuators[i];
      const dx = x - act.x;
      const dz = z - act.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 0.08) continue;

      const w = Math.exp(-d2 / twoSigmaSq);
      // Include local pad tilt slope (clamped for smooth mattress continuity)
      const tiltSlope =
        dz * Math.sin(act.tiltXDeg * DEG_TO_RAD) -
        dx * Math.sin(act.tiltZDeg * DEG_TO_RAD);
      const rawLocalDisp = act.extension + clamp(tiltSlope * 0.45, -0.022, 0.022);
      // Scale negative (drop) displacements by mattress trough retention to show hammocking vs deep trough
      const localDisp = rawLocalDisp < 0
        ? rawLocalDisp * mattressProfile.troughRetention
        : rawLocalDisp;

      weightedDisp += w * localDisp;
      sumWeight += w;

      if (act.role === 'lift_cradle' || act.role === 'lift_ramp') {
        // Gentle load-transfer cushion ring around elevated cradles, softened by auxetic densification
        cradleLoadPressure += w * clamp(act.loadN / 4.5, 0, 16) * mattressProfile.cradlePressureFactor;
        cradleWeight += w;
      }
    }

    const actuatorDisp = sumWeight > 0 ? weightedDisp / Math.max(1.0, sumWeight) : 0;
    const footprint = evaluateBodyFootprint(x, z);
    const weightRatio = this.patientWeightKg / DEFAULT_PATIENT.weightKg;
    // Soft foam compression under body weight where not actively lifted
    const bodySink = -0.011 * footprint * clamp(weightRatio, 0.7, 1.4) * (1 - clamp(actuatorDisp / 0.07, 0, 0.8));
    const dy = clamp(actuatorDisp + bodySink, -0.085, 0.090);

    // Base soft-tissue contact pressure inside patient silhouette (real PhysioNet PmatData or synthetic)
    const weightScale = Math.pow(weightRatio, 0.72);
    let pressureMmHg;
    if (pmatProfile) {
      const rawPmat = samplePmatProfile(pmatProfile, x, z);
      const profileWeight = Number.isFinite(pmatProfile.weightKg) && pmatProfile.weightKg > 0
        ? pmatProfile.weightKg
        : DEFAULT_PATIENT.weightKg;
      const manualWeightScale = Math.pow(this.patientWeightKg / profileWeight, 0.55);
      const cradleAtten = lerp(1.0, mattressProfile.cradlePressureFactor, clamp(cradleWeight, 0, 1));
      pressureMmHg =
        rawPmat * manualWeightScale * cradleAtten +
        cradleLoadPressure * (rawPmat > 2 ? 0.55 : footprint * 0.4);
    } else {
      pressureMmHg = footprint * 16.0 * weightScale + cradleLoadPressure * footprint;
    }

    // Add bony prominence pressure contributions (either offloaded <20 mmHg or peak hotspot)
    for (let i = 0; i < RISK_ZONES.length; i++) {
      const def = RISK_ZONES[i];
      const zState = this.zones[i];
      // When displaying real PhysioNet topography, preserve measured baseline on non-active zones
      if (pmatProfile && !zState.isActiveRisk) continue;

      const dx = x - def.x;
      const dz = z - def.z;
      const d2 = dx * dx + dz * dz;
      const peakTwoSigmaSq = 2 * Math.pow(def.radius * 0.88, 2);
      if (d2 > peakTwoSigmaSq * 5) continue;

      const g = Math.exp(-d2 / peakTwoSigmaSq);
      const targetPeak = zState.pressureMmHg;
      // Blend local field toward zone pressure smoothly at the prominence center
      pressureMmHg = pressureMmHg * (1 - g) + targetPeak * g;
    }

    return {
      dy,
      pressureMmHg: clamp(pressureMmHg, 0, 150)
    };
  }

  getState() {
    const stage = this.sequence[this.activeStageIndex] || { label: 'Idle', zones: [], durationHrs: 0 };
    const mattressProfile = MATTRESS_PROFILES[this.mattressType] || MATTRESS_PROFILES.auxetic_hybrid;
    const pmat = this.activePmatProfile;

    return {
      simTimeHrs: this.simTimeHrs,
      totalDurationHrs: this.totalDurationHrs,
      activeStageIndex: this.activeStageIndex,
      activeStage: {
        label: stage.label,
        zones: [...stage.zones],
        durationHrs: stage.durationHrs
      },
      actuatorCount: this.actuatorCount,
      jointsPerActuator: this.jointsPerActuator,
      patientWeightKg: this.patientWeightKg,
      mattressType: this.mattressType,
      mattressProfile: { ...mattressProfile },
      dataSource: this.dataSource,
      activePmatProfile: pmat
        ? {
            id: pmat.id,
            label: pmat.label,
            subjectId: pmat.subjectId,
            age: pmat.age,
            heightCm: pmat.heightCm,
            weightKg: pmat.weightKg,
            posture: pmat.posture,
            bedAngleDeg: pmat.bedAngleDeg,
            measuredPeakMmHg: pmat.measuredPeakMmHg
          }
        : null,
      cradlePeakMmHg: this.cradlePeakMmHg,
      troughRetentionPct: this.troughRetentionPct,
      shearReductionPct: this.shearReductionPct,
      minRecommendedActuators: this.minRecommendedActuators,
      feasibility: this.feasibility,
      actuators: this.actuators.map((a) => ({
        id: a.id,
        x: a.x,
        z: a.z,
        extension: a.extension,
        targetExtension: a.targetExtension,
        velocity: a.velocity || 0,
        isAdjusting: Boolean(a.isAdjusting),
        tiltXDeg: a.tiltXDeg,
        tiltZDeg: a.tiltZDeg,
        role: a.role,
        loadN: a.loadN,
        auxeticContraction: a.auxeticContraction || 0,
        zoneId: a.zoneId
      })),
      zones: this.zones.map((z) => ({
        id: z.id,
        name: z.name,
        shortName: z.shortName,
        x: z.x,
        z: z.z,
        isActiveRisk: z.isActiveRisk,
        pressureMmHg: z.pressureMmHg,
        baselineMmHg: z.baselineMmHg,
        dtiRisk: z.dtiRisk,
        perfusionPct: z.perfusionPct,
        localSupportCount: z.localSupportCount,
        isAdequatelyOffloaded: z.isAdequatelyOffloaded
      })),
      overallProtectionScore: this.overallProtectionScore
    };
  }
}
