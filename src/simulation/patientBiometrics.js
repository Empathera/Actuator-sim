/**
 * Empathera Pressure Ulcer Prevention Actuator Bed Simulator
 * Clinical biometrics, shared 3D coordinate bed dimensions, anatomical risk zones,
 * and clinical offloading sequence presets.
 *
 * Shared Coordinate System (meters, right-handed Three.js):
 * - X-axis: Bed width (-0.45 left to +0.45 right, total 0.90 m)
 * - Y-axis: Vertical height (0.0 = base frame, 0.34 = neutral actuator top, 0.34..0.49 = soft mattress)
 * - Z-axis: Bed length (-1.00 head to +1.00 foot, total 2.00 m)
 */

export const BED_DIMS = {
  width: 0.90,
  length: 2.00,
  mattressThickness: 0.15,
  actuatorBaseY: 0.0,
  actuatorNeutralTopY: 0.34
};

export const DEFAULT_PATIENT = {
  age: 74,
  heightCm: 170,
  weightKg: 72,
  bmi: 24.9,
  capillaryClosingMmHg: 32
};

export const RISK_ZONES = [
  {
    id: 'occiput',
    name: 'Occiput (Posterior Skull)',
    shortName: 'Occiput',
    x: 0.0,
    z: -0.78,
    radius: 0.09,
    segmentWeightPct: 8.2,
    basePressureMmHg: 52,
    targetLiftAngleDeg: 20,
    recommendedLocalActuators: 3,
    liftOffsets: [
      { dx: -0.14, dz: 0.04, role: 'lift_cradle', tiltXDeg: -6, tiltZDeg: -18 },
      { dx: 0.14, dz: 0.04, role: 'lift_cradle', tiltXDeg: -6, tiltZDeg: 18 },
      { dx: 0.0, dz: 0.15, role: 'lift_ramp', tiltXDeg: -15, tiltZDeg: 0 }
    ],
    clinicalNote: 'Thin scalp subcutaneous tissue over occipital protuberance; requires cervical-parietal cradling without hyperextending the neck.'
  },
  {
    id: 'scapula_l',
    name: 'Left Scapula',
    shortName: 'Scapula L',
    x: -0.15,
    z: -0.44,
    radius: 0.11,
    segmentWeightPct: 10.0,
    basePressureMmHg: 56,
    targetLiftAngleDeg: 18,
    recommendedLocalActuators: 4,
    liftOffsets: [
      { dx: -0.14, dz: 0.01, role: 'lift_cradle', tiltXDeg: 0, tiltZDeg: -18 },
      { dx: 0.15, dz: 0.0, role: 'lift_cradle', tiltXDeg: 0, tiltZDeg: 14 },
      { dx: 0.0, dz: -0.15, role: 'lift_ramp', tiltXDeg: 14, tiltZDeg: -4 },
      { dx: -0.13, dz: 0.16, role: 'lift_ramp', tiltXDeg: -14, tiltZDeg: -10 }
    ],
    clinicalNote: 'Scapular spine concentrates shear during head-of-bed elevation; paraspinal and lateral ribcage cradles float the bony ridge.'
  },
  {
    id: 'scapula_r',
    name: 'Right Scapula',
    shortName: 'Scapula R',
    x: 0.15,
    z: -0.44,
    radius: 0.11,
    segmentWeightPct: 10.0,
    basePressureMmHg: 56,
    targetLiftAngleDeg: 18,
    recommendedLocalActuators: 4,
    liftOffsets: [
      { dx: 0.14, dz: 0.01, role: 'lift_cradle', tiltXDeg: 0, tiltZDeg: 18 },
      { dx: -0.15, dz: 0.0, role: 'lift_cradle', tiltXDeg: 0, tiltZDeg: -14 },
      { dx: 0.0, dz: -0.15, role: 'lift_ramp', tiltXDeg: 14, tiltZDeg: 4 },
      { dx: 0.13, dz: 0.16, role: 'lift_ramp', tiltXDeg: -14, tiltZDeg: 10 }
    ],
    clinicalNote: 'Bilateral thoracic bridging redistributes upper trunk mass onto ribcage musculature and inter-scapular soft tissue.'
  },
  {
    id: 'elbow_l',
    name: 'Left Elbow (Olecranon)',
    shortName: 'Elbow L',
    x: -0.32,
    z: -0.12,
    radius: 0.08,
    segmentWeightPct: 4.9,
    basePressureMmHg: 62,
    targetLiftAngleDeg: 22,
    recommendedLocalActuators: 3,
    liftOffsets: [
      { dx: 0.04, dz: -0.16, role: 'lift_cradle', tiltXDeg: 16, tiltZDeg: -12 },
      { dx: 0.12, dz: 0.01, role: 'lift_cradle', tiltXDeg: 0, tiltZDeg: 18 },
      { dx: 0.02, dz: 0.15, role: 'lift_ramp', tiltXDeg: -16, tiltZDeg: -8 }
    ],
    clinicalNote: 'Superficial olecranon bursa with minimal adipose padding; dual-joint proximal humeral and forearm cradling eliminates focal compression.'
  },
  {
    id: 'elbow_r',
    name: 'Right Elbow (Olecranon)',
    shortName: 'Elbow R',
    x: 0.32,
    z: -0.12,
    radius: 0.08,
    segmentWeightPct: 4.9,
    basePressureMmHg: 62,
    targetLiftAngleDeg: 22,
    recommendedLocalActuators: 3,
    liftOffsets: [
      { dx: -0.04, dz: -0.16, role: 'lift_cradle', tiltXDeg: 16, tiltZDeg: 12 },
      { dx: -0.12, dz: 0.01, role: 'lift_cradle', tiltXDeg: 0, tiltZDeg: -18 },
      { dx: -0.02, dz: 0.15, role: 'lift_ramp', tiltXDeg: -16, tiltZDeg: 8 }
    ],
    clinicalNote: 'High-curvature lateral limb segment requires articulated tip self-alignment to prevent tangential skin shear along the forearm.'
  },
  {
    id: 'sacrum',
    name: 'Sacrum & Coccyx',
    shortName: 'Sacrum',
    x: 0.0,
    z: 0.04,
    radius: 0.13,
    segmentWeightPct: 15.0,
    basePressureMmHg: 88,
    targetLiftAngleDeg: 22,
    recommendedLocalActuators: 5,
    liftOffsets: [
      { dx: -0.17, dz: 0.0, role: 'lift_cradle', tiltXDeg: 0, tiltZDeg: -20 },
      { dx: 0.17, dz: 0.0, role: 'lift_cradle', tiltXDeg: 0, tiltZDeg: 20 },
      { dx: 0.0, dz: -0.17, role: 'lift_ramp', tiltXDeg: 16, tiltZDeg: 0 },
      { dx: -0.12, dz: 0.18, role: 'lift_ramp', tiltXDeg: -18, tiltZDeg: -10 },
      { dx: 0.12, dz: 0.18, role: 'lift_ramp', tiltXDeg: -18, tiltZDeg: 10 }
    ],
    clinicalNote: 'Highest deep-tissue injury incidence site; requires 5-point gluteal, lumbar, and proximal thigh bridging around a deep central void.'
  },
  {
    id: 'heel_l',
    name: 'Left Heel (Calcaneus)',
    shortName: 'Heel L',
    x: -0.12,
    z: 0.80,
    radius: 0.08,
    segmentWeightPct: 6.4,
    basePressureMmHg: 96,
    targetLiftAngleDeg: 16,
    recommendedLocalActuators: 3,
    liftOffsets: [
      { dx: 0.0, dz: -0.16, role: 'lift_ramp', tiltXDeg: 16, tiltZDeg: 0 },
      { dx: -0.10, dz: -0.06, role: 'lift_cradle', tiltXDeg: 10, tiltZDeg: -14 },
      { dx: 0.12, dz: -0.06, role: 'lift_cradle', tiltXDeg: 10, tiltZDeg: 12 }
    ],
    clinicalNote: 'Small calcaneal contact area drives extreme interface pressure (>90 mmHg); gold-standard offloading floats the heel via gastrocnemius elevation.'
  },
  {
    id: 'heel_r',
    name: 'Right Heel (Calcaneus)',
    shortName: 'Heel R',
    x: 0.12,
    z: 0.80,
    radius: 0.08,
    segmentWeightPct: 6.4,
    basePressureMmHg: 96,
    targetLiftAngleDeg: 16,
    recommendedLocalActuators: 3,
    liftOffsets: [
      { dx: 0.0, dz: -0.16, role: 'lift_ramp', tiltXDeg: 16, tiltZDeg: 0 },
      { dx: 0.10, dz: -0.06, role: 'lift_cradle', tiltXDeg: 10, tiltZDeg: 14 },
      { dx: -0.12, dz: -0.06, role: 'lift_cradle', tiltXDeg: 10, tiltZDeg: -12 }
    ],
    clinicalNote: 'Elevated posterior calf bridge suspends the calcaneus free of mattress contact while cradling the Achilles tendon softly.'
  }
];

export const PRESET_SEQUENCES = [
  {
    id: 'elbow-demo',
    name: 'Elbow Single-Limb Offload',
    description: 'Focused lateral-limb offloading protocol transitioning from unilateral right olecranon relief to bilateral elbow suspension.',
    stages: [
      {
        label: 'Stage 1: Right Elbow Offload',
        zones: ['elbow_r'],
        durationHrs: 2.0
      },
      {
        label: 'Stage 2: Bilateral Elbow Offload',
        zones: ['elbow_l', 'elbow_r'],
        durationHrs: 2.0
      }
    ]
  },
  {
    id: 'supine-classic',
    name: 'Classic Supine Progression',
    description: 'Standard sequential ICU pressure redistribution cycling through sacrum, calcaneal heels, scapulae, and occiput over an 8-hour shift.',
    stages: [
      {
        label: 'Stage 1: Sacral Peak Offload',
        zones: ['sacrum'],
        durationHrs: 2.0
      },
      {
        label: 'Stage 2: Sacrum + Right Heel',
        zones: ['sacrum', 'heel_r'],
        durationHrs: 2.0
      },
      {
        label: 'Stage 3: Sacrum + Bilateral Heels',
        zones: ['sacrum', 'heel_l', 'heel_r'],
        durationHrs: 2.0
      },
      {
        label: 'Stage 4: Scapulae + Occiput',
        zones: ['scapula_l', 'scapula_r', 'occiput'],
        durationHrs: 2.0
      }
    ]
  },
  {
    id: 'icu-cascade',
    name: 'High-Risk ICU Multi-Site Stress Test',
    description: 'Progressive multi-site ischemia stress test escalating to simultaneous full-body 8-zone offloading to evaluate actuator capacity limits.',
    stages: [
      {
        label: 'Stage 1: Sacrum + Bilateral Heels',
        zones: ['sacrum', 'heel_l', 'heel_r'],
        durationHrs: 2.0
      },
      {
        label: 'Stage 2: + Bilateral Elbows',
        zones: ['sacrum', 'heel_l', 'heel_r', 'elbow_l', 'elbow_r'],
        durationHrs: 2.0
      },
      {
        label: 'Stage 3: Full 8-Site Multi-Zone Cascade',
        zones: ['sacrum', 'heel_l', 'heel_r', 'elbow_l', 'elbow_r', 'scapula_l', 'scapula_r', 'occiput'],
        durationHrs: 2.0
      }
    ]
  }
];
