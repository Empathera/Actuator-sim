import { PRESET_SEQUENCES } from './simulation/patientBiometrics.js';
import { ActuatorSimulationEngine } from './simulation/actuatorEngine.js';
import { BedScene3D } from './scene/bedScene.js';
import { drawCrossSection } from './ui/crossSection2D.js';
import { initControls } from './ui/controls.js';

function resolveDefaultStages() {
  if (Array.isArray(PRESET_SEQUENCES)) {
    return PRESET_SEQUENCES[1]?.stages ?? PRESET_SEQUENCES[0]?.stages ?? [];
  }
  const values = Object.values(PRESET_SEQUENCES || {});
  return values[1]?.stages ?? values[0]?.stages ?? [];
}

function bootstrap() {
  const viewportEl = document.getElementById('viewport-3d');
  const crossSectionCanvas = document.getElementById('cross-section-canvas');

  if (!viewportEl || !crossSectionCanvas) {
    throw new Error('Required DOM containers (#viewport-3d, #cross-section-canvas) were not found.');
  }

  const defaultSequence = resolveDefaultStages();

  const engine = new ActuatorSimulationEngine({
    actuatorCount: 24,
    jointsPerActuator: 2,
    patientWeightKg: 72,
    sequence: defaultSequence
  });

  const scene3d = new BedScene3D(viewportEl);
  scene3d.setMattressOpacity(0.62);
  scene3d.setHeatmapEnabled(true);
  scene3d.setPatientVisible(true);

  const sampleFn = (x, z) => engine.sampleMattressDisplacement(x, z);

  const controls = initControls({
    engine,
    scene3d,
    onFocusZoneChange: () => {
      const state = engine.getState();
      drawCrossSection(crossSectionCanvas, state, sampleFn, controls.getFocusZoneId());
    }
  });

  let lastFrameMs = performance.now();
  let rafId = 0;

  function frame(nowMs) {
    const dtSec = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (controls.isPlaying()) {
      const dtSimHours = dtSec * controls.getPlaybackSpeed();
      engine.step(dtSimHours);
    }

    const state = engine.getState();
    scene3d.update(state, sampleFn);
    drawCrossSection(crossSectionCanvas, state, sampleFn, controls.getFocusZoneId());
    controls.syncUI(state);

    rafId = requestAnimationFrame(frame);
  }

  // Initial synchronous render before first rAF tick
  const initialState = engine.getState();
  scene3d.update(initialState, sampleFn);
  drawCrossSection(crossSectionCanvas, initialState, sampleFn, controls.getFocusZoneId());
  controls.syncUI(initialState);

  rafId = requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
    scene3d.dispose?.();
  });
}

bootstrap();
