// ============================================================================
// EMO-BOX True 1:1 3D Clay Sprite + Live2D Slice Mesh + 3D Eyeball Gaze Engine
// Uses neural/CV-extracted 400x420 3D clay assets + real-time 3D iris rigging
// ============================================================================

window.createPetStage = function createPetStage(canvas) {
  const ctx = canvas.getContext('2d');

  const MOODS = {
    grumpy:    { label: '😠 奶凶待机 (1:1 3D)', faceCode: 0, oledTag: 'MOOD: GRUMPY',    bounceSpeed: 2.3, bounceAmp: 3.5, swayAmp: 3.2 },
    happy:     { label: '😆 HAPPY! 开心雀跃',   faceCode: 1, oledTag: 'HAPPY! 99% ^_^',  bounceSpeed: 6.8, bounceAmp: 10.5, swayAmp: 6.0 },
    angry:     { label: '💢 ANGRY!! 红温喷火',  faceCode: 2, oledTag: 'ANGRY!! >:(',     bounceSpeed: 11.0, bounceAmp: 4.0, swayAmp: 2.0 },
    surprised: { label: '😳 SURPRISED! 瞳孔地震',faceCode: 3, oledTag: 'SHOCKED!! O_O',   bounceSpeed: 6.5, bounceAmp: 3.5, swayAmp: 2.5 },
    playful:   { label: '😜 PLAYFUL! 吐舌比耶', faceCode: 4, oledTag: 'PLAYFUL! ;P',     bounceSpeed: 4.2, bounceAmp: 5.5, swayAmp: 6.5 },
    cool:      { label: '😎 COOL! 墨镜晒太阳',  faceCode: 5, oledTag: 'SUNBATH COOL!',   bounceSpeed: 3.0, bounceAmp: 3.5, swayAmp: 4.0 },
    sleepy:    { label: '😪 SLEEPY... 鼻涕泡',  faceCode: 6, oledTag: 'SLEEPY... Zzz',   bounceSpeed: 1.4, bounceAmp: 2.8, swayAmp: 2.2 },
    eating:    { label: '🍪 EATING! 抱饼干啃',  faceCode: 7, oledTag: 'YUMMY! COOKIE~',  bounceSpeed: 7.2, bounceAmp: 5.5, swayAmp: 4.5 },
    sad:       { label: '🥺 SAD... 委屈飙泪',   faceCode: 8, oledTag: 'SAD... T_T',      bounceSpeed: 1.8, bounceAmp: 2.0, swayAmp: 2.0 }
  };

  // Preload all 9 1:1 3D PNG poses + eyeless grumpy base + 3D glossy iris
  const images = {};
  const assetList = [
    'grumpy', 'happy', 'angry', 'surprised', 'playful',
    'cool', 'sleepy', 'eating', 'sad', 'grumpy_base'
  ];
  assetList.forEach(name => {
    const img = new Image();
    img.src = `assets/pose_${name}.png?v=2`;
    images[name] = img;
  });
  const irisImg = new Image();
  irisImg.src = 'assets/iris_3d.png?v=2';

  // Exact detected 3D eye socket centers in 400x420 pose_grumpy_base.png
  const EYE_RIG = {
    left:  { x: 151.0, y: 148.7, rx: 22.5, ry: 23.0 },
    right: { x: 239.6, y: 150.1, rx: 22.5, ry: 23.0 }
  };

  // Offscreen 400x420 rigging canvas for real-time 3D eyeball rolling & blinking!
  const rigCanvas = document.createElement('canvas');
  rigCanvas.width = 400;
  rigCanvas.height = 420;
  const rigCtx = rigCanvas.getContext('2d');

  // Extract upper-brow mask canvas once pose_grumpy loads so moving 3D irises tuck UNDER sculpted 3D brows!
  const browOverlayCanvas = document.createElement('canvas');
  browOverlayCanvas.width = 400;
  browOverlayCanvas.height = 420;
  let browReady = false;

  function buildBrowOverlay() {
    if (browReady) return;
    const gFull = images.grumpy;
    if (!gFull || !gFull.complete || !gFull.naturalWidth) return;
    const bctx = browOverlayCanvas.getContext('2d');
    bctx.drawImage(gFull, 0, 0, 400, 420);
    const imgData = bctx.getImageData(0, 0, 400, 420);
    const d = imgData.data;
    // Keep ONLY warm yellow brow/skin pixels around eye sockets, make sclera & dark iris transparent!
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
      if (a < 20) continue;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const isWarmYellowSkin = (r > 195 && g > 150 && chroma > 52);
      if (!isWarmYellowSkin) {
        d[i + 3] = 0;
      }
    }
    bctx.putImageData(imgData, 0, 0);
    browReady = true;
  }

  let currentKey = 'grumpy';
  let prevKey = 'grumpy';
  let crossfade = 1.0;

  let jellyX = 1.0, jellyY = 1.0, jvx = 0, jvy = 0;
  let jumpY = 0, jumpVY = 0;
  let screenShake = 0;
  let darkOverlay = 0;
  let sunOverlay = 0;
  let voiceLevel = 0;

  let pointer = { x: 0, y: 0, active: false };
  let hwGaze = { x: 0, y: 0, active: false };
  let lookX = 0, lookY = 0;

  let blinkTimer = 2.6, isBlinking = false, blinkProg = 0;
  let particles = [];
  let onPokeCallback = null;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  setTimeout(resize, 0);

  canvas.addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect();
    pointer.x = (e.clientX - r.left - r.width * 0.5) / (r.width * 0.32);
    pointer.y = (e.clientY - r.top - r.height * 0.45) / (r.height * 0.32);
    pointer.active = true;
  });
  canvas.addEventListener('pointerleave', () => { pointer.active = false; });
  canvas.addEventListener('pointerdown', e => {
    const r = canvas.getBoundingClientRect();
    jvx += 6.0;
    jvy -= 5.2;
    jumpVY = -135;
    spawnBurst('✦', e.clientX - r.left, e.clientY - r.top - 12, 3);
    if (onPokeCallback) onPokeCallback();
  });

  function spawnBurst(symbol, x, y, count = 3) {
    const r = canvas.getBoundingClientRect();
    const bx = x !== undefined ? x : r.width * 0.5;
    const by = y !== undefined ? y : r.height * 0.34;
    for (let i = 0; i < count; i++) {
      particles.push({
        symbol,
        x: bx + (Math.random() - 0.5) * 80,
        y: by + (Math.random() - 0.5) * 40,
        vx: (Math.random() - 0.5) * 60,
        vy: -35 - Math.random() * 50,
        life: 1.0,
        size: 18 + Math.random() * 10
      });
    }
  }

  function setMood(key, opts = {}) {
    if (!MOODS[key]) key = 'grumpy';
    if (key !== currentKey) {
      prevKey = currentKey;
      currentKey = key;
      crossfade = 0.0;
    }
    if (key === 'happy' || key === 'playful') {
      jumpVY = -155;
      jvy += 3.6; jvx -= 2.6;
      spawnBurst('⭐', undefined, undefined, 4);
    } else if (key === 'angry') {
      screenShake = 0.48;
      jvx += 4.8; jvy -= 4.2;
      spawnBurst('💢', undefined, undefined, 3);
    } else if (key === 'surprised') {
      screenShake = 0.58;
      jumpVY = -115;
      spawnBurst('❗', undefined, undefined, 3);
    } else if (key === 'eating') {
      jvy += 3.2;
      spawnBurst('🍪', undefined, undefined, 4);
    } else if (key === 'cool') {
      sunOverlay = 1.0;
      spawnBurst('✨', undefined, undefined, 4);
    } else if (key === 'sad') {
      spawnBurst('💧', undefined, undefined, 3);
    }
    if (opts.dark) darkOverlay = 1.0;
    return MOODS[key];
  }

  function setHardwareGaze(gx, gy, active = true) {
    hwGaze.x = Math.max(-1, Math.min(1, gx));
    hwGaze.y = Math.max(-1, Math.min(1, gy));
    hwGaze.active = active;
  }

  function triggerShake(intensity = 0.5) {
    screenShake = Math.max(screenShake, intensity);
    jvx += 5.2; jvy -= 4.6;
  }

  // Build rigged standby frame with real-time 3D eyeball tracking & natural blinking
  function composeGrumpyRiggedSource() {
    const base = images.grumpy_base;
    if (!base || !base.complete || !base.naturalWidth || !irisImg.complete || !irisImg.naturalWidth) {
      return images.grumpy;
    }
    buildBrowOverlay();

    rigCtx.clearRect(0, 0, 400, 420);
    rigCtx.drawImage(base, 0, 0, 400, 420);

    const blinkClose = isBlinking ? Math.sin(blinkProg * Math.PI) : 0;
    const shiftX = lookX * 7.2;
    const shiftY = lookY * 5.8;

    [EYE_RIG.left, EYE_RIG.right].forEach(eye => {
      rigCtx.save();
      rigCtx.beginPath();
      rigCtx.ellipse(eye.x, eye.y + 2, eye.rx, eye.ry, 0, 0, Math.PI * 2);
      rigCtx.clip();

      const iw = irisImg.naturalWidth;
      const ih = irisImg.naturalHeight;
      rigCtx.drawImage(irisImg, eye.x - iw * 0.5 + shiftX, eye.y - ih * 0.5 + shiftY);

      if (blinkClose > 0.05) {
        const lidY = eye.y - eye.ry + blinkClose * (eye.ry * 2.15);
        const lg = rigCtx.createLinearGradient(eye.x, eye.y - eye.ry, eye.x, lidY);
        lg.addColorStop(0, '#F9DF57');
        lg.addColorStop(1, '#E4B729');
        rigCtx.fillStyle = lg;
        rigCtx.fillRect(eye.x - eye.rx - 4, eye.y - eye.ry - 4, eye.rx * 2 + 8, lidY - (eye.y - eye.ry) + 4);

        rigCtx.strokeStyle = '#5A3614';
        rigCtx.lineWidth = 3.2;
        rigCtx.beginPath();
        rigCtx.moveTo(eye.x - eye.rx, lidY);
        rigCtx.quadraticCurveTo(eye.x, lidY + 3, eye.x + eye.rx, lidY);
        rigCtx.stroke();
      }
      rigCtx.restore();
    });

    if (browReady) {
      rigCtx.drawImage(browOverlayCanvas, 0, 0);
    }
    return rigCanvas;
  }

  // Live2D-style 32-Slice Soft-Body Mesh Warp Renderer
  // Anchors feet firmly on studio floor while upper torso & head breathe, sway, tilt & jelly-ripple!
  function drawMeshWarpedSprite(imgSource, destCx, destFootY, drawW, drawH, t, moodCfg, alpha = 1.0) {
    if (!imgSource) return;
    const isCanvas = imgSource instanceof HTMLCanvasElement;
    if (!isCanvas && (!imgSource.complete || !imgSource.naturalWidth)) return;

    const srcW = isCanvas ? imgSource.width : imgSource.naturalWidth;
    const srcH = isCanvas ? imgSource.height : imgSource.naturalHeight;

    const SLICES = 32;
    const sliceSrcH = srcH / SLICES;
    const breath = Math.sin(t * moodCfg.bounceSpeed);
    const sway = Math.sin(t * (moodCfg.bounceSpeed * 0.55));

    ctx.save();
    ctx.globalAlpha = alpha;

    for (let i = 0; i < SLICES; i++) {
      const v0 = i / SLICES;           // 0.0 at crown -> 1.0 at feet
      const weight = Math.pow(1 - v0, 1.35); // Feet stay grounded (weight=0), head moves most (weight=1)!

      // Soft-body horizontal sway + gaze lean + angry tremor
      const gazeLean = lookX * 8.5 * weight;
      const waveSway = sway * moodCfg.swayAmp * weight;
      const rageBuzz = (currentKey === 'angry' || currentKey === 'surprised') ? Math.sin(t * 52 + i * 0.4) * 2.2 * weight : 0;

      // Belly breathing expansion + real-time voice amplitude milky jiggle!
      const bellyCurve = Math.sin(v0 * Math.PI);
      const talkJiggle = voiceLevel * 0.055 * bellyCurve;
      const localScaleX = jellyX * (1 - breath * 0.018 + bellyCurve * breath * 0.022 + talkJiggle);
      const localScaleY = jellyY * (1 + breath * 0.024 - voiceLevel * 0.028 * weight);

      const curH = drawH * localScaleY;
      const sliceDstH = curH / SLICES;

      const dx = destCx - (drawW * localScaleX) * 0.5 + gazeLean + waveSway + rageBuzz;
      const dy = destFootY - curH + i * sliceDstH;
      const dw = drawW * localScaleX;

      ctx.drawImage(
        imgSource,
        0, i * sliceSrcH, srcW, sliceSrcH + 0.8,
        dx, dy, dw, sliceDstH + 0.9
      );
    }

    ctx.restore();
  }

  let lastNow = performance.now();

  function tick(now) {
    const dt = Math.min(0.04, (now - lastNow) / 1000);
    lastNow = now;
    const t = now / 1000;

    if (crossfade < 1.0) {
      crossfade = Math.min(1.0, crossfade + dt * 6.5);
    }

    jvx = (jvx + (1 - jellyX) * 215 * dt) * Math.exp(-11 * dt);
    jvy = (jvy + (1 - jellyY) * 215 * dt) * Math.exp(-11 * dt);
    jellyX += jvx * dt;
    jellyY += jvy * dt;

    if (jumpY < 0 || jumpVY !== 0) {
      jumpVY += 650 * dt;
      jumpY += jumpVY * dt;
      if (jumpY >= 0) {
        jumpY = 0;
        if (Math.abs(jumpVY) > 45) { jvx += 2.5; jvy -= 2.3; }
        jumpVY = 0;
      }
    }

    if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 1.5);
    if (darkOverlay > 0) darkOverlay = Math.max(0, darkOverlay - dt * 0.7);
    if (sunOverlay > 0)  sunOverlay  = Math.max(0, sunOverlay - dt * 0.65);

    const tgx = hwGaze.active ? hwGaze.x : (pointer.active ? Math.max(-1, Math.min(1, pointer.x)) : Math.sin(t * 0.85) * 0.22);
    const tgy = hwGaze.active ? hwGaze.y : (pointer.active ? Math.max(-1, Math.min(1, pointer.y)) : Math.cos(t * 0.65) * 0.14);
    lookX += (tgx - lookX) * 10 * dt;
    lookY += (tgy - lookY) * 10 * dt;

    blinkTimer -= dt;
    if (blinkTimer <= 0 && !isBlinking) {
      isBlinking = true;
      blinkProg = 0;
      blinkTimer = 2.4 + Math.random() * 3.0;
    }
    if (isBlinking) {
      blinkProg += dt * 10;
      if (blinkProg >= 1) { isBlinking = false; blinkProg = 0; }
    }

    // Continuous ambient particles for expressive states
    const r = canvas.getBoundingClientRect();
    if (currentKey === 'sleepy' && Math.random() < dt * 1.6) {
      spawnBurst('💤', r.width * 0.56, r.height * 0.26, 1);
    } else if (currentKey === 'angry' && Math.random() < dt * 2.4) {
      spawnBurst('🔥', r.width * 0.55, r.height * 0.20, 1);
    } else if (currentKey === 'sad' && Math.random() < dt * 2.0) {
      spawnBurst('💧', r.width * 0.5 + (Math.random() > 0.5 ? 36 : -36), r.height * 0.44, 1);
    } else if (currentKey === 'eating' && Math.random() < dt * 2.2) {
      spawnBurst('🍪', r.width * 0.5, r.height * 0.46, 1);
    }

    render(t, dt);
    requestAnimationFrame(tick);
  }

  function render(t, dt) {
    const rect = canvas.getBoundingClientRect();
    const W = rect.width;
    const H = rect.height;
    ctx.clearRect(0, 0, W, H);

    if (darkOverlay > 0.01) {
      ctx.fillStyle = `rgba(5, 9, 22, ${darkOverlay * 0.55})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (sunOverlay > 0.01) {
      const sg = ctx.createRadialGradient(W * 0.5, H * 0.22, 12, W * 0.5, H * 0.42, W * 0.65);
      sg.addColorStop(0, `rgba(255, 232, 98, ${sunOverlay * 0.45})`);
      sg.addColorStop(1, 'rgba(255, 232, 98, 0)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, W, H);
    }

    const m = MOODS[currentKey] || MOODS.grumpy;
    const shakeDX = screenShake > 0 ? Math.sin(t * 58) * screenShake * 12 : 0;
    const shakeDY = screenShake > 0 ? Math.cos(t * 51) * screenShake * 7 : 0;

    const charH = Math.min(H * 0.86, W * 0.88);
    const charW = charH * (400 / 420);
    const cx = W * 0.5 + shakeDX;
    const footY = H * 0.93 + jumpY * 0.65 - Math.abs(Math.sin(t * m.bounceSpeed)) * m.bounceAmp + shakeDY;

    // Studio soft floor contact shadow
    ctx.save();
    ctx.translate(cx, H * 0.91);
    ctx.scale(Math.max(0.55, 1 + jumpY / 260) * jellyX, 0.22);
    const sh = ctx.createRadialGradient(0, 0, 10, 0, 0, charW * 0.36);
    sh.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
    sh.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.arc(0, 0, charW * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const getSource = key => (key === 'grumpy' ? composeGrumpyRiggedSource() : images[key]);

    if (crossfade < 1.0 && prevKey !== currentKey) {
      drawMeshWarpedSprite(getSource(prevKey), cx, footY, charW, charH, t, MOODS[prevKey] || m, 1 - crossfade);
    }
    drawMeshWarpedSprite(getSource(currentKey), cx, footY, charW, charH, t, m, crossfade);

    // Floating particles
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt * 0.92;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = Math.min(1, p.life * 1.4);
      ctx.font = `${Math.round(p.size)}px sans-serif`;
      ctx.fillText(p.symbol, p.x, p.y);
    }
    ctx.restore();
  }

  requestAnimationFrame(tick);

  return {
    MOODS,
    setMood,
    getMood: () => currentKey,
    setHardwareGaze,
    setVoiceLevel: lv => { voiceLevel = Math.max(0, Math.min(1, lv)); },
    triggerShake,
    spawnBurst,
    onPoke: fn => { onPokeCallback = fn; }
  };
};
