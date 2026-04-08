// Build-a-River — 3D Educational Fluvial Simulator
// With proper water visualization and physics

const COLS = 120, ROWS = 80;
const OCEAN_ELEV = 0, BASE_ELEV = 4, MAX_ELEV = 30;

const elev = new Float32Array(COLS * ROWS).fill(BASE_ELEV);
const water = new Float32Array(COLS * ROWS);
const sediment = new Float32Array(COLS * ROWS);
const dams = new Uint8Array(COLS * ROWS);
const fluxN = new Float32Array(COLS * ROWS);
const fluxS = new Float32Array(COLS * ROWS);
const fluxW = new Float32Array(COLS * ROWS);
const fluxE = new Float32Array(COLS * ROWS);

let raining = false, flooding = false, simSpeed = 3, activeTool = 'hill', mouseDown = false, tickCount = 0;
let scene, camera, renderer, terrain, waterMesh, rainParticles;
let cameraDistance = 150;

const idx = (c, r) => r * COLS + c;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const lerp = (a, b, t) => a + (b - a) * t;

function init() {
  initTerrain();
  setupScene();
  setupUI();
  updateInfoPanel();
  loop();
}

function setupScene() {
  const wrap = document.getElementById('canvas-wrap');
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xecf0f1);

  camera = new THREE.PerspectiveCamera(50, wrap.clientWidth / wrap.clientHeight, 0.1, 10000);
  camera.position.set(0, 80, cameraDistance);
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({antialias: true});
  renderer.setSize(wrap.clientWidth, wrap.clientHeight);
  renderer.shadowMap.enabled = true;
  wrap.appendChild(renderer.domElement);

  const light1 = new THREE.AmbientLight(0xffffff, 0.75);
  scene.add(light1);

  const light2 = new THREE.DirectionalLight(0xffffff, 0.95);
  light2.position.set(80, 100, 80);
  light2.castShadow = true;
  light2.shadow.mapSize.width = 2048;
  light2.shadow.mapSize.height = 2048;
  scene.add(light2);

  // Terrain mesh
  const terrainGeom = new THREE.PlaneGeometry(COLS, ROWS, COLS - 1, ROWS - 1);
  terrainGeom.rotateX(-Math.PI / 2);
  terrainGeom.center();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.05,
    roughness: 0.8
  });

  terrain = new THREE.Mesh(terrainGeom, terrainMat);
  terrain.castShadow = true;
  terrain.receiveShadow = true;
  scene.add(terrain);

  // Initialize terrain colors
  const terrainColors = new THREE.BufferAttribute(new Float32Array(terrainGeom.attributes.position.count * 3), 3);
  for (let i = 0; i < terrainColors.count; i++) {
    terrainColors.setXYZ(i, 0.4, 0.55, 0.3); // Dark green baseline
  }
  terrainGeom.setAttribute('color', terrainColors);

  // Water mesh - shows water level visually
  const waterGeom = new THREE.PlaneGeometry(COLS, ROWS, COLS - 1, ROWS - 1);
  waterGeom.rotateX(-Math.PI / 2);
  waterGeom.center();

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2194d6,
    metalness: 0.4,
    roughness: 0.2,
    transparent: true,
    opacity: 0.65,
    vertexColors: true,
    emissive: 0x4da6ff,
    emissiveIntensity: 0.15
  });

  // Initialize water vertex colors
  const waterColors = new THREE.BufferAttribute(new Float32Array(waterGeom.attributes.position.count * 3), 3);
  for (let i = 0; i < waterColors.count; i++) {
    waterColors.setXYZ(i, 0.13, 0.58, 0.84); // Blue
  }
  waterGeom.setAttribute('color', waterColors);

  waterMesh = new THREE.Mesh(waterGeom, waterMat);
  waterMesh.position.y = 0.05;
  waterMesh.castShadow = false;
  waterMesh.receiveShadow = false;
  waterMesh.visible = false; // Start invisible
  scene.add(waterMesh);

  // Rain particles
  const rainGeom = new THREE.BufferGeometry();
  const rainPosArray = new Float32Array(3000 * 3);
  for (let i = 0; i < 3000; i++) {
    rainPosArray[i * 3] = (Math.random() - 0.5) * 300;
    rainPosArray[i * 3 + 1] = Math.random() * 150 + 150;
    rainPosArray[i * 3 + 2] = (Math.random() - 0.5) * 300;
  }
  rainGeom.setAttribute('position', new THREE.BufferAttribute(rainPosArray, 3));

  const rainMat = new THREE.PointsMaterial({
    color: 0x4da6ff,
    size: 1.2,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.7,
    fog: false
  });
  rainParticles = new THREE.Points(rainGeom, rainMat);
  scene.add(rainParticles);

  // Camera zoom with scroll
  wrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    cameraDistance *= (1 + e.deltaY * 0.001);
    cameraDistance = clamp(cameraDistance, 50, 400); // Allow wide zoom range
    const dir = camera.position.clone().normalize();
    camera.position.copy(dir.multiplyScalar(cameraDistance));
  });

  window.addEventListener('resize', () => {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });

  // Mouse input for terrain painting
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  wrap.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    const rect = wrap.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObject(terrain);
    if (hits.length > 0) {
      const p = hits[0].point;
      mouseDown = true;
      applyTool(Math.floor(p.x + COLS/2), Math.floor(p.z + ROWS/2));
    }
  });

  wrap.addEventListener('mousemove', e => {
    if (!mouseDown || e.buttons !== 1) return;
    const rect = wrap.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObject(terrain);
    if (hits.length > 0) {
      const p = hits[0].point;
      applyTool(Math.floor(p.x + COLS/2), Math.floor(p.z + ROWS/2));
    }
  });

  wrap.addEventListener('mouseup', () => mouseDown = false);
  wrap.addEventListener('mouseleave', () => mouseDown = false);
}

// Terrain stays stable - only reflects elevation, not water
function terrainRGB(e, dam) {
  if (dam) return [30, 30, 40]; // Very dark dams

  if (e <= OCEAN_ELEV) return [60, 120, 190]; // Ocean blue

  const t = clamp((e - BASE_ELEV) / (MAX_ELEV - BASE_ELEV), 0, 1);

  let rr, gg, bb;

  if (t < 0.2) {
    // Dark green lowlands
    rr = 50; gg = 120; bb = 50;
  } else if (t < 0.5) {
    // Medium green
    rr = 80; gg = 140; bb = 60;
  } else if (t < 0.8) {
    // Brown-green highlands
    rr = 110; gg = 110; bb = 70;
  } else {
    // Gray-brown peaks
    rr = 140; gg = 140; bb = 120;
  }

  return [rr, gg, bb];
}

function render() {
  const terrainPos = terrain.geometry.attributes.position.array;
  const terrainColors = terrain.geometry.attributes.color.array;
  const waterPos = waterMesh.geometry.attributes.position.array;
  const waterColors = waterMesh.geometry.attributes.color.array;

  // Update terrain elevation and color (stable, not affected by water)
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i = idx(c, r);
      const v = r * COLS + c;

      // Terrain height doesn't change from water - only from erosion/tools
      terrainPos[v * 3 + 1] = elev[i] * 0.5;

      // Terrain color depends only on elevation, not water
      const [rr, gg, bb] = terrainRGB(elev[i], dams[i]);
      terrainColors[v * 3] = rr / 255;
      terrainColors[v * 3 + 1] = gg / 255;
      terrainColors[v * 3 + 2] = bb / 255;

      // Water mesh stays flat at terrain level (no spikes!)
      // Visibility controlled by color, not by height
      waterPos[v * 3 + 1] = elev[i] * 0.5 + 0.01; // Tiny offset to prevent z-fighting

      // Water color: show blue ONLY where water accumulates significantly (rivers/pools)
      // High threshold: 0.5 means only concentrated water in channels shows blue
      if (water[i] > 0.5) {
        // Bright blue where rivers form (concentrated water)
        waterColors[v * 3] = 0.13;     // R
        waterColors[v * 3 + 1] = 0.58; // G
        waterColors[v * 3 + 2] = 0.84; // B
      } else {
        // Transparent/match terrain elsewhere (no scattered background blue)
        waterColors[v * 3] = 0.00;     // R
        waterColors[v * 3 + 1] = 0.00; // G
        waterColors[v * 3 + 2] = 0.00; // B
      }
    }
  }

  terrain.geometry.attributes.position.needsUpdate = true;
  terrain.geometry.attributes.color.needsUpdate = true;
  terrain.geometry.computeVertexNormals();

  waterMesh.geometry.attributes.position.needsUpdate = true;
  waterColors.needsUpdate = true;
  waterMesh.geometry.computeVertexNormals();

  // Water visibility - show blue mesh only when significant water accumulates (rivers)
  let hasSignificantWater = false;
  for (let i = 0; i < water.length; i++) {
    if (water[i] > 0.5) { hasSignificantWater = true; break; }
  }
  waterMesh.visible = hasSignificantWater;

  // Rain animation
  if (raining || flooding) {
    rainParticles.visible = true;
    const rainPos = rainParticles.geometry.getAttribute('position').array;
    const fallRate = flooding ? 4 : 2;
    for (let i = 0; i < 3000; i++) {
      rainPos[i * 3 + 1] -= fallRate;
      if (rainPos[i * 3 + 1] < -50) {
        rainPos[i * 3] = (Math.random() - 0.5) * 300;
        rainPos[i * 3 + 1] = Math.random() * 150 + 150;
        rainPos[i * 3 + 2] = (Math.random() - 0.5) * 300;
      }
    }
    rainParticles.geometry.getAttribute('position').needsUpdate = true;
  } else {
    rainParticles.visible = false;
  }

  renderer.render(scene, camera);
}

function tick() {
  const rain = raining ? 0.012 : 0;
  const flood = flooding ? 0.25 : 0;

  // Add water from rain
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = idx(c, r);
    if (elev[i] > OCEAN_ELEV && !dams[i]) water[i] += rain + flood;
  }

  // Water flow using pipe model
  const k = 0.1 * 0.5 * 9.8 / 1.0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = idx(c, r);
    if (dams[i]) { fluxN[i] = fluxS[i] = fluxW[i] = fluxE[i] = 0; continue; }

    const h = elev[i] + water[i]; // Water surface height
    const hN = (r > 0) ? elev[idx(c, r - 1)] + water[idx(c, r - 1)] : h;
    const hS = (r < ROWS - 1) ? elev[idx(c, r + 1)] + water[idx(c, r + 1)] : h;
    const hW = (c > 0) ? elev[idx(c - 1, r)] + water[idx(c - 1, r)] : h;
    const hE = (c < COLS - 1) ? elev[idx(c + 1, r)] + water[idx(c + 1, r)] : h;

    fluxN[i] = Math.max(0, fluxN[i] * 0.997 + k * (h - hN));
    fluxS[i] = Math.max(0, fluxS[i] * 0.997 + k * (h - hS));
    fluxW[i] = Math.max(0, fluxW[i] * 0.997 + k * (h - hW));
    fluxE[i] = Math.max(0, fluxE[i] * 0.997 + k * (h - hE));

    const total = (fluxN[i] + fluxS[i] + fluxW[i] + fluxE[i]) * 0.1;
    if (total > water[i] && total > 0) {
      const sc = water[i] / total;
      fluxN[i] *= sc; fluxS[i] *= sc; fluxW[i] *= sc; fluxE[i] *= sc;
    }
  }

  // Apply flux
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = idx(c, r);
    const inN = (r < ROWS - 1) ? fluxS[idx(c, r + 1)] : 0;
    const inS = (r > 0) ? fluxN[idx(c, r - 1)] : 0;
    const inW = (c < COLS - 1) ? fluxE[idx(c + 1, r)] : 0;
    const inE = (c > 0) ? fluxW[idx(c - 1, r)] : 0;
    water[i] = Math.max(0, water[i] + (inN + inS + inW + inE - fluxN[i] - fluxS[i] - fluxW[i] - fluxE[i]) * 0.1);
  }

  // Ocean evaporation and sediment loss
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = idx(c, r);
    if (elev[i] <= OCEAN_ELEV) {
      if (sediment[i] > 0.4) elev[i] += 0.008; // Slow delta buildup
      sediment[i] *= 0.92;
      water[i] *= 0.6; // Water dissipates in ocean
    }
  }

  // Evaporation
  for (let i = 0; i < COLS * ROWS; i++) water[i] *= 0.9985;

  // Erosion, transport, deposition
  for (let r = 1; r < ROWS - 1; r++) for (let c = 1; c < COLS - 1; c++) {
    const i = idx(c, r);
    if (water[i] < 0.05 || dams[i]) continue;

    const flux = fluxN[i] + fluxS[i] + fluxW[i] + fluxE[i];
    const vel = Math.sqrt(flux * 0.4);

    // Gentle erosion
    if (elev[i] > OCEAN_ELEV + 0.1) {
      const erode = clamp(vel * 0.0006, 0, elev[i] - OCEAN_ELEV);
      elev[i] -= erode;
      sediment[i] += erode;
    }

    // Transport sediment downstream
    if (sediment[i] > 0 && vel > 0.03) {
      const carry = sediment[i] * vel * 0.15;
      const total = flux + 1e-9;
      sediment[i] -= carry;
      if (r > 0) sediment[idx(c, r - 1)] += carry * fluxN[i] / total;
      if (r < ROWS - 1) sediment[idx(c, r + 1)] += carry * fluxS[i] / total;
      if (c > 0) sediment[idx(c - 1, r)] += carry * fluxW[i] / total;
      if (c < COLS - 1) sediment[idx(c + 1, r)] += carry * fluxE[i] / total;
    }

    // Deposition in slower water
    if (vel < 0.08 && sediment[i] > 0.05) {
      const dep = sediment[i] * 0.015;
      sediment[i] -= dep;
      elev[i] += dep; // Build up delta/floodplain
    }
  }

  tickCount++;
}

function applyTool(c, r) {
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
  const br = activeTool === 'dam' ? 1 : 4;
  for (let dr = -br; dr <= br; dr++) {
    for (let dc = -br; dc <= br; dc++) {
      if (dc * dc + dr * dr > br * br) continue;
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
      const ni = idx(nc, nr);
      const dist = Math.sqrt(dc * dc + dr * dr);
      const str = 1 - dist / (br + 1);

      switch (activeTool) {
        case 'hill':
          elev[ni] = clamp(elev[ni] + 1.5 * str, BASE_ELEV, MAX_ELEV);
          dams[ni] = 0;
          break;
        case 'flatten':
          elev[ni] = lerp(elev[ni], BASE_ELEV, 0.4 * str);
          water[ni] *= 0.8; // Drain water when flattening
          break;
        case 'ocean':
          elev[ni] = OCEAN_ELEV;
          water[ni] = 2; // Fill with water
          dams[ni] = 0;
          break;
        case 'dam':
          dams[ni] = 1;
          elev[ni] = Math.max(elev[ni], BASE_ELEV + 2.5 * str); // Raised dam
          break;
        case 'remove':
          dams[ni] = 0;
          elev[ni] = BASE_ELEV;
          water[ni] = 0;
          sediment[ni] = 0;
          break;
      }
    }
  }
}

function initTerrain() {
  elev.fill(BASE_ELEV);
  water.fill(0);
  sediment.fill(0);
  dams.fill(0);
  fluxN.fill(0); fluxS.fill(0); fluxW.fill(0); fluxE.fill(0);

  // Create base gradient (west to east slope toward ocean)
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = (c / COLS * 0.55 + r / ROWS * 0.45);
      elev[idx(c, r)] = clamp(BASE_ELEV + (1 - t) * 16, BASE_ELEV, MAX_ELEV);
    }
  }

  // Add multiple dramatic ridges with deep valleys between them
  // Ridge 1 - tall, sinuous spine
  for (let r = 2; r < ROWS - 15; r++) {
    const cx = Math.round(COLS * 0.25 + Math.sin(r * 0.12) * 8 + Math.sin(r * 0.04) * 5);
    for (let dc = -4; dc <= 4; dc++) {
      const nc = cx + dc;
      if (nc < 0 || nc >= COLS) continue;
      const boost = 10 * Math.max(0, 1 - Math.abs(dc) / 5);
      elev[idx(nc, r)] = clamp(elev[idx(nc, r)] + boost, 0, MAX_ELEV);
    }
  }

  // Ridge 2 - medium height, curves around ridge 1
  for (let r = 5; r < ROWS - 10; r++) {
    const cx = Math.round(COLS * 0.50 + Math.sin(r * 0.15) * 6 + Math.sin(r * 0.06) * 4);
    for (let dc = -3; dc <= 3; dc++) {
      const nc = cx + dc;
      if (nc < 0 || nc >= COLS) continue;
      const boost = 7 * Math.max(0, 1 - Math.abs(dc) / 4);
      elev[idx(nc, r)] = clamp(elev[idx(nc, r)] + boost, 0, MAX_ELEV);
    }
  }

  // Ridge 3 - smaller ridge creates more valleys
  for (let r = 8; r < ROWS - 8; r++) {
    const cx = Math.round(COLS * 0.65 + Math.sin(r * 0.18) * 5);
    for (let dc = -2; dc <= 2; dc++) {
      const nc = cx + dc;
      if (nc < 0 || nc >= COLS) continue;
      const boost = 5 * Math.max(0, 1 - Math.abs(dc) / 3);
      elev[idx(nc, r)] = clamp(elev[idx(nc, r)] + boost, 0, MAX_ELEV);
    }
  }

  // Ocean areas (low elevation)
  for (let r = 0; r < ROWS; r++) {
    for (let c = Math.round(COLS * 0.82); c < COLS; c++) {
      elev[idx(c, r)] = OCEAN_ELEV;
    }
  }
  for (let c = 0; c < COLS; c++) {
    for (let r = Math.round(ROWS * 0.88); r < ROWS; r++) {
      elev[idx(c, r)] = OCEAN_ELEV;
    }
  }
}

function setupUI() {
  // Tool button setup
  document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeTool = btn.dataset.tool;
      updateInfoPanel();
    });
  });

  // Guide toggle
  const guideToggle = document.getElementById('guide-toggle');
  const guideContent = document.getElementById('guide-content');
  if (guideToggle && guideContent) {
    guideToggle.addEventListener('click', () => {
      const isOpen = guideContent.style.display !== 'none';
      guideContent.style.display = isOpen ? 'none' : 'block';
      guideToggle.classList.toggle('active', !isOpen);
    });
  }

  // Rain button
  const rainBtn = document.getElementById('btn-rain');
  rainBtn.addEventListener('click', () => {
    raining = !raining;
    flooding = false;
    rainBtn.textContent = raining ? '⏸ Stop Rain' : '🌧 Start Rain';
    updateInfoPanel();
  });

  // Flood button
  document.getElementById('btn-flood').addEventListener('click', () => {
    flooding = true;
    raining = false;
    rainBtn.textContent = '🌧 Start Rain';
    updateInfoPanel();
    setTimeout(() => {
      flooding = false;
      updateInfoPanel();
    }, 5000);
  });

  // Reset button
  document.getElementById('btn-reset').addEventListener('click', () => {
    initTerrain();
    raining = false;
    flooding = false;
    rainBtn.textContent = '🌧 Start Rain';
    updateInfoPanel();
  });

  // Speed slider
  document.getElementById('speed-slider').addEventListener('input', e => {
    simSpeed = parseInt(e.target.value);
    document.getElementById('speed-label').textContent = simSpeed + 'x';
  });
}

// Update info panel based on simulation state
function updateInfoPanel() {
  const infoText = document.getElementById('info-text');
  const featuresDiv = document.getElementById('features-detected');
  const featuresList = document.getElementById('features-list');

  let text = '';

  if (raining) {
    text = '🌧 <strong>Rain is falling!</strong> Watch the water flow downhill, carving channels and moving sediment. Blue areas show where water is accumulating.';
  } else if (flooding) {
    text = '💧 <strong>Flood event!</strong> Heavy discharge flowing downstream, moving lots of sediment and carving deep channels.';
  } else if (activeTool === 'hill') {
    text = '⬆️ <strong>Paint Hill:</strong> Drag to raise terrain and create mountains. Water will flow down from high areas toward low areas.';
  } else if (activeTool === 'flatten') {
    text = '➡️ <strong>Flatten:</strong> Drag to level terrain. This creates gentle slopes where rivers meander.';
  } else if (activeTool === 'ocean') {
    text = '〜 <strong>Set Ocean:</strong> Click to create water bodies. Deltas build where rivers meet the ocean.';
  } else if (activeTool === 'dam') {
    text = '🏗️ <strong>Place Dam:</strong> Click to block water flow. Dams trap water behind them and change erosion patterns downstream.';
  } else if (activeTool === 'remove') {
    text = '✕ <strong>Remove:</strong> Click to erase terrain and reset areas.';
  } else {
    text = '👋 Select a tool and paint terrain, then start rain to watch river formation in action!';
  }

  infoText.innerHTML = text;

  // Detect and display features
  const features = detectFeatures();
  if (features.length > 0 && (raining || flooding)) {
    featuresDiv.style.display = 'block';
    featuresList.innerHTML = features.map(f => `<li>${f}</li>`).join('');
  } else {
    featuresDiv.style.display = 'none';
  }
}

// Detect features forming in the river system
function detectFeatures() {
  const features = [];

  let maxWater = 0, riverCells = 0, deltaSediment = 0, activeDams = 0;
  let channel = false, meander = false, delta = false;

  for (let i = 0; i < COLS * ROWS; i++) {
    maxWater = Math.max(maxWater, water[i]);

    if (water[i] > 0.2) riverCells++;
    if (dams[i]) activeDams++;
    if (sediment[i] > 0.5) deltaSediment++;

    // Check for elevation near ocean (delta formation)
    const i_idx = i % COLS;
    const j_idx = Math.floor(i / COLS);
    if (elev[i] > OCEAN_ELEV && elev[i] < BASE_ELEV + 1 && elev[i] !== OCEAN_ELEV) {
      delta = true;
    }
  }

  // River detection
  if (riverCells > 20 && maxWater > 0.3) {
    features.push('🌊 River forming – water carving a channel');
    channel = true;
  }

  // Delta detection
  if (deltaSediment > 100) {
    features.push('🏝️ Delta building – sediment accumulating at mouth');
    delta = true;
  }

  // Meander detection (simplified - look for curved water patterns)
  let meanders = 0;
  for (let r = 2; r < ROWS - 2; r++) {
    for (let c = 2; c < COLS - 2; c++) {
      const center = idx(c, r);
      const right = water[idx(c + 1, r)] > 0.2;
      const down = water[idx(c, r + 1)] > 0.2;
      const diag = water[idx(c + 1, r + 1)] > 0.2;
      // L-shaped water pattern suggests meander
      if ((right && down) || (right && diag)) meanders++;
    }
  }

  if (meanders > 15) {
    features.push('🌀 Meander developing – river curving back and forth');
  }

  // Erosion detection
  if (channel && riverCells > 50) {
    features.push('⬇️ Erosion happening – river cutting downward');
  }

  // Dam effects
  if (activeDams > 0) {
    features.push('🏗️ Dam blocking flow – water pooling behind structure');
  }

  return features;
}

// Call this regularly to update info
let lastInfoUpdate = 0;
function maybeUpdateInfo() {
  if (tickCount % 30 === 0) {
    updateInfoPanel();
  }
}

function loop() {
  for (let s = 0; s < simSpeed; s++) tick();
  render();
  maybeUpdateInfo();
  requestAnimationFrame(loop);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
