// ============================================================================
// EMO-CITY: GTA6 Vice City Ocean Drive 3D Open World Engine (Three.js r128)
// Controlled by Wio 5-Way Joystick / Tilt + Top Keys + Mic Firebreath +
// Grove Light Day/Night + Flashlight Sunglasses Turbo + Knob Cookie Airdrop!
// ============================================================================

window.createGTAWorld = function createGTAWorld(containerEl, radarCanvas, callbacks = {}) {
  const THREE = window.THREE;
  let active = false;
  let rafId = null;

  // Renderer
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  containerEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x281744);
  scene.fog = new THREE.FogExp2(0x3a1c54, 0.0095);

  const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.2, 260);

  // ---------------- Dynamic Lighting (Sunset / Neon Night / Sunny Turbo) ----------------
  const hemiLight = new THREE.HemisphereLight(0xffb4d2, 0x241c35, 0.78);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffaa5e, 1.25);
  sunLight.position.set(36, 48, -28);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 140;
  const dCam = 48;
  sunLight.shadow.camera.left = -dCam;
  sunLight.shadow.camera.right = dCam;
  sunLight.shadow.camera.top = dCam;
  sunLight.shadow.camera.bottom = -dCam;
  scene.add(sunLight);

  // Giant GTA6 Vice City Sunset Disc on Horizon
  const sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xff5e7e });
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(22, 32), sunDiscMat);
  sunDisc.position.set(28, 22, -135);
  scene.add(sunDisc);

  // ---------------- Vice City Ocean Drive Environment ----------------
  // 1. Boulevard Asphalt Road (x in -9..+9, z in -130..+90)
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x1e2230, roughness: 0.72, metalness: 0.15 });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(20, 220), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.receiveShadow = true;
  scene.add(road);

  // Glowing center dashed lines & neon curbs
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  for (let z = -105; z <= 80; z += 8) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 3.8), dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.02, z);
    scene.add(dash);
  }
  const curbPinkMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const curbCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const curbL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22, 220), curbPinkMat);
  curbL.position.set(-10.1, 0.11, 0);
  const curbR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22, 220), curbCyanMat);
  curbR.position.set(10.1, 0.11, 0);
  scene.add(curbL, curbR);

  // 2. West Sidewalk & Art-Deco Miami Neon Hotels (x < -10)
  const walkWest = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 220),
    new THREE.MeshStandardMaterial({ color: 0x2c3044, roughness: 0.85 })
  );
  walkWest.rotation.x = -Math.PI / 2;
  walkWest.position.set(-28, 0.01, 0);
  walkWest.receiveShadow = true;
  scene.add(walkWest);

  const neonMaterials = [];
  const hotelColors = [0xfce7f3, 0xe0f2fe, 0xfef3c7, 0xf3e8ff, 0xdcfce7];
  const neonColors  = [0xff2a85, 0x00f0ff, 0xffbe0b, 0xb5179e, 0x06d6a0];

  for (let i = 0; i < 9; i++) {
    const hz = -92 + i * 22;
    const bh = 13 + (i % 3) * 5.5;
    const bw = 14;
    const bd = 16;
    const bGroup = new THREE.Group();
    bGroup.position.set(-21, 0, hz);

    const wallMat = new THREE.MeshStandardMaterial({ color: hotelColors[i % hotelColors.length], roughness: 0.65 });
    const bMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wallMat);
    bMesh.position.y = bh / 2;
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    bGroup.add(bMesh);

    // Art-Deco Neon Trim Strips
    const nCol = neonColors[i % neonColors.length];
    const nMat = new THREE.MeshBasicMaterial({ color: nCol });
    neonMaterials.push({ mat: nMat, baseHex: nCol });

    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.5, 0.45, bd + 0.5), nMat);
    roofTrim.position.y = bh - 0.5;
    bGroup.add(roofTrim);

    const vTrim1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, bh, 0.4), nMat);
    vTrim1.position.set(bw / 2 + 0.05, bh / 2, -bd / 3);
    const vTrim2 = vTrim1.clone();
    vTrim2.position.z = bd / 3;
    bGroup.add(vTrim1, vTrim2);

    // Glowing Hotel Entrance Canopy facing Ocean Drive
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 5.4), nMat);
    canopy.position.set(bw / 2 + 1.1, 3.6, 0);
    bGroup.add(canopy);

    scene.add(bGroup);
  }

  // 3. East Promenade + Golden Miami Beach + Animated Turquoise Ocean (x > +10)
  const promEast = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 220),
    new THREE.MeshStandardMaterial({ color: 0xe2d5be, roughness: 0.8 })
  );
  promEast.rotation.x = -Math.PI / 2;
  promEast.position.set(14, 0.01, 0);
  promEast.receiveShadow = true;
  scene.add(promEast);

  const beach = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 220),
    new THREE.MeshStandardMaterial({ color: 0xf3d088, roughness: 0.9 })
  );
  beach.rotation.x = -Math.PI / 2;
  beach.position.set(30, -0.05, 0);
  beach.receiveShadow = true;
  scene.add(beach);

  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9, roughness: 0.2, metalness: 0.65
  });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(90, 240), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(84, -0.25, 0);
  scene.add(ocean);

  // 4. Swaying 3D Miami Palm Trees along both sides of Ocean Drive
  const palmTrees = [];
  function createPalmTree(x, z) {
    const pg = new THREE.Group();
    pg.position.set(x, 0, z);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5338, roughness: 0.85 });
    for (let s = 0; s < 5; s++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.28 - s * 0.03, 0.34 - s * 0.03, 1.6, 7), trunkMat);
      seg.position.set(Math.sin(s * 0.25) * 0.25, 0.8 + s * 1.45, 0);
      seg.rotation.z = -0.06 * s;
      seg.castShadow = true;
      pg.add(seg);
    }
    const crown = new THREE.Group();
    crown.position.set(0.55, 7.6, 0);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.6, side: THREE.DoubleSide });
    for (let f = 0; f < 7; f++) {
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.65, 3.4, 4), leafMat);
      frond.scale.set(1, 1, 0.18);
      const ang = (f / 7) * Math.PI * 2;
      frond.rotation.z = Math.PI * 0.36;
      const piv = new THREE.Group();
      piv.rotation.y = ang;
      frond.position.set(1.4, -0.3, 0);
      piv.add(frond);
      crown.add(piv);
    }
    pg.add(crown);
    scene.add(pg);
    palmTrees.push({ group: pg, crown, phase: Math.random() * 6.28 });
  }
  for (let z = -88; z <= 72; z += 16) {
    createPalmTree(11.2, z);
    createPalmTree(-11.2, z + 8);
  }

  // ---------------- 1:1 Orthographic 3-View Reconstructed 3D Nailong Player ----------------
  const dragon = new THREE.Group();
  const dragonBodyPivot = new THREE.Group();
  dragon.add(dragonBodyPivot);

  const uvTex = new THREE.TextureLoader().load('assets/nailong_3view_uv.png?v=5');
  uvTex.minFilter = THREE.LinearFilter;
  uvTex.magFilter = THREE.LinearFilter;

  const nailongClayMat = new THREE.MeshStandardMaterial({
    map: uvTex,
    emissive: 0xffffff,
    emissiveMap: uvTex,
    emissiveIntensity: 0.36,
    roughness: 0.52,
    metalness: 0.02
  });

  function buildPartGeometry(partData, mirrorX) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(partData.position.length);
    for (let i = 0; i < partData.position.length; i += 3) {
      pos[i]     = mirrorX ? -partData.position[i] : partData.position[i];
      pos[i + 1] = partData.position[i + 1];
      pos[i + 2] = partData.position[i + 2];
    }
    const uvs = new Float32Array(partData.uv);
    const idx = new Uint16Array(partData.index.length);
    for (let t = 0; t < partData.index.length; t += 3) {
      idx[t]     = partData.index[t];
      idx[t + 1] = mirrorX ? partData.index[t + 2] : partData.index[t + 1];
      idx[t + 2] = mirrorX ? partData.index[t + 1] : partData.index[t + 2];
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    return geo;
  }

  const M3D = window.NAILONG_3D_DATA;
  const torsoMesh = new THREE.Mesh(buildPartGeometry(M3D.torso, false), nailongClayMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  dragonBodyPivot.add(torsoMesh);

  // 3D Black-Gold Aviator Sunglasses (shown in Sunny Flashlight Turbo mode, aligned to 1:1 eyes!)
  const sunglassesGroup = new THREE.Group();
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.1, metalness: 0.9 });
  const goldRimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.2 });
  [-0.31, 0.31].forEach(gx => {
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.27, 0.10), glassMat);
    lens.position.set(gx, 1.88, 0.65);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.30, 0.07), goldRimMat);
    rim.position.set(gx, 1.88, 0.64);
    sunglassesGroup.add(lens, rim);
  });
  const bridgeBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.08), goldRimMat);
  bridgeBar.position.set(0, 1.93, 0.66);
  sunglassesGroup.add(bridgeBar);
  sunglassesGroup.visible = false;
  dragonBodyPivot.add(sunglassesGroup);

  // Articulated 1:1 A-Pose Stubby Arms & Legs (with 3 sculpted toes baked from 3-view!)
  function make1to1Arm(side) {
    const piv = new THREE.Group();
    const p = M3D.armR.pivot;
    piv.position.set(side * p[0], p[1], p[2]);
    const mesh = new THREE.Mesh(buildPartGeometry(M3D.armR, side < 0), nailongClayMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    piv.add(mesh);
    dragonBodyPivot.add(piv);
    return piv;
  }
  const armL = make1to1Arm(-1);
  const armR = make1to1Arm(1);

  function make1to1Leg(side) {
    const piv = new THREE.Group();
    const p = M3D.legR.pivot;
    piv.position.set(side * p[0], p[1], p[2]);
    const mesh = new THREE.Mesh(buildPartGeometry(M3D.legR, side < 0), nailongClayMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    piv.add(mesh);
    dragon.add(piv);
    return piv;
  }
  const legL = make1to1Leg(-1);
  const legR = make1to1Leg(1);

  dragon.position.set(0, 0, 12);
  scene.add(dragon);

  // ---------------- Hot-Pink Vice City Convertible Roadster ----------------
  const car = new THREE.Group();
  const carPaint = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.22, metalness: 0.55 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.15, metalness: 0.9 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.72, 4.8), carPaint);
  chassis.position.y = 0.62;
  chassis.castShadow = true;
  car.add(chassis);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.25, 1.8), chromeMat);
  hood.position.set(0, 0.42, -1.65);
  car.add(hood);

  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.68, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.55, roughness: 0.1 })
  );
  windshield.position.set(0, 1.18, -0.55);
  windshield.rotation.x = -0.35;
  car.add(windshield);

  // Glowing car headlights
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  [-0.85, 0.85].forEach(hx => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.1), hlMat);
    hl.position.set(hx, 0.68, -2.42);
    car.add(hl);
  });

  const carWheels = [];
  [[-1.3, -1.5], [1.3, -1.5], [-1.3, 1.5], [1.3, 1.5]].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.34, 16), tireMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.44, wz);
    car.add(w);
    carWheels.push(w);
  });

  // Floating neon marker above car when empty
  const carMarker = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.38, 0),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  carMarker.position.set(0, 2.8, 0);
  car.add(carMarker);

  car.position.set(4.5, 0, 2);
  scene.add(car);

  // ---------------- Physics Destructible Street Props & Cookie Collectibles ----------------
  const props = [];
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 });
  for (let i = 0; i < 24; i++) {
    const isCone = (i % 2 === 0);
    const mesh = isCone
      ? new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.95, 10), coneMat)
      : new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.85), crateMat);
    const px = (i % 4 < 2 ? -7.2 : 7.2) + (Math.random() - 0.5) * 2.5;
    const pz = -75 + i * 6.5;
    mesh.position.set(px, 0.46, pz);
    mesh.castShadow = true;
    scene.add(mesh);
    props.push({ mesh, homeX: px, homeZ: pz, vx: 0, vy: 0, vz: 0, flying: false });
  }

  // Spinning 3D Chocolate-Chip Cookies!
  const cookies = [];
  const cookieDoughMat = new THREE.MeshStandardMaterial({ color: 0xd98a3c, roughness: 0.6 });
  const chipMat = new THREE.MeshStandardMaterial({ color: 0x3e200d });

  function spawnCookie(x, z, scale = 1.0, fromSky = false) {
    const cg = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.22, 18), cookieDoughMat);
    disc.rotation.x = Math.PI / 2;
    cg.add(disc);
    [[-0.28, 0.22], [0.25, 0.26], [0, -0.25], [-0.26, -0.18], [0.28, -0.15]].forEach(([cx, cy]) => {
      const ch1 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), chipMat);
      ch1.position.set(cx, cy, 0.11);
      const ch2 = ch1.clone();
      ch2.position.z = -0.11;
      cg.add(ch1, ch2);
    });
    cg.scale.setScalar(scale);
    cg.position.set(x, fromSky ? 18.0 : 1.1, z);
    scene.add(cg);
    cookies.push({ group: cg, vy: 0, scale, airdropped: fromSky });
  }
  for (let z = -65; z <= 55; z += 15) {
    spawnCookie((Math.random() - 0.5) * 11, z, 1.0, false);
  }

  // Firebreath Particle Pool
  const fireParticles = [];
  const fireGeo = new THREE.SphereGeometry(0.32, 8, 8);
  for (let i = 0; i < 36; i++) {
    const fm = new THREE.MeshBasicMaterial({ color: (i % 2 === 0) ? 0xff5400 : 0xfacc15, transparent: true, opacity: 0 });
    const fp = new THREE.Mesh(fireGeo, fm);
    fp.visible = false;
    scene.add(fp);
    fireParticles.push({ mesh: fp, life: 0, vx: 0, vy: 0, vz: 0 });
  }

  // ---------------- Player, Driving & Sensory State ----------------
  const state = {
    inCar: false,
    heading: Math.PI, // facing -Z down Ocean Drive!
    speed: 0,
    vy: 0,
    jumpY: 0,
    score: 0,
    wanted: 0,
    weather: 'sunset', // 'sunset' | 'night' | 'sunny'
    giantTimer: 0,
    fireTimer: 0,
    hwJoy: 0,
    hwTiltX: 0,
    hwTiltY: 0
  };

  const keys = {};
  window.addEventListener('keydown', e => {
    if (!active) return;
    keys[e.code] = true;
    if (e.code === 'KeyE' || e.code === 'Enter') toggleVehicleOrJump();
    if (e.code === 'KeyF') triggerFirebreath();
    if (e.code === 'Space' && !state.inCar && state.jumpY <= 0.01) state.vy = 9.5;
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });

  function setWeather(mode) {
    if (state.weather === mode) return;
    state.weather = mode;
    if (mode === 'night') {
      scene.background.setHex(0x070b1e);
      scene.fog.color.setHex(0x0d122b);
      hemiLight.intensity = 0.35;
      sunLight.intensity = 0.32;
      sunDiscMat.color.setHex(0xc026d3);
      sunglassesGroup.visible = false;
      if (callbacks.onEvent) callbacks.onEvent('night');
    } else if (mode === 'sunny') {
      scene.background.setHex(0x38bdf8);
      scene.fog.color.setHex(0x7dd3fc);
      hemiLight.intensity = 1.05;
      sunLight.intensity = 1.45;
      sunDiscMat.color.setHex(0xfef08a);
      sunglassesGroup.visible = true;
      if (callbacks.onEvent) callbacks.onEvent('sunny');
    } else {
      scene.background.setHex(0x281744);
      scene.fog.color.setHex(0x3a1c54);
      hemiLight.intensity = 0.78;
      sunLight.intensity = 1.25;
      sunDiscMat.color.setHex(0xff5e7e);
      sunglassesGroup.visible = false;
    }
    updateHUD();
  }

  function toggleVehicleOrJump() {
    if (!active) return;
    if (state.inCar) {
      state.inCar = false;
      dragon.position.set(car.position.x - 2.6, 0, car.position.z);
      dragon.scale.setScalar(1.0);
      carMarker.visible = true;
      updateHUD();
      return;
    }
    const dist = dragon.position.distanceTo(car.position);
    if (dist < 6.2) {
      state.inCar = true;
      state.heading = car.rotation.y;
      carMarker.visible = false;
      if (callbacks.onEvent) callbacks.onEvent('car');
      updateHUD();
    } else if (state.jumpY <= 0.01) {
      state.vy = 9.5;
    }
  }

  function triggerFirebreath() {
    if (!active) return;
    state.fireTimer = 1.35;
    const actor = state.inCar ? car : dragon;
    const fwdX = Math.sin(state.heading);
    const fwdZ = Math.cos(state.heading);

    // Spawn burst of fire particles
    fireParticles.forEach((fp, idx) => {
      fp.life = 0.55 + Math.random() * 0.45;
      fp.mesh.visible = true;
      fp.mesh.position.set(
        actor.position.x + fwdX * 1.4 + (Math.random() - 0.5) * 0.6,
        1.55 + (Math.random() - 0.5) * 0.4,
        actor.position.z + fwdZ * 1.4 + (Math.random() - 0.5) * 0.6
      );
      const spd = 16 + Math.random() * 14;
      fp.vx = fwdX * spd + (Math.random() - 0.5) * 6;
      fp.vy = (Math.random() - 0.2) * 5;
      fp.vz = fwdZ * spd + (Math.random() - 0.5) * 6;
    });

    // Blast nearby props flying & raise GTA Wanted Stars!
    let hitAny = false;
    props.forEach(p => {
      const dx = p.mesh.position.x - actor.position.x;
      const dz = p.mesh.position.z - actor.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 15.0) {
        p.flying = true;
        p.vx = (dx / (d + 0.1)) * 18 + (Math.random() - 0.5) * 8;
        p.vy = 11 + Math.random() * 8;
        p.vz = (dz / (d + 0.1)) * 18 + (Math.random() - 0.5) * 8;
        state.score += 50;
        hitAny = true;
      }
    });

    if (hitAny || state.wanted < 5) {
      state.wanted = Math.min(5, state.wanted + 1);
      if (callbacks.onEvent) callbacks.onEvent(state.wanted >= 3 ? 'police' : 'fire');
    }
    updateHUD();
  }

  function airdropCookie(potPct = 80) {
    if (!active) return;
    const actor = state.inCar ? car : dragon;
    const fwdX = Math.sin(state.heading);
    const fwdZ = Math.cos(state.heading);
    const sc = 1.15 + (potPct / 100) * 1.1;
    spawnCookie(actor.position.x + fwdX * 4.5, actor.position.z + fwdZ * 4.5, sc, true);
    updateHUD();
  }

  function updateHUD() {
    if (callbacks.onHUD) {
      callbacks.onHUD({
        wanted: state.wanted,
        score: state.score,
        inCar: state.inCar,
        weather: state.weather,
        nearCar: !state.inCar && dragon.position.distanceTo(car.position) < 6.2
      });
    }
  }

  // ---------------- Circular GTA Radar Minimap ----------------
  const rCtx = radarCanvas ? radarCanvas.getContext('2d') : null;
  function drawRadar(t) {
    if (!rCtx) return;
    const W = radarCanvas.width;
    const H = radarCanvas.height;
    const cx = W / 2, cy = H / 2, R = W / 2 - 4;
    rCtx.clearRect(0, 0, W, H);

    rCtx.save();
    rCtx.beginPath();
    rCtx.arc(cx, cy, R, 0, Math.PI * 2);
    rCtx.clip();

    // Background & Ocean/Road bands relative to player
    const actor = state.inCar ? car : dragon;
    const px = actor.position.x;
    const pz = actor.position.z;
    const scale = 1.9; // 1m -> 1.9px

    rCtx.fillStyle = '#141b2d';
    rCtx.fillRect(0, 0, W, H);

    // Road strip (-10..+10)
    rCtx.fillStyle = '#334155';
    rCtx.fillRect(cx + (-10 - px) * scale, 0, 20 * scale, H);
    // Beach & Ocean (+18..)
    rCtx.fillStyle = '#fde68a';
    rCtx.fillRect(cx + (14 - px) * scale, 0, 18 * scale, H);
    rCtx.fillStyle = '#0284c7';
    rCtx.fillRect(cx + (32 - px) * scale, 0, 120, H);

    // Cookie blips
    rCtx.fillStyle = '#facc15';
    cookies.forEach(c => {
      const bx = cx + (c.group.position.x - px) * scale;
      const by = cy + (c.group.position.z - pz) * scale;
      rCtx.beginPath();
      rCtx.arc(bx, by, 3.2, 0, Math.PI * 2);
      rCtx.fill();
    });

    // Pink Convertible Roadster blip
    if (!state.inCar) {
      const carX = cx + (car.position.x - px) * scale;
      const carY = cy + (car.position.z - pz) * scale;
      rCtx.fillStyle = '#f43f5e';
      rCtx.fillRect(carX - 4, carY - 4, 8, 8);
    }

    // Player Heading Triangle at Center
    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.rotate(-state.heading + Math.PI);
    rCtx.fillStyle = '#fde047';
    rCtx.strokeStyle = '#000';
    rCtx.lineWidth = 1.5;
    rCtx.beginPath();
    rCtx.moveTo(0, -7);
    rCtx.lineTo(-5.5, 6);
    rCtx.lineTo(5.5, 6);
    rCtx.closePath();
    rCtx.fill();
    rCtx.stroke();
    rCtx.restore();

    rCtx.restore();

    // Radar Ring Border (flashes red/blue when Wanted >= 1!)
    rCtx.strokeStyle = state.wanted > 0
      ? (Math.floor(t * 6) % 2 === 0 ? '#ef4444' : '#3b82f6')
      : '#facc15';
    rCtx.lineWidth = 3;
    rCtx.beginPath();
    rCtx.arc(cx, cy, R, 0, Math.PI * 2);
    rCtx.stroke();
  }

  // ---------------- Main 60FPS Simulation Loop ----------------
  let lastT = performance.now();

  function resize() {
    if (!containerEl.clientWidth || !containerEl.clientHeight) return;
    const w = containerEl.clientWidth;
    const h = containerEl.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  function tick(now) {
    if (!active) return;
    rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.04, (now - lastT) / 1000);
    lastT = now;
    const t = now / 1000;

    // Combine Wio 5-way joystick + Keyboard WASD/Arrows
    let moveFwd = 0;
    let turnInput = 0;
    if (keys['KeyW'] || keys['ArrowUp']    || state.hwJoy === 1) moveFwd = 1;
    if (keys['KeyS'] || keys['ArrowDown']  || state.hwJoy === 2) moveFwd = -1;
    if (keys['KeyA'] || keys['ArrowLeft']  || state.hwJoy === 3) turnInput = 1;
    if (keys['KeyD'] || keys['ArrowRight'] || state.hwJoy === 4) turnInput = -1;

    // Optional gentle tilt steering when driving car!
    if (state.inCar && turnInput === 0 && Math.abs(state.hwTiltX) > 0.25) {
      turnInput = -Math.sign(state.hwTiltX) * 0.75;
    }

    const turboMult = state.weather === 'sunny' ? 1.45 : 1.0;
    const maxSpd = (state.inCar ? 24.0 : 10.5) * turboMult;

    if (moveFwd !== 0) {
      state.speed += (moveFwd * maxSpd - state.speed) * 7.5 * dt;
    } else {
      state.speed *= Math.exp(-7.0 * dt);
      if (Math.abs(state.speed) < 0.08) state.speed = 0;
    }

    if (turnInput !== 0) {
      const turnRate = state.inCar ? 2.4 : 3.2;
      state.heading += turnInput * turnRate * dt * (state.inCar && state.speed < 0 ? -1 : 1);
    }

    const actor = state.inCar ? car : dragon;
    actor.position.x += Math.sin(state.heading) * state.speed * dt;
    actor.position.z += Math.cos(state.heading) * state.speed * dt;
    // Clamp within Ocean Drive world bounds
    actor.position.x = Math.max(-13.5, Math.min(24.0, actor.position.x));
    actor.position.z = Math.max(-95.0, Math.min(78.0, actor.position.z));
    actor.rotation.y = state.heading;

    if (state.inCar) {
      // Seat Nailong right inside the pink convertible!
      dragon.position.set(car.position.x, 0.35, car.position.z + 0.15);
      dragon.rotation.y = car.rotation.y;
      dragon.scale.setScalar(0.78);
      carWheels.forEach(w => { w.rotation.x += state.speed * dt * 1.8; });
    } else {
      // Jump & Giant Cookie Power-up Scale
      if (state.jumpY > 0 || state.vy !== 0) {
        state.vy -= 24.0 * dt;
        state.jumpY += state.vy * dt;
        if (state.jumpY <= 0) { state.jumpY = 0; state.vy = 0; }
      }
      dragon.position.y = state.jumpY;

      if (state.giantTimer > 0) state.giantTimer = Math.max(0, state.giantTimer - dt);
      const targetScale = state.giantTimer > 0 ? 1.55 : 1.0;
      dragon.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 8 * dt);

      // Animate 1:1 3D Stubby Legs, A-Pose Arms & Chubby Waddle Bounce!
      const spdNorm = Math.min(1, Math.abs(state.speed) / 8.0);
      if (spdNorm > 0.05) {
        const wc = t * 13.0;
        legL.rotation.x = Math.sin(wc) * 0.62 * spdNorm;
        legR.rotation.x = -Math.sin(wc) * 0.62 * spdNorm;
        armL.rotation.x = -Math.sin(wc) * 0.45 * spdNorm;
        armR.rotation.x = Math.sin(wc) * 0.45 * spdNorm;
        dragonBodyPivot.rotation.z = Math.sin(wc) * 0.055 * spdNorm;
        dragonBodyPivot.position.y = Math.abs(Math.sin(wc)) * 0.13 * spdNorm;
      } else {
        legL.rotation.x *= 0.85;
        legR.rotation.x *= 0.85;
        armL.rotation.x = Math.sin(t * 2.5) * 0.05;
        armR.rotation.x = -Math.sin(t * 2.5) * 0.05;
        dragonBodyPivot.rotation.z *= 0.85;
        dragonBodyPivot.position.y = Math.sin(t * 3.0) * 0.03;
      }
    }

    // Car floating marker spin
    if (carMarker.visible) {
      carMarker.rotation.y = t * 2.8;
      carMarker.position.y = 2.7 + Math.sin(t * 4.5) * 0.25;
    }

    // Sway palm trees
    palmTrees.forEach(pt => {
      pt.crown.rotation.z = Math.sin(t * 1.6 + pt.phase) * 0.06;
    });

    // Physics collision with street props!
    const hitRad = state.inCar ? 2.3 : (state.giantTimer > 0 ? 1.8 : 1.15);
    props.forEach(p => {
      if (!p.flying) {
        const dx = p.mesh.position.x - actor.position.x;
        const dz = p.mesh.position.z - actor.position.z;
        const d = Math.hypot(dx, dz);
        if (d < hitRad && Math.abs(state.speed) > 2.5) {
          p.flying = true;
          p.vx = (dx / (d + 0.05)) * Math.abs(state.speed) * 1.3 + (Math.random() - 0.5) * 5;
          p.vy = 7 + Math.random() * 6;
          p.vz = (dz / (d + 0.05)) * Math.abs(state.speed) * 1.3;
          state.score += 25;
          if (state.inCar && Math.random() < 0.35 && state.wanted < 5) {
            state.wanted++;
          }
          updateHUD();
        }
      } else {
        p.vy -= 22.0 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += 5 * dt;
        p.mesh.rotation.z += 4 * dt;
        if (p.mesh.position.y < -4 || p.mesh.position.y <= 0.45 && p.vy < 0) {
          // Respawn prop cleanly back after flying off
          p.flying = false;
          p.mesh.position.set(p.homeX, 0.46, p.homeZ);
          p.mesh.rotation.set(0, 0, 0);
        }
      }
    });

    // Update Cookies (airdrop fall + pickup!)
    for (let i = cookies.length - 1; i >= 0; i--) {
      const c = cookies[i];
      c.group.rotation.y += 2.4 * dt;
      if (c.group.position.y > 1.15) {
        c.vy -= 16 * dt;
        c.group.position.y = Math.max(1.15, c.group.position.y + c.vy * dt);
      }
      const d = Math.hypot(c.group.position.x - actor.position.x, c.group.position.z - actor.position.z);
      if (d < (state.inCar ? 2.8 : 2.1) && c.group.position.y < 2.8) {
        scene.remove(c.group);
        cookies.splice(i, 1);
        state.score += c.airdropped ? 500 : 100;
        if (c.airdropped || state.wanted > 0) {
          state.wanted = 0; // Eating cookie bribes/clears GTA Wanted Stars!
          state.giantTimer = 6.5;
          if (callbacks.onEvent) callbacks.onEvent('cookie_clear');
        }
        updateHUD();
      }
    }

    // Update Firebreath Particles
    fireParticles.forEach(fp => {
      if (fp.life > 0) {
        fp.life -= dt;
        if (fp.life <= 0) {
          fp.mesh.visible = false;
        } else {
          fp.mesh.position.x += fp.vx * dt;
          fp.mesh.position.y += fp.vy * dt;
          fp.mesh.position.z += fp.vz * dt;
          fp.mesh.scale.setScalar(1 + (1 - fp.life) * 2.2);
          fp.mesh.material.opacity = Math.min(1, fp.life * 1.8);
        }
      }
    });

    // Smooth GTA Over-The-Shoulder Third-Person Chase Camera
    const camDist = state.inCar ? 10.5 : 7.4;
    const camHeight = state.inCar ? 4.4 : 3.5;
    const targetCamX = actor.position.x - Math.sin(state.heading) * camDist;
    const targetCamZ = actor.position.z - Math.cos(state.heading) * camDist;
    camera.position.x += (targetCamX - camera.position.x) * 7.5 * dt;
    camera.position.z += (targetCamZ - camera.position.z) * 7.5 * dt;
    camera.position.y += (actor.position.y + camHeight - camera.position.y) * 7.5 * dt;
    camera.lookAt(
      actor.position.x + Math.sin(state.heading) * 3.0,
      actor.position.y + 1.5,
      actor.position.z + Math.cos(state.heading) * 3.0
    );

    // Follow shadow camera around player
    sunLight.target.position.copy(actor.position);
    sunLight.target.updateMatrixWorld();

    renderer.render(scene, camera);
    drawRadar(t);
    updateHUD();
  }

  return {
    start() {
      if (active) return;
      active = true;
      resize();
      lastT = performance.now();
      updateHUD();
      rafId = requestAnimationFrame(tick);
    },
    stop() {
      active = false;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      state.hwJoy = 0;
    },
    isActive: () => active,
    setHardwareInput(joy, tiltX = 0, tiltY = 0) {
      state.hwJoy = joy;
      state.hwTiltX = tiltX;
      state.hwTiltY = tiltY;
    },
    handleHardwareKey(key) {
      if (!active) return;
      if (key === 1) toggleVehicleOrJump();       // Wio C key -> Enter/Exit Sports Car!
      else if (key === 2) triggerFirebreath();    // Wio B key -> Dragon Firebreath!
      else if (key === 3) {                       // Wio A key -> Cycle Day/Night!
        setWeather(state.weather === 'night' ? 'sunset' : 'night');
      }
    },
    toggleVehicleOrJump,
    triggerFirebreath,
    airdropCookie,
    setWeather
  };
};
