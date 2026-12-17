import * as THREE from 'three';
import { BED_DIMS, RISK_ZONES } from '../simulation/patientBiometrics.js';

const ZONE_IDS = [
  'occiput',
  'scapula_l',
  'scapula_r',
  'elbow_l',
  'elbow_r',
  'sacrum',
  'heel_l',
  'heel_r',
];

const FALLBACK_ZONE_COORDS = {
  occiput: { x: 0.0, z: -0.74 },
  scapula_l: { x: -0.11, z: -0.38 },
  scapula_r: { x: 0.11, z: -0.38 },
  elbow_l: { x: -0.25, z: -0.10 },
  elbow_r: { x: 0.25, z: -0.10 },
  sacrum: { x: 0.0, z: 0.06 },
  heel_l: { x: -0.10, z: 0.80 },
  heel_r: { x: 0.10, z: 0.80 },
};

const COLOR_RED = new THREE.Color('#ef4444');
const COLOR_AMBER = new THREE.Color('#f59e0b');
const COLOR_OFFLOAD = new THREE.Color('#10b981');
const COLOR_IDLE = new THREE.Color('#475569');

/**
 * Resolve canonical anatomical zone coordinates from RISK_ZONES (whether array or map)
 * with safe fallbacks so mannequin limbs align exactly with simulation risk zones.
 */
function resolveCanonicalZoneCoords() {
  const coords = {};
  for (const id of ZONE_IDS) {
    coords[id] = { ...FALLBACK_ZONE_COORDS[id] };
  }

  if (Array.isArray(RISK_ZONES)) {
    for (const zone of RISK_ZONES) {
      if (zone && zone.id && coords[zone.id]) {
        if (typeof zone.x === 'number') coords[zone.id].x = zone.x;
        if (typeof zone.z === 'number') coords[zone.id].z = zone.z;
      }
    }
  } else if (RISK_ZONES && typeof RISK_ZONES === 'object') {
    for (const id of ZONE_IDS) {
      const zone = RISK_ZONES[id];
      if (zone && typeof zone === 'object') {
        if (typeof zone.x === 'number') coords[id].x = zone.x;
        if (typeof zone.z === 'number') coords[id].z = zone.z;
      }
    }
  }

  return coords;
}

/**
 * Normalize simState risk zone data into a lookup object by zone id.
 */
function extractZoneStateMap(simState) {
  const map = {};
  const raw = simState?.riskZones ?? simState?.zones;
  if (!raw) return map;

  if (Array.isArray(raw)) {
    for (const z of raw) {
      if (z && z.id) map[z.id] = z;
    }
  } else if (typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) {
      if (v && typeof v === 'object') {
        map[v.id ?? k] = v;
      }
    }
  }
  return map;
}

/**
 * Sample mattress vertical displacement dy safely from sampleFn(x, z).
 */
function sampleDy(sampleFn, x, z) {
  if (typeof sampleFn !== 'function') return 0;
  const res = sampleFn(x, z);
  if (typeof res === 'number') return Number.isFinite(res) ? res : 0;
  const dy = res?.dy;
  return Number.isFinite(dy) ? dy : 0;
}

/**
 * Align a cylinder/capsule mesh oriented along local +Y so it spans cleanly from pStart to pEnd.
 */
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _mid = new THREE.Vector3();

function orientLimbSegment(mesh, pStart, pEnd) {
  _dir.subVectors(pEnd, pStart);
  const len = _dir.length();
  if (len < 1e-5) return;
  _mid.addVectors(pStart, pEnd).multiplyScalar(0.5);
  mesh.position.copy(_mid);
  _dir.divideScalar(len);
  mesh.quaternion.setFromUnitVectors(_up, _dir);
}

/**
 * Create a glowing anatomical risk-zone marker (inner core + halo ring + subtle X-ray beacon).
 */
function createRiskIndicator() {
  const group = new THREE.Group();

  const coreMat = new THREE.MeshStandardMaterial({
    color: COLOR_IDLE,
    emissive: COLOR_IDLE,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.1,
    transparent: true,
    opacity: 0.88,
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), coreMat);
  group.add(core);

  const ringMat = new THREE.MeshBasicMaterial({
    color: COLOR_IDLE,
    transparent: true,
    opacity: 0.6,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.020, 0.030, 28), ringMat);
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);

  // Subtle X-ray halo visible even from top-down view through the translucent patient
  const xrayMat = new THREE.MeshBasicMaterial({
    color: COLOR_IDLE,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const xrayRing = new THREE.Mesh(new THREE.RingGeometry(0.024, 0.034, 28), xrayMat);
  xrayRing.rotation.x = -Math.PI / 2;
  xrayRing.renderOrder = 10;
  group.add(xrayRing);

  return { group, core, ring, xrayRing, coreMat, ringMat, xrayMat };
}

/**
 * Builds the stylized supine 3D medical mannequin (~1.70 m tall) + 8 glowing
 * anatomical risk-zone indicators positioned at the posterior bony prominences.
 */
export function createPatientRig() {
  const group = new THREE.Group();
  group.name = 'PatientRig';

  const coords = resolveCanonicalZoneCoords();
  const baseRestY =
    (BED_DIMS?.actuatorNeutralTopY ?? 0.34) + (BED_DIMS?.mattressThickness ?? 0.15);

  // Determine left/right signs directly from canonical coordinates
  const lSideSign = coords.elbow_l.x <= 0 ? -1 : 1;
  const rSideSign = -lSideSign;

  // Soft clinical medical-mannequin materials
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#9cc9ea'),
    emissive: new THREE.Color('#0c2238'),
    emissiveIntensity: 0.22,
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.18,
    clearcoatRoughness: 0.55,
    transparent: true,
    opacity: 0.74,
    depthWrite: true,
  });

  const jointMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6ea8d6'),
    emissive: new THREE.Color('#0e2a47'),
    emissiveIntensity: 0.18,
    roughness: 0.38,
    metalness: 0.08,
    transparent: true,
    opacity: 0.78,
  });

  const mannequinGroup = new THREE.Group();
  mannequinGroup.name = 'MannequinBody';
  group.add(mannequinGroup);

  const makeMesh = (geom, mat = bodyMat) => {
    const m = new THREE.Mesh(geom, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  // --- 1. Head & Neck ---
  const headGroup = new THREE.Group();
  const cranium = makeMesh(new THREE.SphereGeometry(0.086, 24, 18));
  cranium.scale.set(0.92, 0.96, 1.14);
  headGroup.add(cranium);

  // Subtle nose/brow ridge facing +Y (supine) so orientation reads clearly
  const faceBridge = makeMesh(new THREE.CapsuleGeometry(0.020, 0.036, 8, 12), jointMat);
  faceBridge.position.set(0, 0.072, -0.01);
  faceBridge.rotation.x = Math.PI * 0.42;
  headGroup.add(faceBridge);

  const neck = makeMesh(new THREE.CapsuleGeometry(0.044, 0.055, 8, 14), jointMat);
  neck.rotation.x = Math.PI / 2;
  neck.position.set(0, -0.012, 0.105);
  headGroup.add(neck);
  mannequinGroup.add(headGroup);

  // --- 2. Upper Torso (Thorax & Shoulder Girdle) ---
  const thoraxGroup = new THREE.Group();
  const chest = makeMesh(new THREE.CapsuleGeometry(0.115, 0.16, 12, 20));
  chest.rotation.x = Math.PI / 2;
  chest.scale.set(1.36, 1.0, 0.72); // wide laterally (X), flatter anteroposteriorly (Y)
  thoraxGroup.add(chest);

  // Shoulder caps aligned with scapula/shoulder width
  const shoulderOffsetX = Math.max(0.175, Math.abs(coords.scapula_l.x) + 0.065);
  const shoulderL = makeMesh(new THREE.SphereGeometry(0.052, 16, 12), jointMat);
  shoulderL.position.set(lSideSign * shoulderOffsetX, 0.005, -0.09);
  thoraxGroup.add(shoulderL);

  const shoulderR = makeMesh(new THREE.SphereGeometry(0.052, 16, 12), jointMat);
  shoulderR.position.set(rSideSign * shoulderOffsetX, 0.005, -0.09);
  thoraxGroup.add(shoulderR);
  mannequinGroup.add(thoraxGroup);

  // --- 3. Mid-Torso / Abdomen ---
  const abdomen = makeMesh(new THREE.CapsuleGeometry(0.102, 0.14, 10, 18));
  abdomen.rotation.x = Math.PI / 2;
  abdomen.scale.set(1.20, 1.0, 0.68);
  mannequinGroup.add(abdomen);

  // --- 4. Pelvis / Sacrum ---
  const pelvisGroup = new THREE.Group();
  const pelvis = makeMesh(new THREE.CapsuleGeometry(0.112, 0.10, 12, 20));
  pelvis.rotation.z = Math.PI / 2;
  pelvis.scale.set(0.76, 1.0, 0.92);
  pelvisGroup.add(pelvis);

  const hipOffsetX = Math.max(0.095, Math.abs(coords.heel_l.x));
  const hipL = makeMesh(new THREE.SphereGeometry(0.048, 16, 12), jointMat);
  hipL.position.set(lSideSign * hipOffsetX, 0.0, 0.04);
  pelvisGroup.add(hipL);

  const hipR = makeMesh(new THREE.SphereGeometry(0.048, 16, 12), jointMat);
  hipR.position.set(rSideSign * hipOffsetX, 0.0, 0.04);
  pelvisGroup.add(hipR);
  mannequinGroup.add(pelvisGroup);

  // --- 5. Arms (Upper Arm, Elbow Joint, Forearm, Hand) ---
  function buildArm(sideSign, elbowCoord) {
    const upperLen = Math.hypot(
      elbowCoord.x - sideSign * shoulderOffsetX,
      elbowCoord.z - (coords.scapula_l.z - 0.09)
    );
    const upperArm = makeMesh(
      new THREE.CapsuleGeometry(0.038, Math.max(0.12, upperLen - 0.07), 10, 14)
    );
    const elbowJoint = makeMesh(new THREE.SphereGeometry(0.038, 16, 12), jointMat);
    const forearmLen = 0.24;
    const forearm = makeMesh(
      new THREE.CapsuleGeometry(0.031, Math.max(0.10, forearmLen - 0.06), 10, 14)
    );
    const hand = makeMesh(new THREE.CapsuleGeometry(0.025, 0.055, 8, 12), jointMat);
    hand.scale.set(1.15, 1.0, 0.58);

    mannequinGroup.add(upperArm, elbowJoint, forearm, hand);
    return { upperArm, elbowJoint, forearm, hand };
  }

  const armL = buildArm(lSideSign, coords.elbow_l);
  const armR = buildArm(rSideSign, coords.elbow_r);

  // --- 6. Legs (Thigh, Knee Joint, Calf, Foot) ---
  function buildLeg() {
    const thigh = makeMesh(new THREE.CapsuleGeometry(0.062, 0.27, 10, 16));
    const kneeJoint = makeMesh(new THREE.SphereGeometry(0.048, 16, 12), jointMat);
    const calf = makeMesh(new THREE.CapsuleGeometry(0.046, 0.26, 10, 16));
    const heelBall = makeMesh(new THREE.SphereGeometry(0.036, 14, 10), jointMat);
    const foot = makeMesh(new THREE.CapsuleGeometry(0.032, 0.11, 8, 14));
    foot.scale.set(0.92, 1.0, 0.65);

    mannequinGroup.add(thigh, kneeJoint, calf, heelBall, foot);
    return { thigh, kneeJoint, calf, heelBall, foot };
  }

  const legL = buildLeg();
  const legR = buildLeg();

  // --- 7. Eight Posterior Risk-Zone Indicators ---
  const riskIndicators = {};
  for (const id of ZONE_IDS) {
    const indicator = createRiskIndicator();
    group.add(indicator.group);
    riskIndicators[id] = indicator;
  }

  // Reusable vectors for per-frame kinematics (zero per-frame allocations)
  const vHead = new THREE.Vector3();
  const vThorax = new THREE.Vector3();
  const vPelvis = new THREE.Vector3();
  const vShoulderL = new THREE.Vector3();
  const vShoulderR = new THREE.Vector3();
  const vElbowL = new THREE.Vector3();
  const vElbowR = new THREE.Vector3();
  const vWristL = new THREE.Vector3();
  const vWristR = new THREE.Vector3();
  const vHandL = new THREE.Vector3();
  const vHandR = new THREE.Vector3();
  const vHipL = new THREE.Vector3();
  const vHipR = new THREE.Vector3();
  const vKneeL = new THREE.Vector3();
  const vKneeR = new THREE.Vector3();
  const vHeelL = new THREE.Vector3();
  const vHeelR = new THREE.Vector3();
  const vToeL = new THREE.Vector3();
  const vToeR = new THREE.Vector3();

  let pulseClock = 0;

  function updateLimbPair(
    arm,
    sideSign,
    elbowCoord,
    vShoulder,
    vElbow,
    vWrist,
    vHand,
    sampleFn
  ) {
    const wristX = elbowCoord.x * 0.90;
    const wristZ = elbowCoord.z + 0.24;
    const midUpperX = 0.5 * (vShoulder.x + elbowCoord.x);
    const midUpperZ = 0.5 * (vShoulder.z + elbowCoord.z);
    const midForeX = 0.5 * (elbowCoord.x + wristX);
    const midForeZ = 0.5 * (elbowCoord.z + wristZ);

    const dyElbow = sampleDy(sampleFn, elbowCoord.x, elbowCoord.z);
    const dyUpper = sampleDy(sampleFn, midUpperX, midUpperZ);
    const dyFore = sampleDy(sampleFn, midForeX, midForeZ);
    const dyWrist = sampleDy(sampleFn, wristX, wristZ);

    // Rigid humerus & forearm bridge when surrounding actuators lift under upper arm or forearm
    const shoulderLift = vShoulder.y - (baseRestY + 0.085);
    const forearmSupport = Math.max(dyFore, dyWrist);
    const bridgedElbowDy = Math.max(
      dyElbow,
      0.52 * shoulderLift + 0.48 * forearmSupport,
      0.72 * dyUpper + 0.28 * forearmSupport,
      0.85 * dyFore
    );

    const elbowCenterY = baseRestY + 0.038 + bridgedElbowDy;
    const wristCenterY = baseRestY + 0.030 + Math.max(dyWrist, 0.85 * dyFore, 0.25 * bridgedElbowDy);

    vElbow.set(elbowCoord.x, elbowCenterY, elbowCoord.z);
    vWrist.set(wristX, wristCenterY, wristZ);
    vHand.set(wristX * 0.96, wristCenterY + 0.004, wristZ + 0.065);

    orientLimbSegment(arm.upperArm, vShoulder, vElbow);
    arm.elbowJoint.position.copy(vElbow);
    orientLimbSegment(arm.forearm, vElbow, vWrist);
    orientLimbSegment(arm.hand, vWrist, vHand);

    return {
      prominencePos: new THREE.Vector3(
        elbowCoord.x,
        elbowCenterY - 0.035,
        elbowCoord.z
      ),
    };
  }

  function updateLegPair(
    leg,
    sideSign,
    heelCoord,
    vHip,
    vKnee,
    vHeel,
    vToe,
    sampleFn
  ) {
    const kneeX = heelCoord.x * 0.98;
    const kneeZ = 0.44;
    const thighMidX = 0.5 * (vHip.x + kneeX);
    const thighMidZ = 0.5 * (vHip.z + kneeZ);
    const calfMidX = 0.5 * (kneeX + heelCoord.x);
    const calfMidZ = 0.5 * (kneeZ + heelCoord.z);

    const dyThigh = sampleDy(sampleFn, thighMidX, thighMidZ);
    const dyKnee = sampleDy(sampleFn, kneeX, kneeZ);
    const dyCalf = sampleDy(sampleFn, calfMidX, calfMidZ);
    const dyHeel = sampleDy(sampleFn, heelCoord.x, heelCoord.z);

    const hipLift = vHip.y - (baseRestY + 0.085);
    const kneeDy = Math.max(dyKnee, 0.55 * hipLift + 0.45 * dyCalf, dyThigh * 0.92);
    const kneeCenterY = baseRestY + 0.062 + kneeDy;

    // Rigid tibia/fibula bridges the heel upward when the calf cradle lifts above a dropped heel trough
    const leverHeelDy = dyCalf > kneeDy
      ? kneeDy + (dyCalf - kneeDy) * 1.45
      : Math.max(dyHeel, dyCalf * 0.92);
    const heelDy = Math.max(dyHeel, Math.min(0.14, leverHeelDy));
    const heelCenterY = baseRestY + 0.036 + heelDy;

    vKnee.set(kneeX, kneeCenterY, kneeZ);
    vHeel.set(heelCoord.x, heelCenterY, heelCoord.z);
    vToe.set(heelCoord.x, heelCenterY + 0.135, heelCoord.z + 0.025);

    orientLimbSegment(leg.thigh, vHip, vKnee);
    leg.kneeJoint.position.copy(vKnee);
    orientLimbSegment(leg.calf, vKnee, vHeel);
    leg.heelBall.position.copy(vHeel);
    orientLimbSegment(leg.foot, vHeel, vToe);

    return {
      prominencePos: new THREE.Vector3(
        heelCoord.x,
        heelCenterY - 0.033,
        heelCoord.z
      ),
    };
  }

  function updateFromSimulation(simState, sampleFn) {
    pulseClock += 0.055;

    // --- A. Head / Occiput (bridges if lateral head cradle or neck/upper-shoulder lifts) ---
    const occ = coords.occiput;
    const dyOcc = sampleDy(sampleFn, occ.x, occ.z);
    const dyHeadL = sampleDy(sampleFn, occ.x - 0.13, occ.z + 0.02);
    const dyHeadR = sampleDy(sampleFn, occ.x + 0.13, occ.z + 0.02);
    const dyNeck = sampleDy(sampleFn, occ.x, occ.z + 0.14);
    const headBridgeDy = Math.max(
      dyOcc,
      0.88 * Math.max(dyHeadL, dyHeadR),
      0.68 * dyNeck + 0.32 * Math.max(dyHeadL, dyHeadR)
    );
    vHead.set(occ.x, baseRestY + 0.082 + headBridgeDy, occ.z);
    headGroup.position.copy(vHead);
    headGroup.rotation.z = THREE.MathUtils.clamp((dyHeadL - dyHeadR) * 1.4, -0.22, 0.22);

    // --- B. Upper Torso / Scapulae (rigid ribcage bridges across dropped scapula troughs) ---
    const scapL = coords.scapula_l;
    const scapR = coords.scapula_r;
    const thoraxZ = 0.5 * (scapL.z + scapR.z);

    const dyScapL = sampleDy(sampleFn, scapL.x, scapL.z);
    const dyScapR = sampleDy(sampleFn, scapR.x, scapR.z);
    const dySpineUpper = sampleDy(sampleFn, 0, thoraxZ);
    const dyRibL = sampleDy(sampleFn, lSideSign * (Math.abs(scapL.x) + 0.11), thoraxZ);
    const dyRibR = sampleDy(sampleFn, rSideSign * (Math.abs(scapR.x) + 0.11), thoraxZ);
    const dyShoulderBand = sampleDy(sampleFn, 0, thoraxZ - 0.12);

    const leftThoraxSupport = Math.max(dyScapL, dyRibL * 0.92, dySpineUpper * 0.85);
    const rightThoraxSupport = Math.max(dyScapR, dyRibR * 0.92, dySpineUpper * 0.85);
    const thoraxDy = Math.max(
      dySpineUpper,
      0.5 * (leftThoraxSupport + rightThoraxSupport),
      0.85 * dyShoulderBand
    );

    vThorax.set(0, baseRestY + 0.083 + thoraxDy, thoraxZ);
    thoraxGroup.position.copy(vThorax);
    // Roll gently when one side lifts higher than the other
    const thoraxRoll = THREE.MathUtils.clamp(
      (leftThoraxSupport - rightThoraxSupport) * (lSideSign < 0 ? 1.5 : -1.5),
      -0.22,
      0.22
    );
    thoraxGroup.rotation.z = thoraxRoll;

    // --- C. Pelvis / Sacrum (rigid pelvic ring bridges over dropped sacrum trough!) ---
    const sac = coords.sacrum;
    const dySacrum = sampleDy(sampleFn, sac.x, sac.z);
    const dyIliacL = sampleDy(sampleFn, lSideSign * 0.17, sac.z);
    const dyIliacR = sampleDy(sampleFn, rSideSign * 0.17, sac.z);
    const dyLumbar = sampleDy(sampleFn, 0, sac.z - 0.13);
    const dyProxThighL = sampleDy(sampleFn, lSideSign * hipOffsetX, sac.z + 0.14);
    const dyProxThighR = sampleDy(sampleFn, rSideSign * hipOffsetX, sac.z + 0.14);

    const lateralPelvisSupport = 0.5 * (Math.max(dyIliacL, dyProxThighL * 0.85) + Math.max(dyIliacR, dyProxThighR * 0.85));
    const pelvisBridgeDy = Math.max(
      dySacrum,
      lateralPelvisSupport * 0.96,
      Math.max(dyIliacL, dyIliacR) * 0.86,
      0.5 * (dyLumbar + lateralPelvisSupport)
    );

    vPelvis.set(sac.x, baseRestY + 0.084 + pelvisBridgeDy, sac.z);
    pelvisGroup.position.copy(vPelvis);
    const pelvisRoll = THREE.MathUtils.clamp(
      (dyIliacL - dyIliacR) * (lSideSign < 0 ? 1.6 : -1.6),
      -0.24,
      0.24
    );
    pelvisGroup.rotation.z = pelvisRoll;

    // Pitch head & torso subtly along spine slope
    const spinePitch = THREE.MathUtils.clamp(
      (vPelvis.y - vThorax.y) / Math.max(0.25, sac.z - thoraxZ),
      -0.22,
      0.22
    );
    thoraxGroup.rotation.x = -spinePitch * 0.6;
    pelvisGroup.rotation.x = -spinePitch * 0.4;
    headGroup.rotation.x = THREE.MathUtils.clamp(
      -(vThorax.y - vHead.y) / Math.max(0.20, thoraxZ - occ.z) * 0.5,
      -0.2,
      0.2
    );

    // --- D. Abdomen connects thorax and pelvis smoothly ---
    abdomen.position.set(
      0,
      0.5 * (vThorax.y + vPelvis.y) - 0.008,
      0.5 * (vThorax.z + vPelvis.z)
    );
    abdomen.rotation.x = Math.PI / 2 - spinePitch;
    abdomen.rotation.z = 0.5 * (thoraxRoll + pelvisRoll);

    // --- E. World-space shoulder & hip sockets ---
    vShoulderL.set(lSideSign * shoulderOffsetX, 0.005, -0.09).applyEuler(thoraxGroup.rotation).add(vThorax);
    vShoulderR.set(rSideSign * shoulderOffsetX, 0.005, -0.09).applyEuler(thoraxGroup.rotation).add(vThorax);
    vHipL.set(lSideSign * hipOffsetX, 0.0, 0.04).applyEuler(pelvisGroup.rotation).add(vPelvis);
    vHipR.set(rSideSign * hipOffsetX, 0.0, 0.04).applyEuler(pelvisGroup.rotation).add(vPelvis);

    // --- F. Arms & Legs ---
    const armLRes = updateLimbPair(
      armL,
      lSideSign,
      coords.elbow_l,
      vShoulderL,
      vElbowL,
      vWristL,
      vHandL,
      sampleFn
    );
    const armRRes = updateLimbPair(
      armR,
      rSideSign,
      coords.elbow_r,
      vShoulderR,
      vElbowR,
      vWristR,
      vHandR,
      sampleFn
    );

    const legLRes = updateLegPair(
      legL,
      lSideSign,
      coords.heel_l,
      vHipL,
      vKneeL,
      vHeelL,
      vToeL,
      sampleFn
    );
    const legRRes = updateLegPair(
      legR,
      rSideSign,
      coords.heel_r,
      vHipR,
      vKneeR,
      vHeelR,
      vToeR,
      sampleFn
    );

    // --- G. Update 8 Anatomical Risk-Zone Indicators ---
    const scapLPos = new THREE.Vector3(scapL.x, -0.076, scapL.z - thoraxZ)
      .applyEuler(thoraxGroup.rotation)
      .add(vThorax);
    const scapRPos = new THREE.Vector3(scapR.x, -0.076, scapR.z - thoraxZ)
      .applyEuler(thoraxGroup.rotation)
      .add(vThorax);

    const prominencePositions = {
      occiput: new THREE.Vector3(vHead.x, vHead.y - 0.078, vHead.z),
      scapula_l: scapLPos,
      scapula_r: scapRPos,
      elbow_l: armLRes.prominencePos,
      elbow_r: armRRes.prominencePos,
      sacrum: new THREE.Vector3(vPelvis.x, vPelvis.y - 0.078, vPelvis.z),
      heel_l: legLRes.prominencePos,
      heel_r: legRRes.prominencePos,
    };

    const zoneStates = extractZoneStateMap(simState);

    for (const id of ZONE_IDS) {
      const ind = riskIndicators[id];
      const pos = prominencePositions[id];
      ind.group.position.copy(pos);

      const zState = zoneStates[id];
      const isActive = Boolean(
        zState?.isActiveRisk ?? zState?.active ?? zState?.isActive ?? false
      );
      const pressure = Number(zState?.pressureMmHg ?? zState?.pressure ?? 0);

      if (isActive) {
        let color = COLOR_OFFLOAD;
        let emissive = 1.1;
        let scale = 1.08;

        if (pressure > 32) {
          color = COLOR_RED;
          emissive = 1.75;
          scale = 1.18 + 0.14 * Math.sin(pulseClock * 2.2);
        } else if (pressure >= 20) {
          color = COLOR_AMBER;
          emissive = 1.25;
          scale = 1.08 + 0.06 * Math.sin(pulseClock * 1.4);
        } else {
          // Offloaded (< 20 mmHg)
          color = COLOR_OFFLOAD;
          emissive = 1.15;
          scale = 1.05;
        }

        ind.coreMat.color.copy(color);
        ind.coreMat.emissive.copy(color);
        ind.coreMat.emissiveIntensity = emissive;
        ind.coreMat.opacity = 0.95;

        ind.ringMat.color.copy(color);
        ind.ringMat.opacity = 0.85;
        ind.xrayMat.color.copy(color);
        ind.xrayMat.opacity = 0.42;

        ind.group.scale.setScalar(scale);
      } else {
        ind.coreMat.color.copy(COLOR_IDLE);
        ind.coreMat.emissive.copy(COLOR_IDLE);
        ind.coreMat.emissiveIntensity = 0.25;
        ind.coreMat.opacity = 0.45;

        ind.ringMat.color.copy(COLOR_IDLE);
        ind.ringMat.opacity = 0.25;
        ind.xrayMat.color.copy(COLOR_IDLE);
        ind.xrayMat.opacity = 0.10;

        ind.group.scale.setScalar(0.72);
      }
    }
  }

  function setVisible(bool) {
    group.visible = Boolean(bool);
  }

  return {
    group,
    updateFromSimulation,
    setVisible,
  };
}
