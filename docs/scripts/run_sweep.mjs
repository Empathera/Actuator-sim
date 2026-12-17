import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ActuatorSimulationEngine } from '../../src/simulation/actuatorEngine.js';
import {
  BED_DIMS,
  DEFAULT_PATIENT,
  RISK_ZONES,
  PRESET_SEQUENCES
} from '../../src/simulation/patientBiometrics.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outPath = path.resolve(__dirname, '../data/sweep_results.json');

function avg(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

function feasibilityRank(f) {
  if (f === 'insufficient') return 2;
  if (f === 'marginal') return 1;
  return 0;
}

function rankToFeasibility(r) {
  if (r === 2) return 'insufficient';
  if (r === 1) return 'marginal';
  return 'optimal';
}

function runSequenceEvaluation({ actuatorCount, jointsPerActuator, patientWeightKg, stages }) {
  const engine = new ActuatorSimulationEngine({
    actuatorCount,
    jointsPerActuator,
    patientWeightKg,
    sequence: stages
  });

  const stageScores = [];
  const stagePeakPressures = [];
  const stageMeanPressures = [];
  const stagePerfusions = [];
  let maxDti = 0;
  let worstFeasRank = 0;

  let elapsed = 0;
  for (const stage of stages) {
    // Evaluate steady-state performance 0.85 into the stage (after actuator ramp-in settles)
    const sampleT = elapsed + stage.durationHrs * 0.85;
    engine.setTime(sampleT);
    const st = engine.getState();

    stageScores.push(st.overallProtectionScore);
    worstFeasRank = Math.max(worstFeasRank, feasibilityRank(st.feasibility));

    const active = st.zones.filter((z) => z.isActiveRisk);
    if (active.length) {
      stagePeakPressures.push(Math.max(...active.map((z) => z.pressureMmHg)));
      stageMeanPressures.push(avg(active.map((z) => z.pressureMmHg)));
      stagePerfusions.push(avg(active.map((z) => z.perfusionPct)));
    }
    for (const z of st.zones) {
      maxDti = Math.max(maxDti, z.dtiRisk);
    }
    elapsed += stage.durationHrs;
  }

  // Also capture end-of-sequence DTI risk right before cycle wrap
  engine.setTime(Math.max(0.05, elapsed - 0.02));
  const endSt = engine.getState();
  for (const z of endSt.zones) {
    maxDti = Math.max(maxDti, z.dtiRisk);
  }

  return {
    actuatorCount,
    jointsPerActuator,
    meanProtectionScore: Number(avg(stageScores).toFixed(1)),
    worstStageProtectionScore: Number(Math.min(...stageScores).toFixed(1)),
    peakActivePressureMmHg: Number(Math.max(...stagePeakPressures).toFixed(1)),
    meanActivePressureMmHg: Number(avg(stageMeanPressures).toFixed(1)),
    meanPerfusionPct: Number(avg(stagePerfusions).toFixed(1)),
    maxFinalDtiRisk: Number(maxDti.toFixed(1)),
    worstFeasibility: rankToFeasibility(worstFeasRank)
  };
}

// 1. Actuator Count Sweep (X = 4..36, step 2) across all 3 preset sequences
const actuatorSweep = {};
for (const preset of PRESET_SEQUENCES) {
  const rows = [];
  for (let x = 4; x <= 36; x += 2) {
    rows.push(
      runSequenceEvaluation({
        actuatorCount: x,
        jointsPerActuator: 2,
        patientWeightKg: DEFAULT_PATIENT.weightKg,
        stages: preset.stages
      })
    );
  }
  actuatorSweep[preset.id] = {
    name: preset.name,
    description: preset.description,
    rows
  };
}

// 2. Ball & Joint Ablation (1, 2, 3 joints at X = 24)
const jointAblation = {};
for (const preset of PRESET_SEQUENCES) {
  const rows = [];
  for (const joints of [1, 2, 3]) {
    const res = runSequenceEvaluation({
      actuatorCount: 24,
      jointsPerActuator: joints,
      patientWeightKg: DEFAULT_PATIENT.weightKg,
      stages: preset.stages
    });
    const meta =
      joints === 1
        ? {
            maxTiltDeg: 14,
            shearPenaltyMmHg: 7.0,
            motorsPerActuator: 1,
            bucklingRisk: 'None',
            padSelfAlignment: 'Rigid (High Edge Shear)'
          }
        : joints === 2
          ? {
              maxTiltDeg: 24,
              shearPenaltyMmHg: 0.0,
              motorsPerActuator: 3,
              bucklingRisk: 'Low (2-Joint Parallel/Gimbal)',
              padSelfAlignment: 'Passive Self-Aligning Ball Tip'
            }
          : {
              maxTiltDeg: 28,
              shearPenaltyMmHg: -1.5,
              motorsPerActuator: 5,
              bucklingRisk: 'Moderate-High if Serial Passive',
              padSelfAlignment: 'Articulated Dual-Link (+Marginal Gain)'
            };
    rows.push({ ...res, ...meta });
  }
  jointAblation[preset.id] = rows;
}

// 3. 8-Hour Time-Series Comparison on Classic Supine Progression
// Static Hospital Mattress (no offloading) vs Empathera X=8, X=16, X=24, X=32
const classicStages = PRESET_SEQUENCES.find((p) => p.id === 'supine-classic').stages;
const timeGrid = [];
for (let t = 0; t <= 7.75 + 1e-6; t += 0.25) {
  timeGrid.push(Number(t.toFixed(2)));
}

function simulateTimeSeries(actuatorCount) {
  const eng = new ActuatorSimulationEngine({
    actuatorCount,
    jointsPerActuator: 2,
    patientWeightKg: DEFAULT_PATIENT.weightKg,
    sequence: classicStages
  });
  return timeGrid.map((t) => {
    if (t > 0) eng.setTime(t);
    const st = eng.getState();
    const sacrum = st.zones.find((z) => z.id === 'sacrum');
    const heelR = st.zones.find((z) => z.id === 'heel_r');
    return {
      timeHrs: t,
      sacrumPressureMmHg: sacrum.pressureMmHg,
      sacrumDtiRisk: sacrum.dtiRisk,
      heelRPressureMmHg: heelR.pressureMmHg,
      heelRDtiRisk: heelR.dtiRisk,
      maxZoneDtiRisk: Math.max(...st.zones.map((z) => z.dtiRisk)),
      protectionScore: st.overallProtectionScore
    };
  });
}

function simulateStaticMattressSeries() {
  // Uses exact same Gefen/Reswick-Rogers DTI accumulation equation on unmanaged baseline pressures
  const dtiByZone = new Map(RISK_ZONES.map((z) => [z.id, 0]));
  const dt = 0.25;
  const rows = [];

  for (const t of timeGrid) {
    // Determine active stage at time t
    let elapsed = 0;
    let activeStage = classicStages[0];
    for (const s of classicStages) {
      elapsed += s.durationHrs;
      if (t < elapsed) {
        activeStage = s;
        break;
      }
      activeStage = s;
    }
    const activeSet = new Set(activeStage.zones);

    if (t > 0) {
      for (const z of RISK_ZONES) {
        const cur = dtiByZone.get(z.id);
        if (activeSet.has(z.id)) {
          const p = z.basePressureMmHg;
          const excess = (p - DEFAULT_PATIENT.capillaryClosingMmHg) / 28;
          const sigmoid = 1 / (1 + Math.exp(-(p - 48) / 10));
          const rate = (10 + 55 * sigmoid) * Math.pow(excess, 1.35);
          dtiByZone.set(z.id, Math.min(100, Number((cur + rate * dt).toFixed(1))));
        } else {
          dtiByZone.set(z.id, Math.max(0, Number((cur - 6.0 * dt).toFixed(1))));
        }
      }
    }

    rows.push({
      timeHrs: t,
      sacrumPressureMmHg: activeSet.has('sacrum') ? 88 : 16,
      sacrumDtiRisk: dtiByZone.get('sacrum'),
      heelRPressureMmHg: activeSet.has('heel_r') ? 96 : 16,
      heelRDtiRisk: dtiByZone.get('heel_r'),
      maxZoneDtiRisk: Math.max(...dtiByZone.values())
    });
  }
  return rows;
}

const timeSeries8hr = {
  staticMattress: simulateStaticMattressSeries(),
  x8: simulateTimeSeries(8),
  x16: simulateTimeSeries(16),
  x24: simulateTimeSeries(24),
  x32: simulateTimeSeries(32)
};

// 4. Actuator Placement Coordinates (36 sites) & Patient Weight Motor Sizing
const engine36 = new ActuatorSimulationEngine({ actuatorCount: 36, jointsPerActuator: 2 });
const placementSites = engine36.getState().actuators.map((a, idx) => ({
  id: a.id,
  x: a.x,
  z: a.z,
  tier: idx < 8 ? '1-8' : idx < 16 ? '9-16' : idx < 24 ? '17-24' : '25-36'
}));

const weightLoadSizing = [50, 72, 100, 120].map((kg) => {
  const eng = new ActuatorSimulationEngine({
    actuatorCount: 24,
    jointsPerActuator: 2,
    patientWeightKg: kg,
    sequence: classicStages
  });
  // Evaluate peak loads during Sacrum + Both Heels (Stage 3, t=5.0 hrs)
  eng.setTime(5.0);
  const st = eng.getState();
  const loads = st.actuators.map((a) => a.loadN);
  const peakLoadN = Math.max(...loads);
  const meanActiveLoadN = avg(st.actuators.filter((a) => a.role !== 'neutral').map((a) => a.loadN));
  return {
    weightKg: kg,
    totalBodyForceN: Number((kg * 9.81).toFixed(1)),
    peakActuatorLoadN: Number(peakLoadN.toFixed(1)),
    meanCradleLoadN: Number(meanActiveLoadN.toFixed(1)),
    recommendedRatedForceN: Math.ceil((peakLoadN * 2.0) / 25) * 25 // 2.0x medical safety factor
  };
});

const payload = {
  generatedAt: new Date().toISOString(),
  bedDims: BED_DIMS,
  defaultPatient: DEFAULT_PATIENT,
  riskZones: RISK_ZONES,
  actuatorSweep,
  jointAblation,
  timeSeries8hr,
  placementSites,
  weightLoadSizing
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
console.log('Wrote sweep data to:', outPath);
