/**
 * 2D Biomechanical Cross-Section Inspector
 * Renders a HiDPI X-axis slice at the focused anatomical zone's Z coordinate,
 * showing bed frame, articulated actuators with joint angles, flexible mattress
 * offloading trough + flanking lift pads, stylized patient silhouette + bone
 * prominence, and capillary pressure status.
 */

const CAPILLARY_THRESHOLD_MMHG = 32;
const OFFLOADED_THRESHOLD_MMHG = 20;

function toZoneArray(zones) {
  if (!zones) return [];
  if (Array.isArray(zones)) return zones;
  return Object.entries(zones).map(([id, z]) => ({ id, ...z }));
}

function sampleDy(sampleFn, x, z) {
  if (typeof sampleFn !== 'function') return 0;
  const res = sampleFn(x, z);
  const val = typeof res === 'number' ? res : res?.dy;
  const num = Number(val);
  return Number.isFinite(num) ? num : 0;
}

function getZonePressure(zone) {
  if (!zone) return 0;
  const num = Number(zone.pressureMmHg ?? zone.pressure ?? zone.currentPressureMmHg ?? 0);
  return Number.isFinite(num) ? num : 0;
}

function getStatusMeta(pressureMmHg) {
  if (pressureMmHg < OFFLOADED_THRESHOLD_MMHG) {
    return {
      label: 'OFFLOADED < 20 mmHg',
      shortLabel: 'OFFLOADED',
      color: '#4ade80',
      bg: 'rgba(20, 83, 45, 0.85)',
      border: 'rgba(74, 222, 128, 0.5)'
    };
  }
  if (pressureMmHg < CAPILLARY_THRESHOLD_MMHG) {
    return {
      label: 'SAFE < 32 mmHg',
      shortLabel: 'SAFE',
      color: '#38bdf8',
      bg: 'rgba(12, 74, 110, 0.85)',
      border: 'rgba(56, 189, 248, 0.5)'
    };
  }
  return {
    label: 'HIGH RISK > 32 mmHg',
    shortLabel: 'HIGH RISK',
    color: '#f87171',
    bg: 'rgba(127, 29, 29, 0.88)',
    border: 'rgba(248, 113, 113, 0.55)'
  };
}

function ensureHiDPICanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(240, Math.round(rect.width || canvas.clientWidth || 340));
  const cssH = Math.max(150, Math.round(rect.height || canvas.clientHeight || 204));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  return { cssW, cssH, dpr };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function interpSample(samples, x) {
  if (!samples.length) return { x, disp: 0, botY: 0.34, topY: 0.49 };
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (x <= first.x) return first;
  if (x >= last.x) return last;
  const tNorm = ((x - first.x) / (last.x - first.x)) * (samples.length - 1);
  const i0 = Math.floor(tNorm);
  const i1 = Math.min(samples.length - 1, i0 + 1);
  const f = tNorm - i0;
  const a = samples[i0];
  const b = samples[i1];
  return {
    x,
    disp: a.disp + (b.disp - a.disp) * f,
    botY: a.botY + (b.botY - a.botY) * f,
    topY: a.topY + (b.topY - a.topY) * f,
  };
}

function drawAuxeticBowTieCell(
  ctx,
  xToPx,
  yToPx,
  xL,
  xR,
  topL,
  topR,
  botL,
  botR,
  contraction,
  strokeColor,
  fillColor,
  lineWidth
) {
  const pxL = xToPx(xL);
  const pxR = xToPx(xR);
  const cellW = pxR - pxL;
  const pinchPx = cellW * (0.16 + 0.22 * Math.max(0, Math.min(1, contraction)));

  const pyTL = yToPx(topL);
  const pyTR = yToPx(topR);
  const pyBL = yToPx(botL);
  const pyBR = yToPx(botR);
  const pyML = (pyTL + pyBL) * 0.5;
  const pyMR = (pyTR + pyBR) * 0.5;

  ctx.beginPath();
  ctx.moveTo(pxL, pyTL);
  ctx.lineTo(pxR, pyTR);
  ctx.lineTo(pxR - pinchPx, pyMR);
  ctx.lineTo(pxR, pyBR);
  ctx.lineTo(pxL, pyBL);
  ctx.lineTo(pxL + pinchPx, pyML);
  ctx.closePath();

  if (fillColor) {
    ctx.fillStyle = fillColor;
    ctx.fill();
  }
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function getLocalContraction(x, disp, nearbyActuators) {
  let contraction = Math.max(0, Math.min(1, disp / 0.042));
  if (Array.isArray(nearbyActuators)) {
    for (const act of nearbyActuators) {
      const ax = Number(act.baseX ?? act.x ?? 0);
      const dist = Math.abs(x - ax);
      if (dist < 0.14) {
        const w = 1 - dist / 0.14;
        const ac = Number(act.auxeticContraction ?? 0);
        if (Number.isFinite(ac)) {
          contraction = Math.max(contraction, Math.min(1, ac * w * 1.15));
        }
      }
    }
  }
  return Math.max(0, Math.min(1, contraction));
}

function drawAngleArc(ctx, cx, cy, angleRad, radiusPx, labelText) {
  if (Math.abs(angleRad) < 0.03) return;
  const verticalAngle = -Math.PI / 2;
  const targetAngle = verticalAngle + angleRad;
  const start = Math.min(verticalAngle, targetAngle);
  const end = Math.max(verticalAngle, targetAngle);

  ctx.save();
  // Vertical reference dashed tick
  ctx.strokeStyle = 'rgba(148, 175, 214, 0.35)';
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 2]);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - radiusPx - 7);
  ctx.stroke();
  ctx.setLineDash([]);

  // Angle arc
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, radiusPx, start, end);
  ctx.stroke();

  // Degree label
  const mid = (start + end) / 2;
  const lx = cx + Math.cos(mid) * (radiusPx + 11);
  const ly = cy + Math.sin(mid) * (radiusPx + 11);
  ctx.fillStyle = '#fde68a';
  ctx.font = '600 9px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(labelText, lx, ly);
  ctx.restore();
}

function drawPatientSilhouette(ctx, zone, xToPx, yToPx, mattressSurfaceY, pressureMmHg) {
  const id = String(zone.id || '').toLowerCase();
  const zx = Number(zone.x ?? 0);
  const isHighRisk = pressureMmHg >= CAPILLARY_THRESHOLD_MMHG;
  const isOffloaded = pressureMmHg < OFFLOADED_THRESHOLD_MMHG;

  // Hover clearance when offloaded, slight indentation if compressed
  const clearanceM = isOffloaded ? 0.018 : isHighRisk ? -0.004 : 0.008;
  const centerX = id.includes('scapula') ? 0 : zx;
  const boneX = zx;

  // Determine anatomical cross-section dimensions in meters
  let rxM = 0.075;
  let ryM = 0.048;
  if (id.includes('occiput')) {
    rxM = 0.088;
    ryM = 0.082;
  } else if (id.includes('scapula') || id.includes('sacrum')) {
    rxM = 0.195;
    ryM = 0.078;
  } else if (id.includes('elbow')) {
    rxM = 0.052;
    ryM = 0.042;
  } else if (id.includes('heel')) {
    rxM = 0.046;
    ryM = 0.044;
  }

  const bottomY = mattressSurfaceY + clearanceM;
  const centerY = bottomY + ryM;

  const cx = xToPx(centerX);
  const cy = yToPx(centerY);
  const rxPx = Math.abs(xToPx(centerX + rxM) - cx);
  const ryPx = Math.abs(cy - yToPx(centerY + ryM));

  ctx.save();

  // Outer tissue glow if high pressure
  if (isHighRisk) {
    ctx.shadowColor = 'rgba(239, 68, 68, 0.55)';
    ctx.shadowBlur = 12;
  } else if (isOffloaded) {
    ctx.shadowColor = 'rgba(74, 222, 128, 0.25)';
    ctx.shadowBlur = 8;
  }

  // Soft tissue contour
  const bodyGrad = ctx.createRadialGradient(cx, cy - ryPx * 0.2, 4, cx, cy, Math.max(rxPx, ryPx));
  bodyGrad.addColorStop(0, 'rgba(226, 232, 240, 0.28)');
  bodyGrad.addColorStop(1, 'rgba(148, 163, 184, 0.14)');
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = isHighRisk ? 'rgba(248, 113, 113, 0.85)' : 'rgba(203, 213, 225, 0.72)';
  ctx.lineWidth = 1.6;

  ctx.beginPath();
  ctx.ellipse(cx, cy, rxPx, ryPx, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Inner bone prominence dot
  const bx = xToPx(boneX);
  const by = yToPx(bottomY + Math.min(ryM * 0.55, 0.028));

  ctx.fillStyle = isHighRisk ? '#ef4444' : isOffloaded ? '#4ade80' : '#38bdf8';
  ctx.beginPath();
  ctx.arc(bx, by, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(bx, by, 5, 0, Math.PI * 2);
  ctx.stroke();

  // Bone label
  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.font = '600 9px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Bony Prominence', bx, by - 7);

  // Offload clearance indicator
  if (isOffloaded) {
    const gapTop = yToPx(bottomY);
    const gapBot = yToPx(mattressSurfaceY);
    if (gapBot - gapTop >= 3) {
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(bx, gapTop + 1);
      ctx.lineTo(bx, gapBot - 1);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function drawCrossSection(canvas, simState, sampleFn, focusZoneId) {
  if (!canvas || !simState) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { cssW, cssH, dpr } = ensureHiDPICanvas(canvas);
  ctx.save();
  ctx.scale(dpr, dpr);

  // Clear background
  ctx.fillStyle = '#070d17';
  ctx.fillRect(0, 0, cssW, cssH);

  const zones = toZoneArray(simState.zones);
  const focusZone =
    zones.find((z) => z.id === focusZoneId) ||
    zones.find((z) => z.id === 'elbow_r') ||
    zones[0] || { id: 'sacrum', name: 'Sacrum', x: 0, z: 0, pressureMmHg: 0 };

  const sliceZ = Number(focusZone.z ?? 0);
  const pressure = getZonePressure(focusZone);
  const status = getStatusMeta(pressure);

  // Viewport world bounds (meters)
  const xMin = -0.49;
  const xMax = 0.49;
  const yMin = -0.03;
  const yMax = 0.68;

  const padL = 16;
  const padR = 16;
  const padT = 32;
  const padB = 22;
  const plotW = cssW - padL - padR;
  const plotH = cssH - padT - padB;

  const xToPx = (x) => padL + ((x - xMin) / (xMax - xMin)) * plotW;
  const yToPx = (y) => padT + plotH - ((y - yMin) / (yMax - yMin)) * plotH;

  // Background grid
  ctx.strokeStyle = 'rgba(148, 175, 214, 0.08)';
  ctx.lineWidth = 1;
  for (let gx = -0.4; gx <= 0.401; gx += 0.1) {
    const px = xToPx(gx);
    ctx.beginPath();
    ctx.moveTo(px, padT);
    ctx.lineTo(px, cssH - padB);
    ctx.stroke();
  }
  for (let gy = 0; gy <= 0.64; gy += 0.12) {
    const py = yToPx(gy);
    ctx.beginPath();
    ctx.moveTo(padL, py);
    ctx.lineTo(cssW - padR, py);
    ctx.stroke();
  }

  // Focused zone vertical axis line
  const focusX = Number(focusZone.x ?? 0);
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(xToPx(focusX), padT);
  ctx.lineTo(xToPx(focusX), yToPx(0));
  ctx.stroke();
  ctx.restore();

  // Bed base line (y = 0)
  const basePxY = yToPx(0);
  ctx.fillStyle = '#152236';
  ctx.fillRect(xToPx(-0.46), basePxY, xToPx(0.46) - xToPx(-0.46), 7);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(xToPx(-0.46), basePxY);
  ctx.lineTo(xToPx(0.46), basePxY);
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = '600 9px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('BED FRAME BASE', xToPx(-0.45), basePxY + 4);

  // Sample mattress displacement along X at zone.z
  const samples = [];
  const sampleCount = 72;
  const xStart = -0.45;
  const xEnd = 0.45;
  const restMattressBottom = 0.34;
  const mattressThickness = 0.15;

  for (let i = 0; i <= sampleCount; i++) {
    const x = xStart + (i / sampleCount) * (xEnd - xStart);
    const rawDisp = sampleDy(sampleFn, x, sliceZ);
    const clampedDisp = Math.max(-0.085, Math.min(0.095, rawDisp));
    const botY = restMattressBottom + clampedDisp * 0.92;
    const topY = restMattressBottom + mattressThickness + clampedDisp;
    samples.push({ x, disp: clampedDisp, botY, topY });
  }

  // Draw nearby actuators (|a.z - zone.z| < 0.24)
  const actuators = Array.isArray(simState.actuators) ? simState.actuators : [];
  const nearby = actuators.filter((a) => Math.abs(Number(a.z ?? a.baseZ ?? 0) - sliceZ) < 0.24);
  const jointsCount = Number(simState.jointsPerActuator ?? 2);

  for (const act of nearby) {
    const padTargetX = Number(act.baseX ?? act.x ?? 0);
    const baseY = 0.006;

    // Anchor top pad flush against the deformed mattress underside at padTargetX,
    // and brace the base slightly outward so tilted struts never cross into the dropped trough.
    const ext = Number(act.extension ?? act.lift ?? act.heightOffset ?? 0);
    const tiltRad = Number.isFinite(Number(act.tiltZDeg))
      ? (-Number(act.tiltZDeg) * Math.PI) / 180
      : Number(act.tiltX ?? act.angleX ?? act.tiltAngleRad ?? 0);
    const localDisp = sampleDy(sampleFn, padTargetX, sliceZ);
    const mattressUnderY = restMattressBottom + Math.max(-0.085, Math.min(0.095, localDisp)) * 0.92;
    const rawTopY = Number(act.topY ?? restMattressBottom + ext);
    const topY = Math.max(0.11, Math.min(rawTopY, mattressUnderY));
    const topX = padTargetX;
    const baseOffset =
      jointsCount === 1 ? 0 : Math.max(-0.055, Math.min(0.055, -Math.sin(tiltRad) * 0.14));
    const baseX = Math.max(-0.42, Math.min(0.42, topX + baseOffset));

    const pBaseX = xToPx(baseX);
    const pBaseY = yToPx(baseY);
    const pTopX = xToPx(topX);
    const pTopY = yToPx(topY);

    const dx = topX - baseX;
    const dy = Math.max(0.02, topY - baseY);
    const computedAngleRad = Math.atan2(dx, dy);
    const displayDeg = Math.round(Math.abs((computedAngleRad * 180) / Math.PI));

    // Strut color reflects actuator role: drop (cyan), lift_cradle/lift_ramp (emerald), neutral (slate)
    const isLifting = act.role === 'lift_cradle' || act.role === 'lift_ramp' || ext > 0.012;
    const isDropping = act.role === 'drop' || ext < -0.012;
    const strutColor = isDropping ? '#38bdf8' : isLifting ? '#10b981' : '#64748b';

    // Draw struts
    ctx.save();
    ctx.lineCap = 'round';
    if (jointsCount === 3) {
      // 3-joint articulated arm with middle ball joint
      const midX = (baseX + topX) * 0.5 + (dx >= 0 ? 0.016 : -0.016);
      const midY = (baseY + topY) * 0.5;
      const pMidX = xToPx(midX);
      const pMidY = yToPx(midY);

      ctx.strokeStyle = strutColor;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(pBaseX, pBaseY);
      ctx.lineTo(pMidX, pMidY);
      ctx.lineTo(pTopX, pTopY);
      ctx.stroke();

      // Middle ball joint
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(pMidX, pMidY, 3.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Outer cylinder + inner piston telescoping strut
      const midX = pBaseX + (pTopX - pBaseX) * 0.55;
      const midY = pBaseY + (pTopY - pBaseY) * 0.55;

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(pBaseX, pBaseY);
      ctx.lineTo(midX, midY);
      ctx.stroke();

      ctx.strokeStyle = strutColor;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(midX, midY);
      ctx.lineTo(pTopX, pTopY);
      ctx.stroke();
    }

    // Top actuator support pad
    const padHalfPx = 11;
    const padAngle = jointsCount === 1 ? 0 : computedAngleRad * 0.45;
    ctx.save();
    ctx.translate(pTopX, pTopY);
    ctx.rotate(padAngle);
    ctx.fillStyle = strutColor;
    drawRoundedRect(ctx, -padHalfPx, -3, padHalfPx * 2, 5, 2);
    ctx.fill();
    ctx.restore();

    // Base ball joint
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(pBaseX, pBaseY, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Top ball joint (for 2 or 3 joints)
    if (jointsCount >= 2) {
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(pTopX, pTopY, 3.4, 0, Math.PI * 2);
      ctx.fill();

      if (displayDeg >= 3) {
        drawAngleArc(ctx, pBaseX, pBaseY, computedAngleRad, 18, `${displayDeg}°`);
      }
    }

    // Motion direction indicator when actuator is actively moving/adjusting
    const vel = Number(act.velocity ?? 0);
    if (act.isAdjusting || Math.abs(vel) > 0.015) {
      const arrowChar = vel >= 0 ? '▲' : '▼';
      ctx.fillStyle = vel >= 0 ? '#67e8f9' : '#fde047';
      ctx.font = '700 8px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(arrowChar, pTopX + 14, pTopY + 3);
    }
    ctx.restore();
  }

  // Draw flexible mattress architecture according to simState.mattressType
  const mattressType = simState.mattressType || 'auxetic_hybrid';
  const cradlePeakMmHg = Number.isFinite(Number(simState.cradlePeakMmHg))
    ? Number(simState.cradlePeakMmHg)
    : Math.max(18, pressure);
  const troughRetentionPct = Number.isFinite(Number(simState.troughRetentionPct))
    ? Number(simState.troughRetentionPct)
    : mattressType === 'monolithic_auxetic'
      ? 38
      : mattressType === 'auxetic_hybrid'
        ? 94
        : 82;

  ctx.save();
  if (mattressType === 'auxetic_hybrid') {
    const auxThicknessM = 0.035; // 3.5 cm auxetic TPU top layer

    // 1. Soft light-blue base foam layer below the 3.5 cm auxetic layer
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const px = xToPx(pt.x);
      const py = yToPx(pt.topY - auxThicknessM);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    for (let i = samples.length - 1; i >= 0; i--) {
      const pt = samples[i];
      ctx.lineTo(xToPx(pt.x), yToPx(pt.botY));
    }
    ctx.closePath();
    const baseGrad = ctx.createLinearGradient(0, yToPx(0.46), 0, yToPx(0.28));
    baseGrad.addColorStop(0, 'rgba(96, 165, 250, 0.34)');
    baseGrad.addColorStop(1, 'rgba(30, 64, 115, 0.58)');
    ctx.fillStyle = baseGrad;
    ctx.fill();

    // 2. Emerald auxetic layer backing (top 3.5 cm)
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const px = xToPx(pt.x);
      const py = yToPx(pt.topY);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    for (let i = samples.length - 1; i >= 0; i--) {
      const pt = samples[i];
      ctx.lineTo(xToPx(pt.x), yToPx(pt.topY - auxThicknessM));
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(6, 78, 59, 0.52)';
    ctx.fill();

    // Re-entrant bow-tie auxetic TPU cells inside top 3.5 cm (folding inward over lifted cradles)
    const numCells = 20;
    const cellSpan = (xEnd - xStart - 0.02) / numCells;
    for (let c = 0; c < numCells; c++) {
      const xL = xStart + 0.01 + c * cellSpan + 0.002;
      const xR = xStart + 0.01 + (c + 1) * cellSpan - 0.002;
      const xC = (xL + xR) * 0.5;
      const sL = interpSample(samples, xL);
      const sR = interpSample(samples, xR);
      const sC = interpSample(samples, xC);
      const contraction = getLocalContraction(xC, sC.disp, nearby);

      const strokeCol = contraction > 0.32 ? '#34d399' : '#10b981';
      const fillCol =
        contraction > 0.32
          ? 'rgba(52, 211, 153, 0.24)'
          : 'rgba(16, 185, 129, 0.12)';

      drawAuxeticBowTieCell(
        ctx,
        xToPx,
        yToPx,
        xL,
        xR,
        sL.topY - 0.004,
        sR.topY - 0.004,
        sL.topY - auxThicknessM + 0.002,
        sR.topY - auxThicknessM + 0.002,
        contraction,
        strokeCol,
        fillCol,
        1.15
      );
    }

    // Subtle divider line between auxetic topper and soft light-blue base
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.52)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const px = xToPx(pt.x);
      const py = yToPx(pt.topY - auxThicknessM);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // 3. Orange dashed flexion relief slit ticks flanking the dropped trough
    let minDisp = 0;
    let minIdx = -1;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].disp < minDisp) {
        minDisp = samples[i].disp;
        minIdx = i;
      }
    }
    const slitXs = [];
    if (minIdx >= 0 && minDisp < -0.01) {
      let leftI = minIdx;
      while (leftI > 1 && samples[leftI].disp < minDisp * 0.22) leftI--;
      let rightI = minIdx;
      while (rightI < samples.length - 2 && samples[rightI].disp < minDisp * 0.22) rightI++;
      slitXs.push(samples[leftI].x, samples[rightI].x);
    } else {
      slitXs.push(-0.22, 0.22);
    }

    ctx.save();
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 2]);
    for (const sx of slitXs) {
      const sp = interpSample(samples, sx);
      const px = xToPx(sx);
      const pyTop = yToPx(sp.topY + 0.006);
      const pyBot = yToPx(sp.topY - auxThicknessM - 0.012);
      ctx.beginPath();
      ctx.moveTo(px, pyTop);
      ctx.lineTo(px, pyBot);
      ctx.stroke();

      // Tiny orange relief slit tick marker at surface
      ctx.setLineDash([]);
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.moveTo(px, pyTop + 2);
      ctx.lineTo(px - 3, pyTop - 3);
      ctx.lineTo(px + 3, pyTop - 3);
      ctx.closePath();
      ctx.fill();
      ctx.setLineDash([3, 2]);
    }
    ctx.restore();

    // 4. Blue 4-way stretch cover on top
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const px = xToPx(pt.x);
      const py = yToPx(pt.topY);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Mattress bottom contour
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const px = xToPx(pt.x);
      const py = yToPx(pt.botY);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  } else if (mattressType === 'monolithic_auxetic') {
    // Full-height monolithic auxetic mattress fill
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const px = xToPx(pt.x);
      const py = yToPx(pt.topY);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    for (let i = samples.length - 1; i >= 0; i--) {
      const pt = samples[i];
      ctx.lineTo(xToPx(pt.x), yToPx(pt.botY));
    }
    ctx.closePath();

    const monoGrad = ctx.createLinearGradient(0, yToPx(0.55), 0, yToPx(0.28));
    monoGrad.addColorStop(0, 'rgba(139, 92, 246, 0.36)');
    monoGrad.addColorStop(0.55, 'rgba(45, 212, 191, 0.24)');
    monoGrad.addColorStop(1, 'rgba(49, 46, 129, 0.56)');
    ctx.fillStyle = monoGrad;
    ctx.fill();

    // Full-height stacked re-entrant bow-tie cells (2 vertical rows spanning full thickness)
    const numCells = 16;
    const cellSpan = (xEnd - xStart - 0.02) / numCells;
    for (let row = 0; row < 2; row++) {
      const fTop = row * 0.5;
      const fBot = (row + 1) * 0.5;
      for (let c = 0; c < numCells; c++) {
        const xL = xStart + 0.01 + c * cellSpan + 0.002;
        const xR = xStart + 0.01 + (c + 1) * cellSpan - 0.002;
        const xC = (xL + xR) * 0.5;
        const sL = interpSample(samples, xL);
        const sR = interpSample(samples, xR);
        const sC = interpSample(samples, xC);
        const contraction = getLocalContraction(xC, sC.disp, nearby);

        const yTL = sL.topY - (sL.topY - sL.botY) * fTop - 0.003;
        const yTR = sR.topY - (sR.topY - sR.botY) * fTop - 0.003;
        const yBL = sL.topY - (sL.topY - sL.botY) * fBot + 0.003;
        const yBR = sR.topY - (sR.topY - sR.botY) * fBot + 0.003;

        drawAuxeticBowTieCell(
          ctx,
          xToPx,
          yToPx,
          xL,
          xR,
          yTL,
          yTR,
          yBL,
          yBR,
          contraction,
          row === 0 ? '#a78bfa' : '#2dd4bf',
          'rgba(139, 92, 246, 0.14)',
          1.1
        );
      }
    }

    // Top & bottom contours
    ctx.strokeStyle = '#c4b5fd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const px = xToPx(pt.x);
      const py = yToPx(pt.topY);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    ctx.strokeStyle = 'rgba(167, 139, 250, 0.5)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const px = xToPx(pt.x);
      const py = yToPx(pt.botY);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  } else {
    // Standard PU Foam clean ribbon
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const px = xToPx(pt.x);
      const py = yToPx(pt.topY);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    for (let i = samples.length - 1; i >= 0; i--) {
      const pt = samples[i];
      ctx.lineTo(xToPx(pt.x), yToPx(pt.botY));
    }
    ctx.closePath();

    const matGrad = ctx.createLinearGradient(0, yToPx(0.55), 0, yToPx(0.28));
    matGrad.addColorStop(0, 'rgba(56, 189, 248, 0.42)');
    matGrad.addColorStop(0.6, 'rgba(30, 64, 115, 0.58)');
    matGrad.addColorStop(1, 'rgba(15, 36, 70, 0.72)');
    ctx.fillStyle = matGrad;
    ctx.fill();

    // Mattress top contour highlight
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const px = xToPx(pt.x);
      const py = yToPx(pt.topY);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Mattress bottom contour
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const px = xToPx(pt.x);
      const py = yToPx(pt.botY);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }
  ctx.restore();

  // Interpolate mattress top Y directly under focused zone
  const zoneDisp = sampleDy(sampleFn, focusX, sliceZ);
  const surfaceAtZoneY =
    restMattressBottom + mattressThickness + Math.max(-0.085, Math.min(0.095, zoneDisp));

  // Draw stylized patient cross-section & bone prominence
  drawPatientSilhouette(ctx, focusZone, xToPx, yToPx, surfaceAtZoneY, pressure);

  // Top overlay HUD inside 2D canvas: pressure readout & status badge
  ctx.save();
  const readoutText = `${Math.round(pressure)} mmHg`;
  ctx.fillStyle = status.color;
  ctx.font = '700 13px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(readoutText, 12, 16);

  // Status badge pill on top-right
  ctx.font = '700 9.5px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
  const badgeW = Math.ceil(ctx.measureText(status.label).width) + 14;
  const badgeX = cssW - badgeW - 10;
  const badgeY = 7;

  ctx.fillStyle = status.bg;
  ctx.strokeStyle = status.border;
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, 18, 9);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = status.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(status.label, badgeX + badgeW / 2, badgeY + 9.5);

  // Subtle HAMMOCKING warning tag for monolithic auxetic when trough retention < 50%
  if (mattressType === 'monolithic_auxetic' && troughRetentionPct < 50) {
    const warnText = 'HAMMOCKING';
    ctx.font = '700 8.5px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
    const warnW = Math.ceil(ctx.measureText(warnText).width) + 12;
    const warnX = cssW - warnW - 10;
    const warnY = badgeY + 22;

    ctx.fillStyle = 'rgba(120, 53, 15, 0.85)';
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, warnX, warnY, warnW, 15, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(warnText, warnX + warnW / 2, warnY + 8);
  }

  // Compact footer readout: Cradle peak & Trough retention
  const footerText = `Cradle: ${Math.round(cradlePeakMmHg)} mmHg · Trough: ${Math.round(troughRetentionPct)}%`;
  ctx.font = '600 9.5px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle =
    troughRetentionPct < 50
      ? '#fbbf24'
      : mattressType === 'auxetic_hybrid'
        ? '#34d399'
        : '#93c5fd';
  ctx.fillText(footerText, xToPx(0.45), basePxY + 4);
  ctx.restore();

  ctx.restore();
}
