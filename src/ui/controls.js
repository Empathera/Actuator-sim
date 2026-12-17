import { RISK_ZONES, PRESET_SEQUENCES } from '../simulation/patientBiometrics.js';
import { PMAT_PROFILES, getPmatProfileById } from '../simulation/pmatDataset.js';

const CAPILLARY_THRESHOLD_MMHG = 32;
const TELEMETRY_MAX_MMHG = 64;
const UI_SYNC_INTERVAL_MS = 80; // ~12.5 Hz DOM sync
const BASE_SIM_HRS_PER_SEC = 0.35; // 1x speed: 8 hrs in ~23s

function normalizeZonesList(rawZones) {
  if (!rawZones) return [];
  if (Array.isArray(rawZones)) {
    return rawZones.map((z) => ({
      id: z.id,
      name: z.name || z.label || z.id,
      shortName: z.shortName || z.chipLabel || z.name || z.id,
      x: Number(z.x ?? 0),
      z: Number(z.z ?? 0)
    }));
  }
  return Object.entries(rawZones).map(([id, z]) => ({
    id,
    name: z.name || z.label || id,
    shortName: z.shortName || z.chipLabel || z.name || id,
    x: Number(z.x ?? 0),
    z: Number(z.z ?? 0)
  }));
}

function normalizePresets(rawPresets) {
  if (!rawPresets) return [];
  const arr = Array.isArray(rawPresets)
    ? rawPresets
    : Object.entries(rawPresets).map(([id, p]) => ({ id, ...p }));
  return arr.map((p, idx) => ({
    id: p.id || `preset_${idx}`,
    name: p.name || p.label || `Preset ${idx + 1}`,
    stages: cloneStages(p.stages || [])
  }));
}

function cloneStages(stages) {
  return (stages || []).map((st, idx) => {
    const rawTargets = st.zones ?? st.targets ?? st.targetZones ?? [];
    return {
      name: st.name || `Stage ${idx + 1}`,
      zones: Array.isArray(rawTargets) ? [...rawTargets] : [],
      durationHrs: Number(st.durationHrs ?? st.duration ?? 2)
    };
  });
}

function toEngineStages(stages) {
  return stages.map((st, idx) => ({
    name: st.name || `Stage ${idx + 1}`,
    zones: [...st.zones],
    targets: [...st.zones],
    targetZones: [...st.zones],
    durationHrs: Math.max(0.25, Number(st.durationHrs) || 1),
    duration: Math.max(0.25, Number(st.durationHrs) || 1)
  }));
}

function toStateZonesMap(stateZones) {
  const map = new Map();
  if (!stateZones) return map;
  if (Array.isArray(stateZones)) {
    for (const z of stateZones) {
      if (z && z.id) map.set(z.id, z);
    }
  } else {
    for (const [id, z] of Object.entries(stateZones)) {
      map.set(id, { id, ...z });
    }
  }
  return map;
}

function formatShortChip(zone) {
  const n = zone.shortName || zone.name || zone.id;
  return n
    .replace(' Left', ' L')
    .replace(' Right', ' R')
    .replace(' (Tailbone)', '');
}

export function initControls({ engine, scene3d, onFocusZoneChange }) {
  const zoneDefs = normalizeZonesList(RISK_ZONES);
  const presets = normalizePresets(PRESET_SEQUENCES);

  const defaultPresetIndex = presets.length > 1 ? 1 : 0;
  let currentStages = cloneStages(presets[defaultPresetIndex]?.stages || [
    { name: 'Stage 1', zones: [zoneDefs[0]?.id || 'sacrum'], durationHrs: 2.0 }
  ]);

  let playing = true;
  let speedMultiplier = 1;
  let isScrubbing = false;
  let lastDomSyncMs = 0;
  let lastActiveStageIdx = -1;

  const defaultFocus =
    zoneDefs.find((z) => z.id === 'elbow_r')?.id ||
    zoneDefs.find((z) => z.id === 'sacrum')?.id ||
    zoneDefs[0]?.id ||
    'sacrum';
  let focusZoneId = defaultFocus;

  // DOM References
  const elFeasibilityBadge = document.getElementById('feasibility-badge');
  const elFeasibilityText = document.getElementById('feasibility-text');
  const elProtectionScore = document.getElementById('protection-score');
  const elActiveStagePill = document.getElementById('active-stage-pill');
  const elSimClock = document.getElementById('sim-clock');
  const elSliceZ = document.getElementById('cs-slice-z');

  const elFocusZoneSelect = document.getElementById('focus-zone-select');
  const elCameraPresets = document.getElementById('camera-presets');

  const elActuatorSlider = document.getElementById('actuator-count-slider');
  const elActuatorValue = document.getElementById('actuator-count-value');
  const elMinNeededBadge = document.getElementById('min-needed-badge');
  const elJointsSegmented = document.getElementById('joints-segmented');
  const elMattressSegmented = document.getElementById('mattress-segmented');
  const elMattressArchTag = document.getElementById('mattress-arch-tag');
  const elMetricCradlePeak = document.getElementById('metric-cradle-peak');
  const elMetricTroughDepth = document.getElementById('metric-trough-depth');
  const elMetricShearReduction = document.getElementById('metric-shear-reduction');
  const elDataSourceSelect = document.getElementById('data-source-select');
  const elDataSourceMeta = document.getElementById('data-source-meta');
  const elWeightSlider = document.getElementById('patient-weight-slider');
  const elWeightValue = document.getElementById('patient-weight-value');

  const elOpacitySlider = document.getElementById('mattress-opacity-slider');
  const elOpacityValue = document.getElementById('mattress-opacity-value');
  const elToggleHeatmap = document.getElementById('toggle-heatmap');
  const elTogglePatient = document.getElementById('toggle-patient');

  const elPresetSelect = document.getElementById('preset-sequence-select');
  const elStagesList = document.getElementById('sequence-stages-list');
  const elAddStageBtn = document.getElementById('add-stage-btn');

  const elPlayPauseBtn = document.getElementById('play-pause-btn');
  const elPlaybackStateTag = document.getElementById('playback-state-tag');
  const elResetBtn = document.getElementById('reset-btn');
  const elSpeedBtns = document.querySelectorAll('.speed-btn');
  const elScrubber = document.getElementById('timeline-scrubber');
  const elTimelineReadout = document.getElementById('timeline-readout');

  const elTelemetryList = document.getElementById('telemetry-zones-list');

  // Populate Focus Zone Dropdown
  if (elFocusZoneSelect) {
    elFocusZoneSelect.innerHTML = '';
    for (const z of zoneDefs) {
      const opt = document.createElement('option');
      opt.value = z.id;
      opt.textContent = z.name;
      if (z.id === focusZoneId) opt.selected = true;
      elFocusZoneSelect.appendChild(opt);
    }
    elFocusZoneSelect.addEventListener('change', (e) => {
      setFocusZone(e.target.value);
    });
  }

  // Populate Preset Sequence Dropdown
  if (elPresetSelect) {
    elPresetSelect.innerHTML = '';
    presets.forEach((p, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = p.name;
      if (idx === defaultPresetIndex) opt.selected = true;
      elPresetSelect.appendChild(opt);
    });
    const customOpt = document.createElement('option');
    customOpt.value = 'custom';
    customOpt.textContent = 'Custom Sequence';
    elPresetSelect.appendChild(customOpt);

    elPresetSelect.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'custom') return;
      const preset = presets[Number(val)];
      if (preset) {
        currentStages = cloneStages(preset.stages);
        applySequenceChange();
      }
    });
  }

  function setFocusZone(zoneId) {
    if (!zoneId) return;
    focusZoneId = zoneId;
    if (elFocusZoneSelect && elFocusZoneSelect.value !== zoneId) {
      elFocusZoneSelect.value = zoneId;
    }
    updateTelemetryFocusHighlight();
    if (typeof onFocusZoneChange === 'function') {
      onFocusZoneChange(zoneId);
    }
  }

  function applySequenceChange() {
    engine.setSequence(toEngineStages(currentStages));
    renderStageCards();
    const state = engine.getState();
    lastDomSyncMs = 0;
    syncUI(state);
  }

  function markCustomPreset() {
    if (elPresetSelect) {
      elPresetSelect.value = 'custom';
    }
  }

  // Render Sequence Stage Builder cards
  function renderStageCards() {
    if (!elStagesList) return;
    elStagesList.innerHTML = '';

    currentStages.forEach((stage, stageIdx) => {
      const card = document.createElement('div');
      card.className = 'stage-card';
      card.dataset.stageIndex = String(stageIdx);
      if (stageIdx === lastActiveStageIdx) {
        card.classList.add('active-stage');
      }

      // Header row
      const header = document.createElement('div');
      header.className = 'stage-header';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'stage-title-wrap';
      const badge = document.createElement('span');
      badge.className = 'stage-badge';
      badge.textContent = `Stage ${stageIdx + 1}`;
      titleWrap.appendChild(badge);

      const activeTag = document.createElement('span');
      activeTag.className = 'stage-active-dot';
      activeTag.textContent = 'Active';
      activeTag.style.display = stageIdx === lastActiveStageIdx ? 'inline-block' : 'none';
      titleWrap.appendChild(activeTag);

      const actions = document.createElement('div');
      actions.className = 'stage-actions';

      const durInput = document.createElement('input');
      durInput.type = 'number';
      durInput.className = 'stage-duration-input tabular';
      durInput.min = '0.25';
      durInput.max = '12';
      durInput.step = '0.25';
      durInput.value = String(stage.durationHrs);
      durInput.title = 'Stage duration in simulation hours';
      durInput.addEventListener('change', () => {
        const parsed = Math.max(0.25, Math.min(12, Number(durInput.value) || 1));
        stage.durationHrs = parsed;
        durInput.value = String(parsed);
        markCustomPreset();
        applySequenceChange();
      });

      const hrsLbl = document.createElement('span');
      hrsLbl.className = 'stage-hrs-label';
      hrsLbl.textContent = 'hrs';

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'stage-remove-btn';
      removeBtn.textContent = '×';
      removeBtn.title = 'Remove stage';
      removeBtn.disabled = currentStages.length <= 1;
      removeBtn.addEventListener('click', () => {
        if (currentStages.length <= 1) return;
        currentStages.splice(stageIdx, 1);
        markCustomPreset();
        applySequenceChange();
      });

      actions.append(durInput, hrsLbl, removeBtn);
      header.append(titleWrap, actions);

      // Clickable Risk Zone Chips
      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'zone-chips';

      for (const z of zoneDefs) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'zone-chip';
        const isSelected = stage.zones.includes(z.id);
        if (isSelected) chip.classList.add('selected');
        chip.textContent = formatShortChip(z);
        chip.title = `Toggle ${z.name} in Stage ${stageIdx + 1}`;

        chip.addEventListener('click', () => {
          const idx = stage.zones.indexOf(z.id);
          if (idx >= 0) {
            if (stage.zones.length > 1) {
              stage.zones.splice(idx, 1);
            }
          } else {
            stage.zones.push(z.id);
          }
          markCustomPreset();
          applySequenceChange();
        });

        chipsWrap.appendChild(chip);
      }

      card.append(header, chipsWrap);
      elStagesList.appendChild(card);
    });
  }

  // Add Stage button
  if (elAddStageBtn) {
    elAddStageBtn.addEventListener('click', () => {
      const nextZone = zoneDefs[currentStages.length % zoneDefs.length]?.id || 'sacrum';
      currentStages.push({
        name: `Stage ${currentStages.length + 1}`,
        zones: [nextZone],
        durationHrs: 2.0
      });
      markCustomPreset();
      applySequenceChange();
    });
  }

  // Camera Preset buttons
  if (elCameraPresets) {
    const camButtons = elCameraPresets.querySelectorAll('.cam-btn');
    camButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        camButtons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const preset = btn.dataset.preset;
        if (preset && scene3d?.setCameraPreset) {
          scene3d.setCameraPreset(preset);
        }
      });
    });
  }

  // Actuator Count Slider
  if (elActuatorSlider) {
    elActuatorSlider.addEventListener('input', () => {
      const count = Number(elActuatorSlider.value);
      if (elActuatorValue) elActuatorValue.textContent = String(count);
      engine.setActuatorCount(count);
      lastDomSyncMs = 0;
    });
  }

  // Joints Segmented Control
  if (elJointsSegmented) {
    const segBtns = elJointsSegmented.querySelectorAll('.seg-btn');
    segBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        segBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const joints = Number(btn.dataset.joints || 2);
        engine.setJointsPerActuator(joints);
        lastDomSyncMs = 0;
      });
    });
  }

  // Mattress Architecture Segmented Control
  let lastMattressType = '';
  function updateMattressArchUI(mattressType) {
    if (!mattressType || mattressType === lastMattressType) return;
    lastMattressType = mattressType;
    if (elMattressSegmented) {
      const btns = elMattressSegmented.querySelectorAll('.seg-btn');
      btns.forEach((b) => {
        b.classList.toggle('active', b.dataset.mattress === mattressType);
      });
    }
    if (elMattressArchTag) {
      elMattressArchTag.classList.remove('arch-hybrid', 'arch-mono', 'arch-foam');
      if (mattressType === 'monolithic_auxetic') {
        elMattressArchTag.textContent = 'Monolithic Auxetic';
        elMattressArchTag.classList.add('arch-mono');
      } else if (mattressType === 'standard_foam') {
        elMattressArchTag.textContent = 'Standard PU Foam';
        elMattressArchTag.classList.add('arch-foam');
      } else {
        elMattressArchTag.textContent = '3-Layer Auxetic';
        elMattressArchTag.classList.add('arch-hybrid');
      }
    }
  }

  if (elMattressSegmented) {
    const mBtns = elMattressSegmented.querySelectorAll('.seg-btn');
    mBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.mattress || 'auxetic_hybrid';
        updateMattressArchUI(type);
        engine.setMattressType?.(type);
        lastDomSyncMs = 0;
        syncUI(engine.getState());
      });
    });
  }

  // Patient Pressure Data Source (PhysioNet PMD) Dropdown
  function formatDataSourceMeta(profile, fallbackWeightKg) {
    if (!profile) {
      const w = Math.round(Number(fallbackWeightKg || 72));
      return `Synthetic Model · Reference ${w} kg · Supine (HOB 0°)`;
    }
    const subj = profile.subjectId || profile.label || 'Cohort';
    const ageStr = profile.age != null ? `Age ${profile.age}` : 'Age —';
    const htStr = profile.heightCm != null ? `${profile.heightCm} cm` : '— cm';
    const wtStr = profile.weightKg != null ? `${Math.round(Number(profile.weightKg))} kg` : `${Math.round(Number(fallbackWeightKg || 72))} kg`;
    const posture = profile.posture || 'Supine';
    const hob = Number.isFinite(Number(profile.bedAngleDeg)) ? `HOB ${profile.bedAngleDeg}°` : 'HOB 0°';
    return `PhysioNet PMD · ${subj} · ${ageStr} · ${htStr} · ${wtStr} · ${posture} (${hob})`;
  }

  const profilesList = Array.isArray(PMAT_PROFILES) ? PMAT_PROFILES : [];
  const defaultSourceId =
    profilesList.find((p) => p.id === 'pmat_cohort_supine')?.id ||
    profilesList[0]?.id ||
    'synthetic';

  function applyDataSourceSelection(sourceId) {
    engine.setDataSource?.(sourceId);
    const profile =
      sourceId === 'synthetic'
        ? null
        : (typeof getPmatProfileById === 'function'
            ? getPmatProfileById(sourceId)
            : profilesList.find((p) => p.id === sourceId)) || null;

    const targetKg =
      profile && Number.isFinite(Number(profile.weightKg))
        ? Math.max(50, Math.min(120, Math.round(Number(profile.weightKg))))
        : 72;

    if (elWeightSlider) elWeightSlider.value = String(targetKg);
    if (elWeightValue) elWeightValue.textContent = `${targetKg} kg`;

    const stAfter = engine.getState?.();
    if (stAfter && Number(stAfter.patientWeightKg) !== targetKg) {
      engine.setPatientWeight?.(targetKg);
    }

    if (elDataSourceMeta) {
      elDataSourceMeta.textContent = formatDataSourceMeta(profile, targetKg);
    }
  }

  if (elDataSourceSelect) {
    elDataSourceSelect.innerHTML = '';
    for (const prof of profilesList) {
      const opt = document.createElement('option');
      opt.value = prof.id;
      opt.textContent = prof.label || prof.id;
      if (prof.id === defaultSourceId) opt.selected = true;
      elDataSourceSelect.appendChild(opt);
    }
    const synthOpt = document.createElement('option');
    synthOpt.value = 'synthetic';
    synthOpt.textContent = 'Synthetic 72 kg Model';
    if (defaultSourceId === 'synthetic') synthOpt.selected = true;
    elDataSourceSelect.appendChild(synthOpt);

    elDataSourceSelect.addEventListener('change', (e) => {
      applyDataSourceSelection(e.target.value);
      lastDomSyncMs = 0;
      syncUI(engine.getState());
    });
  }

  // Patient Weight Slider
  if (elWeightSlider) {
    elWeightSlider.addEventListener('input', () => {
      const kg = Number(elWeightSlider.value);
      if (elWeightValue) elWeightValue.textContent = `${kg} kg`;
      engine.setPatientWeight(kg);
      if (elDataSourceMeta && elDataSourceSelect?.value === 'synthetic') {
        elDataSourceMeta.textContent = formatDataSourceMeta(null, kg);
      }
      lastDomSyncMs = 0;
    });
  }

  // View Options
  if (elOpacitySlider) {
    elOpacitySlider.addEventListener('input', () => {
      const alpha = Number(elOpacitySlider.value);
      if (elOpacityValue) elOpacityValue.textContent = alpha.toFixed(2);
      scene3d?.setMattressOpacity?.(alpha);
    });
  }

  if (elToggleHeatmap) {
    elToggleHeatmap.addEventListener('change', () => {
      scene3d?.setHeatmapEnabled?.(elToggleHeatmap.checked);
    });
  }

  if (elTogglePatient) {
    elTogglePatient.addEventListener('change', () => {
      scene3d?.setPatientVisible?.(elTogglePatient.checked);
    });
  }

  // Playback Controls
  function updatePlayPauseUI() {
    if (elPlayPauseBtn) {
      elPlayPauseBtn.textContent = playing ? 'Pause' : 'Play';
    }
    if (elPlaybackStateTag) {
      elPlaybackStateTag.textContent = playing ? 'Playing' : 'Paused';
    }
  }

  if (elPlayPauseBtn) {
    elPlayPauseBtn.addEventListener('click', () => {
      playing = !playing;
      updatePlayPauseUI();
    });
  }

  if (elResetBtn) {
    elResetBtn.addEventListener('click', () => {
      engine.reset();
      lastDomSyncMs = 0;
      syncUI(engine.getState());
    });
  }

  elSpeedBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      elSpeedBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      speedMultiplier = Number(btn.dataset.speed || 1);
    });
  });

  if (elScrubber) {
    elScrubber.addEventListener('pointerdown', () => {
      isScrubbing = true;
    });
    window.addEventListener('pointerup', () => {
      isScrubbing = false;
    });
    elScrubber.addEventListener('input', () => {
      const hrs = Number(elScrubber.value);
      engine.setTime(hrs);
      lastDomSyncMs = 0;
      syncUI(engine.getState());
    });
  }

  // Build persistent Anatomical Telemetry cards
  const telemetryCards = new Map();
  function buildTelemetryCards() {
    if (!elTelemetryList) return;
    elTelemetryList.innerHTML = '';

    for (const z of zoneDefs) {
      const card = document.createElement('div');
      card.className = 'telemetry-card';
      card.dataset.zoneId = z.id;
      card.title = `Click to inspect ${z.name} in 2D Cross-Section`;

      card.innerHTML = `
        <div class="tel-top">
          <span class="tel-name">
            <span>${z.name}</span>
            <span class="tel-target-tag" style="display:none">TARGET</span>
          </span>
          <span class="tel-mmhg tabular">0 mmHg</span>
        </div>
        <div class="tel-bar-track">
          <div class="tel-bar-fill" style="width:0%"></div>
          <div class="tel-threshold-tick" style="left:50%" title="32 mmHg Capillary Closure Threshold"></div>
        </div>
        <div class="tel-meta tabular">
          <span class="tel-perfusion">Perfusion: 100%</span>
          <span class="tel-dti">DTI Risk: 0%</span>
          <span class="tel-support">Sup: 0</span>
        </div>
      `;

      card.addEventListener('click', () => {
        setFocusZone(z.id);
      });

      elTelemetryList.appendChild(card);
      telemetryCards.set(z.id, {
        card,
        targetTag: card.querySelector('.tel-target-tag'),
        mmhgEl: card.querySelector('.tel-mmhg'),
        barFill: card.querySelector('.tel-bar-fill'),
        perfusionEl: card.querySelector('.tel-perfusion'),
        dtiEl: card.querySelector('.tel-dti'),
        supportEl: card.querySelector('.tel-support')
      });
    }
    updateTelemetryFocusHighlight();
  }

  function updateTelemetryFocusHighlight() {
    for (const [id, refs] of telemetryCards.entries()) {
      refs.card.classList.toggle('is-focused', id === focusZoneId);
    }
  }

  function updateStageActiveHighlight(activeIdx) {
    if (!elStagesList || activeIdx === lastActiveStageIdx) return;
    lastActiveStageIdx = activeIdx;
    const cards = elStagesList.querySelectorAll('.stage-card');
    cards.forEach((card, idx) => {
      const isAct = idx === activeIdx;
      card.classList.toggle('active-stage', isAct);
      const dot = card.querySelector('.stage-active-dot');
      if (dot) dot.style.display = isAct ? 'inline-block' : 'none';
    });
  }

  function syncUI(simState) {
    if (!simState) return;
    const now = performance.now();
    if (now - lastDomSyncMs < UI_SYNC_INTERVAL_MS) return;
    lastDomSyncMs = now;

    // Extract timeline & stage metadata defensively
    const simTime = Number(simState.simTimeHrs ?? simState.timeHrs ?? simState.time ?? 0);
    const totalDur = Number(
      simState.totalDurationHrs ??
        simState.durationHrs ??
        (currentStages.reduce((acc, s) => acc + s.durationHrs, 0) || 8)
    );
    const activeStageIdx = Number(simState.activeStageIndex ?? simState.stageIndex ?? 0);
    const activeStageName =
      simState.activeStage?.name || `Stage ${activeStageIdx + 1}`;

    // Feasibility & Protection Score
    const feasibilityObj =
      typeof simState.feasibility === 'object' && simState.feasibility !== null
        ? simState.feasibility
        : {};
    const feasibilityStatus = String(
      feasibilityObj.status ?? simState.feasibilityStatus ?? simState.feasibility ?? 'Optimal'
    );
    const protectionScore = Math.round(
      Number(simState.protectionScore ?? feasibilityObj.protectionScore ?? 100)
    );
    const minNeeded = Number(
      simState.minActuatorsNeeded ??
        feasibilityObj.minNeeded ??
        feasibilityObj.minActuatorsNeeded ??
        16
    );
    const currentActuators = Number(simState.actuatorCount ?? elActuatorSlider?.value ?? 24);

    if (elFeasibilityBadge && elFeasibilityText) {
      elFeasibilityText.textContent = feasibilityStatus;
      const lower = feasibilityStatus.toLowerCase();
      elFeasibilityBadge.classList.remove('status-optimal', 'status-marginal', 'status-insufficient');
      if (lower.includes('insufficient')) {
        elFeasibilityBadge.classList.add('status-insufficient');
      } else if (lower.includes('marginal')) {
        elFeasibilityBadge.classList.add('status-marginal');
      } else {
        elFeasibilityBadge.classList.add('status-optimal');
      }
    }

    if (elProtectionScore) {
      elProtectionScore.textContent = `${protectionScore}%`;
    }

    if (elActiveStagePill) {
      elActiveStagePill.textContent = activeStageName;
    }

    const clockStr = `${simTime.toFixed(2)} / ${totalDur.toFixed(2)} hrs`;
    if (elSimClock) elSimClock.textContent = clockStr;
    if (elTimelineReadout) elTimelineReadout.textContent = clockStr;

    if (elScrubber && !isScrubbing) {
      elScrubber.max = String(Math.max(0.25, totalDur));
      elScrubber.value = String(Math.min(totalDur, simTime));
    }

    if (elMinNeededBadge) {
      elMinNeededBadge.textContent = `Min needed for stage: ${minNeeded}`;
      elMinNeededBadge.classList.remove('ok', 'warn');
      elMinNeededBadge.classList.add(currentActuators >= minNeeded ? 'ok' : 'warn');
    }

    // Sync Mattress Architecture & Auxetic Metric Pills
    const mattressType = simState.mattressType || 'auxetic_hybrid';
    updateMattressArchUI(mattressType);

    if (elMetricCradlePeak) {
      const cradlePeak = Number.isFinite(Number(simState.cradlePeakMmHg))
        ? Number(simState.cradlePeakMmHg)
        : 24;
      elMetricCradlePeak.textContent = `${Math.round(cradlePeak)} mmHg`;
      elMetricCradlePeak.classList.remove('metric-good', 'metric-warn', 'metric-danger');
      elMetricCradlePeak.classList.add(
        cradlePeak < 32 ? 'metric-good' : cradlePeak < 42 ? 'metric-warn' : 'metric-danger'
      );
    }

    if (elMetricTroughDepth) {
      const troughPct = Number.isFinite(Number(simState.troughRetentionPct))
        ? Number(simState.troughRetentionPct)
        : mattressType === 'monolithic_auxetic'
          ? 38
          : 94;
      elMetricTroughDepth.textContent = `${Math.round(troughPct)}%`;
      elMetricTroughDepth.classList.remove('metric-good', 'metric-warn', 'metric-danger');
      elMetricTroughDepth.classList.add(
        troughPct >= 80 ? 'metric-good' : troughPct >= 50 ? 'metric-warn' : 'metric-danger'
      );
    }

    if (elMetricShearReduction) {
      const shearPct = Number.isFinite(Number(simState.shearReductionPct))
        ? Number(simState.shearReductionPct)
        : mattressType === 'standard_foam'
          ? 0
          : 78;
      elMetricShearReduction.textContent = `${Math.round(shearPct)}%`;
      elMetricShearReduction.classList.remove('metric-good', 'metric-warn', 'metric-danger');
      elMetricShearReduction.classList.add(
        shearPct >= 60 ? 'metric-good' : shearPct >= 25 ? 'metric-warn' : 'metric-danger'
      );
    }

    if (elDataSourceMeta) {
      const activeProfile =
        simState.activePmatProfile !== undefined
          ? simState.activePmatProfile
          : elDataSourceSelect?.value && elDataSourceSelect.value !== 'synthetic'
            ? getPmatProfileById?.(elDataSourceSelect.value)
            : null;
      const wKg = Number(simState.patientWeightKg ?? elWeightSlider?.value ?? 72);
      elDataSourceMeta.textContent = formatDataSourceMeta(activeProfile, wKg);
    }

    updateStageActiveHighlight(activeStageIdx);

    // Focused zone Z coordinate readout
    const stateZonesMap = toStateZonesMap(simState.zones);
    const focusedZoneObj =
      stateZonesMap.get(focusZoneId) || zoneDefs.find((z) => z.id === focusZoneId);
    if (elSliceZ && focusedZoneObj) {
      elSliceZ.textContent = `Z = ${Number(focusedZoneObj.z ?? 0).toFixed(2)} m`;
    }

    // Active stage target zones
    const activeTargetIds = new Set(
      simState.activeStage?.zones ??
        simState.activeStage?.targets ??
        simState.activeStage?.targetZones ??
        currentStages[activeStageIdx]?.zones ??
        []
    );

    // Update 8 telemetry cards in place
    for (const def of zoneDefs) {
      const refs = telemetryCards.get(def.id);
      if (!refs) continue;
      const zState = stateZonesMap.get(def.id) || {};
      const pressure = Number(zState.pressureMmHg ?? zState.pressure ?? 0);
      const perfusion = Math.round(
        Number(zState.perfusionPct ?? zState.perfusion ?? Math.max(0, 100 - (pressure / 55) * 100))
      );
      const dtiRisk = Math.round(
        Number(zState.dtiRiskPct ?? zState.dtiRisk ?? (pressure > CAPILLARY_THRESHOLD_MMHG ? (pressure - 32) * 2.5 : 0))
      );
      const supportCount = Number(
        zState.supportCount ?? zState.actuatorCount ?? zState.nearbyActuators ?? 0
      );
      const isTargeted = Boolean(zState.isTargeted ?? activeTargetIds.has(def.id));

      refs.card.classList.toggle('is-targeted', isTargeted);
      refs.targetTag.style.display = isTargeted ? 'inline-block' : 'none';
      refs.mmhgEl.textContent = `${Math.round(pressure)} mmHg`;

      refs.mmhgEl.classList.remove('offloaded', 'safe', 'warn', 'danger');
      let barColor = '#38bdf8';
      if (pressure < 20) {
        refs.mmhgEl.classList.add('offloaded');
        barColor = '#4ade80';
      } else if (pressure < CAPILLARY_THRESHOLD_MMHG) {
        refs.mmhgEl.classList.add('safe');
        barColor = '#38bdf8';
      } else if (pressure < 42) {
        refs.mmhgEl.classList.add('warn');
        barColor = '#fbbf24';
      } else {
        refs.mmhgEl.classList.add('danger');
        barColor = '#ef4444';
      }

      const pct = Math.max(2, Math.min(100, (pressure / TELEMETRY_MAX_MMHG) * 100));
      refs.barFill.style.width = `${pct.toFixed(1)}%`;
      refs.barFill.style.backgroundColor = barColor;

      refs.perfusionEl.textContent = `Perf: ${perfusion}%`;
      refs.dtiEl.textContent = `DTI: ${dtiRisk}%`;
      refs.supportEl.textContent = `Act: ${supportCount}`;
    }
  }

  // Initial setup
  engine.setMattressType?.('auxetic_hybrid');
  updateMattressArchUI('auxetic_hybrid');
  applyDataSourceSelection(defaultSourceId);
  renderStageCards();
  buildTelemetryCards();
  updatePlayPauseUI();

  return {
    syncUI,
    getFocusZoneId: () => focusZoneId,
    setFocusZone,
    isPlaying: () => playing,
    getPlaybackSpeed: () => speedMultiplier * BASE_SIM_HRS_PER_SEC
  };
}
