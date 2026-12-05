(() => {
  const $ = (id) => document.getElementById(id);

  // DOM elements
  const bgCanvas = $("bgCanvas");
  const vizCanvas = $("vizCanvas");
  const oscCanvas = $("oscCanvas");
  const bgCtx = bgCanvas.getContext("2d");
  const vizCtx = vizCanvas.getContext("2d");
  const oscCtx = oscCanvas.getContext("2d");

  const audioStatusPill = $("audioStatusPill");
  const audioStatusText = $("audioStatusText");
  const ctrlStatusPill = $("ctrlStatusPill");
  const ctrlStatusText = $("ctrlStatusText");
  const deviceSelect = $("deviceSelect");
  const syncToggleBtn = $("syncToggleBtn");

  const ytUrlInput = $("ytUrlInput");
  const ytLoadBtn = $("ytLoadBtn");
  const ytPlayer = $("ytPlayer");

  const sampleRateLabel = $("sampleRateLabel");
  const bpmVal = $("bpmVal");
  const rmsDbVal = $("rmsDbVal");
  const peakDbVal = $("peakDbVal");
  const bassBar = $("bassBar");
  const midBar = $("midBar");
  const highBar = $("highBar");
  const bassPct = $("bassPct");
  const midPct = $("midPct");
  const highPct = $("highPct");
  const stereoLBar = $("stereoLBar");
  const stereoRBar = $("stereoRBar");

  const slotBadge = $("slotBadge");
  const leftGlowCircle = $("leftGlowCircle");
  const rightGlowCircle = $("rightGlowCircle");
  const leftRotor = $("leftRotor");
  const rightRotor = $("rightRotor");
  const controllerVisual = $("controllerVisual");

  const leftMotorPct = $("leftMotorPct");
  const rightMotorPct = $("rightMotorPct");
  const leftMotorBar = $("leftMotorBar");
  const rightMotorBar = $("rightMotorBar");
  const leftPwm = $("leftPwm");
  const rightPwm = $("rightPwm");

  const beatBadge = $("beatBadge");
  const vizModeBadge = $("vizModeBadge");
  const brandOrb = $("brandOrb");
  const vizStage = $("vizStage");

  const tabGame = $("tabGame");
  const tabViz = $("tabViz");
  const gameHud = $("gameHud");
  const gameHint = $("gameHint");
  const gameScoreEl = $("gameScore");
  const gameComboEl = $("gameCombo");
  const gameBestEl = $("gameBest");
  const resetGameBtn = $("resetGameBtn");

  const masterSlider = $("masterSlider");
  const leftGainSlider = $("leftGainSlider");
  const rightGainSlider = $("rightGainSlider");
  const sensSlider = $("sensSlider");
  const masterVal = $("masterVal");
  const leftGainVal = $("leftGainVal");
  const rightGainVal = $("rightGainVal");
  const sensVal = $("sensVal");

  // State
  let ws = null;
  let syncEnabled = true;
  let telemetry = {
    audio_active: false,
    controller_connected: false,
    left_motor: 0,
    right_motor: 0,
    bass: 0,
    mid: 0,
    high: 0,
    rms_db: -60,
    peak_db: -60,
    stereo_l: 0,
    stereo_r: 0,
    bpm: 0,
    beat_hit: false,
    beat_flash: 0,
    bands: new Array(48).fill(0),
    waveform: new Array(64).fill(0),
    config: { mode: "dual_split" },
  };

  // Stage mode ("game" | "viz")
  let stageMode = "game";
  const keys = {};
  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code) && document.activeElement !== ytUrlInput) {
      e.preventDefault();
    }
  });
  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  tabGame.addEventListener("click", () => {
    stageMode = "game";
    tabGame.classList.add("active");
    tabViz.classList.remove("active");
    gameHud.style.display = "flex";
    gameHint.style.display = "block";
  });

  tabViz.addEventListener("click", () => {
    stageMode = "viz";
    tabViz.classList.add("active");
    tabGame.classList.remove("active");
    gameHud.style.display = "none";
    gameHint.style.display = "none";
  });

  // Beat Flight Game State
  const game = {
    px: 140,
    py: 220,
    vx: 0,
    vy: 0,
    tilt: 0,
    trail: [],
    tunnel: [],
    obstacles: [],
    sparks: [],
    popups: [],
    score: 0,
    combo: 1,
    best: Number(localStorage.getItem("pulsesync_best") || 0),
    invulnUntil: 0,
    dashUntil: 0,
    dashCooldownUntil: 0,
    shake: 0,
    lastSpawnTs: 0,
    scrollX: 0,
    wavePhase: 0,
    smoothBass: 0,
    smoothHigh: 0,
    smoothBeat: 0,
    lastAudioTs: 0,
    paused: true,
  };
  gameBestEl.textContent = game.best;

  resetGameBtn.addEventListener("click", () => {
    game.score = 0;
    game.combo = 1;
    game.obstacles = [];
    game.tunnel = [];
    game.popups = [];
    gameScoreEl.textContent = "0";
    gameComboEl.textContent = "1x";
  });

  let leftAngle = 0;
  let rightAngle = 0;
  let shockwaves = [];
  let particles = Array.from({ length: 90 }, () => ({
    x: Math.random(),
    y: Math.random(),
    z: Math.random() * 1.5 + 0.2,
    hue: Math.random() > 0.5 ? 185 : 328,
  }));

  // Resize canvases crisply
  function resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    bgCanvas.width = window.innerWidth * dpr;
    bgCanvas.height = window.innerHeight * dpr;
    bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const vizRect = vizCanvas.parentElement.getBoundingClientRect();
    vizCanvas.width = vizRect.width * dpr;
    vizCanvas.height = vizRect.height * dpr;
    vizCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const oscRect = oscCanvas.parentElement.getBoundingClientRect();
    oscCanvas.width = oscRect.width * dpr;
    oscCanvas.height = oscRect.height * dpr;
    oscCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resizeCanvases);
  resizeCanvases();

  // WebSocket connection
  function connectWS() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}/ws`);

    ws.onopen = () => {
      ws.send(JSON.stringify({ action: "list_devices" }));
    };

    ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.type === "telemetry") {
        telemetry = msg.data;
        updateHUD(telemetry);
      } else if (msg.type === "devices") {
        populateDevices(msg.devices || []);
      }
    };

    ws.onclose = () => {
      setTimeout(connectWS, 1200);
    };
  }

  function sendConfig(partial) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ action: "set_config", config: partial }));
    }
  }

  function sendPulse(left, right, duration = 0.32) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ action: "test_pulse", left, right, duration }));
    }
  }

  function populateDevices(devices) {
    deviceSelect.innerHTML = "";
    devices.forEach((d) => {
      const opt = document.createElement("option");
      opt.value = d.index;
      opt.textContent = d.name.replace(/\s*\(Loopback\)/i, "");
      if (d.is_active) opt.selected = true;
      deviceSelect.appendChild(opt);
    });
  }

  deviceSelect.addEventListener("change", () => {
    const idx = parseInt(deviceSelect.value, 10);
    if (!Number.isNaN(idx)) {
      sendConfig({ device_index: idx });
    }
  });

  // Sync toggle
  syncToggleBtn.addEventListener("click", () => {
    syncEnabled = !syncEnabled;
    syncToggleBtn.classList.toggle("active", syncEnabled);
    syncToggleBtn.textContent = syncEnabled ? "SYNC: ON" : "SYNC: OFF";
    sendConfig({ enabled: syncEnabled });
  });

  // Test pulse buttons
  $("testLeftBtn").addEventListener("click", () => sendPulse(0.95, 0.0, 0.35));
  $("testRightBtn").addEventListener("click", () => sendPulse(0.0, 0.95, 0.35));
  $("testDualBtn").addEventListener("click", () => sendPulse(0.95, 0.95, 0.4));

  // Mode buttons
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const mode = btn.dataset.mode;
      vizModeBadge.textContent = `MODE: ${btn.textContent.toUpperCase()}`;
      sendConfig({ mode });
    });
  });

  // Sliders
  masterSlider.addEventListener("input", () => {
    const v = Number(masterSlider.value);
    masterVal.textContent = `${v}%`;
    sendConfig({ master_intensity: v / 100 });
  });
  leftGainSlider.addEventListener("input", () => {
    const v = Number(leftGainSlider.value) / 100;
    leftGainVal.textContent = `${v.toFixed(2)}x`;
    sendConfig({ left_gain: v });
  });
  rightGainSlider.addEventListener("input", () => {
    const v = Number(rightGainSlider.value) / 100;
    rightGainVal.textContent = `${v.toFixed(2)}x`;
    sendConfig({ right_gain: v });
  });
  sensSlider.addEventListener("input", () => {
    const v = Number(sensSlider.value) / 100;
    sensVal.textContent = `${v.toFixed(2)}x`;
    sendConfig({ sensitivity: v });
  });

  // YouTube URL parser
  function extractYouTubeId(input) {
    const trimmed = input.trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
    try {
      const url = new URL(trimmed);
      if (url.hostname.includes("youtu.be")) {
        return url.pathname.slice(1, 12);
      }
      const v = url.searchParams.get("v");
      if (v) return v.slice(0, 11);
      const parts = url.pathname.split("/");
      const embedIdx = parts.indexOf("embed");
      if (embedIdx >= 0 && parts[embedIdx + 1]) return parts[embedIdx + 1].slice(0, 11);
    } catch (_) {}
    return null;
  }

  function loadYouTubeVideo(vid) {
    if (!vid) return;
    ytPlayer.src = `https://www.youtube.com/embed/${vid}?enablejsapi=1&autoplay=1&rel=0`;
  }

  ytLoadBtn.addEventListener("click", () => {
    const vid = extractYouTubeId(ytUrlInput.value);
    if (vid) loadYouTubeVideo(vid);
  });

  ytUrlInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const vid = extractYouTubeId(ytUrlInput.value);
      if (vid) loadYouTubeVideo(vid);
    }
  });

  document.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const vid = chip.dataset.vid;
      ytUrlInput.value = `https://www.youtube.com/watch?v=${vid}`;
      loadYouTubeVideo(vid);
    });
  });

  // Update HUD DOM from telemetry
  function updateHUD(t) {
    // Audio status
    if (t.audio_active) {
      audioStatusPill.className = "pill ok";
      audioStatusText.textContent = "AUDIO LIVE";
    } else {
      audioStatusPill.className = "pill";
      audioStatusText.textContent = "AUDIO IDLE";
    }

    // Controller status
    if (t.controller_connected) {
      ctrlStatusPill.className = "pill ok";
      ctrlStatusText.textContent = `XBOX P${t.active_slot + 1} READY`;
      slotBadge.textContent = `SLOT P${t.active_slot + 1}`;
    } else {
      ctrlStatusPill.className = "pill warn";
      ctrlStatusText.textContent = "NO CONTROLLER";
      slotBadge.textContent = "DISCONNECTED";
    }

    sampleRateLabel.textContent = `${t.sample_rate || 48000} Hz`;
    bpmVal.textContent = t.bpm > 0 ? t.bpm.toFixed(0) : "--";
    rmsDbVal.textContent = `${t.rms_db.toFixed(1)} dB`;
    peakDbVal.textContent = `${t.peak_db.toFixed(1)} dB`;

    const bassP = Math.round(t.bass * 100);
    const midP = Math.round(t.mid * 100);
    const highP = Math.round(t.high * 100);
    bassBar.style.width = `${bassP}%`;
    midBar.style.width = `${midP}%`;
    highBar.style.width = `${highP}%`;
    bassPct.textContent = `${bassP}%`;
    midPct.textContent = `${midP}%`;
    highPct.textContent = `${highP}%`;

    stereoLBar.style.width = `${Math.round(t.stereo_l * 100)}%`;
    stereoRBar.style.width = `${Math.round(t.stereo_r * 100)}%`;

    // Motors
    const lm = t.left_motor || 0;
    const rm = t.right_motor || 0;
    const lmPct = Math.round(lm * 100);
    const rmPct = Math.round(rm * 100);

    leftMotorPct.textContent = `${lmPct}%`;
    rightMotorPct.textContent = `${rmPct}%`;
    leftMotorBar.style.width = `${lmPct}%`;
    rightMotorBar.style.width = `${rmPct}%`;
    leftPwm.textContent = `${Math.round(lm * 65535)} / 65535`;
    rightPwm.textContent = `${Math.round(rm * 65535)} / 65535`;

    // SVG motor glow + rotor spin + subtle visual rumble
    leftGlowCircle.setAttribute("opacity", (0.15 + lm * 0.85).toFixed(2));
    rightGlowCircle.setAttribute("opacity", (0.15 + rm * 0.85).toFixed(2));
    leftAngle = (leftAngle + lm * 28) % 360;
    rightAngle = (rightAngle + rm * 42) % 360;
    leftRotor.setAttribute("transform", `rotate(${leftAngle} 76 142)`);
    rightRotor.setAttribute("transform", `rotate(${rightAngle} 284 142)`);

    const shakeX = (Math.random() - 0.5) * (lm * 6 + rm * 3);
    const shakeY = (Math.random() - 0.5) * (lm * 6 + rm * 3);
    controllerVisual.style.transform = `translate(${shakeX.toFixed(1)}px, ${shakeY.toFixed(1)}px)`;

    // Beat flash
    beatBadge.classList.toggle("hit", t.beat_flash > 0.45);
    brandOrb.style.transform = `scale(${1 + t.bass * 0.35})`;

    if (t.beat_hit) {
      shockwaves.push({ r: 42, alpha: 0.95, hue: lm > rm ? 328 : 185 });
      if (stageMode === "game") {
        spawnBeatObstacle(t);
      }
    }
  }

  function spawnBeatObstacle(t) {
    const now = performance.now();
    if (now - game.lastSpawnTs < 340) return;
    game.lastSpawnTs = now;

    const rect = vizCanvas.parentElement.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height - 84;
    if (w < 100 || h < 140) return;

    // Find current corridor bounds on the right edge
    const lastSlice = game.tunnel[game.tunnel.length - 1];
    const minY = lastSlice ? lastSlice.topY + 34 : 95;
    const maxY = lastSlice ? lastSlice.botY - 34 : h - 75;
    const safeSpan = Math.max(40, maxY - minY);

    if (t.high > 0.72 && Math.random() < 0.35) {
      // High-frequency Beat Drone inside the corridor
      const y = minY + Math.random() * safeSpan;
      game.obstacles.push({
        type: "drone",
        x: w + 30,
        y,
        baseY: y,
        r: 12 + t.high * 6,
        speed: 4.8 + t.bass * 3.5,
        phase: Math.random() * Math.PI * 2,
        passed: false,
      });
    } else {
      // Collectible Sync Ring inside the beat corridor
      const y = minY + (0.2 + Math.random() * 0.6) * safeSpan;
      game.obstacles.push({
        type: "ring",
        x: w + 30,
        y,
        r: 18,
        speed: 4.5 + t.bass * 3.5,
        collected: false,
      });
    }
  }

  // Main 60 FPS Render Loop
  let phase = 0;
  function render() {
    phase += 0.02 + (telemetry.bass || 0) * 0.06;
    drawBackground();
    if (stageMode === "game") {
      updateAndDrawGame();
    } else {
      drawCenterVisualizer();
    }
    drawOscilloscope();
    requestAnimationFrame(render);
  }

  function drawBackground() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    bgCtx.fillStyle = "rgba(5, 7, 14, 0.35)";
    bgCtx.fillRect(0, 0, w, h);

    const speed = 0.0015 + (telemetry.bass || 0) * 0.012 + (telemetry.left_motor || 0) * 0.01;
    const cx = w * 0.5;
    const cy = h * 0.5;

    for (const p of particles) {
      p.z -= speed;
      if (p.z <= 0.05) {
        p.x = Math.random();
        p.y = Math.random();
        p.z = 1.6;
      }
      const sx = cx + (p.x - 0.5) * w * (1.2 / p.z);
      const sy = cy + (p.y - 0.5) * h * (1.2 / p.z);
      const size = Math.max(0.8, (1.7 - p.z) * (2.2 + (telemetry.high || 0) * 3));
      const alpha = Math.min(0.85, (1.7 - p.z) * 0.55);

      bgCtx.fillStyle = `hsla(${p.hue}, 100%, 65%, ${alpha})`;
      bgCtx.beginPath();
      bgCtx.arc(sx, sy, size, 0, Math.PI * 2);
      bgCtx.fill();
    }
  }

  function addScore(pts, label, x, y, color = "#00f0ff") {
    const gained = Math.round(pts * game.combo);
    game.score += gained;
    if (game.score > game.best) {
      game.best = game.score;
      localStorage.setItem("pulsesync_best", String(game.best));
      gameBestEl.textContent = game.best;
    }
    gameScoreEl.textContent = game.score;
    gameComboEl.textContent = `${game.combo}x`;
    game.popups.push({ x, y, text: `${label} +${gained}`, color, alpha: 1.0, vy: -1.4 });
  }

  function spawnSparks(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 5;
      game.sparks.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, alpha: 1, color });
    }
  }

  function updateAndDrawGame() {
    const rect = vizCanvas.parentElement.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    const playTop = 46;
    const playBottom = h - 84;
    const playH = Math.max(160, playBottom - playTop);
    const now = performance.now();

    vizCtx.clearRect(0, 0, w, h);

    const bass = telemetry.bass || 0;
    const mid = telemetry.mid || 0;
    const high = telemetry.high || 0;
    const beatFlash = telemetry.beat_flash || 0;
    const lm = telemetry.left_motor || 0;
    const rm = telemetry.right_motor || 0;
    const gp = telemetry.gamepad || {};

    // Track whether music is actively playing (0.7s grace window for brief quiet moments)
    if (telemetry.audio_active) {
      game.lastAudioTs = now;
    }
    const isMusicPlaying = telemetry.audio_active || (game.lastAudioTs > 0 && now - game.lastAudioTs < 700);
    game.paused = !isMusicPlaying;

    // Smooth audio envelopes so walls glide fluidly instead of spiking
    game.smoothBass += (bass - game.smoothBass) * 0.16;
    game.smoothHigh += ((high * 0.6 + mid * 0.4) - game.smoothHigh) * 0.16;
    game.smoothBeat += (beatFlash - game.smoothBeat) * 0.18;

    if (!game.paused) {
      // Read Xbox controller + keyboard flight input (snappy, zero-drift)
      let ix = gp.lx || 0;
      let iy = -(gp.ly || 0); // Y-up on stick -> Y-down on canvas
      if (gp.left) ix -= 1;
      if (gp.right) ix += 1;
      if (gp.up) iy -= 1;
      if (gp.down) iy += 1;

      if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
      if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;
      if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
      if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;

      ix = Math.max(-1, Math.min(1, ix));
      iy = Math.max(-1, Math.min(1, iy));

      const wantDash = Boolean(gp.a || (gp.rt || 0) > 0.5 || keys["Space"]);
      if (wantDash && now > game.dashCooldownUntil) {
        game.dashUntil = now + 260;
        game.dashCooldownUntil = now + 900;
        spawnSparks(game.px - 10, game.py, "#00f0ff", 16);
      }

      const isDashing = now < game.dashUntil;
      const maxSpd = isDashing ? 7.2 : 4.2;
      const targetVx = ix * maxSpd;
      const targetVy = iy * maxSpd;

      // Crisp velocity tracking: stops immediately when stick is released
      game.vx += (targetVx - game.vx) * 0.38;
      game.vy += (targetVy - game.vy) * 0.38;
      if (Math.abs(ix) < 0.01 && Math.abs(game.vx) < 0.1) game.vx = 0;
      if (Math.abs(iy) < 0.01 && Math.abs(game.vy) < 0.1) game.vy = 0;

      game.px = Math.max(44, Math.min(w * 0.62, game.px + game.vx));
      game.py = Math.max(playTop + 18, Math.min(playBottom - 18, game.py + game.vy));
      game.tilt = game.tilt * 0.72 + (game.vy * 0.065);

      game.trail.push({ x: game.px - 18, y: game.py, alpha: 0.9 });
      if (game.trail.length > 22) game.trail.shift();
    }

    const isDashing = !game.paused && now < game.dashUntil;

    // Update scrolling Top & Bottom Beat Walls (smooth liquid waves)
    const sliceSpacing = 24;
    const scrollSpd = game.paused ? 0 : (isDashing ? 6.4 : 4.0) + game.smoothBass * 3.2;
    if (!game.paused) {
      game.wavePhase += 0.09;
    }

    if (game.tunnel.length === 0) {
      for (let x = 0, idx = 0; x <= w + sliceSpacing * 2; x += sliceSpacing, idx++) {
        game.tunnel.push({
          x,
          phase: idx * 0.28,
          topY: playTop + 28,
          botY: playBottom - 28,
          energy: 0.1,
        });
      }
    }

    if (!game.paused) {
      for (const s of game.tunnel) {
        s.x -= scrollSpd;
      }
      while (game.tunnel.length > 0 && game.tunnel[0].x < -sliceSpacing * 2) {
        game.tunnel.shift();
      }

      while (game.tunnel.length === 0 || game.tunnel[game.tunnel.length - 1].x < w + sliceSpacing * 2) {
        const prev = game.tunnel[game.tunnel.length - 1] || { x: 0, phase: 0 };
        game.tunnel.push({
          x: prev.x + sliceSpacing,
          phase: prev.phase + 0.28,
          topY: playTop + 28,
          botY: playBottom - 28,
          energy: 0.1,
        });
      }
    }

    // Smoothly interpolate every slice's height with live beats (no jagged spikes!)
    for (let i = 0; i < game.tunnel.length; i++) {
      const s = game.tunnel[i];
      const waveA = Math.sin(s.phase + game.wavePhase * 0.35);
      const waveB = Math.cos(s.phase * 0.55 - game.wavePhase * 0.2);

      const liveTopH =
        20 +
        (game.smoothHigh * 0.55 + game.smoothBeat * 0.45) * (playH * 0.26) +
        waveA * (12 + game.smoothHigh * 14) +
        waveB * 8;
      const liveBotH =
        20 +
        (game.smoothBass * 0.65 + game.smoothBeat * 0.48) * (playH * 0.28) -
        waveA * (10 + game.smoothBass * 14) +
        waveB * 8;

      let targetTopY = playTop + Math.max(14, Math.min(playH * 0.36, liveTopH));
      let targetBotY = playBottom - Math.max(14, Math.min(playH * 0.36, liveBotH));

      const minGap = 128;
      if (targetBotY - targetTopY < minGap) {
        const midY = (targetTopY + targetBotY) * 0.5;
        targetTopY = midY - minGap * 0.5;
        targetBotY = midY + minGap * 0.5;
      }

      s.topY += (targetTopY - s.topY) * 0.18;
      s.botY += (targetBotY - s.botY) * 0.18;
      s.energy = Math.min(1, game.smoothBass * 0.55 + game.smoothBeat * 0.45);
    }

    // Screen shake on collision
    vizCtx.save();
    if (game.shake > 0.2) {
      vizCtx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
      game.shake *= 0.86;
    }

    // Shockwaves behind plane
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.r += 6 + bass * 5;
      sw.alpha *= 0.93;
      vizCtx.strokeStyle = `hsla(${sw.hue}, 100%, 62%, ${sw.alpha * 0.38})`;
      vizCtx.lineWidth = 2;
      vizCtx.beginPath();
      vizCtx.arc(w * 0.5, playTop + playH * 0.5, sw.r, 0, Math.PI * 2);
      vizCtx.stroke();
      if (sw.alpha < 0.03) shockwaves.splice(i, 1);
    }

    // Draw Top Beat Wall (Ceiling) with smooth quadratic curves
    if (game.tunnel.length > 2) {
      const topGrad = vizCtx.createLinearGradient(0, playTop, 0, playTop + playH * 0.4);
      topGrad.addColorStop(0, "rgba(0, 240, 255, 0.52)");
      topGrad.addColorStop(1, "rgba(139, 92, 246, 0.14)");

      vizCtx.fillStyle = topGrad;
      vizCtx.beginPath();
      vizCtx.moveTo(game.tunnel[0].x, playTop);
      vizCtx.lineTo(game.tunnel[0].x, game.tunnel[0].topY);
      for (let i = 1; i < game.tunnel.length - 1; i++) {
        const xc = (game.tunnel[i].x + game.tunnel[i + 1].x) * 0.5;
        const yc = (game.tunnel[i].topY + game.tunnel[i + 1].topY) * 0.5;
        vizCtx.quadraticCurveTo(game.tunnel[i].x, game.tunnel[i].topY, xc, yc);
      }
      const last = game.tunnel[game.tunnel.length - 1];
      vizCtx.lineTo(last.x, last.topY);
      vizCtx.lineTo(last.x, playTop);
      vizCtx.closePath();
      vizCtx.fill();

      vizCtx.strokeStyle = "#00f0ff";
      vizCtx.shadowColor = "#00f0ff";
      vizCtx.shadowBlur = 10 + game.smoothHigh * 14;
      vizCtx.lineWidth = 2.6;
      vizCtx.beginPath();
      vizCtx.moveTo(game.tunnel[0].x, game.tunnel[0].topY);
      for (let i = 1; i < game.tunnel.length - 1; i++) {
        const xc = (game.tunnel[i].x + game.tunnel[i + 1].x) * 0.5;
        const yc = (game.tunnel[i].topY + game.tunnel[i + 1].topY) * 0.5;
        vizCtx.quadraticCurveTo(game.tunnel[i].x, game.tunnel[i].topY, xc, yc);
      }
      vizCtx.lineTo(last.x, last.topY);
      vizCtx.stroke();
      vizCtx.shadowBlur = 0;

      // Draw Bottom Beat Wall (Floor) with smooth quadratic curves
      const botGrad = vizCtx.createLinearGradient(0, playBottom, 0, playBottom - playH * 0.4);
      botGrad.addColorStop(0, "rgba(255, 46, 147, 0.58)");
      botGrad.addColorStop(1, "rgba(255, 190, 59, 0.14)");

      vizCtx.fillStyle = botGrad;
      vizCtx.beginPath();
      vizCtx.moveTo(game.tunnel[0].x, playBottom);
      vizCtx.lineTo(game.tunnel[0].x, game.tunnel[0].botY);
      for (let i = 1; i < game.tunnel.length - 1; i++) {
        const xc = (game.tunnel[i].x + game.tunnel[i + 1].x) * 0.5;
        const yc = (game.tunnel[i].botY + game.tunnel[i + 1].botY) * 0.5;
        vizCtx.quadraticCurveTo(game.tunnel[i].x, game.tunnel[i].botY, xc, yc);
      }
      vizCtx.lineTo(last.x, last.botY);
      vizCtx.lineTo(last.x, playBottom);
      vizCtx.closePath();
      vizCtx.fill();

      vizCtx.strokeStyle = "#ff2e93";
      vizCtx.shadowColor = "#ff2e93";
      vizCtx.shadowBlur = 12 + game.smoothBass * 18;
      vizCtx.lineWidth = 2.8;
      vizCtx.beginPath();
      vizCtx.moveTo(game.tunnel[0].x, game.tunnel[0].botY);
      for (let i = 1; i < game.tunnel.length - 1; i++) {
        const xc = (game.tunnel[i].x + game.tunnel[i + 1].x) * 0.5;
        const yc = (game.tunnel[i].botY + game.tunnel[i + 1].botY) * 0.5;
        vizCtx.quadraticCurveTo(game.tunnel[i].x, game.tunnel[i].botY, xc, yc);
      }
      vizCtx.lineTo(last.x, last.botY);
      vizCtx.stroke();
      vizCtx.shadowBlur = 0;
    }

    // Check collision against Top & Bottom Beat Walls at plane's X
    const isInvuln = now < game.invulnUntil || isDashing;
    const planeR = 10;
    const planeSlice = game.tunnel.find((s) => Math.abs(s.x - game.px) <= sliceSpacing);
    if (!game.paused && planeSlice) {
      const hitTop = game.py - planeR < planeSlice.topY;
      const hitBot = game.py + planeR > planeSlice.botY;
      if (hitTop || hitBot) {
        // Gently keep plane inside corridor
        game.py = hitTop ? planeSlice.topY + planeR + 4 : planeSlice.botY - planeR - 4;
        game.vy = hitTop ? 2.2 : -2.2;
        if (!isInvuln) {
          game.invulnUntil = now + 950;
          game.combo = 1;
          game.shake = 14;
          gameComboEl.textContent = "1x";
          spawnSparks(game.px, game.py, hitTop ? "#00f0ff" : "#ff2e93", 18);
          game.popups.push({ x: game.px, y: game.py - 16, text: "WALL HIT!", color: "#ff2e93", alpha: 1, vy: -1.1 });
          sendPulse(0.95, 0.95, 0.18);
        }
      }
    }

    // Update & draw Rings and Beat Drones inside the tunnel
    for (let i = game.obstacles.length - 1; i >= 0; i--) {
      const ob = game.obstacles[i];
      if (!game.paused) {
        const spdMult = (isDashing ? 1.55 : 1.0) + game.smoothBass * 0.25;
        ob.x -= ob.speed * spdMult;
      }

      if (ob.type === "ring") {
        if (!ob.collected) {
          vizCtx.strokeStyle = "#3dff8f";
          vizCtx.shadowColor = "#3dff8f";
          vizCtx.shadowBlur = 12;
          vizCtx.lineWidth = 3;
          vizCtx.beginPath();
          vizCtx.arc(ob.x, ob.y, ob.r + mid * 4, 0, Math.PI * 2);
          vizCtx.stroke();
          vizCtx.shadowBlur = 0;

          if (Math.hypot(game.px - ob.x, game.py - ob.y) < ob.r + planeR + 6) {
            ob.collected = true;
            game.combo = Math.min(8, game.combo + 1);
            addScore(100, "SYNC RING", ob.x, ob.y - 12, "#3dff8f");
            spawnSparks(ob.x, ob.y, "#3dff8f", 12);
            sendPulse(0.0, 0.7, 0.08);
            game.obstacles.splice(i, 1);
            continue;
          }
        }
      } else if (ob.type === "drone") {
        if (!game.paused) {
          ob.phase += 0.1;
          ob.y = ob.baseY + Math.sin(ob.phase) * (14 + game.smoothHigh * 16);
        }
        const r = ob.r + game.smoothBass * 3;

        vizCtx.fillStyle = "#ffbe3b";
        vizCtx.shadowColor = "#ff2e93";
        vizCtx.shadowBlur = 14;
        vizCtx.beginPath();
        vizCtx.arc(ob.x, ob.y, r, 0, Math.PI * 2);
        vizCtx.fill();
        vizCtx.shadowBlur = 0;

        vizCtx.strokeStyle = "#ff2e93";
        vizCtx.lineWidth = 2;
        vizCtx.beginPath();
        vizCtx.arc(ob.x, ob.y, r + 5, ob.phase, ob.phase + Math.PI);
        vizCtx.stroke();

        const dist = Math.hypot(game.px - ob.x, game.py - ob.y);
        if (dist < r + planeR && !isInvuln) {
          game.invulnUntil = now + 1000;
          game.combo = 1;
          game.shake = 16;
          gameComboEl.textContent = "1x";
          spawnSparks(game.px, game.py, "#ffbe3b", 20);
          game.obstacles.splice(i, 1);
          sendPulse(1.0, 1.0, 0.22);
          continue;
        } else if (!ob.passed && ob.x < game.px) {
          ob.passed = true;
          const nearMiss = dist < r + 40;
          addScore(nearMiss ? 60 : 30, nearMiss ? "NEAR MISS!" : "DODGE", game.px, game.py - 20, nearMiss ? "#ffbe3b" : "#00f0ff");
        }
      }

      if (ob.x < -50) game.obstacles.splice(i, 1);
    }

    // Draw Jet Trail
    for (let i = 0; i < game.trail.length; i++) {
      const pt = game.trail[i];
      if (!game.paused) {
        pt.x -= 4.5;
        pt.alpha *= 0.90;
      }
      vizCtx.fillStyle = isDashing
        ? `rgba(0, 240, 255, ${pt.alpha * 0.7})`
        : `rgba(255, 46, 147, ${pt.alpha * 0.5})`;
      vizCtx.beginPath();
      vizCtx.arc(pt.x, pt.y, 2 + (i / game.trail.length) * 5, 0, Math.PI * 2);
      vizCtx.fill();
    }

    // Draw Cyber-Jet Plane
    const blinkHide = now < game.invulnUntil && !isDashing && Math.floor(now / 70) % 2 === 0;
    if (!blinkHide) {
      vizCtx.save();
      vizCtx.translate(game.px, game.py);
      vizCtx.rotate(game.tilt);

      const flameLen = 14 + (lm + rm) * 18 + (isDashing ? 22 : 0);
      vizCtx.fillStyle = isDashing ? "#00f0ff" : "#ffbe3b";
      vizCtx.beginPath();
      vizCtx.moveTo(-14, -5);
      vizCtx.lineTo(-14 - flameLen, 0);
      vizCtx.lineTo(-14, 5);
      vizCtx.closePath();
      vizCtx.fill();

      vizCtx.shadowColor = isDashing ? "#00f0ff" : "#ff2e93";
      vizCtx.shadowBlur = 14;
      vizCtx.fillStyle = "#eef3ff";
      vizCtx.beginPath();
      vizCtx.moveTo(22, 0);
      vizCtx.lineTo(-14, -13);
      vizCtx.lineTo(-8, 0);
      vizCtx.lineTo(-14, 13);
      vizCtx.closePath();
      vizCtx.fill();

      vizCtx.fillStyle = "#00f0ff";
      vizCtx.beginPath();
      vizCtx.ellipse(4, 0, 7, 3.2, 0, 0, Math.PI * 2);
      vizCtx.fill();
      vizCtx.shadowBlur = 0;

      vizCtx.restore();
    }

    // Sparks
    for (let i = game.sparks.length - 1; i >= 0; i--) {
      const s = game.sparks[i];
      s.x += s.vx;
      s.y += s.vy;
      s.alpha *= 0.92;
      vizCtx.fillStyle = s.color;
      vizCtx.globalAlpha = s.alpha;
      vizCtx.fillRect(s.x, s.y, 3, 3);
      vizCtx.globalAlpha = 1;
      if (s.alpha < 0.05) game.sparks.splice(i, 1);
    }

    // Floating score popups
    vizCtx.font = "700 12px Orbitron, sans-serif";
    vizCtx.textAlign = "center";
    for (let i = game.popups.length - 1; i >= 0; i--) {
      const p = game.popups[i];
      p.y += p.vy;
      p.alpha *= 0.96;
      vizCtx.fillStyle = p.color;
      vizCtx.globalAlpha = p.alpha;
      vizCtx.fillText(p.text, p.x, p.y);
      vizCtx.globalAlpha = 1;
      if (p.alpha < 0.06) game.popups.splice(i, 1);
    }

    if (game.paused) {
      vizCtx.fillStyle = "rgba(5, 7, 14, 0.45)";
      vizCtx.fillRect(0, playTop, w, playH);
      vizCtx.fillStyle = "#eef3ff";
      vizCtx.font = "700 18px Orbitron, sans-serif";
      vizCtx.textAlign = "center";
      vizCtx.fillText("PAUSED — PLAY MUSIC TO FLY", w * 0.5, playTop + playH * 0.5 - 6);
      vizCtx.fillStyle = "#8b98b8";
      vizCtx.font = "500 12px Inter, sans-serif";
      vizCtx.fillText("Game freezes automatically when audio stops and resumes on the next beat", w * 0.5, playTop + playH * 0.5 + 18);
    }

    vizCtx.restore();
  }

  function drawCenterVisualizer() {
    const rect = vizCanvas.parentElement.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    const cx = w * 0.5;
    const cy = h * 0.47;

    vizCtx.clearRect(0, 0, w, h);

    const bass = telemetry.bass || 0;
    const mid = telemetry.mid || 0;
    const high = telemetry.high || 0;
    const lm = telemetry.left_motor || 0;
    const rm = telemetry.right_motor || 0;
    const bands = telemetry.bands || [];

    // Ambient radial aura
    const auraR = Math.min(w, h) * (0.36 + bass * 0.14);
    const aura = vizCtx.createRadialGradient(cx, cy, 10, cx, cy, auraR);
    aura.addColorStop(0, `rgba(255, 46, 147, ${0.14 + lm * 0.25})`);
    aura.addColorStop(0.5, `rgba(0, 240, 255, ${0.08 + rm * 0.18})`);
    aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    vizCtx.fillStyle = aura;
    vizCtx.beginPath();
    vizCtx.arc(cx, cy, auraR, 0, Math.PI * 2);
    vizCtx.fill();

    // Expanding beat shockwaves
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.r += 5.5 + bass * 6;
      sw.alpha *= 0.94;
      vizCtx.strokeStyle = `hsla(${sw.hue}, 100%, 62%, ${sw.alpha})`;
      vizCtx.lineWidth = 2.5;
      vizCtx.beginPath();
      vizCtx.arc(cx, cy, sw.r, 0, Math.PI * 2);
      vizCtx.stroke();
      if (sw.alpha < 0.03) shockwaves.splice(i, 1);
    }

    // 48-band mirrored radial spectrum
    const baseR = Math.min(w, h) * 0.21 + bass * 16;
    const count = bands.length;
    for (let i = 0; i < count; i++) {
      const val = bands[i] || 0;
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2 + phase * 0.2;
      const barLen = 8 + val * (Math.min(w, h) * 0.22);

      const x1 = cx + Math.cos(angle) * baseR;
      const y1 = cy + Math.sin(angle) * baseR;
      const x2 = cx + Math.cos(angle) * (baseR + barLen);
      const y2 = cy + Math.sin(angle) * (baseR + barLen);

      const hue = 320 - (i / count) * 145;
      vizCtx.strokeStyle = `hsla(${hue}, 100%, ${55 + val * 25}%, ${0.45 + val * 0.55})`;
      vizCtx.lineWidth = 3.2;
      vizCtx.lineCap = "round";
      vizCtx.beginPath();
      vizCtx.moveTo(x1, y1);
      vizCtx.lineTo(x2, y2);
      vizCtx.stroke();
    }

    // Inner cyber core ring
    const coreR = Math.min(w, h) * 0.14 + bass * 18 + lm * 10;
    vizCtx.strokeStyle = `rgba(0, 240, 255, ${0.45 + rm * 0.55})`;
    vizCtx.lineWidth = 2.5;
    vizCtx.beginPath();
    vizCtx.arc(cx, cy, coreR, 0, Math.PI * 2);
    vizCtx.stroke();

    // Dual Motor Orbiting Satellites
    const orbitR = coreR + 22;
    const lx = cx + Math.cos(phase * 1.4) * orbitR;
    const ly = cy + Math.sin(phase * 1.4) * orbitR;
    const rx = cx + Math.cos(-phase * 2.1 + Math.PI) * orbitR;
    const ry = cy + Math.sin(-phase * 2.1 + Math.PI) * orbitR;

    vizCtx.fillStyle = "#ff2e93";
    vizCtx.shadowColor = "#ff2e93";
    vizCtx.shadowBlur = 16 + lm * 20;
    vizCtx.beginPath();
    vizCtx.arc(lx, ly, 5 + lm * 8, 0, Math.PI * 2);
    vizCtx.fill();

    vizCtx.fillStyle = "#00f0ff";
    vizCtx.shadowColor = "#00f0ff";
    vizCtx.shadowBlur = 16 + rm * 20;
    vizCtx.beginPath();
    vizCtx.arc(rx, ry, 5 + rm * 7, 0, Math.PI * 2);
    vizCtx.fill();
    vizCtx.shadowBlur = 0;

    // Center motor readout text
    vizCtx.fillStyle = "#eef3ff";
    vizCtx.font = "700 22px Orbitron, sans-serif";
    vizCtx.textAlign = "center";
    vizCtx.fillText(
      telemetry.bpm > 0 ? `${Math.round(telemetry.bpm)} BPM` : "PULSESYNC",
      cx,
      cy - 4
    );

    vizCtx.fillStyle = "#8b98b8";
    vizCtx.font = "600 11px 'JetBrains Mono', monospace";
    vizCtx.fillText(
      `L ${Math.round(lm * 100)}%  //  R ${Math.round(rm * 100)}%`,
      cx,
      cy + 18
    );
  }

  function drawOscilloscope() {
    const rect = oscCanvas.parentElement.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    const wf = telemetry.waveform || [];

    oscCtx.clearRect(0, 0, w, h);
    if (!wf.length) return;

    const grad = oscCtx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "#ff2e93");
    grad.addColorStop(0.5, "#8b5cf6");
    grad.addColorStop(1, "#00f0ff");

    oscCtx.strokeStyle = grad;
    oscCtx.lineWidth = 2.2;
    oscCtx.beginPath();
    for (let i = 0; i < wf.length; i++) {
      const x = (i / (wf.length - 1)) * w;
      const y = h * 0.5 + wf[i] * (h * 0.42);
      if (i === 0) oscCtx.moveTo(x, y);
      else oscCtx.lineTo(x, y);
    }
    oscCtx.stroke();
  }

  connectWS();
  requestAnimationFrame(render);
})();
