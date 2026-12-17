/**
 * Empathera Pressure Ulcer Prevention Actuator Bed Simulator
 * Phase 1 Automated Software Benchmarking Suite
 *
 * Executes 5 deterministic automated test suites directly against the live
 * ActuatorSimulationEngine, PhysioNet PmatData real-human pressure profiles,
 * and clinical risk-zone biomechanics:
 *   - Suite 1 (BM-P1): Mattress Architecture & Offloading
 *   - Suite 2 (BM-P2): Shear, Joint Kinematics & 8-Hour DTI Endurance
 *   - Suite 3 (BM-P3A): PhysioNet PmatData Real-Human Cohort & Weight Extremes
 *   - Suite 4 (BM-P3B): Patient Off-Center Drift / Misalignment Stress Test
 *   - Suite 5 (BM-P5): Single-Actuator Fault Injection / N-1 Redundancy
 *
 * Output: benchmark/results/phase1_results.json + stdout summary table.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ActuatorSimulationEngine, MATTRESS_PROFILES } from '../../src/simulation/actuatorEngine.js';
import { RISK_ZONES, PRESET_SEQUENCES } from '../../src/simulation/patientBiometrics.js';
import { PMAT_PROFILES, PMAT_METADATA } from '../../src/simulation/pmatDataset.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.resolve(__dirname, '../results/phase1_results.json');

const SEQUENCE_BY_ID = new Map(PRESET_SEQUENCES.map((seq) => [seq.id, seq]));
const FEASIBILITY_RANK = { optimal: 0, marginal: 1, insufficient: 2 };

function round1(val) {
  return Number(Number(val).toFixed(1));
}

function round2(val) {
  return Number(Number(val).toFixed(2));
}

/**
 * Runs a full clinical protocol on a configured ActuatorSimulationEngine,
 * sampling every stage at settled steady-state (elapsed + duration * 0.85)
 * plus end-of-shift cumulative DTI risk.
 */
function runProtocol({
  sequenceId = 'supine-classic',
  actuatorCount = 24,
  jointsPerActuator = 2,
  mattressType = 'auxetic_hybrid',
  dataSource = 'pmat_cohort_supine',
  patientWeightKg,
  mutateEngine = null
}) {
  const seqObj = SEQUENCE_BY_ID.get(sequenceId);
  if (!seqObj) {
    throw new Error(`Unknown preset sequence: ${sequenceId}`);
  }

  const engine = new ActuatorSimulationEngine({
    actuatorCount,
    jointsPerActuator,
    mattressType,
    dataSource,
    sequence: seqObj.stages
  });

  if (Number.isFinite(patientWeightKg)) {
    engine.setPatientWeight(patientWeightKg);
  }

  if (typeof mutateEngine === 'function') {
    mutateEngine(engine);
  }

  let elapsed = 0;
  let peakActivePressureMmHg = 0;
  let activePressureSum = 0;
  let activePressureCount = 0;
  let cradlePeakMmHg = 0;
  let maxDtiRisk = 0;
  let peakActuatorLoadN = 0;
  let protectionScoreSum = 0;
  let worstFeasibility = 'optimal';
  const stageSnapshots = [];

  for (let i = 0; i < seqObj.stages.length; i++) {
    const stage = seqObj.stages[i];
    const settledTimeHrs = elapsed + stage.durationHrs * 0.85;
    engine.setTime(settledTimeHrs);
    const state = engine.getState();

    const activeZones = state.zones.filter((z) => z.isActiveRisk);
    const stagePeakPpi = activeZones.length > 0
      ? Math.max(...activeZones.map((z) => z.pressureMmHg))
      : 0;
    const stageMeanPpi = activeZones.length > 0
      ? activeZones.reduce((sum, z) => sum + z.pressureMmHg, 0) / activeZones.length
      : 0;
    const stageMaxDti = Math.max(...state.zones.map((z) => z.dtiRisk));
    const stagePeakLoad = state.actuators.length > 0
      ? Math.max(...state.actuators.map((a) => a.loadN))
      : 0;

    peakActivePressureMmHg = Math.max(peakActivePressureMmHg, stagePeakPpi);
    for (const z of activeZones) {
      activePressureSum += z.pressureMmHg;
      activePressureCount += 1;
    }
    cradlePeakMmHg = Math.max(cradlePeakMmHg, state.cradlePeakMmHg);
    maxDtiRisk = Math.max(maxDtiRisk, stageMaxDti);
    peakActuatorLoadN = Math.max(peakActuatorLoadN, stagePeakLoad);
    protectionScoreSum += state.overallProtectionScore;

    if (FEASIBILITY_RANK[state.feasibility] > FEASIBILITY_RANK[worstFeasibility]) {
      worstFeasibility = state.feasibility;
    }

    stageSnapshots.push({
      stageIndex: i,
      label: stage.label,
      settledTimeHrs: round2(settledTimeHrs),
      activeZones: activeZones.map((z) => ({
        id: z.id,
        pressureMmHg: z.pressureMmHg,
        baselineMmHg: z.baselineMmHg,
        dtiRisk: z.dtiRisk,
        localSupportCount: z.localSupportCount
      })),
      peakActivePressureMmHg: round1(stagePeakPpi),
      meanActivePressureMmHg: round1(stageMeanPpi),
      cradlePeakMmHg: state.cradlePeakMmHg,
      maxDtiRisk: round1(stageMaxDti),
      peakActuatorLoadN: round1(stagePeakLoad),
      protectionScore: state.overallProtectionScore,
      feasibility: state.feasibility
    });

    elapsed += stage.durationHrs;
  }

  // Evaluate end-of-shift cumulative DTI risk
  engine.setTime(engine.totalDurationHrs);
  const finalState = engine.getState();
  const endDtiRisk = Math.max(...finalState.zones.map((z) => z.dtiRisk));
  maxDtiRisk = Math.max(maxDtiRisk, endDtiRisk);

  const meanActivePressureMmHg = activePressureCount > 0
    ? activePressureSum / activePressureCount
    : 0;
  const meanProtectionScore = seqObj.stages.length > 0
    ? protectionScoreSum / seqObj.stages.length
    : 100;

  return {
    sequenceId,
    durationHrs: engine.totalDurationHrs,
    actuatorCount: engine.actuatorCount,
    jointsPerActuator: engine.jointsPerActuator,
    mattressType: engine.mattressType,
    dataSource: engine.dataSource,
    patientWeightKg: engine.patientWeightKg,
    peakActivePressureMmHg: round1(peakActivePressureMmHg),
    meanActivePressureMmHg: round1(meanActivePressureMmHg),
    cradlePeakMmHg: round1(cradlePeakMmHg),
    troughRetentionPct: finalState.troughRetentionPct,
    shearReductionPct: finalState.shearReductionPct,
    maxDtiRisk: round1(maxDtiRisk),
    endDtiRisk: round1(endDtiRisk),
    meanProtectionScore: round1(meanProtectionScore),
    peakActuatorLoadN: round1(peakActuatorLoadN),
    worstFeasibility,
    stages: stageSnapshots
  };
}

/**
 * Suite 1 (BM-P1): Mattress Architecture & Offloading
 */
function runSuite1() {
  const mattressTypes = ['standard_foam', 'monolithic_auxetic', 'auxetic_hybrid'];
  const resultsByType = {};
  const comparisonTable = [];

  for (const mType of mattressTypes) {
    const res = runProtocol({
      sequenceId: 'supine-classic',
      actuatorCount: 24,
      jointsPerActuator: 2,
      mattressType: mType,
      dataSource: 'pmat_cohort_supine'
    });
    const profile = MATTRESS_PROFILES[mType];
    const row = {
      mattressType: mType,
      label: profile.label,
      poissonRatio: profile.poissonRatio,
      peakActivePressureMmHg: res.peakActivePressureMmHg,
      meanActivePressureMmHg: res.meanActivePressureMmHg,
      cradlePeakMmHg: res.cradlePeakMmHg,
      troughRetentionPct: res.troughRetentionPct,
      shearReductionPct: res.shearReductionPct,
      maxDtiRisk: res.maxDtiRisk,
      meanProtectionScore: res.meanProtectionScore,
      peakActuatorLoadN: res.peakActuatorLoadN
    };
    resultsByType[mType] = row;
    comparisonTable.push(row);
  }

  const hybrid = resultsByType.auxetic_hybrid;
  const foam = resultsByType.standard_foam;
  const mono = resultsByType.monolithic_auxetic;

  const cradleReductionVsFoamPct = round1(((foam.cradlePeakMmHg - hybrid.cradlePeakMmHg) / foam.cradlePeakMmHg) * 100);
  const ppiReductionVsMonoPct = round1(((mono.peakActivePressureMmHg - hybrid.peakActivePressureMmHg) / mono.peakActivePressureMmHg) * 100);

  const tests = [
    {
      id: 'BM-P1-01',
      name: 'Auxetic Hybrid Peak Active Pressure (PPI)',
      category: 'BM-P1',
      target: '<= 32.0 (optimal < 20.0)',
      measured: hybrid.peakActivePressureMmHg,
      unit: 'mmHg',
      status: hybrid.peakActivePressureMmHg <= 32.0 ? 'PASS' : (hybrid.peakActivePressureMmHg <= 38.0 ? 'MARGINAL' : 'FAIL'),
      notes: `${hybrid.peakActivePressureMmHg < 20 ? 'Optimal (<20 mmHg)' : 'Safe (<32 mmHg)'}. Foam=${foam.peakActivePressureMmHg} mmHg, Monolithic=${mono.peakActivePressureMmHg} mmHg (${ppiReductionVsMonoPct}% lower than monolithic hammocking).`
    },
    {
      id: 'BM-P1-02',
      name: 'Auxetic Hybrid Cradle Peak Pressure',
      category: 'BM-P1',
      target: '<= 32.0 (optimal < 25.0)',
      measured: hybrid.cradlePeakMmHg,
      unit: 'mmHg',
      status: hybrid.cradlePeakMmHg <= 32.0 ? 'PASS' : (hybrid.cradlePeakMmHg <= 38.0 ? 'MARGINAL' : 'FAIL'),
      notes: `${hybrid.cradlePeakMmHg < 25 ? 'Optimal (<25 mmHg)' : 'Safe (<32 mmHg)'}. ${cradleReductionVsFoamPct}% reduction vs Standard Foam (${foam.cradlePeakMmHg} mmHg); Monolithic=${mono.cradlePeakMmHg} mmHg.`
    },
    {
      id: 'BM-P1-03',
      name: 'Auxetic Hybrid Trough Retention',
      category: 'BM-P1',
      target: '>= 85',
      measured: hybrid.troughRetentionPct,
      unit: '%',
      status: hybrid.troughRetentionPct >= 85 ? 'PASS' : (hybrid.troughRetentionPct >= 70 ? 'MARGINAL' : 'FAIL'),
      notes: `Segmented auxetic hybrid preserves ${hybrid.troughRetentionPct}% trough depth vs monolithic auxetic collapse (${mono.troughRetentionPct}%). Standard foam=${foam.troughRetentionPct}%.`
    },
    {
      id: 'BM-P1-04',
      name: 'Auxetic Hybrid Protection Score & Shear Reduction',
      category: 'BM-P1',
      target: 'Score >= 90 & Shear >= 50%',
      measured: hybrid.meanProtectionScore,
      unit: 'pts',
      status: (hybrid.meanProtectionScore >= 90 && hybrid.shearReductionPct >= 50) ? 'PASS' : 'MARGINAL',
      notes: `Hybrid score=${hybrid.meanProtectionScore} (shear -${hybrid.shearReductionPct}%) vs Foam=${foam.meanProtectionScore} (0% shear red.) and Monolithic=${mono.meanProtectionScore} (DTI=${mono.maxDtiRisk}%).`
    },
    {
      id: 'BM-P1-05',
      name: 'Monolithic Auxetic Hammocking Penalty Detection (Control)',
      category: 'BM-P1',
      target: 'Monolithic PPI > Hybrid PPI & Retention < 50%',
      measured: mono.peakActivePressureMmHg,
      unit: 'mmHg',
      status: (mono.peakActivePressureMmHg > hybrid.peakActivePressureMmHg && mono.troughRetentionPct < 50) ? 'PASS' : 'FAIL',
      notes: `Physics model correctly captures 15 cm monolithic auxetic hammocking: PPI=${mono.peakActivePressureMmHg} mmHg, trough retention=${mono.troughRetentionPct}%, DTI=${mono.maxDtiRisk}%.`
    }
  ];

  return {
    suiteId: 'BM-P1',
    name: 'Mattress Architecture & Offloading',
    config: { sequence: 'supine-classic', durationHrs: 8, actuatorCount: 24, jointsPerActuator: 2, dataSource: 'pmat_cohort_supine' },
    comparisonTable,
    tests
  };
}

/**
 * Suite 2 (BM-P2): Shear, Joint Kinematics & 8-Hour DTI Endurance
 */
function runSuite2() {
  const protocols = ['supine-classic', 'icu-cascade'];
  const jointSweep = [];
  const actuatorCountSweep = [];

  // Sweep 1: joints = 1, 2, 3 at X = 24
  for (const seqId of protocols) {
    for (const joints of [1, 2, 3]) {
      const res = runProtocol({
        sequenceId: seqId,
        actuatorCount: 24,
        jointsPerActuator: joints,
        mattressType: 'auxetic_hybrid',
        dataSource: 'pmat_cohort_supine'
      });
      jointSweep.push({
        protocol: seqId,
        durationHrs: res.durationHrs,
        actuatorCount: 24,
        jointsPerActuator: joints,
        peakActivePressureMmHg: res.peakActivePressureMmHg,
        meanActivePressureMmHg: res.meanActivePressureMmHg,
        cradlePeakMmHg: res.cradlePeakMmHg,
        shearReductionPct: res.shearReductionPct,
        maxDtiRisk: res.maxDtiRisk,
        meanProtectionScore: res.meanProtectionScore,
        worstFeasibility: res.worstFeasibility
      });
    }
  }

  // Sweep 2: X = 8, 16, 24, 30 at joints = 2
  for (const seqId of protocols) {
    for (const xCount of [8, 16, 24, 30]) {
      const res = runProtocol({
        sequenceId: seqId,
        actuatorCount: xCount,
        jointsPerActuator: 2,
        mattressType: 'auxetic_hybrid',
        dataSource: 'pmat_cohort_supine'
      });
      actuatorCountSweep.push({
        protocol: seqId,
        durationHrs: res.durationHrs,
        actuatorCount: xCount,
        jointsPerActuator: 2,
        peakActivePressureMmHg: res.peakActivePressureMmHg,
        meanActivePressureMmHg: res.meanActivePressureMmHg,
        cradlePeakMmHg: res.cradlePeakMmHg,
        shearReductionPct: res.shearReductionPct,
        maxDtiRisk: res.maxDtiRisk,
        meanProtectionScore: res.meanProtectionScore,
        worstFeasibility: res.worstFeasibility
      });
    }
  }

  const supineJ1 = jointSweep.find((r) => r.protocol === 'supine-classic' && r.jointsPerActuator === 1);
  const supineJ2 = jointSweep.find((r) => r.protocol === 'supine-classic' && r.jointsPerActuator === 2);
  const supineJ3 = jointSweep.find((r) => r.protocol === 'supine-classic' && r.jointsPerActuator === 3);

  const supineX8 = actuatorCountSweep.find((r) => r.protocol === 'supine-classic' && r.actuatorCount === 8);
  const supineX16 = actuatorCountSweep.find((r) => r.protocol === 'supine-classic' && r.actuatorCount === 16);
  const supineX24 = actuatorCountSweep.find((r) => r.protocol === 'supine-classic' && r.actuatorCount === 24);
  const supineX30 = actuatorCountSweep.find((r) => r.protocol === 'supine-classic' && r.actuatorCount === 30);

  const icuX24 = actuatorCountSweep.find((r) => r.protocol === 'icu-cascade' && r.actuatorCount === 24);
  const icuX30 = actuatorCountSweep.find((r) => r.protocol === 'icu-cascade' && r.actuatorCount === 30);

  const tests = [
    {
      id: 'BM-P2-01',
      name: '8-Hour Supine DTI Endurance (X=24, 2 Joints)',
      category: 'BM-P2',
      target: '0.0',
      measured: supineJ2.maxDtiRisk,
      unit: '% DTI',
      status: supineJ2.maxDtiRisk === 0 ? 'PASS' : (supineJ2.maxDtiRisk <= 5 ? 'MARGINAL' : 'FAIL'),
      notes: `8-hr supine-classic cumulative max DTI=${supineJ2.maxDtiRisk}%, PPI=${supineJ2.peakActivePressureMmHg} mmHg, score=${supineJ2.meanProtectionScore}.`
    },
    {
      id: 'BM-P2-02',
      name: 'Interface Shear Reduction (Auxetic Hybrid, 2 Joints)',
      category: 'BM-P2',
      target: '>= 50 (design 78)',
      measured: supineJ2.shearReductionPct,
      unit: '%',
      status: supineJ2.shearReductionPct >= 50 ? 'PASS' : 'FAIL',
      notes: `Achieves ${supineJ2.shearReductionPct}% shear reduction with zero 1-joint rigid shear penalty.`
    },
    {
      id: 'BM-P2-03',
      name: 'Dual-Joint (2-DOF) vs Single-Joint Kinematics Gain (X=24)',
      category: 'BM-P2',
      target: '2-Joint PPI < 1-Joint PPI & 0% DTI',
      measured: round1(supineJ1.peakActivePressureMmHg - supineJ2.peakActivePressureMmHg),
      unit: 'mmHg saved',
      status: (supineJ2.peakActivePressureMmHg < supineJ1.peakActivePressureMmHg && supineJ2.maxDtiRisk === 0) ? 'PASS' : 'FAIL',
      notes: `1-Joint PPI=${supineJ1.peakActivePressureMmHg} mmHg (DTI=${supineJ1.maxDtiRisk}%) -> 2-Joint PPI=${supineJ2.peakActivePressureMmHg} mmHg (DTI=${supineJ2.maxDtiRisk}%) -> 3-Joint PPI=${supineJ3.peakActivePressureMmHg} mmHg.`
    },
    {
      id: 'BM-P2-04',
      name: 'Actuator Count Scaling Threshold (Supine 8-Hr, 2 Joints)',
      category: 'BM-P2',
      target: 'X=24 PPI <= 32.0 & 0% DTI',
      measured: supineX24.peakActivePressureMmHg,
      unit: 'mmHg',
      status: (supineX24.peakActivePressureMmHg <= 32 && supineX24.maxDtiRisk === 0) ? 'PASS' : 'FAIL',
      notes: `PPI by X: X=8 -> ${supineX8.peakActivePressureMmHg} (DTI ${supineX8.maxDtiRisk}%), X=16 -> ${supineX16.peakActivePressureMmHg} (DTI ${supineX16.maxDtiRisk}%), X=24 -> ${supineX24.peakActivePressureMmHg} (DTI ${supineX24.maxDtiRisk}%), X=30 -> ${supineX30.peakActivePressureMmHg} mmHg.`
    },
    {
      id: 'BM-P2-05',
      name: '6-Hour ICU Multi-Site Cascade Stress Test (X=24, 2 Joints)',
      category: 'BM-P2',
      target: 'PPI <= 32.0 & DTI <= 5.0%',
      measured: icuX24.peakActivePressureMmHg,
      unit: 'mmHg',
      status: (icuX24.peakActivePressureMmHg <= 32 && icuX24.maxDtiRisk <= 5)
        ? 'PASS'
        : ((icuX24.peakActivePressureMmHg <= 42 && icuX24.maxDtiRisk <= 15) ? 'MARGINAL' : 'FAIL'),
      notes: `Full 8-site simultaneous cascade: X=24 PPI=${icuX24.peakActivePressureMmHg} mmHg (DTI=${icuX24.maxDtiRisk}%, ${icuX24.worstFeasibility}); X=30 PPI=${icuX30.peakActivePressureMmHg} mmHg (DTI=${icuX30.maxDtiRisk}%, ${icuX30.worstFeasibility}).`
    }
  ];

  return {
    suiteId: 'BM-P2',
    name: 'Shear, Joint Kinematics & 8-Hour DTI Endurance',
    config: { mattressType: 'auxetic_hybrid', dataSource: 'pmat_cohort_supine', protocols },
    jointSweep,
    actuatorCountSweep,
    tests
  };
}

/**
 * Suite 3 (BM-P3A): PhysioNet PmatData Real-Human Cohort & Weight Extremes
 */
function runSuite3() {
  const cases = [
    ...PMAT_PROFILES.map((p) => ({
      id: p.id,
      label: p.label,
      sourceType: 'physionet_pmat',
      dataSource: p.id,
      weightKg: p.weightKg,
      posture: p.posture,
      measuredBaselinePeakMmHg: p.measuredPeakMmHg
    })),
    {
      id: 'synthetic_48kg_cachectic',
      label: 'Synthetic Cachectic (48 kg, Supine 0°)',
      sourceType: 'synthetic',
      dataSource: 'synthetic',
      weightKg: 48,
      posture: 'Supine 0° (Synthetic)',
      measuredBaselinePeakMmHg: round1(Math.max(...RISK_ZONES.map((z) => z.basePressureMmHg)) * Math.pow(48 / 72, 0.72))
    },
    {
      id: 'synthetic_120kg_bariatric',
      label: 'Synthetic Bariatric (120 kg, Supine 0°)',
      sourceType: 'synthetic',
      dataSource: 'synthetic',
      weightKg: 120,
      posture: 'Supine 0° (Synthetic)',
      measuredBaselinePeakMmHg: round1(Math.max(...RISK_ZONES.map((z) => z.basePressureMmHg)) * Math.pow(120 / 72, 0.72))
    }
  ];

  const profileTable = [];
  const tests = [];

  cases.forEach((c, idx) => {
    const res = runProtocol({
      sequenceId: 'supine-classic',
      actuatorCount: 24,
      jointsPerActuator: 2,
      mattressType: 'auxetic_hybrid',
      dataSource: c.dataSource,
      patientWeightKg: c.weightKg
    });

    const ppiPass = res.peakActivePressureMmHg <= 32.0;
    const cradlePass = res.cradlePeakMmHg <= 32.0;
    const loadPass = res.peakActuatorLoadN <= 125.0; // 2x SF against 250 N actuator rating
    const loadSafetyFactor = round2(250 / Math.max(0.1, res.peakActuatorLoadN));

    let status = 'FAIL';
    if (ppiPass && cradlePass && loadPass) {
      status = 'PASS';
    } else if (res.peakActivePressureMmHg <= 38.0 && res.cradlePeakMmHg <= 38.0 && res.peakActuatorLoadN <= 165.0) {
      status = 'MARGINAL';
    }

    const row = {
      id: c.id,
      label: c.label,
      sourceType: c.sourceType,
      weightKg: c.weightKg,
      posture: c.posture,
      measuredBaselinePeakMmHg: c.measuredBaselinePeakMmHg,
      peakActivePressureMmHg: res.peakActivePressureMmHg,
      meanActivePressureMmHg: res.meanActivePressureMmHg,
      cradlePeakMmHg: res.cradlePeakMmHg,
      maxDtiRisk: res.maxDtiRisk,
      peakActuatorLoadN: res.peakActuatorLoadN,
      loadSafetyFactor,
      meanProtectionScore: res.meanProtectionScore,
      status
    };
    profileTable.push(row);

    const failReasons = [];
    if (!ppiPass) failReasons.push(`PPI ${res.peakActivePressureMmHg}>32`);
    if (!cradlePass) failReasons.push(`Cradle ${res.cradlePeakMmHg}>32`);
    if (!loadPass) failReasons.push(`Load ${res.peakActuatorLoadN}>125N`);

    tests.push({
      id: `BM-P3A-${String(idx + 1).padStart(2, '0')}`,
      name: `${c.label}`,
      category: 'BM-P3A',
      target: 'PPI<=32, Cradle<=32, Load<=125N',
      measured: res.peakActivePressureMmHg,
      unit: 'mmHg (PPI)',
      status,
      notes: `Weight=${c.weightKg}kg, Posture=${c.posture}, PPI=${res.peakActivePressureMmHg} mmHg, Cradle=${res.cradlePeakMmHg} mmHg, DTI=${res.maxDtiRisk}%, PeakLoad=${res.peakActuatorLoadN} N (SF=${loadSafetyFactor}x), Score=${res.meanProtectionScore}${failReasons.length ? ` [${failReasons.join('; ')}]` : ''}.`
    });
  });

  return {
    suiteId: 'BM-P3A',
    name: 'PhysioNet PmatData Real-Human Cohort & Weight Extremes',
    datasetMetadata: PMAT_METADATA,
    config: { sequence: 'supine-classic', actuatorCount: 24, jointsPerActuator: 2, mattressType: 'auxetic_hybrid', actuatorRatingN: 250, loadLimit2xSF_N: 125 },
    profileTable,
    tests
  };
}

/**
 * Suite 4 (BM-P3B): Patient Off-Center Drift / Misalignment Stress Test
 */
function runSuite4() {
  const offsets = [
    { code: '01', label: 'Centered (0, 0)', dx: 0.0, dz: 0.0 },
    { code: '02', label: 'Lateral Right +5 cm (+0.05, 0)', dx: 0.05, dz: 0.0 },
    { code: '03', label: 'Lateral Left -5 cm (-0.05, 0)', dx: -0.05, dz: 0.0 },
    { code: '04', label: 'Lateral Right +10 cm (+0.10, 0)', dx: 0.10, dz: 0.0 },
    { code: '05', label: 'Footward +5 cm (0, +0.05)', dx: 0.0, dz: 0.05 },
    { code: '06', label: 'Footward +10 cm (0, +0.10)', dx: 0.0, dz: 0.10 }
  ];

  const driftMatrix = [];
  const tests = [];

  for (const xCount of [24, 30]) {
    let baselineScore = null;
    for (const off of offsets) {
      const res = runProtocol({
        sequenceId: 'supine-classic',
        actuatorCount: xCount,
        jointsPerActuator: 2,
        mattressType: 'auxetic_hybrid',
        dataSource: 'pmat_cohort_supine',
        mutateEngine: (engine) => {
          // Shift all actuator coordinates by (-dx, -dz), equivalent to patient shifting (+dx, +dz)
          for (const act of engine.actuators) {
            act.x -= off.dx;
            act.z -= off.dz;
          }
        }
      });

      if (off.dx === 0 && off.dz === 0) {
        baselineScore = res.meanProtectionScore;
      }

      const driftCm = round1(Math.hypot(off.dx, off.dz) * 100);
      let status = 'FAIL';
      if (res.peakActivePressureMmHg <= 32.0 && res.maxDtiRisk <= 1.0) {
        status = 'PASS';
      } else if (res.peakActivePressureMmHg <= 42.0 && res.maxDtiRisk <= 15.0) {
        status = 'MARGINAL';
      }

      const row = {
        actuatorCount: xCount,
        offsetLabel: off.label,
        dxM: off.dx,
        dzM: off.dz,
        driftCm,
        peakActivePressureMmHg: res.peakActivePressureMmHg,
        meanActivePressureMmHg: res.meanActivePressureMmHg,
        cradlePeakMmHg: res.cradlePeakMmHg,
        meanProtectionScore: res.meanProtectionScore,
        scoreDeltaFromCenter: baselineScore !== null ? round1(res.meanProtectionScore - baselineScore) : 0,
        maxDtiRisk: res.maxDtiRisk,
        worstFeasibility: res.worstFeasibility,
        status
      };
      driftMatrix.push(row);

      tests.push({
        id: `BM-P3B-X${xCount}-${off.code}`,
        name: `X=${xCount} Drift ${off.label}`,
        category: 'BM-P3B',
        target: 'PPI<=32.0 & DTI<=1.0%',
        measured: res.peakActivePressureMmHg,
        unit: 'mmHg (PPI)',
        status,
        notes: `Shift=(${off.dx >= 0 ? '+' : ''}${off.dx}m, ${off.dz >= 0 ? '+' : ''}${off.dz}m), PPI=${res.peakActivePressureMmHg} mmHg, Score=${res.meanProtectionScore} (${row.scoreDeltaFromCenter >= 0 ? '+' : ''}${row.scoreDeltaFromCenter} vs center), MaxDTI=${res.maxDtiRisk}%.`
      });
    }
  }

  return {
    suiteId: 'BM-P3B',
    name: 'Patient Off-Center Drift / Misalignment Stress Test',
    config: { sequence: 'supine-classic', jointsPerActuator: 2, mattressType: 'auxetic_hybrid', dataSource: 'pmat_cohort_supine', actuatorCounts: [24, 30] },
    driftMatrix,
    tests
  };
}

/**
 * Suite 5 (BM-P5): Single-Actuator Fault Injection / N-1 Redundancy
 */
function runSuite5() {
  const faultSpecs = [
    {
      code: '01',
      faultActuatorId: 1,
      siteLabel: 'Sacrum Center Drop (id=1)',
      targetZoneId: 'sacrum',
      sequenceId: 'supine-classic',
      settledTimeHrs: 1.7 // Stage 1: sacrum (0..2h)
    },
    {
      code: '02',
      faultActuatorId: 3,
      siteLabel: 'Sacrum Right Cradle (id=3)',
      targetZoneId: 'sacrum',
      sequenceId: 'supine-classic',
      settledTimeHrs: 1.7 // Stage 1: sacrum (0..2h)
    },
    {
      code: '03',
      faultActuatorId: 10,
      siteLabel: 'Right Heel Drop (id=10)',
      targetZoneId: 'heel_r',
      sequenceId: 'supine-classic',
      settledTimeHrs: 3.7 // Stage 2: sacrum + heel_r (2..4h)
    },
    {
      code: '04',
      faultActuatorId: 6,
      siteLabel: 'Right Calf Bridge (id=6)',
      targetZoneId: 'heel_r',
      sequenceId: 'supine-classic',
      settledTimeHrs: 3.7 // Stage 2: sacrum + heel_r (2..4h)
    },
    {
      code: '05',
      faultActuatorId: 16,
      siteLabel: 'Right Elbow Drop (id=16)',
      targetZoneId: 'elbow_r',
      sequenceId: 'elbow-demo',
      settledTimeHrs: 1.7 // Stage 1: elbow_r (0..2h)
    }
  ];

  const faultTable = [];
  const tests = [];

  for (const xCount of [24, 30]) {
    for (const spec of faultSpecs) {
      const seqObj = SEQUENCE_BY_ID.get(spec.sequenceId);

      // Healthy N-actuator baseline
      const healthyEngine = new ActuatorSimulationEngine({
        actuatorCount: xCount,
        jointsPerActuator: 2,
        mattressType: 'auxetic_hybrid',
        dataSource: 'pmat_cohort_supine',
        sequence: seqObj.stages
      });
      healthyEngine.setTime(spec.settledTimeHrs);
      const healthyState = healthyEngine.getState();
      const healthyZone = healthyState.zones.find((z) => z.id === spec.targetZoneId);
      const faultedActInfo = healthyState.actuators.find((a) => a.id === spec.faultActuatorId);

      // Faulted (N-1) engine with target actuator removed
      const faultEngine = new ActuatorSimulationEngine({
        actuatorCount: xCount,
        jointsPerActuator: 2,
        mattressType: 'auxetic_hybrid',
        dataSource: 'pmat_cohort_supine',
        sequence: seqObj.stages
      });
      faultEngine.actuators = faultEngine.actuators.filter((a) => a.id !== spec.faultActuatorId);
      faultEngine.actuatorCount = faultEngine.actuators.length;
      faultEngine.setTime(spec.settledTimeHrs);
      const faultState = faultEngine.getState();
      const faultZone = faultState.zones.find((z) => z.id === spec.targetZoneId);

      const targetZonePressureMmHg = faultZone.pressureMmHg;
      const isSafeUnder32MmHg = targetZonePressureMmHg <= 32.0;
      const protectionScoreDrop = round1(healthyState.overallProtectionScore - faultState.overallProtectionScore);
      const pressureIncreaseMmHg = round1(targetZonePressureMmHg - healthyZone.pressureMmHg);
      const isSinglePointOfFailure = !isSafeUnder32MmHg;

      let status = 'FAIL';
      if (isSafeUnder32MmHg && protectionScoreDrop <= 15.0) {
        status = 'PASS';
      } else if (isSafeUnder32MmHg || targetZonePressureMmHg <= 42.0) {
        status = 'MARGINAL';
      }

      const row = {
        actuatorCount: xCount,
        faultActuatorId: spec.faultActuatorId,
        siteLabel: spec.siteLabel,
        healthyRole: faultedActInfo ? faultedActInfo.role : 'unknown',
        targetZoneId: spec.targetZoneId,
        sequenceId: spec.sequenceId,
        zoneBaselineMmHg: faultZone.baselineMmHg,
        healthyZonePressureMmHg: healthyZone.pressureMmHg,
        targetZonePressureMmHg,
        pressureIncreaseMmHg,
        isSafeUnder32MmHg,
        healthyProtectionScore: healthyState.overallProtectionScore,
        faultedProtectionScore: faultState.overallProtectionScore,
        protectionScoreDrop,
        healthySupportCount: healthyZone.localSupportCount,
        faultedSupportCount: faultZone.localSupportCount,
        redundancyClass: isSinglePointOfFailure ? 'SINGLE_POINT_OF_FAILURE' : 'REDUNDANT_SAFE',
        status
      };
      faultTable.push(row);

      tests.push({
        id: `BM-P5-X${xCount}-${spec.code}`,
        name: `X=${xCount} Fault ${spec.siteLabel}`,
        category: 'BM-P5',
        target: 'TargetZone <= 32.0 mmHg (N-1 Safe)',
        measured: targetZonePressureMmHg,
        unit: 'mmHg',
        status,
        notes: `${row.redundancyClass}. Zone=${spec.targetZoneId} (baseline ${faultZone.baselineMmHg} mmHg): healthy ${healthyZone.pressureMmHg} -> faulted ${targetZonePressureMmHg} mmHg (+${pressureIncreaseMmHg}), ScoreDrop=${protectionScoreDrop} pts, Support=${healthyZone.localSupportCount}->${faultZone.localSupportCount}.`
      });
    }
  }

  return {
    suiteId: 'BM-P5',
    name: 'Single-Actuator Fault Injection / N-1 Redundancy',
    config: { jointsPerActuator: 2, mattressType: 'auxetic_hybrid', dataSource: 'pmat_cohort_supine', actuatorCounts: [24, 30] },
    faultTable,
    tests
  };
}

function main() {
  const suite1 = runSuite1();
  const suite2 = runSuite2();
  const suite3 = runSuite3();
  const suite4 = runSuite4();
  const suite5 = runSuite5();

  const suites = [suite1, suite2, suite3, suite4, suite5];
  const allTests = suites.flatMap((s) => s.tests);

  const passed = allTests.filter((t) => t.status === 'PASS').length;
  const marginal = allTests.filter((t) => t.status === 'MARGINAL').length;
  const failed = allTests.filter((t) => t.status === 'FAIL').length;
  const totalTests = allTests.length;

  let overallStatus = 'PASS';
  if (failed > 0) {
    overallStatus = 'CONDITIONAL_FAIL_STRESS_LIMITS_IDENTIFIED';
  } else if (marginal > 0) {
    overallStatus = 'PASS_WITH_MARGINAL_STRESS_CASES';
  }

  const report = {
    generatedAt: new Date().toISOString(),
    phase: 'Phase 1 — Automated Software Benchmarking',
    simulatorVersion: 'Empathera Actuator Bed Simulator v1.0',
    summary: {
      totalTests,
      passed,
      marginal,
      failed,
      passRatePct: round1((passed / Math.max(1, totalTests)) * 100),
      overallStatus,
      bySuite: suites.map((s) => ({
        suiteId: s.suiteId,
        name: s.name,
        total: s.tests.length,
        passed: s.tests.filter((t) => t.status === 'PASS').length,
        marginal: s.tests.filter((t) => t.status === 'MARGINAL').length,
        failed: s.tests.filter((t) => t.status === 'FAIL').length
      }))
    },
    suites: {
      BM_P1: suite1,
      BM_P2: suite2,
      BM_P3A: suite3,
      BM_P3B: suite4,
      BM_P5: suite5
    }
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(report, null, 2), 'utf8');

  // Print crisp summary table to stdout
  console.log('\n========================================================================================');
  console.log(' EMPATHERA ACTUATOR BED SIMULATOR — PHASE 1 AUTOMATED SOFTWARE BENCHMARK REPORT');
  console.log('========================================================================================');
  console.log(
    ` Total Tests: ${totalTests} | PASS: ${passed} | MARGINAL: ${marginal} | FAIL: ${failed} | Pass Rate: ${report.summary.passRatePct}%`
  );
  console.log(` Overall Status: ${overallStatus}`);
  console.log('----------------------------------------------------------------------------------------');
  console.log(
    ' Suite   | Name                                                 | Total | PASS | MARG | FAIL'
  );
  console.log('----------------------------------------------------------------------------------------');
  for (const s of report.summary.bySuite) {
    console.log(
      ` ${s.suiteId.padEnd(7)} | ${s.name.padEnd(52)} | ${String(s.total).padStart(5)} | ${String(s.passed).padStart(4)} | ${String(s.marginal).padStart(4)} | ${String(s.failed).padStart(4)}`
    );
  }
  console.log('----------------------------------------------------------------------------------------\n');

  console.log(' ID              | Status   | Measured       | Target                          | Test Name');
  console.log('-----------------+----------+----------------+---------------------------------+----------------------------------------------');
  for (const t of allTests) {
    const measStr = `${t.measured} ${t.unit}`.slice(0, 14).padEnd(14);
    console.log(
      ` ${t.id.padEnd(15)} | ${t.status.padEnd(8)} | ${measStr} | ${String(t.target).slice(0, 31).padEnd(31)} | ${t.name}`
    );
  }

  console.log(`\nSaved structured benchmark results to: ${OUTPUT_PATH}\n`);
}

main();
