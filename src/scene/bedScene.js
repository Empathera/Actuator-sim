import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BED_DIMS } from '../simulation/patientBiometrics.js';
import { createPatientRig } from './patientMesh.js';

const GRID_X = 48;
const GRID_Z = 96;
const COLS = GRID_X + 1;
const ROWS = GRID_Z + 1;

const ROLE_COLORS = {
  drop: new THREE.Color('#38bdf8'),
  lift_cradle: new THREE.Color('#10b981'),
  lift_ramp: new THREE.Color('#10b981'),
  neutral: new THREE.Color('#64748b'),
};

// Precomputed heatmap stop colors
const HM_LOW_BLUE = new THREE.Color('#2563eb');
const HM_CYAN = new THREE.Color('#06b6d4');
const HM_GREEN = new THREE.Color('#10b981');
const HM_LIME = new THREE.Color('#84cc16');
const HM_AMBER = new THREE.Color('#f59e0b');
const HM_ORANGE = new THREE.Color('#ea580c');
const HM_CRIMSON = new THREE.Color('#dc2626');
const HM_DEEP_RED = new THREE.Color('#991b1b');
const FOAM_TOP_COLOR = new THREE.Color('#e2e8f0');
const FOAM_SIDE_COLOR = new THREE.Color('#cbd5e1');

const CAMERA_PRESETS = {
  perspective: {
    pos: new THREE.Vector3(1.52, 1.12, 1.36),
    target: new THREE.Vector3(0.0, 0.34, 0.0),
  },
  underbed: {
    pos: new THREE.Vector3(0.92, 0.05, 0.86),
    target: new THREE.Vector3(0.0, 0.21, 0.04),
  },
  elbow: {
    pos: new THREE.Vector3(-0.88, 0.64, 0.24),
    target: new THREE.Vector3(-0.24, 0.45, -0.10),
  },
  topdown: {
    pos: new THREE.Vector3(0.0, 2.35, 0.02),
    target: new THREE.Vector3(0.0, 0.42, 0.0),
  },
  side: {
    pos: new THREE.Vector3(1.88, 0.46, 0.0),
    target: new THREE.Vector3(0.0, 0.35, 0.0),
  },
};

const _tmpColor = new THREE.Color();
const _vUp = new THREE.Vector3(0, 1, 0);
const _vDir = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vP0 = new THREE.Vector3();
const _vP1 = new THREE.Vector3();
const _vP2 = new THREE.Vector3();
const _vKneeAxis = new THREE.Vector3();
const _qTilt = new THREE.Quaternion();
const _eulerTilt = new THREE.Euler(0, 0, 0, 'XYZ');

function pressureToColor(pressureMmHg, outColor) {
  const p = Number.isFinite(pressureMmHg) ? Math.max(0, pressureMmHg) : 0;
  if (p < 20) {
    const t = p / 20;
    return outColor.copy(HM_LOW_BLUE).lerp(HM_CYAN, t);
  }
  if (p < 32) {
    const t = (p - 20) / 12;
    return outColor.copy(HM_GREEN).lerp(HM_LIME, t);
  }
  if (p < 55) {
    const t = (p - 32) / 23;
    return outColor.copy(HM_AMBER).lerp(HM_ORANGE, t);
  }
  const t = Math.min(1, (p - 55) / 35);
  return outColor.copy(HM_CRIMSON).lerp(HM_DEEP_RED, t);
}

/**
 * Orient a unit-height (length=1 along Y) cylinder mesh between pStart and pEnd.
 */
function alignCylinderBetween(mesh, pStart, pEnd, radiusScale = 1) {
  _vDir.subVectors(pEnd, pStart);
  const len = _vDir.length();
  if (len < 1e-5) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  _vMid.addVectors(pStart, pEnd).multiplyScalar(0.5);
  mesh.position.copy(_vMid);
  _vDir.divideScalar(len);
  mesh.quaternion.setFromUnitVectors(_vUp, _vDir);
  mesh.scale.set(radiusScale, len, radiusScale);
}

/**
 * Build the deformable watertight 48x96 mattress BufferGeometry with top, bottom,
 * and 4 side skirts so vertex height updates deform seamlessly.
 */
function createMattressGeometry(width, length, neutralBotY, thickness) {
  const halfW = width * 0.5;
  const halfL = length * 0.5;
  const gridCount = COLS * ROWS;

  const offsetTop = 0;
  const offsetBot = offsetTop + gridCount;
  const offsetLeft = offsetBot + gridCount; // 2 * ROWS
  const offsetRight = offsetLeft + 2 * ROWS; // 2 * ROWS
  const offsetHead = offsetRight + 2 * ROWS; // 2 * COLS
  const offsetFoot = offsetHead + 2 * COLS; // 2 * COLS
  const totalVerts = offsetFoot + 2 * COLS;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  const gridX = new Float32Array(gridCount);
  const gridZ = new Float32Array(gridCount);

  for (let iz = 0; iz < ROWS; iz++) {
    const v = iz / GRID_Z;
    const z = -halfL + v * length;
    for (let ix = 0; ix < COLS; ix++) {
      const u = ix / GRID_X;
      const x = -halfW + u * width;
      const idx = iz * COLS + ix;
      gridX[idx] = x;
      gridZ[idx] = z;

      // Top vertex
      const t3 = (offsetTop + idx) * 3;
      positions[t3] = x;
      positions[t3 + 1] = neutralBotY + thickness;
      positions[t3 + 2] = z;
      normals[t3 + 1] = 1;
      uvs[(offsetTop + idx) * 2] = u;
      uvs[(offsetTop + idx) * 2 + 1] = v;

      // Bottom vertex
      const b3 = (offsetBot + idx) * 3;
      positions[b3] = x;
      positions[b3 + 1] = neutralBotY;
      positions[b3 + 2] = z;
      normals[b3 + 1] = -1;
      uvs[(offsetBot + idx) * 2] = u;
      uvs[(offsetBot + idx) * 2 + 1] = v;
    }
  }

  // Initialize side skirts (Left & Right)
  for (let iz = 0; iz < ROWS; iz++) {
    const v = iz / GRID_Z;
    const z = -halfL + v * length;
    const lBase = (offsetLeft + iz * 2) * 3;
    positions[lBase] = -halfW;
    positions[lBase + 1] = neutralBotY + thickness;
    positions[lBase + 2] = z;
    positions[lBase + 3] = -halfW;
    positions[lBase + 4] = neutralBotY;
    positions[lBase + 5] = z;
    normals[lBase] = -1;
    normals[lBase + 3] = -1;

    const rBase = (offsetRight + iz * 2) * 3;
    positions[rBase] = halfW;
    positions[rBase + 1] = neutralBotY + thickness;
    positions[rBase + 2] = z;
    positions[rBase + 3] = halfW;
    positions[rBase + 4] = neutralBotY;
    positions[rBase + 5] = z;
    normals[rBase] = 1;
    normals[rBase + 3] = 1;
  }

  // Initialize side skirts (Head & Foot)
  for (let ix = 0; ix < COLS; ix++) {
    const u = ix / GRID_X;
    const x = -halfW + u * width;
    const hBase = (offsetHead + ix * 2) * 3;
    positions[hBase] = x;
    positions[hBase + 1] = neutralBotY + thickness;
    positions[hBase + 2] = -halfL;
    positions[hBase + 3] = x;
    positions[hBase + 4] = neutralBotY;
    positions[hBase + 5] = -halfL;
    normals[hBase + 2] = -1;
    normals[hBase + 5] = -1;

    const fBase = (offsetFoot + ix * 2) * 3;
    positions[fBase] = x;
    positions[fBase + 1] = neutralBotY + thickness;
    positions[fBase + 2] = halfL;
    positions[fBase + 3] = x;
    positions[fBase + 4] = neutralBotY;
    positions[fBase + 5] = halfL;
    normals[fBase + 2] = 1;
    normals[fBase + 5] = 1;
  }

  // Default vertex colors
  for (let i = 0; i < totalVerts; i++) {
    colors[i * 3] = FOAM_TOP_COLOR.r;
    colors[i * 3 + 1] = FOAM_TOP_COLOR.g;
    colors[i * 3 + 2] = FOAM_TOP_COLOR.b;
  }

  // Build triangle indices
  const indices = [];
  for (let iz = 0; iz < GRID_Z; iz++) {
    for (let ix = 0; ix < GRID_X; ix++) {
      const a = offsetTop + iz * COLS + ix;
      const b = a + 1;
      const c = a + COLS;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);

      const ba = offsetBot + iz * COLS + ix;
      const bb = ba + 1;
      const bc = ba + COLS;
      const bd = bc + 1;
      indices.push(ba, bb, bc, bb, bd, bc);
    }
  }

  // Left & Right side skirt triangles
  for (let iz = 0; iz < GRID_Z; iz++) {
    const lt0 = offsetLeft + iz * 2;
    const lb0 = lt0 + 1;
    const lt1 = lt0 + 2;
    const lb1 = lt0 + 3;
    indices.push(lt0, lb0, lt1, lt1, lb0, lb1);

    const rt0 = offsetRight + iz * 2;
    const rb0 = rt0 + 1;
    const rt1 = rt0 + 2;
    const rb1 = rt0 + 3;
    indices.push(rt0, rt1, rb0, rt1, rb1, rb0);
  }

  // Head & Foot side skirt triangles
  for (let ix = 0; ix < GRID_X; ix++) {
    const ht0 = offsetHead + ix * 2;
    const hb0 = ht0 + 1;
    const ht1 = ht0 + 2;
    const hb1 = ht0 + 3;
    indices.push(ht0, ht1, hb0, ht1, hb1, hb0);

    const ft0 = offsetFoot + ix * 2;
    const fb0 = ft0 + 1;
    const ft1 = ft0 + 2;
    const fb1 = ft0 + 3;
    indices.push(ft0, fb0, ft1, ft1, fb0, fb1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);

  return {
    geometry,
    positions,
    normals,
    colors,
    gridX,
    gridZ,
    offsets: { offsetTop, offsetBot, offsetLeft, offsetRight, offsetHead, offsetFoot },
  };
}

/**
 * Procedurally generate a high-contrast tileable re-entrant auxetic bow-tie
 * honeycomb CanvasTexture with emerald/teal struts and transparent cell voids.
 */
function createAuxeticLatticeTexture(maxAnisotropy = 4) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cellsX = 4;
  const cellsY = 4;
  const cw = size / cellsX;
  const ch = size / cellsY;

  const drawBowTieCell = (cx, cy, w, h, strokeColor, lineWidth) => {
    const hw = w * 0.46;
    const hh = h * 0.44;
    const pinchX = w * 0.24; // inward re-entrant vertex offset

    // 6 vertices of a concave re-entrant bow-tie hexagon
    const tlX = cx - hw;
    const tlY = cy - hh;
    const trX = cx + hw;
    const trY = cy - hh;
    const mrX = cx + pinchX;
    const mrY = cy;
    const brX = cx + hw;
    const brY = cy + hh;
    const blX = cx - hw;
    const blY = cy + hh;
    const mlX = cx - pinchX;
    const mlY = cy;

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.moveTo(tlX, tlY);
    ctx.lineTo(trX, trY);
    ctx.lineTo(mrX, mrY);
    ctx.lineTo(brX, brY);
    ctx.lineTo(blX, blY);
    ctx.lineTo(mlX, mlY);
    ctx.closePath();
    ctx.stroke();

    // Horizontal bridge ligaments connecting neighboring cells horizontally
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.5, cy);
    ctx.lineTo(mlX, mlY);
    ctx.moveTo(mrX, mrY);
    ctx.lineTo(cx + w * 0.5, cy);
    ctx.stroke();

    // Vertical bridge ligaments connecting stacked cells
    ctx.beginPath();
    ctx.moveTo(cx, cy - h * 0.5);
    ctx.lineTo(cx, tlY);
    ctx.moveTo(cx, blY);
    ctx.lineTo(cx, cy + h * 0.5);
    ctx.stroke();
  };

  // Pass 1: rich emerald base strut glow
  for (let row = -1; row <= cellsY; row++) {
    const xShift = (row & 1) ? cw * 0.5 : 0;
    for (let col = -1; col <= cellsX; col++) {
      const cx = col * cw + cw * 0.5 + xShift;
      const cy = row * ch + ch * 0.5;
      drawBowTieCell(cx, cy, cw, ch, 'rgba(16, 185, 129, 0.92)', 7.5);
    }
  }

  // Pass 2: crisp bright teal-emerald core rib highlight
  for (let row = -1; row <= cellsY; row++) {
    const xShift = (row & 1) ? cw * 0.5 : 0;
    for (let col = -1; col <= cellsX; col++) {
      const cx = col * cw + cw * 0.5 + xShift;
      const cy = row * ch + ch * 0.5;
      drawBowTieCell(cx, cy, cw, ch, '#34d399', 3.0);

      // Re-entrant flex hinge nodes
      const pinchX = cw * 0.24;
      ctx.fillStyle = '#a7f3d0';
      ctx.beginPath();
      ctx.arc(cx - pinchX, cy, 3.2, 0, Math.PI * 2);
      ctx.arc(cx + pinchX, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 13);
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Build a 48x96 deformable auxetic topper surface floating 0.004 m above the mattress top.
 */
function createAuxeticTopperGeometry(width, length, topBaseY) {
  const halfW = width * 0.5;
  const halfL = length * 0.5;
  const gridCount = COLS * ROWS;

  const positions = new Float32Array(gridCount * 3);
  const normals = new Float32Array(gridCount * 3);
  const uvs = new Float32Array(gridCount * 2);

  for (let iz = 0; iz < ROWS; iz++) {
    const v = iz / GRID_Z;
    const z = -halfL + v * length;
    for (let ix = 0; ix < COLS; ix++) {
      const u = ix / GRID_X;
      const x = -halfW + u * width;
      const idx = iz * COLS + ix;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = topBaseY + 0.004;
      positions[idx * 3 + 2] = z;

      normals[idx * 3] = 0;
      normals[idx * 3 + 1] = 1;
      normals[idx * 3 + 2] = 0;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  const indices = [];
  for (let iz = 0; iz < GRID_Z; iz++) {
    for (let ix = 0; ix < GRID_X; ix++) {
      const a = iz * COLS + ix;
      const b = a + 1;
      const c = a + COLS;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);

  return { geometry, positions, normals };
}

/**
 * Build segmented zone flexion-relief slit lines (for auxetic_hybrid mode)
 * aligned to the 48x96 mattress grid so they deform tightly with dyGrid.
 */
function createAuxeticReliefLinesGeometry(width, length, topBaseY) {
  const halfW = width * 0.5;
  const halfL = length * 0.5;
  const gridIndices = [];

  // Transverse zone relief slits (dashed every other segment)
  const zBoundaries = [-0.60, -0.32, -0.02, 0.24, 0.58];
  for (const zb of zBoundaries) {
    const iz = THREE.MathUtils.clamp(
      Math.round(((zb + halfL) / length) * GRID_Z),
      1,
      GRID_Z - 1
    );
    for (let ix = 1; ix < GRID_X - 1; ix += 2) {
      gridIndices.push(iz * COLS + ix, iz * COLS + ix + 1);
    }
  }

  // Longitudinal lateral channel relief slits (flanking sacrum/elbows/heels)
  const xBoundaries = [-0.22, 0.22];
  for (const xb of xBoundaries) {
    const ix = THREE.MathUtils.clamp(
      Math.round(((xb + halfW) / width) * GRID_X),
      1,
      GRID_X - 1
    );
    for (let iz = 4; iz < GRID_Z - 4; iz += 2) {
      gridIndices.push(iz * COLS + ix, (iz + 1) * COLS + ix);
    }
  }

  const positions = new Float32Array(gridIndices.length * 3);
  for (let i = 0; i < gridIndices.length; i++) {
    const idx = gridIndices[i];
    const iz = Math.floor(idx / COLS);
    const ix = idx - iz * COLS;
    positions[i * 3] = -halfW + (ix / GRID_X) * width;
    positions[i * 3 + 1] = topBaseY + 0.0055;
    positions[i * 3 + 2] = -halfL + (iz / GRID_Z) * length;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return { geometry, positions, gridIndices };
}

export class BedScene3D {
  constructor(containerEl) {
    if (!containerEl) {
      throw new Error('BedScene3D requires a valid DOM container element.');
    }

    this.containerEl = containerEl;
    this.width = BED_DIMS?.width ?? 0.90;
    this.length = BED_DIMS?.length ?? 2.00;
    this.mattressThickness = BED_DIMS?.mattressThickness ?? 0.15;
    this.actuatorBaseY = BED_DIMS?.actuatorBaseY ?? 0.0;
    this.actuatorNeutralTopY = BED_DIMS?.actuatorNeutralTopY ?? 0.34;

    this._heatmapEnabled = true;
    this._mattressOpacity = 0.62;
    this._disposed = false;

    // Scene & medical-lab background
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0b1120');
    this.scene.fog = new THREE.FogExp2('#0b1120', 0.075);

    const initW = Math.max(1, containerEl.clientWidth || window.innerWidth);
    const initH = Math.max(1, containerEl.clientHeight || window.innerHeight);

    this.camera = new THREE.PerspectiveCamera(42, initW / initH, 0.05, 30);
    this.camera.position.copy(CAMERA_PRESETS.perspective.pos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(initW, initH);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    containerEl.appendChild(this.renderer.domElement);

    // OrbitControls: left orbit, right pan, scroll zoom, allow slight under-bed inspection
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.target.copy(CAMERA_PRESETS.perspective.target);
    this.controls.minDistance = 0.55;
    this.controls.maxDistance = 5.5;
    this.controls.minPolarAngle = 0.05;
    this.controls.maxPolarAngle = Math.PI * 0.62;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };

    // Active camera preset interpolation state
    this._camTransition = null;
    this._onControlsStart = () => {
      this._camTransition = null;
    };
    this.controls.addEventListener('start', this._onControlsStart);

    // Responsive resizing
    this._onResize = () => this._handleResize();
    window.addEventListener('resize', this._onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(this._onResize);
      this._resizeObserver.observe(containerEl);
    }

    // Build environment, frame, mattress, actuators container, and patient rig
    this._setupLighting();
    this._buildLabFloorAndBedFrame();
    this._buildMattress();
    this._initActuatorResources();

    this.actuatorGroup = new THREE.Group();
    this.actuatorGroup.name = 'ActuatorArray';
    this.scene.add(this.actuatorGroup);
    this._actuatorEntries = [];
    this._builtActuatorCount = -1;
    this._builtJointsPerActuator = -1;

    this.patientRig = createPatientRig();
    this.scene.add(this.patientRig.group);

    this._lastUpdateMs = performance.now();
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  _handleResize() {
    if (this._disposed) return;
    const w = Math.max(1, this.containerEl.clientWidth || window.innerWidth);
    const h = Math.max(1, this.containerEl.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _setupLighting() {
    const hemi = new THREE.HemisphereLight('#dbeafe', '#0f172a', 0.72);
    this.scene.add(hemi);

    const ambient = new THREE.AmbientLight('#94a3b8', 0.25);
    this.scene.add(ambient);

    // Studio key light (casts soft clinical shadow)
    const keyLight = new THREE.DirectionalLight('#f8fafc', 1.75);
    keyLight.position.set(2.4, 4.0, 2.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.camera.left = -1.6;
    keyLight.shadow.camera.right = 1.6;
    keyLight.shadow.camera.top = 1.6;
    keyLight.shadow.camera.bottom = -1.6;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    // Studio fill light
    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.72);
    fillLight.position.set(-2.6, 1.9, -1.6);
    this.scene.add(fillLight);

    // Rim / low-angle inspection light so under-bed actuators have crisp metallic highlights
    const rimLight = new THREE.DirectionalLight('#7dd3fc', 0.55);
    rimLight.position.set(0.2, -0.45, 2.4);
    this.scene.add(rimLight);

    const underBounce = new THREE.PointLight('#e0f2fe', 0.55, 4.5, 1.5);
    underBounce.position.set(0, 0.14, 0);
    this.scene.add(underBounce);
  }

  _buildLabFloorAndBedFrame() {
    const floorY = -0.34;

    // Dark matte lab floor plane
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#070c17',
      roughness: 0.92,
      metalness: 0.05,
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = floorY - 0.002;
    floorMesh.receiveShadow = true;
    this.scene.add(floorMesh);

    const grid = new THREE.GridHelper(8, 32, '#1e3a5f', '#132038');
    grid.position.y = floorY;
    this.scene.add(grid);

    // Bed base chassis plate at y = -0.02..0.0
    const frameGroup = new THREE.Group();
    frameGroup.name = 'BedBaseFrame';

    const chassisMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.36,
      metalness: 0.72,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.30,
      metalness: 0.78,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: '#0ea5e9',
      emissive: '#0284c7',
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.4,
    });

    const plateW = this.width + 0.04;
    const plateL = this.length + 0.04;
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(plateW, 0.02, plateL),
      chassisMat
    );
    plate.position.set(0, -0.01, 0);
    plate.receiveShadow = true;
    plate.castShadow = true;
    frameGroup.add(plate);

    // Low-profile perimeter rails (kept at y = -0.022..0.006 so actuators remain unobstructed)
    const railThick = 0.018;
    const railHeight = 0.026;
    const sideRailGeo = new THREE.BoxGeometry(railThick, railHeight, plateL + 0.02);
    const leftRail = new THREE.Mesh(sideRailGeo, railMat);
    leftRail.position.set(-plateW * 0.5 - railThick * 0.5 + 0.004, -0.008, 0);
    const rightRail = new THREE.Mesh(sideRailGeo, railMat);
    rightRail.position.set(plateW * 0.5 + railThick * 0.5 - 0.004, -0.008, 0);
    frameGroup.add(leftRail, rightRail);

    const endRailGeo = new THREE.BoxGeometry(plateW + railThick * 2, railHeight, railThick);
    const headRail = new THREE.Mesh(endRailGeo, railMat);
    headRail.position.set(0, -0.008, -plateL * 0.5 - railThick * 0.5 + 0.004);
    const footRail = new THREE.Mesh(endRailGeo, railMat);
    footRail.position.set(0, -0.008, plateL * 0.5 + railThick * 0.5 - 0.004);
    frameGroup.add(headRail, footRail);

    // Subtle glowing head-end indicator strip so head (-Z) is intuitively readable
    const headAccent = new THREE.Mesh(
      new THREE.BoxGeometry(this.width * 0.45, 0.005, 0.006),
      accentMat
    );
    headAccent.position.set(0, 0.005, -plateL * 0.5 - 0.006);
    frameGroup.add(headAccent);

    // Sleek medical pedestal legs down to the lab floor
    const legH = Math.abs(floorY) - 0.02;
    const legGeo = new THREE.CylinderGeometry(0.026, 0.032, legH, 16);
    const legPositions = [
      [-plateW * 0.38, -plateL * 0.38],
      [plateW * 0.38, -plateL * 0.38],
      [-plateW * 0.38, plateL * 0.38],
      [plateW * 0.38, plateL * 0.38],
    ];
    for (const [lx, lz] of legPositions) {
      const leg = new THREE.Mesh(legGeo, chassisMat);
      leg.position.set(lx, -0.02 - legH * 0.5, lz);
      leg.castShadow = true;
      frameGroup.add(leg);
    }

    this.scene.add(frameGroup);
  }

  _buildMattress() {
    this._mattressData = createMattressGeometry(
      this.width,
      this.length,
      this.actuatorNeutralTopY,
      this.mattressThickness
    );

    this.mattressMaterial = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      transparent: true,
      opacity: this._mattressOpacity,
      roughness: 0.45,
      metalness: 0.04,
      clearcoat: 0.12,
      clearcoatRoughness: 0.65,
      depthWrite: this._mattressOpacity >= 0.98,
    });

    this.mattressMesh = new THREE.Mesh(this._mattressData.geometry, this.mattressMaterial);
    this.mattressMesh.name = 'DeformableMattress';
    this.mattressMesh.castShadow = false;
    this.mattressMesh.receiveShadow = true;
    this.mattressMesh.renderOrder = 2;
    this.scene.add(this.mattressMesh);

    // 3D Auxetic Lattice Topper Mesh (48x96 deformable surface floating 0.004 m over top)
    const topBaseY = this.actuatorNeutralTopY + this.mattressThickness;
    const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy?.() || 4;
    this._auxeticTexture = createAuxeticLatticeTexture(maxAniso);
    this._auxeticData = createAuxeticTopperGeometry(this.width, this.length, topBaseY);
    this.auxeticTopperMaterial = new THREE.MeshStandardMaterial({
      map: this._auxeticTexture,
      color: new THREE.Color('#ffffff'),
      emissive: new THREE.Color('#10b981'),
      emissiveIntensity: 0.30,
      transparent: true,
      opacity: Math.min(0.94, this._mattressOpacity + 0.28),
      alphaTest: 0.08,
      roughness: 0.42,
      metalness: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.auxeticTopperMesh = new THREE.Mesh(
      this._auxeticData.geometry,
      this.auxeticTopperMaterial
    );
    this.auxeticTopperMesh.name = 'AuxeticLatticeTopper';
    this.auxeticTopperMesh.renderOrder = 3;
    this.scene.add(this.auxeticTopperMesh);

    // Segmented zone flexion relief slits (visible in auxetic_hybrid mode)
    this._reliefData = createAuxeticReliefLinesGeometry(this.width, this.length, topBaseY);
    this.auxeticReliefMaterial = new THREE.LineBasicMaterial({
      color: '#fb923c',
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.auxeticReliefLines = new THREE.LineSegments(
      this._reliefData.geometry,
      this.auxeticReliefMaterial
    );
    this.auxeticReliefLines.name = 'AuxeticReliefSlits';
    this.auxeticReliefLines.renderOrder = 4;
    this.scene.add(this.auxeticReliefLines);

    this._currentMattressType = 'auxetic_hybrid';
    this._dyGrid = new Float32Array(COLS * ROWS);
    this._pressureGrid = new Float32Array(COLS * ROWS);
  }

  _initActuatorResources() {
    // Shared geometries across all actuators for high performance
    this._actGeos = {
      basePlate: new THREE.CylinderGeometry(0.027, 0.031, 0.008, 16),
      baseSocket: new THREE.CylinderGeometry(0.019, 0.022, 0.014, 14),
      ballJoint: new THREE.SphereGeometry(0.0145, 16, 12),
      midBallJoint: new THREE.SphereGeometry(0.014, 16, 12),
      topBallJoint: new THREE.SphereGeometry(0.0135, 16, 12),
      unitCylinder: new THREE.CylinderGeometry(1, 1, 1, 14),
      accentRing: new THREE.TorusGeometry(0.019, 0.0032, 10, 20),
      padBody: new THREE.CylinderGeometry(0.036, 0.031, 0.013, 18),
      padCushion: new THREE.CylinderGeometry(0.037, 0.036, 0.005, 18),
    };

    // Shared structural metallic materials
    this._actMats = {
      basePlate: new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.42,
        metalness: 0.78,
      }),
      housing: new THREE.MeshStandardMaterial({
        color: '#334155',
        roughness: 0.35,
        metalness: 0.75,
      }),
      chromeRod: new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        roughness: 0.16,
        metalness: 0.92,
      }),
      ballJoint: new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        roughness: 0.20,
        metalness: 0.88,
      }),
      padBody: new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.55,
        metalness: 0.35,
      }),
      padCushion: new THREE.MeshStandardMaterial({
        color: '#475569',
        roughness: 0.72,
        metalness: 0.08,
      }),
    };

    // Role-colored glowing accent materials
    this._roleMaterials = {
      drop: new THREE.MeshStandardMaterial({
        color: ROLE_COLORS.drop,
        emissive: ROLE_COLORS.drop,
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.3,
      }),
      lift_cradle: new THREE.MeshStandardMaterial({
        color: ROLE_COLORS.lift_cradle,
        emissive: ROLE_COLORS.lift_cradle,
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.3,
      }),
      lift_ramp: new THREE.MeshStandardMaterial({
        color: ROLE_COLORS.lift_ramp,
        emissive: ROLE_COLORS.lift_ramp,
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.3,
      }),
      neutral: new THREE.MeshStandardMaterial({
        color: ROLE_COLORS.neutral,
        emissive: ROLE_COLORS.neutral,
        emissiveIntensity: 0.20,
        roughness: 0.45,
        metalness: 0.4,
      }),
    };
  }

  _rebuildActuators(actuators, jointsPerActuator) {
    // Clear existing actuator hierarchy (geometries & materials are shared)
    while (this.actuatorGroup.children.length > 0) {
      this.actuatorGroup.remove(this.actuatorGroup.children[0]);
    }
    this._actuatorEntries = [];

    const joints = THREE.MathUtils.clamp(Math.round(jointsPerActuator || 2), 1, 3);
    const g = this._actGeos;
    const m = this._actMats;

    for (let i = 0; i < actuators.length; i++) {
      const act = actuators[i];
      const root = new THREE.Group();
      root.position.set(act.x ?? 0, this.actuatorBaseY, act.z ?? 0);

      // Base mounting plate at y = 0.0
      const basePlate = new THREE.Mesh(g.basePlate, m.basePlate);
      basePlate.position.y = 0.004;
      basePlate.castShadow = true;
      basePlate.receiveShadow = true;
      root.add(basePlate);

      const baseSocket = new THREE.Mesh(g.baseSocket, m.housing);
      baseSocket.position.y = 0.011;
      root.add(baseSocket);

      // Base ball joint (visible for 2-joint and 3-joint; rigid socket only for 1-joint)
      let baseBall = null;
      if (joints >= 2) {
        baseBall = new THREE.Mesh(g.ballJoint, m.ballJoint);
        baseBall.position.y = 0.019;
        root.add(baseBall);
      }

      // Lower housing / arm cylinder
      const lowerShaft = new THREE.Mesh(g.unitCylinder, m.housing);
      lowerShaft.castShadow = true;
      root.add(lowerShaft);

      // Middle knee ball joint (3-joint only)
      let midBall = null;
      if (joints === 3) {
        midBall = new THREE.Mesh(g.midBallJoint, m.ballJoint);
        root.add(midBall);
      }

      // Upper telescoping chrome piston rod
      const upperRod = new THREE.Mesh(g.unitCylinder, m.chromeRod);
      upperRod.castShadow = true;
      root.add(upperRod);

      // Top ball joint (present in 1, 2, and 3 joint configurations)
      const topBall = new THREE.Mesh(g.topBallJoint, m.ballJoint);
      root.add(topBall);

      // Role-colored glowing LED collar ring
      const accentRing = new THREE.Mesh(g.accentRing, this._roleMaterials.neutral);
      accentRing.rotation.x = Math.PI / 2;
      root.add(accentRing);

      // Tilting cushioned load-spreader pad assembly
      const padGroup = new THREE.Group();
      const padBody = new THREE.Mesh(g.padBody, m.padBody);
      padBody.position.y = -0.008;
      const padCushion = new THREE.Mesh(g.padCushion, m.padCushion);
      padCushion.position.y = -0.001;
      const padRimRing = new THREE.Mesh(
        g.accentRing,
        this._roleMaterials.neutral
      );
      padRimRing.rotation.x = Math.PI / 2;
      padRimRing.scale.setScalar(1.75);
      padRimRing.position.y = -0.010;
      padGroup.add(padBody, padCushion, padRimRing);
      root.add(padGroup);

      this.actuatorGroup.add(root);
      this._actuatorEntries.push({
        root,
        basePlate,
        baseSocket,
        baseBall,
        lowerShaft,
        midBall,
        upperRod,
        topBall,
        accentRing,
        padGroup,
        padRimRing,
        joints,
      });
    }

    this._builtActuatorCount = actuators.length;
    this._builtJointsPerActuator = joints;
  }

  _updateActuators(simState, sampleFn) {
    const actuators = simState?.actuators;
    if (!Array.isArray(actuators)) return;

    const jointsPerActuator = THREE.MathUtils.clamp(
      Math.round(
        simState?.jointsPerActuator ??
          simState?.config?.jointsPerActuator ??
          2
      ),
      1,
      3
    );

    if (
      actuators.length !== this._builtActuatorCount ||
      jointsPerActuator !== this._builtJointsPerActuator
    ) {
      this._rebuildActuators(actuators, jointsPerActuator);
    }

    for (let i = 0; i < actuators.length; i++) {
      const act = actuators[i];
      const entry = this._actuatorEntries[i];
      const ax = act.x ?? 0;
      const az = act.z ?? 0;
      entry.root.position.set(ax, this.actuatorBaseY, az);

      const ext = Number.isFinite(act.extension) ? act.extension : 0;
      const rawTopY = Math.max(0.11, this.actuatorNeutralTopY + ext);

      // Anchor pad flush against actual deformed mattress underside at (ax, az) so rods never poke through
      let topY = rawTopY;
      if (typeof sampleFn === 'function') {
        const sample = sampleFn(ax, az);
        const dy = typeof sample === 'number' ? sample : Number(sample?.dy);
        if (Number.isFinite(dy)) {
          const mattressUnderY = this.actuatorNeutralTopY + dy - 0.004;
          topY = Math.max(0.11, Math.min(rawTopY, mattressUnderY));
        }
      }

      const tiltX = THREE.MathUtils.degToRad(act.tiltXDeg ?? 0);
      const tiltZ = THREE.MathUtils.degToRad(act.tiltZDeg ?? 0);
      _eulerTilt.set(tiltX, 0, tiltZ, 'XYZ');
      _qTilt.setFromEuler(_eulerTilt);

      // Update role color materials and active-motion ring pulse
      const roleKey = this._roleMaterials[act.role] ? act.role : 'neutral';
      const roleMat = this._roleMaterials[roleKey];
      if (entry.accentRing.material !== roleMat) {
        entry.accentRing.material = roleMat;
        entry.padRimRing.material = roleMat;
      }
      const pulseScale = act.isAdjusting ? 1.14 : 1.0;
      entry.accentRing.scale.set(pulseScale, pulseScale, pulseScale);

      const joints = entry.joints;

      // For 2- and 3-joint actuators, brace the base slightly outward so the tilted strut
      // leans inward directly up to the lifted cradle pad at local (0, topY, 0) without entering the trough.
      let baseOffX = 0;
      let baseOffZ = 0;
      if (joints >= 2) {
        const rawOffX = THREE.MathUtils.clamp(Math.sin(tiltZ) * 0.14, -0.055, 0.055);
        const rawOffZ = THREE.MathUtils.clamp(-Math.sin(tiltX) * 0.14, -0.055, 0.055);
        baseOffX = THREE.MathUtils.clamp(ax + rawOffX, -0.41, 0.41) - ax;
        baseOffZ = THREE.MathUtils.clamp(az + rawOffZ, -0.95, 0.95) - az;
      }

      if (entry.basePlate) {
        entry.basePlate.position.set(baseOffX, 0.004, baseOffZ);
      }
      if (entry.baseSocket) {
        entry.baseSocket.position.set(baseOffX, 0.011, baseOffZ);
      }
      if (entry.baseBall) {
        entry.baseBall.position.set(baseOffX, 0.019, baseOffZ);
      }

      if (joints === 1) {
        // 1 Joint: Rigid vertical base + telescoping shaft + 1 top ball joint + tilting pad
        _vP0.set(0, 0.012, 0);
        const topBallY = topY - 0.016;
        const barrelTopY = Math.min(topBallY - 0.025, 0.195);
        _vP1.set(0, barrelTopY, 0);
        _vP2.set(0, topBallY, 0);

        alignCylinderBetween(entry.lowerShaft, _vP0, _vP1, 0.016);
        alignCylinderBetween(entry.upperRod, _vP1, _vP2, 0.0095);

        entry.topBall.position.copy(_vP2);
        entry.accentRing.position.set(0, barrelTopY - 0.008, 0);
        entry.accentRing.quaternion.setFromEuler(
          _eulerTilt.set(Math.PI / 2, 0, 0)
        );

        entry.padGroup.position.set(0, topY, 0);
        entry.padGroup.quaternion.copy(_qTilt);
      } else if (joints === 2) {
        // 2 Joints: Outward-braced base gimbal + inward-leaning strut + top ball joint flush at (0, topY, 0)
        _vP0.set(baseOffX, 0.019, baseOffZ);
        _vP2.set(0, topY - 0.016, 0);
        _vDir.subVectors(_vP2, _vP0);
        const totalLen = Math.max(0.06, _vDir.length());
        _vDir.divideScalar(totalLen);

        const barrelLen = totalLen * 0.56;
        _vP1.copy(_vP0).addScaledVector(_vDir, barrelLen);

        alignCylinderBetween(entry.lowerShaft, _vP0, _vP1, 0.016);
        alignCylinderBetween(entry.upperRod, _vP0, _vP2, 0.0095);

        entry.topBall.position.copy(_vP2);

        entry.accentRing.position
          .copy(_vP0)
          .addScaledVector(_vDir, barrelLen - 0.01);
        entry.accentRing.quaternion.setFromUnitVectors(_vUp, _vDir);
        entry.accentRing.rotateX(Math.PI / 2);

        entry.padGroup.position.set(0, topY, 0);
        entry.padGroup.quaternion.copy(_qTilt);
      } else {
        // 3 Joints: Base ball joint + lower arm + middle knee/ball joint + upper rod + top ball joint at (0, topY, 0)
        _vP0.set(baseOffX, 0.019, baseOffZ);
        _vP2.set(0, topY - 0.016, 0);
        _vDir.subVectors(_vP2, _vP0).normalize();

        _vKneeAxis.set(_vDir.x, 0, _vDir.z);
        if (_vKneeAxis.lengthSq() < 1e-4) {
          _vKneeAxis.set(1, 0, 0);
        } else {
          _vKneeAxis.normalize();
        }
        _vKneeAxis.addScaledVector(_vDir, -_vKneeAxis.dot(_vDir)).normalize();

        const kneeBend = THREE.MathUtils.clamp(
          0.014 + Math.max(0, 0.09 - ext) * 0.22,
          0.012,
          0.042
        );
        _vP1
          .addVectors(_vP0, _vP2)
          .multiplyScalar(0.5)
          .addScaledVector(_vKneeAxis, kneeBend);

        alignCylinderBetween(entry.lowerShaft, _vP0, _vP1, 0.0145);
        entry.midBall.position.copy(_vP1);
        alignCylinderBetween(entry.upperRod, _vP1, _vP2, 0.010);
        entry.topBall.position.copy(_vP2);

        _vMid.lerpVectors(_vP0, _vP1, 0.80);
        entry.accentRing.position.copy(_vMid);
        _vDir.subVectors(_vP1, _vP0).normalize();
        entry.accentRing.quaternion.setFromUnitVectors(_vUp, _vDir);
        entry.accentRing.rotateX(Math.PI / 2);

        entry.padGroup.position.set(0, topY, 0);
        entry.padGroup.quaternion.copy(_qTilt);
      }
    }
  }

  _updateMattress(sampleFn, simState) {
    const {
      geometry,
      positions,
      normals,
      colors,
      gridX,
      gridZ,
      offsets,
    } = this._mattressData;
    const dyGrid = this._dyGrid;
    const pGrid = this._pressureGrid;
    const botBase = this.actuatorNeutralTopY;
    const topBase = this.actuatorNeutralTopY + this.mattressThickness;
    const dx = this.width / GRID_X;
    const dz = this.length / GRID_Z;

    // 1. Sample displacement & pressure once per grid node
    for (let idx = 0; idx < COLS * ROWS; idx++) {
      let dy = 0;
      let pressure = 0;
      if (typeof sampleFn === 'function') {
        const res = sampleFn(gridX[idx], gridZ[idx]);
        if (typeof res === 'number') {
          dy = Number.isFinite(res) ? res : 0;
        } else if (res) {
          dy = Number.isFinite(res.dy) ? res.dy : 0;
          pressure = Number.isFinite(res.pressureMmHg ?? res.pressure)
            ? (res.pressureMmHg ?? res.pressure)
            : 0;
        }
      }
      dyGrid[idx] = dy;
      pGrid[idx] = pressure;

      const t3 = (offsets.offsetTop + idx) * 3;
      const b3 = (offsets.offsetBot + idx) * 3;
      positions[t3 + 1] = topBase + dy;
      positions[b3 + 1] = botBase + dy;

      if (this._heatmapEnabled) {
        pressureToColor(pressure, _tmpColor);
        colors[t3] = _tmpColor.r;
        colors[t3 + 1] = _tmpColor.g;
        colors[t3 + 2] = _tmpColor.b;

        colors[b3] = _tmpColor.r * 0.88;
        colors[b3 + 1] = _tmpColor.g * 0.88;
        colors[b3 + 2] = _tmpColor.b * 0.88;
      } else {
        colors[t3] = FOAM_TOP_COLOR.r;
        colors[t3 + 1] = FOAM_TOP_COLOR.g;
        colors[t3 + 2] = FOAM_TOP_COLOR.b;

        colors[b3] = FOAM_SIDE_COLOR.r;
        colors[b3 + 1] = FOAM_SIDE_COLOR.g;
        colors[b3 + 2] = FOAM_SIDE_COLOR.b;
      }
    }

    // 2. Smooth finite-difference normals for top & bottom grids
    for (let iz = 0; iz < ROWS; iz++) {
      const izU = iz > 0 ? iz - 1 : 0;
      const izD = iz < GRID_Z ? iz + 1 : GRID_Z;
      const dzSpan = (iz === 0 || iz === GRID_Z) ? dz : 2 * dz;

      for (let ix = 0; ix < COLS; ix++) {
        const ixL = ix > 0 ? ix - 1 : 0;
        const ixR = ix < GRID_X ? ix + 1 : GRID_X;
        const dxSpan = (ix === 0 || ix === GRID_X) ? dx : 2 * dx;

        const dhdx = (dyGrid[iz * COLS + ixR] - dyGrid[iz * COLS + ixL]) / dxSpan;
        const dhdz = (dyGrid[izD * COLS + ix] - dyGrid[izU * COLS + ix]) / dzSpan;
        const invLen = 1 / Math.hypot(-dhdx, 1, -dhdz);

        const idx = iz * COLS + ix;
        const t3 = (offsets.offsetTop + idx) * 3;
        normals[t3] = -dhdx * invLen;
        normals[t3 + 1] = invLen;
        normals[t3 + 2] = -dhdz * invLen;

        const b3 = (offsets.offsetBot + idx) * 3;
        normals[b3] = dhdx * invLen;
        normals[b3 + 1] = -invLen;
        normals[b3 + 2] = dhdz * invLen;
      }
    }

    // 3. Update side skirts (Left, Right, Head, Foot) so box stays watertight
    for (let iz = 0; iz < ROWS; iz++) {
      const leftIdx = iz * COLS;
      const rightIdx = iz * COLS + GRID_X;

      const dyL = dyGrid[leftIdx];
      const lBase = (offsets.offsetLeft + iz * 2) * 3;
      positions[lBase + 1] = topBase + dyL;
      positions[lBase + 4] = botBase + dyL;

      const dyR = dyGrid[rightIdx];
      const rBase = (offsets.offsetRight + iz * 2) * 3;
      positions[rBase + 1] = topBase + dyR;
      positions[rBase + 4] = botBase + dyR;

      const lColorSrc = (offsets.offsetTop + leftIdx) * 3;
      const rColorSrc = (offsets.offsetTop + rightIdx) * 3;
      for (let k = 0; k < 3; k++) {
        colors[lBase + k] = colors[lColorSrc + k] * 0.92;
        colors[lBase + 3 + k] = colors[lColorSrc + k] * 0.84;
        colors[rBase + k] = colors[rColorSrc + k] * 0.92;
        colors[rBase + 3 + k] = colors[rColorSrc + k] * 0.84;
      }
    }

    for (let ix = 0; ix < COLS; ix++) {
      const headIdx = ix;
      const footIdx = GRID_Z * COLS + ix;

      const dyH = dyGrid[headIdx];
      const hBase = (offsets.offsetHead + ix * 2) * 3;
      positions[hBase + 1] = topBase + dyH;
      positions[hBase + 4] = botBase + dyH;

      const dyF = dyGrid[footIdx];
      const fBase = (offsets.offsetFoot + ix * 2) * 3;
      positions[fBase + 1] = topBase + dyF;
      positions[fBase + 4] = botBase + dyF;

      const hColorSrc = (offsets.offsetTop + headIdx) * 3;
      const fColorSrc = (offsets.offsetTop + footIdx) * 3;
      for (let k = 0; k < 3; k++) {
        colors[hBase + k] = colors[hColorSrc + k] * 0.92;
        colors[hBase + 3 + k] = colors[hColorSrc + k] * 0.84;
        colors[fBase + k] = colors[fColorSrc + k] * 0.92;
        colors[fBase + 3 + k] = colors[fColorSrc + k] * 0.84;
      }
    }

    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.normal.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;

    // 4. Update 3D Auxetic Lattice Topper & Segmented Relief Slits
    const mattressType = simState?.mattressType || this._currentMattressType || 'auxetic_hybrid';
    this._currentMattressType = mattressType;

    if (this.auxeticTopperMesh && this._auxeticData) {
      if (mattressType === 'standard_foam') {
        this.auxeticTopperMesh.visible = false;
        if (this.auxeticReliefLines) this.auxeticReliefLines.visible = false;
      } else {
        this.auxeticTopperMesh.visible = true;
        const isMonolithic = mattressType === 'monolithic_auxetic';

        if (isMonolithic) {
          this.auxeticTopperMaterial.color.set('#a78bfa');
          this.auxeticTopperMaterial.emissive.set('#6366f1');
          this.auxeticTopperMaterial.emissiveIntensity = 0.36;
          this.auxeticTopperMaterial.opacity = Math.min(0.95, this._mattressOpacity + 0.32);
        } else {
          this.auxeticTopperMaterial.color.set('#ffffff');
          this.auxeticTopperMaterial.emissive.set('#10b981');
          this.auxeticTopperMaterial.emissiveIntensity = 0.30;
          this.auxeticTopperMaterial.opacity = Math.min(0.94, this._mattressOpacity + 0.28);
        }

        const auxPos = this._auxeticData.positions;
        const auxNorm = this._auxeticData.normals;
        const gridCount = COLS * ROWS;
        for (let idx = 0; idx < gridCount; idx++) {
          const a3 = idx * 3;
          const t3 = (offsets.offsetTop + idx) * 3;
          auxPos[a3 + 1] = topBase + dyGrid[idx] + 0.004;
          auxNorm[a3] = normals[t3];
          auxNorm[a3 + 1] = normals[t3 + 1];
          auxNorm[a3 + 2] = normals[t3 + 2];
        }
        this._auxeticData.geometry.attributes.position.needsUpdate = true;
        this._auxeticData.geometry.attributes.normal.needsUpdate = true;

        if (this.auxeticReliefLines && this._reliefData) {
          this.auxeticReliefLines.visible = !isMonolithic;
          if (!isMonolithic) {
            const relPos = this._reliefData.positions;
            const relIdx = this._reliefData.gridIndices;
            for (let i = 0; i < relIdx.length; i++) {
              relPos[i * 3 + 1] = topBase + dyGrid[relIdx[i]] + 0.0055;
            }
            this._reliefData.geometry.attributes.position.needsUpdate = true;
          }
        }
      }
    }
  }

  update(simState, sampleFn) {
    if (this._disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this._lastUpdateMs) * 0.001));
    this._lastUpdateMs = now;

    this._lastSimState = simState;
    this._lastSampleFn = sampleFn;

    this._updateActuators(simState, sampleFn);
    this._updateMattress(sampleFn, simState);
    this.patientRig.updateFromSimulation(simState, sampleFn);

    // Smooth camera preset transition
    if (this._camTransition) {
      const alpha = 1 - Math.exp(-7.5 * dt);
      this.camera.position.lerp(this._camTransition.pos, alpha);
      this.controls.target.lerp(this._camTransition.target, alpha);

      if (
        this.camera.position.distanceToSquared(this._camTransition.pos) < 1e-5 &&
        this.controls.target.distanceToSquared(this._camTransition.target) < 1e-5
      ) {
        this.camera.position.copy(this._camTransition.pos);
        this.controls.target.copy(this._camTransition.target);
        this._camTransition = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  setCameraPreset(presetName) {
    const preset = CAMERA_PRESETS[presetName];
    if (!preset) return;
    this._camTransition = {
      pos: preset.pos.clone(),
      target: preset.target.clone(),
    };
  }

  setMattressOpacity(alpha) {
    const clamped = THREE.MathUtils.clamp(Number(alpha), 0.15, 1.0);
    this._mattressOpacity = clamped;
    this.mattressMaterial.opacity = clamped;
    this.mattressMaterial.depthWrite = clamped >= 0.98;
    this.mattressMaterial.needsUpdate = true;
    if (this.auxeticTopperMaterial) {
      const boost = this._currentMattressType === 'monolithic_auxetic' ? 0.32 : 0.28;
      this.auxeticTopperMaterial.opacity = Math.min(0.95, clamped + boost);
    }
  }

  setHeatmapEnabled(bool) {
    this._heatmapEnabled = Boolean(bool);
    if (this._lastSampleFn) {
      this._updateMattress(this._lastSampleFn, this._lastSimState);
    }
  }

  setPatientVisible(bool) {
    this.patientRig.setVisible(bool);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;

    window.removeEventListener('resize', this._onResize);
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }

    this.controls.removeEventListener('start', this._onControlsStart);
    this.controls.dispose();

    const disposedGeos = new Set();
    const disposedMats = new Set();
    const disposeGeo = (geo) => {
      if (geo && !disposedGeos.has(geo)) {
        disposedGeos.add(geo);
        geo.dispose();
      }
    };
    const disposeMat = (mat) => {
      if (mat && !disposedMats.has(mat)) {
        disposedMats.add(mat);
        mat.dispose();
      }
    };

    this.scene.traverse((obj) => {
      if (obj.geometry) disposeGeo(obj.geometry);
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) disposeMat(mat);
      }
    });

    if (this._actGeos) Object.values(this._actGeos).forEach(disposeGeo);
    if (this._actMats) Object.values(this._actMats).forEach(disposeMat);
    if (this._roleMaterials) Object.values(this._roleMaterials).forEach(disposeMat);
    if (this._auxeticTexture) {
      this._auxeticTexture.dispose();
      this._auxeticTexture = null;
    }

    this.renderer.dispose();
    if (this.renderer.domElement && this.renderer.domElement.parentNode === this.containerEl) {
      this.containerEl.removeChild(this.renderer.domElement);
    }
  }
}
