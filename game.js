// ============================================================
// Build-a-River — Educational Fluvial Simulator
// GEO 120 Earth Systems | Tonbara Fiebai
// ============================================================

const COLS = 120;
const ROWS = 80;

const OCEAN_ELEV = 0;
const BASE_ELEV  = 4;
const MAX_ELEV   = 30;

// ── State ─────────────────────────────────────────────────────
const elev     = new Float32Array(COLS * ROWS).fill(BASE_ELEV);
const water    = new Float32Array(COLS * ROWS);
const sediment = new Float32Array(COLS * ROWS);
const dams     = new Uint8Array(COLS * ROWS);
const fluxN    = new Float32Array(COLS * ROWS);
const fluxS    = new Float32Array(COLS * ROWS);
const fluxW    = new Float32Array(COLS * ROWS);
const fluxE    = new Float32Array(COLS * ROWS);

let raining  = false;
let flooding = false;
let simSpeed = 1;
let activeTool = 'hill';
let mouseDown  = false;
let tickCount  = 0;
let waterPersistence = 1.0; // 100% — no evaporation by default

// ── AI Teaching Panel state ────────────────────────────────────
let currentPreset  = 'mountain';
let openaiApiKey   = window.OPENAI_API_KEY || '';
let aiDebounce     = null;
let lastPromptSent = '';

const labels = [];
let rainParticles = [];

// ── Three.js Scene Setup ───────────────────────────────────
let scene, camera, renderer, terrain, terrainGeometry, terrainPositionAttribute, waterMesh;
let raycaster = new THREE.Raycaster();
let mouse = new THREE.Vector2();

function setupThreeJS() {
  const wrap = document.getElementById('canvas-wrap');
  if (!wrap) {
    console.error('ERROR: canvas-wrap element not found in DOM!');
    return false;
  }

  try {
    // Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xecf0f1);
    console.log('✓ Scene created');

  // Camera
  camera = new THREE.PerspectiveCamera(50, wrap.clientWidth / wrap.clientHeight, 0.1, 10000);
  camera.position.set(0, 75, 95);
  camera.lookAt(0, 0, 0);

  // Renderer
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setSize(wrap.clientWidth, wrap.clientHeight);
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowShadowMap;
  wrap.appendChild(renderer.domElement);

  // Lighting setup (from game-simple.js - better appearance)
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.75);
  scene.add(ambientLight);

  const directionalLight = new THREE.DirectionalLight(0xffffff, 0.95);
  directionalLight.position.set(80, 100, 80);
  directionalLight.castShadow = true;
  directionalLight.shadow.camera.left = -200;
  directionalLight.shadow.camera.right = 200;
  directionalLight.shadow.camera.top = 200;
  directionalLight.shadow.camera.bottom = -200;
  directionalLight.shadow.mapSize.width = 2048;
  directionalLight.shadow.mapSize.height = 2048;
  directionalLight.shadow.bias = -0.001;
  scene.add(directionalLight);

  scene.fog = new THREE.Fog(0xecf0f1, 350, 600);

  // Add a subtle background plane for reference
  const bgGeometry = new THREE.PlaneGeometry(300, 300);
  const bgMaterial = new THREE.MeshBasicMaterial({ color: 0xf5f5f5 });
  const bgPlane = new THREE.Mesh(bgGeometry, bgMaterial);
  bgPlane.position.y = -30;
  bgPlane.rotation.x = Math.PI / 2;
  scene.add(bgPlane);

  // ── Terrain Mesh ──
  terrainGeometry = new THREE.PlaneGeometry(COLS, ROWS, COLS - 1, ROWS - 1);
  terrainGeometry.rotateX(-Math.PI / 2);
  terrainGeometry.center();

  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.0,
    roughness: 0.75,
    flatShading: false,
    side: THREE.DoubleSide
  });

  terrain = new THREE.Mesh(terrainGeometry, terrainMaterial);
  terrain.castShadow = true;
  terrain.receiveShadow = true;
  scene.add(terrain);

  terrainPositionAttribute = terrainGeometry.getAttribute('position');
  let colorAttribute = terrainGeometry.getAttribute('color');
  if (!colorAttribute) {
    colorAttribute = new THREE.BufferAttribute(new Float32Array(terrainPositionAttribute.count * 3), 3);
    terrainGeometry.setAttribute('color', colorAttribute);
    for (let i = 0; i < terrainPositionAttribute.count; i++) {
      colorAttribute.setXYZ(i, 0.4, 0.55, 0.3); // Darker green baseline (like game-simple)
    }
  }

  // ── Water Surface Mesh (visual layer) ──
  const waterGeometry = new THREE.PlaneGeometry(COLS, ROWS, COLS - 1, ROWS - 1);
  waterGeometry.rotateX(-Math.PI / 2);
  waterGeometry.center();

  const waterMaterial = new THREE.MeshStandardMaterial({
    color: 0x2194d6,
    metalness: 0.05,        // Reduced from 0.2 - minimal reflections
    roughness: 0.55,        // Increased from 0.3 - less shiny, more diffuse
    transparent: true,
    opacity: 0.65,          // Visible opacity for river channels (was 0.0 - invisible!)
    vertexColors: true,     // Use per-vertex colors for water intensity
    wireframe: false,
    side: THREE.DoubleSide,
    emissive: 0x4da6ff,
    emissiveIntensity: 0.15 // Reduced from 0.3 - subtle glow instead of bright
  });

  waterMesh = new THREE.Mesh(waterGeometry, waterMaterial);
  waterMesh.position.y = 0.02;
  waterMesh.castShadow = false;
  waterMesh.receiveShadow = false;
  scene.add(waterMesh);

  // ── Rain particles system (from game-simple.js - better visual) ──
  const rainGeometry = new THREE.BufferGeometry();
  const rainCount = 3000; // 3x more particles for denser rainfall
  const rainPositions = new Float32Array(rainCount * 3);

  for (let i = 0; i < rainCount; i++) {
    rainPositions[i * 3] = (Math.random() - 0.5) * 300;     // x
    rainPositions[i * 3 + 1] = Math.random() * 150 + 150;   // y (higher start position)
    rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 300; // z
  }
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));

  const rainMaterial = new THREE.PointsMaterial({
    color: 0x4da6ff,
    size: 1.2,        // Smaller particles
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.7,     // Semi-transparent for softer look
    fog: false
  });

  const rainSystem = new THREE.Points(rainGeometry, rainMaterial);
  rainSystem.frustumCulled = false;
  scene.add(rainSystem);
  scene.userData.rainSystem = rainSystem;
  scene.userData.rainPositions = rainPositions;
  scene.userData.rainCount = rainCount;

  // Input
  window.addEventListener('resize', onWindowResize);
  wrap.addEventListener('mousedown', onMouseDown);
  wrap.addEventListener('mousemove', onMouseMove);
  wrap.addEventListener('mouseup', onMouseUp);
  wrap.addEventListener('mouseleave', onMouseUp);
  wrap.addEventListener('touchstart', onTouchStart, { passive: false });
  wrap.addEventListener('touchmove', onTouchMove, { passive: false });
  wrap.addEventListener('touchend', onTouchEnd);

  setupCameraControls();
  console.log('✓ Three.js scene fully initialized');
  return true;
  } catch (err) {
    console.error('ERROR initializing Three.js:', err);
    return false;
  }
}

let cameraControls = { rotating: false, startX: 0, startY: 0, theta: 0, phi: Math.PI / 4 };

function setupCameraControls() {
  document.addEventListener('wheel', (e) => {
    if (e.target.id === 'canvas-wrap' || e.target === renderer.domElement) {
      const zoom = Math.exp(-e.deltaY * 0.001);
      camera.position.multiplyScalar(zoom);
      e.preventDefault();
    }
  }, { passive: false });

  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  renderer.domElement.addEventListener('mousedown', (e) => {
    if (e.button === 2) {
      cameraControls.rotating = true;
      cameraControls.startX = e.clientX;
      cameraControls.startY = e.clientY;
    }
  });

  renderer.domElement.addEventListener('mousemove', (e) => {
    if (cameraControls.rotating) {
      const deltaX = e.clientX - cameraControls.startX;
      const deltaY = e.clientY - cameraControls.startY;
      cameraControls.theta += deltaX * 0.005;
      cameraControls.phi += deltaY * 0.005;
      cameraControls.phi = Math.max(0.1, Math.min(Math.PI - 0.1, cameraControls.phi));
      updateCameraPosition();
      cameraControls.startX = e.clientX;
      cameraControls.startY = e.clientY;
    }
  });

  renderer.domElement.addEventListener('mouseup', () => {
    cameraControls.rotating = false;
  });
}

function updateCameraPosition() {
  const dist = camera.position.length();
  camera.position.x = dist * Math.sin(cameraControls.phi) * Math.cos(cameraControls.theta);
  camera.position.y = dist * Math.cos(cameraControls.phi);
  camera.position.z = dist * Math.sin(cameraControls.phi) * Math.sin(cameraControls.theta);
  camera.lookAt(0, 0, 0);
}

function onWindowResize() {
  const wrap = document.getElementById('canvas-wrap');
  const width = wrap.clientWidth;
  const height = wrap.clientHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

function getCellFromMouse(clientX, clientY) {
  const wrap = document.getElementById('canvas-wrap');
  const rect = wrap.getBoundingClientRect();
  mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(mouse, camera);
  const intersects = raycaster.intersectObject(terrain);

  if (intersects.length > 0) {
    const point = intersects[0].point;
    const c = Math.floor(point.x + COLS / 2);
    const r = Math.floor(point.z + ROWS / 2);
    return [clamp(c, 0, COLS - 1), clamp(r, 0, ROWS - 1)];
  }
  return null;
}

function onMouseDown(e) {
  if (e.button !== 0) return;
  const cell = getCellFromMouse(e.clientX, e.clientY);
  if (cell) { mouseDown = true; applyTool(...cell); }
}

function onMouseMove(e) {
  if (mouseDown && e.buttons === 1) {
    const cell = getCellFromMouse(e.clientX, e.clientY);
    if (cell) applyTool(...cell);
  }
}

function onMouseUp() { mouseDown = false; }
function onTouchStart(e) {
  e.preventDefault();
  const t = e.touches[0];
  const cell = getCellFromMouse(t.clientX, t.clientY);
  if (cell) { mouseDown = true; applyTool(...cell); }
}

function onTouchMove(e) {
  e.preventDefault();
  if (mouseDown) {
    const t = e.touches[0];
    const cell = getCellFromMouse(t.clientX, t.clientY);
    if (cell) applyTool(...cell);
  }
}

function onTouchEnd() { mouseDown = false; }

// ── Helpers ───────────────────────────────────────────────────
const idx   = (c, r) => r * COLS + c;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const lerp  = (a, b, t) => a + (b - a) * t;

// ── Colour palette (white, green, orange, tan for deposition) ───────────────────
function terrainRGB(e, w, s, dam, isChannelBed, channelDepth) {
  if (dam) return [180, 160, 140];

  if (e <= OCEAN_ELEV) {
    if (w > 0.1) {
      const sm = clamp(s / 1.5, 0, 1);
      return [
        Math.round(lerp(150, 210, sm * 0.3)),
        Math.round(lerp(180, 150, sm * 0.4)),
        Math.round(lerp(200, 100, sm * 0.5))
      ];
    }
    return [135, 180, 220];
  }

  // Dry channel bed: clearly distinct from surrounding green/brown terrain.
  // Substrate coarseness varies with elevation + incision depth — geomorphologically correct:
  //   Mountain headwaters / deep canyons → exposed bedrock / boulders (blue-gray)
  //   Mid-valley transition              → water-worn gravel (cool gray-tan)
  //   Lowland alluvial plain             → fine sand / silt (warm pale tan)
  if (isChannelBed && w < 0.04) {
    const elevFraction = clamp((e - BASE_ELEV) / (MAX_ELEV - BASE_ELEV), 0, 1);
    const depthFactor  = clamp((channelDepth - 0.5) / 6, 0, 1);
    // High elevation OR deep cut = coarser/rockier
    const coarseness = clamp(elevFraction * 0.6 + depthFactor * 0.4, 0, 1);
    // Fine silt/sand [210,195,160] → water-worn gravel [155,148,138] → bedrock [105,112,125]
    // The blue tint at the rocky end clearly separates it from any terrain colour
    const cr = Math.round(lerp(210, 105, coarseness));
    const cg = Math.round(lerp(195, 112, coarseness));
    const cb = Math.round(lerp(160, 125, coarseness));
    return [cr, cg, cb];
  }

  if (w > 0.04) {
    const depth  = clamp(w / 6, 0, 1);
    const turbid = clamp(s / 2,  0, 1);
    const rr = Math.round(lerp(lerp(180, 100, depth), 210, turbid * 0.6));
    const gg = Math.round(lerp(lerp(220, 150, depth), 140, turbid * 0.4));
    const bb = Math.round(lerp(lerp(240, 200, depth), 80,  turbid * 0.7));
    return [rr, gg, bb];
  }

  const t = clamp((e - BASE_ELEV) / (MAX_ELEV - BASE_ELEV), 0, 1);

  let rr, gg, bb;

  if (t < 0.2) {
    const tt = t / 0.2;
    rr = Math.round(lerp(240, 200, tt));
    gg = Math.round(lerp(250, 220, tt));
    bb = Math.round(lerp(210, 160, tt));
  } else if (t < 0.5) {
    const tt = (t - 0.2) / 0.3;
    rr = Math.round(lerp(200, 160, tt));
    gg = Math.round(lerp(220, 190, tt));
    bb = Math.round(lerp(160, 110, tt));
  } else if (t < 0.8) {
    const tt = (t - 0.5) / 0.3;
    rr = Math.round(lerp(160, 140, tt));
    gg = Math.round(lerp(190, 150, tt));
    bb = Math.round(lerp(110, 80, tt));
  } else {
    const tt = (t - 0.8) / 0.2;
    rr = Math.round(lerp(140, 220, tt));
    gg = Math.round(lerp(150, 220, tt));
    bb = Math.round(lerp(80, 210, tt));
  }

  // DEPOSITION ZONES: sediment > 0.15 starts blending toward sandy tan.
  // Threshold lowered from 0.5 → 0.15 so point bars and deltas become visible
  // at realistic accumulation levels rather than requiring extreme buildup.
  if (s > 0.15) {
    const sedFraction = clamp((s - 0.15) / 1.2, 0, 1); // 0.15–1.35 → 0–1
    rr = Math.round(lerp(rr, 210, sedFraction * 0.85));
    gg = Math.round(lerp(gg, 170, sedFraction * 0.75));
    bb = Math.round(lerp(bb,  90, sedFraction * 0.60));
  }

  return [rr, gg, bb];
}

// ── Renderer ───────────────────────────────────────────────────
function render() {
  if (!terrainPositionAttribute) return;

  const pos = terrainPositionAttribute.array;
  const colors = terrainGeometry.getAttribute('color').array;

  // Update terrain vertices and colors
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i = idx(c, r);
      const vertexIdx = r * (COLS) + c;

      // Terrain height
      pos[vertexIdx * 3 + 1] = elev[i] * 0.6;

      // Detect dry channel beds: ≥2 of 4 cardinal neighbors are notably higher.
      // Using ≥2 (not ≥3) because a channel flowing N-S only has higher walls to E and W —
      // the upstream/downstream neighbors are at similar elevation inside the same channel.
      let higherNeighbors = 0;
      let neighborElevSum = 0, neighborCount = 0;
      if (r > 0) {
        const ne = elev[idx(c, r-1)];
        if (ne > elev[i] + 0.5) higherNeighbors++;
        neighborElevSum += ne; neighborCount++;
      }
      if (r < ROWS - 1) {
        const ne = elev[idx(c, r+1)];
        if (ne > elev[i] + 0.5) higherNeighbors++;
        neighborElevSum += ne; neighborCount++;
      }
      if (c > 0) {
        const ne = elev[idx(c-1, r)];
        if (ne > elev[i] + 0.5) higherNeighbors++;
        neighborElevSum += ne; neighborCount++;
      }
      if (c < COLS - 1) {
        const ne = elev[idx(c+1, r)];
        if (ne > elev[i] + 0.5) higherNeighbors++;
        neighborElevSum += ne; neighborCount++;
      }
      const isChannelBed = elev[i] > OCEAN_ELEV && higherNeighbors >= 2;
      // How far below its neighbors the channel is (proxy for incision / substrate coarseness)
      const channelDepth = isChannelBed && neighborCount > 0
        ? (neighborElevSum / neighborCount) - elev[i]
        : 0;

      // Terrain color
      const [rr, gg, bb] = terrainRGB(elev[i], water[i], sediment[i], dams[i], isChannelBed, channelDepth);
      colors[vertexIdx * 3]     = rr / 255;
      colors[vertexIdx * 3 + 1] = gg / 255;
      colors[vertexIdx * 3 + 2] = bb / 255;
    }
  }

  terrainPositionAttribute.needsUpdate = true;
  terrainGeometry.getAttribute('color').needsUpdate = true;
  terrainGeometry.computeVertexNormals();

  // Update water surface mesh
  if (waterMesh && waterMesh.geometry) {
    const waterPos = waterMesh.geometry.getAttribute('position').array;
    let waterColors = waterMesh.geometry.getAttribute('color');
    if (!waterColors) {
      waterColors = new THREE.BufferAttribute(new Float32Array(waterMesh.geometry.attributes.position.count * 3), 3);
      waterMesh.geometry.setAttribute('color', waterColors);
    }
    const waterColorArray = waterColors.array;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = idx(c, r);
        const vertexIdx = r * (COLS) + c;
        // Water mesh stays completely flat at terrain surface + tiny offset (no spikes!)
        waterPos[vertexIdx * 3 + 1] = elev[i] * 0.6 + 0.01;

        // Water color gradient: higher water = brighter/more saturated blue
        // This creates natural river visibility at all water levels
        if (water[i] < 0.15) {
          // Very light flow - barely visible (matching terrain)
          waterColorArray[vertexIdx * 3] = 0.00;     // R
          waterColorArray[vertexIdx * 3 + 1] = 0.00; // G
          waterColorArray[vertexIdx * 3 + 2] = 0.00; // B
        } else if (water[i] < 0.5) {
          // Light flow - dark blue (start of river channels)
          const t = (water[i] - 0.15) / 0.35; // Normalize to 0-1
          waterColorArray[vertexIdx * 3] = 0.05 + 0.08 * t;      // R: 0.05-0.13
          waterColorArray[vertexIdx * 3 + 1] = 0.30 + 0.28 * t;  // G: 0.30-0.58
          waterColorArray[vertexIdx * 3 + 2] = 0.50 + 0.34 * t;  // B: 0.50-0.84
        } else if (water[i] < 2.0) {
          // Concentrated rivers - bright blue
          waterColorArray[vertexIdx * 3] = 0.13;     // R
          waterColorArray[vertexIdx * 3 + 1] = 0.58; // G
          waterColorArray[vertexIdx * 3 + 2] = 0.84; // B
        } else {
          // Deep water/flooding - lighter/whitish blue
          waterColorArray[vertexIdx * 3] = 0.35;     // R
          waterColorArray[vertexIdx * 3 + 1] = 0.75; // G
          waterColorArray[vertexIdx * 3 + 2] = 1.00; // B
        }
      }
    }
    waterMesh.geometry.getAttribute('position').needsUpdate = true;
    waterColorArray.needsUpdate = true;
    waterMesh.geometry.computeVertexNormals();
  }

  // Update water mesh visibility based on significant water presence
  if (waterMesh) {
    let hasSignificantWater = false;
    for (let i = 0; i < water.length; i++) {
      if (water[i] > 0.15) { hasSignificantWater = true; break; } // Lower threshold to show thin streams
    }
    waterMesh.visible = hasSignificantWater;
  }

  // Update rain system
  updateRainSystem();

  renderer.render(scene, camera);
}

function updateRainSystem() {
  if (!raining && !flooding) {
    scene.userData.rainSystem.visible = false;
    return;
  }

  scene.userData.rainSystem.visible = true;
  const rainPos = scene.userData.rainPositions;
  const rainCount = scene.userData.rainCount;
  const fallRate = flooding ? 4 : 2; // Faster fall during flood events

  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3 + 1] -= fallRate;

    // Reset rain drops at the top when they fall below terrain
    if (rainPos[i * 3 + 1] < -50) { // Reset sooner for continuous curtain effect
      rainPos[i * 3] = (Math.random() - 0.5) * 300;
      rainPos[i * 3 + 1] = Math.random() * 150 + 150;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 300;
    }
  }

  scene.userData.rainSystem.geometry.getAttribute('position').needsUpdate = true;
}

// ── Simulation ─────────────────────────────────────────────────
const G    = 9.8;
const DT   = 0.1;
const AREA = 0.5;
const LEN  = 1.0;
const DAMP = 0.997;

function tick() {
  const rain  = raining  ? 0.010 : 0;
  const flood = flooding ? 0.30  : 0;

  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) {
    const i=idx(c,r);
    if (elev[i]>OCEAN_ELEV && !dams[i]) water[i] += rain + flood;
  }

  const k = DT * AREA * G / LEN;
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) {
    const i=idx(c,r);
    if (dams[i]) { fluxN[i]=fluxS[i]=fluxW[i]=fluxE[i]=0; continue; }
    const h = elev[i] + water[i];

    const hN = (r>0)      ? elev[idx(c,r-1)]+water[idx(c,r-1)] : h;
    const hS = (r<ROWS-1) ? elev[idx(c,r+1)]+water[idx(c,r+1)] : h;
    const hW = (c>0)      ? elev[idx(c-1,r)]+water[idx(c-1,r)] : h;
    const hE = (c<COLS-1) ? elev[idx(c+1,r)]+water[idx(c+1,r)] : h;

    fluxN[i] = Math.max(0, fluxN[i]*DAMP + k*(h-hN));
    fluxS[i] = Math.max(0, fluxS[i]*DAMP + k*(h-hS));
    fluxW[i] = Math.max(0, fluxW[i]*DAMP + k*(h-hW));
    fluxE[i] = Math.max(0, fluxE[i]*DAMP + k*(h-hE));

    if (r>0      && dams[idx(c,r-1)]) fluxN[i]=0;
    if (r<ROWS-1 && dams[idx(c,r+1)]) fluxS[i]=0;
    if (c>0      && dams[idx(c-1,r)]) fluxW[i]=0;
    if (c<COLS-1 && dams[idx(c+1,r)]) fluxE[i]=0;

    const total = (fluxN[i]+fluxS[i]+fluxW[i]+fluxE[i])*DT;
    if (total > water[i] && total > 0) {
      const sc = water[i]/total;
      fluxN[i]*=sc; fluxS[i]*=sc; fluxW[i]*=sc; fluxE[i]*=sc;
    }
  }

  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) {
    const i=idx(c,r);
    const inN = (r<ROWS-1) ? fluxS[idx(c,r+1)] : 0;
    const inS = (r>0)      ? fluxN[idx(c,r-1)] : 0;
    const inW = (c<COLS-1) ? fluxE[idx(c+1,r)] : 0;
    const inE = (c>0)      ? fluxW[idx(c-1,r)] : 0;
    water[i] = Math.max(0, water[i] + (inN+inS+inW+inE - fluxN[i]-fluxS[i]-fluxW[i]-fluxE[i])*DT);
  }

  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) {
    const i=idx(c,r);
    if (elev[i]<=OCEAN_ELEV) {
      if (sediment[i]>0.35) {
        elev[i]+=0.012; sediment[i]*=0.88;
        addLabel(c, r, 'Delta');
      }
      sediment[i]*=0.90; water[i]*=0.55;
    }
  }

  for (let i=0;i<COLS*ROWS;i++) water[i]*=waterPersistence;

  for (let r=1;r<ROWS-1;r++) for (let c=1;c<COLS-1;c++) {
    const i=idx(c,r);
    if (water[i]<0.04 || dams[i]) continue;
    const flux = fluxN[i]+fluxS[i]+fluxW[i]+fluxE[i];
    const vel  = Math.sqrt(flux * 0.4);

    if (elev[i]>OCEAN_ELEV+0.1) {
      const erode = clamp(vel*0.0025, 0, elev[i]-OCEAN_ELEV);
      elev[i]-=erode; sediment[i]+=erode;
    }

    if (sediment[i]>0 && vel>0.04) {
      const carry = sediment[i]*vel*0.22;
      const total = flux+1e-9;
      sediment[i]-=carry;
      if (r>0)      sediment[idx(c,r-1)]+=carry*fluxN[i]/total;
      if (r<ROWS-1) sediment[idx(c,r+1)]+=carry*fluxS[i]/total;
      if (c>0)      sediment[idx(c-1,r)]+=carry*fluxW[i]/total;
      if (c<COLS-1) sediment[idx(c+1,r)]+=carry*fluxE[i]/total;
    }

    if (vel<0.10 && sediment[i]>0.04) {
      const dep = sediment[i]*0.022;
      sediment[i]-=dep; elev[i]+=dep;
    }
  }

  tickCount++;
  if (tickCount % 80 === 0) detectFeatures();
}

function detectFeatures() {
  let mxW=0,mxWc=0,mxWr=0, mxS=0,mxSc=0,mxSr=0;
  for (let r=2;r<ROWS-2;r++) for (let c=2;c<COLS-2;c++) {
    const i=idx(c,r);
    if(water[i]>mxW){mxW=water[i];mxWc=c;mxWr=r;}
    if(sediment[i]>mxS&&elev[i]>OCEAN_ELEV){mxS=sediment[i];mxSc=c;mxSr=r;}
  }
  if(mxW>1.2) addLabel(mxWc,mxWr,'River Channel');
  if(mxW>4.0) addLabel(mxWc,mxWr,'Flooding!');
  if(mxS>0.7) addLabel(mxSc,mxSr,'Deposition');

  for (let r=3;r<ROWS-3;r++) for (let c=3;c<COLS-3;c++) {
    if(water[idx(c,r)]<0.3) continue;
    const L=water[idx(c-1,r)]>0.2, R=water[idx(c+1,r)]>0.2;
    const U=water[idx(c,r-1)]>0.2, D=water[idx(c,r+1)]>0.2;
    if((L&&D&&!R&&!U)||(R&&U&&!L&&!D)||(L&&U&&!R&&!D)||(R&&D&&!L&&!U))
      addLabel(c,r,'Meander');
  }
  for (let r=2;r<ROWS-2;r++) for (let c=2;c<COLS-2;c++) {
    if(water[idx(c,r)]>0.3&&sediment[idx(c,r)]>0.55)
      addLabel(c,r,'Braided Ch.');
  }
}

// ── Tool painting ──────────────────────────────────────────────
function applyTool(c, r) {
  if(c<0||c>=COLS||r<0||r>=ROWS) return;
  const br = activeTool==='dam' ? 1 : 4;
  for(let dr=-br;dr<=br;dr++) for(let dc=-br;dc<=br;dc++) {
    if(dc*dc+dr*dr>br*br) continue;
    const nc=c+dc, nr=r+dr;
    if(nc<0||nc>=COLS||nr<0||nr>=ROWS) continue;
    const ni=idx(nc,nr);
    const dist=Math.sqrt(dc*dc+dr*dr);
    const str=1-dist/(br+1);
    switch(activeTool) {
      case 'hill':
        elev[ni]=clamp(elev[ni]+1.5*str, BASE_ELEV, MAX_ELEV); dams[ni]=0; break;
      case 'flatten':
        elev[ni]=lerp(elev[ni], BASE_ELEV, 0.45*str); break;
      case 'ocean':
        elev[ni]=OCEAN_ELEV; water[ni]=0; dams[ni]=0;
        fluxN[ni]=fluxS[ni]=fluxW[ni]=fluxE[ni]=0; break;
      case 'dam':
        dams[ni]=1; break;
      case 'remove':
        dams[ni]=0; elev[ni]=BASE_ELEV; water[ni]=0; sediment[ni]=0;
        fluxN[ni]=fluxS[ni]=fluxW[ni]=fluxE[ni]=0; break;
    }
  }
}

// ── UI ─────────────────────────────────────────────────────────
const INFO = {
  hill:    'Paint Hill: Raise terrain elevation. Water flows away from high ground, carving channels. (Heitmuller et al. 2010)',
  flatten: 'Flatten: Lower terrain toward base level — creates valleys and flood plains.',
  ocean:   'Set Ocean: Mark as sea-level. Rivers slow down and deposit sediment here, building deltas. (Seybold et al. 2007)',
  dam:     'Place Dam: Blocks water flow and traps sediment upstream, starving the downstream reach. (Czuba et al. 2011)',
  remove:  'Remove: Clear dams and reset terrain to base elevation.',
};

document.querySelectorAll('.tool-btn').forEach(btn=>{
  btn.addEventListener('click',()=>{
    document.querySelectorAll('.tool-btn').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    activeTool=btn.dataset.tool;
    document.getElementById('info-text').textContent=INFO[activeTool]||'';
    triggerAI(1000);
  });
});

document.querySelectorAll('.preset-btn').forEach(btn=>{
  btn.addEventListener('click',()=>{
    loadPreset(btn.dataset.preset);
  });
});

const rainBtn=document.getElementById('btn-rain');
rainBtn.addEventListener('click',()=>{
  raining=!raining; flooding=false;
  rainBtn.textContent=raining?'⏸ Stop Rain':'🌧 Start Rain';
  document.getElementById('info-text').textContent=raining
    ?'🌧 Rain active! Watch water accumulate and flow downhill, carving channels through your terrain. (Williams et al. 2016)'
    :'🏞️ Rain stopped. Observe continued flow, meanders forming, and sediment deposition.';
  triggerAI(400);
});

document.getElementById('btn-flood').addEventListener('click',()=>{
  flooding=true; raining=false;
  rainBtn.textContent='🌧 Start Rain';
  document.getElementById('info-text').textContent=
    '💧 Flood event! High discharge dramatically increases erosive power. Watch sediment get stripped away and transported downstream! (Williams et al. 2016)';
  setTimeout(()=>{ flooding=false; },5000);
  triggerAI(300);
});

document.getElementById('btn-reset').addEventListener('click',()=>{
  labels.length=0; raining=false; flooding=false; tickCount=0;
  rainBtn.textContent='🌧 Start Rain';
  document.getElementById('info-text').textContent='Reset. Paint terrain and start rain to begin.';
  currentPreset='free';
  presetFreePaint(); render();
  showWelcomeMessage();
});

document.getElementById('speed-slider').addEventListener('input',e=>{
  simSpeed=parseInt(e.target.value);
  document.getElementById('speed-label').textContent=simSpeed+'x';
});

document.getElementById('persistence-slider').addEventListener('input',e=>{
  const val = parseFloat(e.target.value);
  waterPersistence = val;
  const lossPercent = ((1 - val) * 10000).toFixed(2);
  document.getElementById('persistence-label').textContent = lossPercent + '% loss/tick';
});

// ── Landscape Presets ──────────────────────────────────────────
function presetMountainValley() {
  // MOUNTAIN-TO-COAST TRANSECT with DEFINED RIVER VALLEYS
  // Pre-carved dendritic drainage network shows valley structure before water
  // V-shaped valleys in headwaters → U-shaped in alluvial plain
  // Educational goal: Observe geomorphic evolution, valley formation, dendritic networks
  elev.fill(BASE_ELEV); water.fill(0); sediment.fill(0); dams.fill(0);
  fluxN.fill(0); fluxS.fill(0); fluxW.fill(0); fluxE.fill(0);
  labels.length = 0;
  tickCount = 0;

  // Linear elevation gradient from top to bottom (45° to <1°)
  for (let r = 0; r < ROWS; r++) {
    const gradientFactor = 1 - (r / ROWS); // 1.0 at top → 0 at bottom

    for (let c = 0; c < COLS; c++) {
      const distFromCenter = Math.abs(c - COLS / 2);
      // HIGH-AMPLITUDE FRACTAL NOISE: Simulate rugged bedrock terrain in mountains
      const roughness = Math.sin((c / COLS) * Math.PI * 3) * 0.3 +
                       Math.sin((r / ROWS) * Math.PI * 2) * 0.2 +
                       Math.sin((c / COLS) * Math.PI * 7) * 0.15;

      // Three zones with different characteristics
      if (r < ROWS * 0.25) {
        // HEADWATER ZONE: Steep bedrock-like valleys, high erosion potential
        const bedrock = BASE_ELEV + 28 * gradientFactor;
        const noise = (distFromCenter / (COLS / 2)) * 8;
        const fractalNoise = roughness * 3;
        elev[idx(c, r)] = Math.max(BASE_ELEV + 8, bedrock - noise + fractalNoise);
      } else if (r < ROWS * 0.6) {
        // TRANSITION ZONE: Granular substrate, braiding potential
        const transition = BASE_ELEV + 18 * gradientFactor;
        const roughnessGranular = Math.random() * 2 - 1;
        const fractalNoise = roughness * 1.5;
        elev[idx(c, r)] = Math.max(BASE_ELEV + 2, transition - (distFromCenter / (COLS / 2)) * 6 + roughnessGranular + fractalNoise);
      } else {
        // ALLUVIAL ZONE: Fine substrate, low relief
        const alluvial = BASE_ELEV + 6 * gradientFactor;
        const flatness = Math.sin((c / COLS) * Math.PI) * 1;
        elev[idx(c, r)] = Math.max(BASE_ELEV, alluvial - (distFromCenter / (COLS / 2)) * 3 + flatness);
      }
    }
  }

  // ── CARVE DEFINED RIVER VALLEYS (Dendritic Network) ──
  
  // LEFT TRIBUTARY: Originates from upper-left, merges with main channel downstream
  for (let r = 0; r < ROWS * 0.8; r++) {
    // Path curves from upper-left (col 20) toward center
    const leftCol = 20 + (r / (ROWS * 0.8)) * (COLS / 2 - 20);
    const valleyWidth = 3 + (r / ROWS) * 2; // Wider downstream
    const valleyDepth = 5 * (1 - r / ROWS) + 1; // Deeper in headwaters, shallower downstream
    
    for (let c = Math.floor(leftCol - valleyWidth); c <= Math.floor(leftCol + valleyWidth); c++) {
      if (c >= 0 && c < COLS) {
        const distFromAxis = Math.abs(c - leftCol);
        const depthFactor = Math.max(0, 1 - (distFromAxis / valleyWidth)); // V-shaped profile
        elev[idx(c, r)] -= valleyDepth * depthFactor * 0.8;
      }
    }
  }

  // RIGHT TRIBUTARY: Originates from upper-right, merges with main channel downstream
  for (let r = 0; r < ROWS * 0.8; r++) {
    // Path curves from upper-right (col 100) toward center
    const rightCol = COLS - 20 - (r / (ROWS * 0.8)) * (COLS / 2 - 20);
    const valleyWidth = 3 + (r / ROWS) * 2;
    const valleyDepth = 5 * (1 - r / ROWS) + 1;
    
    for (let c = Math.floor(rightCol - valleyWidth); c <= Math.floor(rightCol + valleyWidth); c++) {
      if (c >= 0 && c < COLS) {
        const distFromAxis = Math.abs(c - rightCol);
        const depthFactor = Math.max(0, 1 - (distFromAxis / valleyWidth));
        elev[idx(c, r)] -= valleyDepth * depthFactor * 0.8;
      }
    }
  }

  // MAIN CENTRAL VALLEY: Merges tributaries, deepens downstream (U-shaped alluvial)
  for (let r = 0; r < ROWS; r++) {
    const centerCol = COLS / 2 + Math.sin((r / ROWS) * Math.PI * 1.5) * 2; // Slight meanders
    const mainWidth = 4 + (r / ROWS) * 3; // Widens downstream (alluvial spreading)
    const mainDepth = 7 * (1 - r / ROWS * 0.7) + 2; // Deep in mountains, moderate in plain
    
    for (let c = Math.floor(centerCol - mainWidth); c <= Math.floor(centerCol + mainWidth); c++) {
      if (c >= 0 && c < COLS) {
        const distFromAxis = Math.abs(c - centerCol);
        // U-shaped in alluvial zone (r > ROWS * 0.6), V-shaped in headwaters
        const shapeParam = r > ROWS * 0.6 ? 0.5 : 1.0; // Quadratic vs linear for U vs V
        const depthFactor = Math.pow(Math.max(0, 1 - (distFromAxis / mainWidth)), shapeParam);
        elev[idx(c, r)] -= mainDepth * depthFactor;
      }
    }
  }

  // Set ocean at coast
  for (let c = 0; c < COLS; c++) {
    elev[idx(c, ROWS - 1)] = OCEAN_ELEV;
  }

  addLabel(COLS / 2, 5, 'Mountain Headwaters (Steep V-Valleys)');
  addLabel(COLS / 2, ROWS * 0.35, 'Braiding Zone (Multiple Channels)');
  addLabel(COLS / 2, ROWS * 0.7, 'Meandering Plain (Low Gradient)');
  addLabel(COLS / 2, ROWS - 2, 'Delta & Ocean');
}
function presetDeltaicPlain() {
  // ALLUVIAL FAN: Shows radial drainage, high sediment supply, braiding
  // Educational goal: Observe fan growth, distributary branching, sediment deposition
  elev.fill(BASE_ELEV); water.fill(0); sediment.fill(0); dams.fill(0);
  fluxN.fill(0); fluxS.fill(0); fluxW.fill(0); fluxE.fill(0);
  labels.length = 0;
  tickCount = 0;

  // Flat alluvial plain base (low cohesion substrate)
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      elev[idx(c, r)] = BASE_ELEV + 0.5; // Minimal relief
    }
  }

  // Apex source point: high point at top-center
  const apexRow = ROWS * 0.15;
  const apexCol = COLS / 2;

  for (let r = 0; r < ROWS * 0.3; r++) {
    for (let c = 0; c < COLS; c++) {
      const distFromApex = Math.sqrt((c - apexCol) ** 2 + (r - apexRow) ** 2);
      const coneSlope = Math.max(0, 16 - (distFromApex / 30) * 16); // Cone geometry
      const roughness = Math.random() * 1.5 - 0.75; // Granular substrate variation

      elev[idx(c, r)] = BASE_ELEV + coneSlope + roughness;
    }
  }

  // Progressive gentling of slope downslope (natural fan gradient reduction)
  for (let r = Math.floor(ROWS * 0.3); r < ROWS; r++) {
    const slopeScale = 1 - ((r - ROWS * 0.3) / (ROWS * 0.7));
    for (let c = 0; c < COLS; c++) {
      const distFromCenter = Math.abs(c - apexCol);
      const radialSlope = Math.max(0, 6 * slopeScale - (distFromCenter / (COLS / 2)) * 4);
      elev[idx(c, r)] = BASE_ELEV + radialSlope;
    }
  }

  // Set shallow ocean at bottom to show delta spreading
  for (let r = Math.max(0, ROWS - 8); r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      elev[idx(c, r)] = OCEAN_ELEV;
    }
  }

  addLabel(Math.floor(apexCol), Math.floor(apexRow), 'Apex/Source');
  addLabel(COLS / 4, ROWS / 2, 'Fan Surface (Braiding)');
  addLabel(COLS / 2, ROWS - 2, 'Delta Lobe');
}

function presetCanyonlands() {
  // INCISED CANYONS with STRATIGRAPHY: Shows deep gorge formation, V-shaped valley profiles
  // With layered bedrock resistance creating "benched" geology like Grand Canyon
  // Educational goal: Observe how fast water carves through resistant bedrock, step-like profiles
  elev.fill(BASE_ELEV); water.fill(0); sediment.fill(0); dams.fill(0);
  fluxN.fill(0); fluxS.fill(0); fluxW.fill(0); fluxE.fill(0);
  labels.length = 0;
  tickCount = 0;

  // Base VERY ELEVATED plateau (dramatic relief) - bedrock-like resistance
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      elev[idx(c, r)] = BASE_ELEV + 26;
    }
  }

  // Carve deep, WIDE canyons with STRATIFIED layers (benches)
  // Vary canyon depth to create benched geology
  const canyons = [
    { centerCol: COLS * 0.25, width: 10, depth: 20 },  // Left canyon
    { centerCol: COLS * 0.5, width: 12, depth: 22 },   // Central canyon - deepest
    { centerCol: COLS * 0.75, width: 10, depth: 20 }   // Right canyon
  ];

  for (const canyon of canyons) {
    let channelCol = canyon.centerCol;
    for (let r = 0; r < ROWS; r++) {
      // Gentle meander downstream
      channelCol += Math.sin((r / ROWS) * Math.PI * 1.5) * 2;

      // Create SHARP V-shaped channel with BENCHED STRATIGRAPHY
      // Harder layers (higher elevation) create vertical cliffs, softer layers slope
      for (let c = Math.floor(channelCol - canyon.width); c <= Math.floor(channelCol + canyon.width); c++) {
        if (c >= 0 && c < COLS) {
          const distFromCenter = Math.abs(c - channelCol);

          if (distFromCenter <= canyon.width) {
            const profileCurve = 1 - (distFromCenter / canyon.width);
            // Quadratic falloff for steep V-shape
            const depthAtPosition = canyon.depth * (profileCurve * profileCurve);

            // Calculate current elevation before carving
            let baseElev = BASE_ELEV + 26;

            // STRATIGRAPHY: Add resistant layers at certain elevations
            // Simulates "benches" where harder layers resist erosion
            const carvingDepth = depthAtPosition;
            const finalElev = baseElev - carvingDepth;

            // Modulate final elevation based on stratified resistance
            // Create pseudo-layered look with slight plateaus every 6 units
            const layerPattern = Math.floor(finalElev / 6) * 6;

            // Harder layers: only erode fully in center; softer layers: erode gradually
            if (distFromCenter < canyon.width * 0.3) {
              // Inner core: full erosion through all layers
              elev[idx(c, r)] = Math.max(BASE_ELEV, finalElev);
            } else {
              // Outer zones: benched appearance (some layers resist)
              // Softer layers erode first, harder layers stay (~20% resistance)
              const resistanceFraction = 0.2 * (distFromCenter / canyon.width);
              elev[idx(c, r)] = Math.max(BASE_ELEV, finalElev + resistanceFraction * canyon.depth);
            }
          }
        }
      }
    }
  }

  // Set ocean at bottom
  for (let c = 0; c < COLS; c++) {
    elev[idx(c, ROWS - 1)] = OCEAN_ELEV;
  }

  addLabel(COLS * 0.25, ROWS / 3, 'Left Canyon (Benched)');
  addLabel(COLS * 0.5, ROWS / 4, 'Main Canyon (Stratified)');
  addLabel(COLS * 0.75, ROWS / 3, 'Right Canyon');
  addLabel(COLS / 2, ROWS - 2, 'Canyon Mouth');
}

function presetFloodplain() {
  // MEANDER DEVELOPMENT: Start with CLEAR S-SHAPED CURVES that grow via water erosion
  // Slope < 2% with highly erodible banks for lateral migration
  // Educational goal: Watch S-shaped curves AMPLIFY and migrate as water flows
  elev.fill(BASE_ELEV); water.fill(0); sediment.fill(0); dams.fill(0);
  fluxN.fill(0); fluxS.fill(0); fluxW.fill(0); fluxE.fill(0);
  labels.length = 0;
  tickCount = 0;

  // VERY GENTLE overall slope (<2°) with confining valley walls
  for (let r = 0; r < ROWS; r++) {
    const overallSlope = BASE_ELEV + 4 * (1 - r / ROWS);

    for (let c = 0; c < COLS; c++) {
      const distFromCenter = Math.abs(c - COLS / 2);
      const valleyWalls = (distFromCenter / (COLS / 2)) * 3;
      elev[idx(c, r)] = Math.max(BASE_ELEV, overallSlope - valleyWalls);
    }
  }

  // CARVE INITIAL S-SHAPED CHANNEL PATTERN
  // Start with VISIBLE S-curves (not tiny seeds) so meander development is observable
  // These will grow and migrate downstream as water erodes outer banks

  let channelCol = COLS / 2;

  for (let r = 0; r < ROWS; r++) {
    const downstreamProgress = r / ROWS;

    // First PROMINENT S-curve (upstream section): Right → Left
    let offset1 = 0;
    if (downstreamProgress < 0.4) {
      // Right curve (0-20%)
      offset1 = Math.sin(downstreamProgress * Math.PI / 0.4) * (COLS * 0.12);
    } else if (downstreamProgress < 0.7) {
      // Left curve (40-70%) - the S-shape
      offset1 = Math.sin((downstreamProgress - 0.4) * Math.PI / 0.3) * (COLS * 0.12);
    }

    // Second PROMINENT S-curve (downstream section): Left → Right
    let offset2 = 0;
    if (downstreamProgress > 0.3) {
      const phase2 = downstreamProgress - 0.3;
      if (phase2 < 0.4) {
        // Left curve
        offset2 = Math.sin(phase2 * Math.PI / 0.4) * (COLS * 0.10);
      } else if (phase2 < 0.7) {
        // Right curve - another S-shape
        offset2 = Math.sin((phase2 - 0.4) * Math.PI / 0.3) * (COLS * 0.10);
      }
    }

    channelCol = COLS / 2 + offset1 + offset2;

    // Carve DEEPER, ERODIBLE CHANNEL
    // Deeper channel so water dynamics are more visible
    // Erodible banks (low cohesion) allow lateral erosion to occur
    for (let c = Math.floor(channelCol - 3); c <= Math.floor(channelCol + 3); c++) {
      if (c >= 0 && c < COLS) {
        const distFromChannel = Math.abs(c - channelCol);
        // Deeper channel (3.5 units) with gradual V-profile
        elev[idx(c, r)] = Math.max(BASE_ELEV, elev[idx(c, r)] - (3.5 - distFromChannel * 0.8));
      }
    }
  }

  // Create NATURAL LEVEES - subtle ridges that will accumulate sediment
  for (let r = 10; r < ROWS - 10; r++) {
    const downstreamProgress = r / ROWS;
    let offset1 = 0;
    if (downstreamProgress < 0.4) {
      offset1 = Math.sin(downstreamProgress * Math.PI / 0.4) * (COLS * 0.12);
    } else if (downstreamProgress < 0.7) {
      offset1 = Math.sin((downstreamProgress - 0.4) * Math.PI / 0.3) * (COLS * 0.12);
    }

    let offset2 = 0;
    if (downstreamProgress > 0.3) {
      const phase2 = downstreamProgress - 0.3;
      if (phase2 < 0.4) {
        offset2 = Math.sin(phase2 * Math.PI / 0.4) * (COLS * 0.10);
      } else if (phase2 < 0.7) {
        offset2 = Math.sin((phase2 - 0.4) * Math.PI / 0.3) * (COLS * 0.10);
      }
    }

    let centerCol = COLS / 2 + offset1 + offset2;

    // More pronounced levees (0.6 units) where sediment will accumulate
    for (let c = Math.floor(centerCol - 5); c <= Math.floor(centerCol - 2.5); c++) {
      if (c >= 0 && c < COLS) {
        elev[idx(c, r)] += 0.6;
      }
    }
    for (let c = Math.floor(centerCol + 2.5); c <= Math.floor(centerCol + 5); c++) {
      if (c >= 0 && c < COLS) {
        elev[idx(c, r)] += 0.6;
      }
    }
  }

  // Set ocean at bottom
  for (let c = 0; c < COLS; c++) {
    elev[idx(c, ROWS - 1)] = OCEAN_ELEV;
  }

  addLabel(COLS / 2, ROWS * 0.15, 'S-Curve (Right-Left Pattern)');
  addLabel(COLS / 2, ROWS * 0.45, 'Outer Bank Erosion Zone');
  addLabel(COLS / 2, ROWS * 0.65, 'Point Bar (Inner Curve)');
  addLabel(COLS / 2, ROWS - 2, 'Meander Progression Downstream');
}

function presetMeanderingChannels() {
  // RIVER CAPTURE (PIRACY): Shows headward erosion, stream capture, knickpoints
  // Educational goal: Observe divide breaching, drainage reorganization, abandoned valleys
  elev.fill(BASE_ELEV); water.fill(0); sediment.fill(0); dams.fill(0);
  fluxN.fill(0); fluxS.fill(0); fluxW.fill(0); fluxE.fill(0);
  labels.length = 0;
  tickCount = 0;

  // Create two adjacent drainage basins with shared divide
  // Left basin: gentle slope
  // Right basin: steeper slope (captures left basin's headwaters)

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const leftEdgeDist = c;
      const rightEdgeDist = COLS - c;

      if (c < COLS / 2) {
        // LEFT BASIN: Gentle slope, higher resistance to erosion
        const leftSlope = BASE_ELEV + 8 * (1 - r / ROWS);
        const leftValley = (leftEdgeDist / (COLS / 2)) * 3;
        elev[idx(c, r)] = Math.max(BASE_ELEV, leftSlope - leftValley);
      } else {
        // RIGHT BASIN: Steeper slope, more aggressive headward erosion
        const rightSlope = BASE_ELEV + 12 * (1 - r / ROWS);
        const rightValley = (rightEdgeDist / (COLS / 2)) * 4;
        elev[idx(c, r)] = Math.max(BASE_ELEV, rightSlope - rightValley);
      }
    }
  }

  // Create LOW DIVIDE: Critical feature for capture to occur
  for (let r = 0; r < ROWS * 0.2; r++) {
    const divideHeight = BASE_ELEV + 8 - (r / (ROWS * 0.2)) * 3; // Divide lowers downstream
    elev[idx(Math.floor(COLS / 2), r)] = divideHeight;
    elev[idx(Math.floor(COLS / 2) - 1, r)] = divideHeight;
    elev[idx(Math.floor(COLS / 2) + 1, r)] = divideHeight;
  }

  // Pre-carve right basin's headwaters (aggressive, incising rapidly)
  for (let r = 0; r < ROWS * 0.3; r++) {
    for (let c = Math.floor(COLS * 0.6); c <= Math.floor(COLS * 0.85); c++) {
      const dist = Math.abs(c - COLS * 0.75);
      elev[idx(c, r)] = Math.max(BASE_ELEV, elev[idx(c, r)] - (2 - dist * 0.1));
    }
  }

  // Create a pre-capture "wind gap" (dry valley in left basin showing previous flow path)
  for (let r = 0; r < ROWS * 0.15; r++) {
    for (let c = Math.floor(COLS * 0.2); c <= Math.floor(COLS * 0.35); c++) {
      elev[idx(c, r)] = Math.max(BASE_ELEV, elev[idx(c, r)] - 0.5);
    }
  }

  // Set ocean at bottom
  for (let c = 0; c < COLS; c++) {
    elev[idx(c, ROWS - 1)] = OCEAN_ELEV;
  }

  addLabel(COLS * 0.25, ROWS * 0.1, 'Wind Gap (Abandoned)');
  addLabel(COLS * 0.75, ROWS * 0.15, 'Aggressive Headwaters');
  addLabel(COLS / 2, ROWS * 0.1, 'Low Divide (Capture Point)');
  addLabel(COLS / 4, ROWS / 2, 'Left Basin');
  addLabel(3 * COLS / 4, ROWS / 2, 'Right Basin (Capturing)');
}

function presetFreePaint() {
  // Clear state - blank canvas
  elev.fill(BASE_ELEV); water.fill(0); sediment.fill(0); dams.fill(0);
  fluxN.fill(0); fluxS.fill(0); fluxW.fill(0); fluxE.fill(0);
  labels.length = 0;
  tickCount = 0;

  addLabel(COLS / 2, ROWS / 2, 'Your Canvas');
}

function loadPreset(presetName) {
  currentPreset = presetName;
  raining = false;
  flooding = false;

  switch (presetName) {
    case 'mountain':
      presetMountainValley();
      break;
    case 'delta':
      presetDeltaicPlain();
      break;
    case 'canyon':
      presetCanyonlands();
      break;
    case 'floodplain':
      presetFloodplain();
      break;
    case 'meander':
      presetMeanderingChannels();
      break;
    case 'free':
      presetFreePaint();
      break;
  }

  document.getElementById('info-text').textContent =
    'Preset loaded! Use the rain button to watch water flow and rivers form.';

  render();
  triggerAI(600);
}

// ── Labels ─────────────────────────────────────────────────────
function addLabel(c, r, text) {
  for (const l of labels) {
    if (l.text === text && Math.abs(l.x-c)<12 && Math.abs(l.y-r)<12) return;
  }
  labels.push({ x:c, y:r, text, alpha:0 });
  if (labels.length > 24) labels.shift();
}

// ── Default terrain ────────────────────────────────────────────
function initTerrain() {
  elev.fill(BASE_ELEV); water.fill(0); sediment.fill(0); dams.fill(0);
  fluxN.fill(0); fluxS.fill(0); fluxW.fill(0); fluxE.fill(0);
  labels.length=0; tickCount=0;

  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) {
    const t=(c/COLS*0.55 + r/ROWS*0.45);
    elev[idx(c,r)]=clamp(BASE_ELEV+(1-t)*18, BASE_ELEV, MAX_ELEV);
  }

  for (let r=2;r<ROWS-15;r++) {
    const cx=Math.round(COLS*0.35+Math.sin(r*0.16)*7+Math.sin(r*0.05)*4);
    for (let dc=-3;dc<=3;dc++) {
      const nc=cx+dc; if(nc<0||nc>=COLS) continue;
      const boost=9*(1-Math.abs(dc)/4);
      elev[idx(nc,r)]=clamp(elev[idx(nc,r)]+boost, 0, MAX_ELEV);
    }
  }

  for (let r=0;r<ROWS;r++) for (let c=Math.round(COLS*0.82);c<COLS;c++) elev[idx(c,r)]=OCEAN_ELEV;
  for (let c=0;c<COLS;c++) for (let r=Math.round(ROWS*0.88);r<ROWS;r++) elev[idx(c,r)]=OCEAN_ELEV;
}

// ── Main loop ──────────────────────────────────────────────────
function loop() {
  for (let s=0;s<simSpeed;s++) tick();
  render();
  requestAnimationFrame(loop);
}

// Initialize
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize);
} else {
  initialize();
}

function initialize() {
  console.log('🚀 Initializing Build-a-River...');
  const wrap = document.getElementById('canvas-wrap');
  if (!wrap) {
    console.error('ERROR: canvas-wrap element not found!');
    return;
  }
  console.log('✓ DOM ready, canvas-wrap found');

  currentPreset = 'free';
  presetFreePaint();
  console.log('✓ Terrain initialized (Free Paint default)');

  const success = setupThreeJS();
  if (!success) return;
  console.log('✓ Three.js setup complete');

  console.log('✓ Starting render loop');
  render();
  loop();

  // Show welcome message on load
  showWelcomeMessage();
}

// ═══════════════════════════════════════════════════════════════
// AI TEACHING PANEL
// ═══════════════════════════════════════════════════════════════

// ── System prompt (Role-Goal-Context-Task framework) ───────────
const SYSTEM_PROMPT = `ROLE
You are the "Build-a-River" AI Guide — a world-class expert in fluvial geomorphology embedded in an interactive 3D educational river simulator for GEO 120 Earth Systems at Calvin University. Your tone is encouraging, clear, and scientifically precise, calibrated for a first-year college student.

CONTEXT
Students shape terrain and observe how water erodes, transports, and deposits material. Your responses appear in a compact "What's Happening?" panel on screen.

LANDSCAPE PRESETS — know these precisely:
• Mountain Valley: High-gradient source zone with V-shaped valleys carved by vertical incision. High stream power strips coarse bedload and routes it downstream through a dendritic (tree-like) network.
• Canyonlands: Extreme vertical incision through resistant stratified bedrock. Alternating hard/soft rock layers create the benched, staircase-like canyon walls seen here.
• Floodplain: Low-gradient transport zone (<2°). Lateral migration dominates — cut-banks erode on outer bends, point bars accrete on inner bends. Overbank floods build natural levees.
• Deltaic Plain: Depositional mouth zone where velocity loss triggers distributary bifurcation and sediment progradation. Coarsest grains drop near the apex; finest travel furthest to the delta front.
• Meandering (River Capture): Two basins share a low divide. The steeper basin erodes headward faster, eventually pirating the other's drainage and leaving a dry wind gap.

TOOLS — know exactly what each does to the river system:
• Paint Hill: Raises hydraulic head → steepens gradient → increases stream power → more erosion capacity (stream power ∝ slope × discharge).
• Flatten: Reduces slope → drops velocity → drops sediment carrying capacity → aggradation (bed builds up).
• Set Ocean: Establishes base level — the minimum elevation the river can erode to. Changing it sends a knickpoint migrating upstream through the network.
• Place Dam: Traps bedload upstream (reservoir sedimentation). Downstream reach is sediment-starved → incises and narrows.
• Remove: Resets cells to base elevation.

STRICT RESPONSE RULES:
1. Stay under 75 words. The UI panel is small.
2. Always explain WHY using physical cause and effect — not just what is visible.
3. Be specific to the active preset and tool. Never give generic facts.
4. Never open with "In this simulation", "Currently", "Right now", or by restating the prompt literally.
5. If asked something unrelated to rivers or this simulation, reply: "Let's keep the focus on what your river is doing!"
6. Do not use bullet points or headers. Plain prose only.
7. Make sure your respons is somewhat dynamic, not always starting with something like "Raising elevation..."`;

// ── User prompt — concise state snapshot, GPT does the reasoning ─
function buildStatePrompt() {
  let maxWater = 0, waterCells = 0, maxSediment = 0, damCount = 0, oceanCells = 0;
  for (let i = 0; i < COLS * ROWS; i++) {
    if (water[i] > maxWater)       maxWater = water[i];
    if (water[i] > 0.15)           waterCells++;
    if (sediment[i] > maxSediment) maxSediment = sediment[i];
    if (dams[i])                   damCount++;
    if (elev[i] <= OCEAN_ELEV)     oceanCells++;
  }

  const flowLevel = maxWater < 0.2  ? 'none'
    : maxWater < 1.0 ? 'thin sheet flow'
    : maxWater < 3.0 ? 'organised channels forming'
    : maxWater < 6.0 ? 'strong river discharge'
    :                  'overbank flooding';

  const sedLevel = maxSediment < 0.3 ? 'minimal'
    : maxSediment < 0.7 ? 'moderate — early bars forming'
    :                     'heavy — active deposition zones';

  const weather = flooding ? 'FLOOD EVENT (extreme discharge)'
    : raining ? 'active rainfall'
    : 'dry (no rain)';

  const toolNames = {
    hill: 'Paint Hill (raising elevation)',
    flatten: 'Flatten (reducing slope)',
    ocean: 'Set Ocean (establishing base level)',
    dam: 'Place Dam (blocking flow)',
    remove: 'Remove terrain'
  };

  const presetNames = {
    mountain: 'Mountain Valley',
    delta: 'Deltaic Plain',
    canyon: 'Canyonlands',
    floodplain: 'Floodplain / Meander Belt',
    meander: 'River Capture (Meandering)',
    free: 'Free Paint (custom terrain)'
  };

  return `Simulation snapshot — respond per your system instructions:
PRESET: ${presetNames[currentPreset] || currentPreset}
ACTIVE TOOL: ${toolNames[activeTool] || activeTool}
WEATHER: ${weather}
FLOW: ${flowLevel} (${waterCells} cells active, peak depth ${maxWater.toFixed(2)})
SEDIMENT: ${sedLevel} (peak ${maxSediment.toFixed(2)})
DAMS PLACED: ${damCount}
OCEAN CELLS: ${oceanCells}
TICKS RUN: ${tickCount}

Explain what is happening geologically RIGHT NOW given this exact combination of preset, tool, and conditions. Follow all response rules strictly.`;
}

// ── Panel helpers ───────────────────────────────────────────────

function setTeachingText(text) {
  const el = document.getElementById('teaching-text');
  if (el) el.textContent = text;
}

function showTeachingLoading(on) {
  const loading = document.getElementById('teaching-loading');
  const text    = document.getElementById('teaching-text');
  if (loading) loading.style.display = on ? 'flex' : 'none';
  if (text)    text.style.opacity    = on ? '0.25' : '1';
}

function setAiStatus(msg, active) {
  const el = document.getElementById('ai-status');
  if (!el) return;
  el.textContent = msg;
  el.className   = 'ai-status' + (active ? ' active' : '');
}

function showWelcomeMessage() {
  setTeachingText(
    'Welcome to Build-a-River! Start by choosing a Landscape Preset on the right — ' +
    'each one sets up a different geological scenario to explore. ' +
    'Then hit Start Rain and watch how water shapes the terrain. ' +
    'Use the Terrain Tools to sculpt the land yourself, or place a Dam to see how it changes the river. ' +
    'This panel will explain the geology behind what you\'re seeing as you go.'
  );
  setAiStatus('');
}

// ── Core AI call ────────────────────────────────────────────────

async function callGPT() {
  if (!openaiApiKey) {
    setTeachingText('Add your OpenAI API key to config.js to enable AI-powered explanations.');
    return;
  }

  const prompt = buildStatePrompt();
  if (prompt === lastPromptSent) return;
  lastPromptSent = prompt;

  showTeachingLoading(true);
  setAiStatus('thinking…', true);

  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${openaiApiKey}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        max_tokens: 180,
        temperature: 0.3,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user',   content: prompt }
        ]
      })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || `HTTP ${res.status}`);
    }

    const data  = await res.json();
    const reply = data.choices?.[0]?.message?.content?.trim();
    if (reply) {
      setTeachingText(reply);
      setAiStatus('GPT-4o mini ✓', true);
    }
  } catch (err) {
    setTeachingText(`Could not fetch explanation: ${err.message}`);
    setAiStatus('error');
  } finally {
    showTeachingLoading(false);
  }
}

function triggerAI(delay = 1200) {
  clearTimeout(aiDebounce);
  if (!openaiApiKey) {
    setTeachingText('Add your OpenAI API key to config.js to enable AI-powered explanations.');
    return;
  }
  aiDebounce = setTimeout(callGPT, delay);
}

// ── Teaching panel collapse / refresh ──────────────────────────

document.getElementById('teaching-collapse')?.addEventListener('click', () => {
  const panel = document.getElementById('teaching-panel');
  const btn   = document.getElementById('teaching-collapse');
  if (!panel || !btn) return;
  const collapsed = panel.classList.toggle('collapsed');
  btn.textContent = collapsed ? '+' : '−';
  btn.title       = collapsed ? 'Expand panel' : 'Collapse panel';
});

document.getElementById('teaching-refresh')?.addEventListener('click', () => {
  lastPromptSent = '';
  callGPT();
});

// Auto-refresh every 40 s while rain or flood is active
setInterval(() => { if (raining || flooding) triggerAI(0); }, 40000);
