const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

// UI elements
const mainMenu = document.getElementById("mainMenu");
const gameHud = document.getElementById("gameHud");
const pauseScreen = document.getElementById("pauseScreen");
const gameOverScreen = document.getElementById("gameOverScreen");
const howToPanel = document.getElementById("howToPanel");

const scoreEl = document.getElementById("scoreValue");
const timeEl = document.getElementById("timeValue");
const comboEl = document.getElementById("comboValue");
const relayLabelEl = document.getElementById("relayLabel");
const relayEl = document.getElementById("relayValue");
const crankEl = document.getElementById("crankValue");
const momentumWidgetEl = document.getElementById("momentumWidget");
const momentumStatusEl = document.getElementById("momentumStatus");
const momentumValueEl = document.getElementById("momentumValue");
const momentumFillEl = document.getElementById("momentumFill");
const finalScoreEl = document.getElementById("finalScoreValue");
const resultEyebrowEl = document.getElementById("resultEyebrow");
const resultTitleEl = document.getElementById("resultTitle");
const resultMessageEl = document.getElementById("resultMessage");
const nextLevelBtn = document.getElementById("nextLevelBtn");

const playBtn = document.getElementById("playBtn");
const howToBtn = document.getElementById("howToBtn");
const pauseBtn = document.getElementById("pauseBtn");
const menuBtn = document.getElementById("menuBtn");
const resumeBtn = document.getElementById("resumeBtn");
const restartBtn = document.getElementById("restartBtn");
const pauseMenuBtn = document.getElementById("pauseMenuBtn");
const playAgainBtn = document.getElementById("playAgainBtn");
const overMenuBtn = document.getElementById("overMenuBtn");

// Level configurations
const LEVELS = {
  1: {
    duration: 60,
    bpm: 100,
    goalPerRelay: 2,
    totalGoal: 6,
    speedScale: 1,
    patternScale: 1,
  },
  2: {
    duration: 55,
    bpm: 120,
    goalPerRelay: 3,
    totalGoal: 9,
    speedScale: 1.45,
    patternScale: 0.82,
  },
};

let currentLevel = 1;
let beatInterval = 60 / LEVELS[1].bpm;

const state = {
  mode: "menu", // "menu" | "playing" | "paused" | "gameover"
  width: window.innerWidth,
  height: window.innerHeight,
  score: 0,
  combo: 1,
  momentum: 60, // 0 to 100
  momentumState: "idle", // "idle" | "overdrive" | "warning" | "recovering"
  timeLeft: LEVELS[1].duration,
  elapsed: 0,
  lastTimestamp: 0,
  relaySyncs: 0,
  beatTimer: 0,
  beatPulse: 0,
  syncFlash: 0,
  crankActivations: 0,
  crankAccum: 0,
  surgeTimer: 0,
  surgeRing: 0,
};

// Three independently operating relay mechanisms with distinct timing patterns
const relays = [
  {
    id: "R1",
    color: "#4fd1c5",
    fill: "rgba(79, 209, 197, 0.22)",
    ringScale: 0.5,
    angle: -Math.PI / 2,
    orbitSpeed: 0.35,
    orbitDir: 1,
    beltPhase: 0,
    reverseFlash: 0,
    radius: 20,
    pattern: [0.6], // Steady escapement
    stepIndex: 0,
    timer: 0,
    pulse: 0,
    syncs: 0,
    goal: 2,
  },
  {
    id: "R2",
    color: "#f0cf85",
    fill: "rgba(240, 207, 133, 0.22)",
    ringScale: 0.7,
    angle: Math.PI / 4,
    orbitSpeed: 0.48,
    orbitDir: -1,
    beltPhase: 0,
    reverseFlash: 0,
    radius: 20,
    pattern: [0.45, 0.9], // Syncopated swing
    stepIndex: 0,
    timer: 0,
    pulse: 0,
    syncs: 0,
    goal: 2,
  },
  {
    id: "R3",
    color: "#e07a3f",
    fill: "rgba(224, 122, 63, 0.24)",
    ringScale: 0.86,
    angle: Math.PI,
    orbitSpeed: 0.62,
    orbitDir: 1,
    beltPhase: 0,
    reverseFlash: 0,
    radius: 19,
    pattern: [0.35, 0.35, 0.7], // Triplet cascade
    stepIndex: 0,
    timer: 0,
    pulse: 0,
    syncs: 0,
    goal: 2,
  },
];

const player = {
  x: 0,
  y: 0,
  radius: 16,
  speed: 380,
};

// Crank & Split-Seconds Chronograph Hands
const chrono = {
  crankAngle: -Math.PI / 2,
  crankVelocity: 0,
  primaryHand: -Math.PI / 2,
  splitHand: -Math.PI / 2,
  splitFrozen: false,
};

const keys = new Set();
const pointer = {
  active: false,
  x: 0,
  y: 0,
};

let targets = [];
let particles = [];
let floatingTexts = [];

// Web Audio API synthesizer (no external assets required)
let audioCtx = null;

function ensureAudio() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
}

function playTone(freq, duration, type = "sine", gainLevel = 0.08, endFreq = null) {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }
  gain.gain.setValueAtTime(gainLevel, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + duration);
}

function playBeatTick() {
  playTone(520, 0.045, "triangle", 0.03, 240);
}

function playTimingFeedback(rating) {
  if (rating === "PERFECT") {
    playTone(880, 0.16, "sine", 0.09, 1320);
    playTone(660, 0.22, "triangle", 0.05);
  } else if (rating === "GOOD") {
    playTone(620, 0.12, "triangle", 0.07, 740);
  } else {
    playTone(190, 0.11, "sawtooth", 0.045, 130);
  }
}

function playEndSound(won) {
  if (won) {
    playTone(523.25, 0.18, "triangle", 0.07);
    setTimeout(() => playTone(659.25, 0.18, "triangle", 0.07), 110);
    setTimeout(() => playTone(783.99, 0.3, "sine", 0.08), 220);
  } else {
    playTone(280, 0.25, "sawtooth", 0.05, 150);
    setTimeout(() => playTone(200, 0.35, "sawtooth", 0.05, 110), 180);
  }
}

// Compute timing window against the master beat
function getTimingWindow() {
  const distToBeat = Math.min(state.beatTimer, beatInterval - state.beatTimer);
  if (distToBeat <= 0.08) {
    return { label: "PERFECT", multiplier: 2.0, momentum: 32, color: "#4fd1c5" };
  }
  if (distToBeat <= 0.16) {
    return { label: "GOOD", multiplier: 1.3, momentum: 20, color: "#f0cf85" };
  }
  return { label: "OFF-BEAT", multiplier: 0.7, momentum: 8, color: "#e07a3f" };
}

function spawnFloatingText(x, y, text, color) {
  floatingTexts.push({
    x,
    y,
    text,
    color,
    life: 0.85,
    maxLife: 0.85,
  });
}

// Canvas sizing with device pixel ratio
function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  canvas.width = Math.floor(state.width * dpr);
  canvas.height = Math.floor(state.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (state.mode === "menu") {
    player.x = state.width / 2;
    player.y = state.height / 2;
  } else {
    player.x = clamp(player.x, player.radius, state.width - player.radius);
    player.y = clamp(player.y, player.radius, state.height - player.radius);
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Screen management
function showScreen(mode) {
  state.mode = mode;
  mainMenu.classList.toggle("hidden", mode !== "menu");
  gameHud.classList.toggle("hidden", mode !== "playing" && mode !== "paused");
  pauseScreen.classList.toggle("hidden", mode !== "paused");
  gameOverScreen.classList.toggle("hidden", mode !== "gameover");
}

function updateHud() {
  const cfg = LEVELS[currentLevel];
  scoreEl.textContent = String(state.score);
  timeEl.textContent = String(Math.ceil(state.timeLeft));
  comboEl.textContent = `x${state.combo}`;
  relayLabelEl.textContent = `L${currentLevel} Relays`;
  relayEl.textContent = `${state.relaySyncs}/${cfg.totalGoal}`;
  crankEl.textContent = `${state.crankActivations % 3}/3`;
  const pct = Math.round(state.momentum);
  momentumValueEl.textContent = `${pct}%`;
  momentumFillEl.style.width = `${pct}%`;

  momentumWidgetEl.classList.remove("warning", "recovering", "overdrive");
  if (state.momentumState === "warning") {
    momentumWidgetEl.classList.add("warning");
    momentumStatusEl.textContent = "LOW";
  } else if (state.momentumState === "recovering") {
    momentumWidgetEl.classList.add("recovering");
    momentumStatusEl.textContent = "RECOVERING";
  } else if (state.momentumState === "overdrive") {
    momentumWidgetEl.classList.add("overdrive");
    momentumStatusEl.textContent = "DRAINING";
  } else {
    momentumStatusEl.textContent = "";
  }
}

function endLevel(won) {
  const cfg = LEVELS[currentLevel];
  playEndSound(won);
  finalScoreEl.textContent = String(state.score);
  if (won) {
    if (currentLevel === 1) {
      resultEyebrowEl.textContent = "Level 1 Complete";
      resultTitleEl.textContent = "Relays Synchronized";
      resultMessageEl.textContent = "Ready for Level 2: Grand Escapement (120 BPM, 9 syncs).";
      nextLevelBtn.classList.remove("hidden");
    } else {
      resultEyebrowEl.textContent = "Chronograph Mastered";
      resultTitleEl.textContent = "Level 2 Complete!";
      resultMessageEl.textContent = "You conquered all relay challenges across both levels.";
      nextLevelBtn.classList.add("hidden");
    }
  } else {
    resultEyebrowEl.textContent = "Chronograph Expired";
    resultTitleEl.textContent = `Level ${currentLevel} Failed`;
    resultMessageEl.textContent = `Only ${state.relaySyncs}/${cfg.totalGoal} relay pulses synchronized in time.`;
    nextLevelBtn.classList.add("hidden");
  }
  updateHud();
  showScreen("gameover");
}

function resetRelays() {
  const cfg = LEVELS[currentLevel];
  const baseSpeeds = [0.35, 0.48, 0.62];
  const baseDirs = [1, -1, 1];
  const basePatterns = [
    [0.6],
    [0.45, 0.9],
    [0.35, 0.35, 0.7],
  ];

  relays.forEach((r, idx) => {
    r.angle = -Math.PI / 2 + (idx * Math.PI * 2) / relays.length;
    r.orbitSpeed = baseSpeeds[idx] * cfg.speedScale;
    r.orbitDir = baseDirs[idx];
    r.beltPhase = 0;
    r.reverseFlash = 0;
    r.pattern = basePatterns[idx].map((step) => step * cfg.patternScale);
    r.stepIndex = 0;
    r.timer = 0;
    r.pulse = 1;
    r.syncs = 0;
    r.goal = cfg.goalPerRelay;
  });
}

function reverseAdjacentConveyors(index) {
  const neighbors = [index - 1, index + 1];
  for (const nIdx of neighbors) {
    if (nIdx >= 0 && nIdx < relays.length) {
      relays[nIdx].orbitDir *= -1;
      relays[nIdx].reverseFlash = 1;
    }
  }
}

function spawnTarget() {
  const margin = 56;
  const radius = 14 + Math.random() * 10;
  targets.push({
    x: margin + Math.random() * Math.max(80, state.width - margin * 2),
    y: margin + 50 + Math.random() * Math.max(80, state.height - margin * 2 - 50),
    radius,
    pulse: Math.random() * Math.PI * 2,
    value: Math.random() > 0.8 ? 25 : 10,
  });
}

function spawnBurst(x, y, color) {
  for (let i = 0; i < 12; i++) {
    const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.3;
    const speed = 70 + Math.random() * 140;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.45 + Math.random() * 0.25,
      maxLife: 0.7,
      radius: 2.5 + Math.random() * 2.5,
      color,
    });
  }
}

function startGame(level = currentLevel) {
  ensureAudio();
  currentLevel = level;
  const cfg = LEVELS[currentLevel];
  beatInterval = 60 / cfg.bpm;
  state.score = level === 1 ? 0 : state.score;
  state.combo = 1;
  state.momentum = 60;
  state.momentumState = "idle";
  state.timeLeft = cfg.duration;
  state.relaySyncs = 0;
  state.beatTimer = 0;
  state.beatPulse = 1;
  state.syncFlash = 0;
  state.crankActivations = 0;
  state.crankAccum = 0;
  state.surgeTimer = 0;
  state.surgeRing = 0;
  resetRelays();
  chrono.crankAngle = -Math.PI / 2;
  chrono.crankVelocity = 0;
  chrono.primaryHand = -Math.PI / 2;
  chrono.splitHand = -Math.PI / 2;
  chrono.splitFrozen = false;
  player.x = state.width / 2;
  player.y = state.height / 2;
  targets = [];
  particles = [];
  floatingTexts = [];
  for (let i = 0; i < 4; i++) {
    spawnTarget();
  }
  updateHud();
  showScreen("playing");
}

function toggleSplitHand() {
  if (state.mode !== "playing") return;
  chrono.splitFrozen = !chrono.splitFrozen;
  if (!chrono.splitFrozen) {
    // Snap split hand back to primary hand
    chrono.splitHand = chrono.primaryHand;
  }
}

function togglePause() {
  if (state.mode === "playing") {
    showScreen("paused");
  } else if (state.mode === "paused") {
    showScreen("playing");
  }
}

// Update logic
function update(dt) {
  state.elapsed += dt;

  // Update particles in all visible states
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) {
      particles.splice(i, 1);
    }
  }

  // Update floating timing text
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.y -= 42 * dt;
    ft.life -= dt;
    if (ft.life <= 0) {
      floatingTexts.splice(i, 1);
    }
  }

  if (state.mode !== "playing") {
    return;
  }

  // Countdown timer (Lose Condition)
  state.timeLeft -= dt;
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    endLevel(false);
    return;
  }

  // Master Beat synchronization clock
  state.beatTimer += dt;
  if (state.beatTimer >= beatInterval) {
    state.beatTimer -= beatInterval;
    state.beatPulse = 1;
    playBeatTick();
  }
  state.beatPulse = Math.max(0, state.beatPulse - dt * 2.4);
  state.syncFlash = Math.max(0, state.syncFlash - dt * 2.5);

  // Keyboard movement
  let dx = 0;
  let dy = 0;
  if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
  if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;
  if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
  if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;

  // Momentum consumption (Shift sprint / frozen split hand) & regeneration
  const isBoosting = (keys.has("ShiftLeft") || keys.has("ShiftRight")) && state.momentum > 1;
  const speedMultiplier = isBoosting ? 1.45 : 1;

  if (dx !== 0 || dy !== 0) {
    pointer.active = false;
    const len = Math.hypot(dx, dy);
    player.x += (dx / len) * player.speed * speedMultiplier * dt;
    player.y += (dy / len) * player.speed * speedMultiplier * dt;
  } else if (pointer.active) {
    const lerp = Math.min(1, dt * (isBoosting ? 16 : 12));
    player.x += (pointer.x - player.x) * lerp;
    player.y += (pointer.y - player.y) * lerp;
  }

  let consuming = false;
  if (isBoosting) {
    state.momentum = Math.max(0, state.momentum - dt * 22);
    consuming = true;
  }
  if (chrono.splitFrozen) {
    state.momentum = Math.max(0, state.momentum - dt * 6);
    consuming = true;
    if (state.momentum <= 0) {
      // Auto-release split hand when momentum is depleted
      chrono.splitFrozen = false;
      chrono.splitHand = chrono.primaryHand;
      spawnFloatingText(state.width / 2, state.height / 2 - 40, "MOMENTUM DEPLETED", "#ff8a8a");
    }
  }

  if (!consuming) {
    // Regenerate momentum steadily when not draining it
    state.momentum = Math.min(100, state.momentum + dt * 8);
  }

  if (state.momentum <= 25) {
    state.momentumState = "warning";
  } else if (consuming) {
    state.momentumState = "overdrive";
  } else if (state.momentum < 99) {
    state.momentumState = "recovering";
  } else {
    state.momentumState = "idle";
  }

  player.x = clamp(player.x, player.radius, state.width - player.radius);
  player.y = clamp(player.y, player.radius, state.height - player.radius);

  // Crank rotation via Q/E keys
  const crankAccel = 3.2;
  if (keys.has("KeyQ")) {
    chrono.crankVelocity -= crankAccel * dt;
  } else if (keys.has("KeyE")) {
    chrono.crankVelocity += crankAccel * dt;
  } else {
    chrono.crankVelocity *= Math.pow(0.08, dt);
  }
  chrono.crankAngle += chrono.crankVelocity;

  // Track full crank revolutions (2π rad) to trigger special mechanism every 3rd activation
  state.crankAccum += Math.abs(chrono.crankVelocity);
  if (state.crankAccum >= Math.PI * 2) {
    state.crankAccum -= Math.PI * 2;
    state.crankActivations += 1;

    if (state.crankActivations % 3 === 0) {
      // Special Mechanism: Aether Surge
      state.surgeTimer = 3.0;
      state.surgeRing = 1;
      state.momentum = Math.min(100, state.momentum + 35);
      state.score += 250 * state.combo;
      spawnFloatingText(state.width / 2, state.height / 2 - 48, "AETHER SURGE!", "#4fd1c5");
      playTone(440, 0.2, "triangle", 0.08, 880);
      setTimeout(() => playTone(660, 0.28, "sine", 0.09, 1100), 90);
    } else {
      spawnFloatingText(state.width / 2, state.height / 2 - 36, `CRANK ${state.crankActivations % 3}/3`, "#f0cf85");
      playTone(390, 0.09, "triangle", 0.06, 520);
    }
  }

  state.surgeTimer = Math.max(0, state.surgeTimer - dt);
  state.surgeRing = Math.max(0, state.surgeRing - dt * 1.4);

  // Primary sweep hand follows the crank (plus subtle drift with momentum)
  const handDrift = (0.35 + (state.momentum / 100) * 0.9) * dt;
  chrono.primaryHand += handDrift + chrono.crankVelocity * 0.65;

  // Split hand tracks primary unless frozen by player
  if (!chrono.splitFrozen) {
    chrono.splitHand = chrono.primaryHand;
  }

  // Cranking actively adds a gentle trickle of momentum
  if (Math.abs(chrono.crankVelocity) > 0.015) {
    state.momentum = Math.min(100, state.momentum + Math.abs(chrono.crankVelocity) * 18);
  }

  // Slowly decay momentum when idle; reset combo if empty
  state.momentum = Math.max(0, state.momentum - dt * 11);
  if (state.momentum <= 0 && state.combo > 1) {
    state.combo = 1;
  }

  // Three independently operating relays with distinct timing patterns
  const maxR = Math.min(state.width, state.height) * 0.42;
  const cx = state.width / 2;
  const cy = state.height / 2;

  for (let i = 0; i < relays.length; i++) {
    const r = relays[i];
    // Independent orbit movement (slowed during Aether Surge)
    const surgeSlow = state.surgeTimer > 0 ? 0.35 : 1;
    const stepDelta = r.orbitSpeed * r.orbitDir * surgeSlow * dt;
    r.angle += stepDelta;
    r.beltPhase += stepDelta * 1.4;
    r.reverseFlash = Math.max(0, r.reverseFlash - dt * 2.2);

    // Independent timing pattern clock
    r.timer += dt;
    const interval = r.pattern[r.stepIndex];
    if (r.timer >= interval) {
      r.timer -= interval;
      r.stepIndex = (r.stepIndex + 1) % r.pattern.length;
      r.pulse = 1;
    }
    r.pulse = Math.max(0, r.pulse - dt * 2.8);

    // Check player collision only while relay still needs syncs
    if (r.syncs >= r.goal) continue;

    const rx = cx + Math.cos(r.angle) * (maxR * r.ringScale);
    const ry = cy + Math.sin(r.angle) * (maxR * r.ringScale);
    const distToRelay = Math.hypot(player.x - rx, player.y - ry);

    if (distToRelay < player.radius + r.radius) {
      const timing = getTimingWindow();
      r.syncs += 1;
      state.relaySyncs += 1;
      state.score += Math.round(100 * timing.multiplier) * state.combo;
      state.momentum = Math.min(100, state.momentum + timing.momentum);
      state.combo = Math.min(8, state.combo + 1);
      state.syncFlash = 1;
      spawnBurst(rx, ry, timing.color);
      spawnFloatingText(rx, ry - 26, `${timing.label}!`, timing.color);
      playTimingFeedback(timing.label);

      // Reverse adjacent conveyor tracks on sync
      reverseAdjacentConveyors(i);

      // Jump relay along its ring after a successful sync
      r.angle += Math.PI * 0.85 * r.orbitDir;

      // Level Win Condition
      if (state.relaySyncs >= LEVELS[currentLevel].totalGoal) {
        endLevel(true);
        return;
      }
    }
  }

  // Target updates & collision detection
  for (let i = targets.length - 1; i >= 0; i--) {
    const t = targets[i];
    t.pulse += dt * 4;
    const dist = Math.hypot(player.x - t.x, player.y - t.y);
    if (dist < player.radius + t.radius) {
      state.score += t.value * state.combo;
      state.momentum = Math.min(100, state.momentum + (t.value > 10 ? 28 : 18));
      state.combo = Math.min(8, 1 + Math.floor(state.momentum / 14));
      spawnBurst(t.x, t.y, t.value > 10 ? "#4fd1c5" : "#f0cf85");
      targets.splice(i, 1);
      spawnTarget();
    }
  }

  updateHud();
}

// Rendering
function drawGear(x, y, radius, teeth, rotation, strokeColor, fillColor) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.beginPath();
  const outer = radius;
  const inner = radius * 0.84;
  const step = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    ctx.lineTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a + step * 0.22) * outer, Math.sin(a + step * 0.22) * outer);
    ctx.lineTo(Math.cos(a + step * 0.58) * outer, Math.sin(a + step * 0.58) * outer);
    ctx.lineTo(Math.cos(a + step * 0.8) * inner, Math.sin(a + step * 0.8) * inner);
  }
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawBackgroundChronograph() {
  const cx = state.width / 2;
  const cy = state.height / 2;
  const maxR = Math.min(state.width, state.height) * 0.42;
  const speedBoost = 1 + (state.momentum / 100) * 1.4;

  // Decorative rotating corner gears
  drawGear(cx - maxR * 0.95, cy - maxR * 0.55, maxR * 0.28, 12, state.elapsed * 0.22 * speedBoost, "rgba(201, 151, 66, 0.25)", "rgba(58, 39, 22, 0.22)");
  drawGear(cx + maxR * 0.95, cy + maxR * 0.5, maxR * 0.34, 14, -state.elapsed * 0.18 * speedBoost, "rgba(184, 106, 59, 0.25)", "rgba(48, 31, 19, 0.22)");

  ctx.save();
  ctx.translate(cx, cy);

  // Master Beat pulse ring on the dial
  if (state.beatPulse > 0.01) {
    ctx.strokeStyle = `rgba(79, 209, 197, ${state.beatPulse * 0.45})`;
    ctx.lineWidth = 2 + state.beatPulse * 3;
    ctx.beginPath();
    ctx.arc(0, 0, maxR * (0.28 + (1 - state.beatPulse) * 0.62), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle sync flash when a relay is locked
  if (state.syncFlash > 0.01) {
    ctx.fillStyle = `rgba(79, 209, 197, ${state.syncFlash * 0.14})`;
    ctx.beginPath();
    ctx.arc(0, 0, maxR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Aether Surge shockwave ring (triggered on every 3rd crank activation)
  if (state.surgeRing > 0.01) {
    ctx.strokeStyle = `rgba(240, 207, 133, ${state.surgeRing * 0.85})`;
    ctx.lineWidth = 4 + state.surgeRing * 6;
    ctx.beginPath();
    ctx.arc(0, 0, maxR * (1.2 - state.surgeRing * 0.9), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle concentric brass rings
  ctx.strokeStyle = "rgba(201, 151, 66, 0.14)";
  ctx.lineWidth = 1.25;
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath();
    ctx.arc(0, 0, (maxR * i) / 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Chronograph tick marks (60 ticks)
  for (let i = 0; i < 60; i++) {
    const angle = (Math.PI * 2 * i) / 60;
    const isMajor = i % 5 === 0;
    const r1 = maxR * (isMajor ? 0.91 : 0.95);
    const r2 = maxR;
    ctx.strokeStyle = isMajor ? "rgba(240, 207, 133, 0.32)" : "rgba(201, 151, 66, 0.16)";
    ctx.lineWidth = isMajor ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * r1, Math.sin(angle) * r1);
    ctx.lineTo(Math.cos(angle) * r2, Math.sin(angle) * r2);
    ctx.stroke();
  }

  // Rotating escapement arcs
  ctx.lineCap = "round";
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(240, 207, 133, 0.38)";
  const angle1 = state.elapsed * 0.42 * speedBoost;
  ctx.beginPath();
  ctx.arc(0, 0, maxR * 0.85, angle1, angle1 + Math.PI * 0.55);
  ctx.stroke();

  ctx.strokeStyle = "rgba(79, 209, 197, 0.28)";
  const angle2 = -state.elapsed * 0.28 * speedBoost;
  ctx.beginPath();
  ctx.arc(0, 0, maxR * 0.62, angle2, angle2 + Math.PI * 0.42);
  ctx.stroke();

  // Split Hand (aether-teal rattrapante hand)
  ctx.save();
  ctx.rotate(chrono.splitHand);
  ctx.strokeStyle = chrono.splitFrozen ? "#4fd1c5" : "rgba(79, 209, 197, 0.55)";
  ctx.lineWidth = chrono.splitFrozen ? 3 : 2;
  ctx.beginPath();
  ctx.moveTo(-maxR * 0.14, 0);
  ctx.lineTo(maxR * 0.84, 0);
  ctx.stroke();
  ctx.fillStyle = "#4fd1c5";
  ctx.beginPath();
  ctx.arc(maxR * 0.72, 0, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Primary Sweep Hand (gilded brass)
  ctx.save();
  ctx.rotate(chrono.primaryHand);
  ctx.strokeStyle = "#f0cf85";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-maxR * 0.18, 0);
  ctx.lineTo(maxR * 0.88, 0);
  ctx.stroke();
  ctx.fillStyle = "#f0cf85";
  ctx.beginPath();
  ctx.arc(maxR * 0.88, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Brass Crank Handle on the dial ring
  const crankR = maxR * 0.52;
  const kx = Math.cos(chrono.crankAngle) * crankR;
  const ky = Math.sin(chrono.crankAngle) * crankR;
  ctx.strokeStyle = "rgba(201, 151, 66, 0.85)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(kx, ky);
  ctx.stroke();

  ctx.fillStyle = "#c99742";
  ctx.strokeStyle = "#f0cf85";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(kx, ky, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Center pivot cap
  ctx.fillStyle = "#f0cf85";
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function render() {
  const bgGrad = ctx.createRadialGradient(
    state.width / 2,
    state.height / 2,
    40,
    state.width / 2,
    state.height / 2,
    Math.max(state.width, state.height) * 0.7
  );
  bgGrad.addColorStop(0, "#231a12");
  bgGrad.addColorStop(1, "#0f0b08");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, state.width, state.height);

  drawBackgroundChronograph();

  // Particles
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (state.mode === "menu") {
    return;
  }

  // Draw three independently operating relay mechanisms
  const maxR = Math.min(state.width, state.height) * 0.42;
  const cx = state.width / 2;
  const cy = state.height / 2;

  for (const r of relays) {
    const isComplete = r.syncs >= r.goal;
    const trackR = maxR * r.ringScale;
    const rx = cx + Math.cos(r.angle) * trackR;
    const ry = cy + Math.sin(r.angle) * trackR;
    const beatGlow = isComplete ? 0 : r.pulse * 9;

    // Animated conveyor orbit track with reversal flash
    ctx.strokeStyle =
      r.reverseFlash > 0.05
        ? `rgba(240, 207, 133, ${0.3 + r.reverseFlash * 0.65})`
        : isComplete
          ? "rgba(148, 163, 184, 0.08)"
          : `${r.color}30`;
    ctx.lineWidth = r.reverseFlash > 0.05 ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, trackR, 0, Math.PI * 2);
    ctx.stroke();

    // Moving directional chevrons along the conveyor track
    const chevronCount = 12;
    ctx.strokeStyle =
      r.reverseFlash > 0.05
        ? "#f0cf85"
        : isComplete
          ? "rgba(148, 163, 184, 0.14)"
          : `${r.color}66`;
    ctx.lineWidth = r.reverseFlash > 0.05 ? 2.2 : 1.5;
    for (let c = 0; c < chevronCount; c++) {
      const a = r.beltPhase + (c * Math.PI * 2) / chevronCount;
      const x = cx + Math.cos(a) * trackR;
      const y = cy + Math.sin(a) * trackR;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + (r.orbitDir > 0 ? Math.PI / 2 : -Math.PI / 2));
      ctx.beginPath();
      ctx.moveTo(-4, -4);
      ctx.lineTo(4, 0);
      ctx.lineTo(-4, 4);
      ctx.stroke();
      ctx.restore();
    }

    // Relay ring & pulse
    ctx.globalAlpha = isComplete ? 0.45 : 1;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = isComplete ? 2 : 3;
    ctx.beginPath();
    ctx.arc(rx, ry, r.radius + beatGlow, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = r.fill;
    ctx.beginPath();
    ctx.arc(rx, ry, r.radius * 0.72, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f3e6cf";
    ctx.font = "bold 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(isComplete ? "OK" : r.id, rx, ry);
    ctx.globalAlpha = 1;
  }

  // Targets
  for (const t of targets) {
    const pulseOffset = Math.sin(t.pulse) * 3;
    const isBonus = t.value > 10;
    const color = isBonus ? "#4fd1c5" : "#f0cf85";

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.radius + pulseOffset, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = isBonus ? "rgba(79, 209, 197, 0.22)" : "rgba(201, 151, 66, 0.24)";
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.radius * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // Player orb
  ctx.fillStyle = "rgba(201, 151, 66, 0.24)";
  ctx.beginPath();
  ctx.arc(player.x, player.y, player.radius + 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#f3e6cf";
  ctx.beginPath();
  ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#c99742";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Floating timing window feedback (PERFECT / GOOD / OFF-BEAT)
  ctx.font = "bold 14px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const ft of floatingTexts) {
    ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.globalAlpha = 1;
}

function gameLoop(timestamp) {
  if (!state.lastTimestamp) {
    state.lastTimestamp = timestamp;
  }
  const dt = Math.min(0.05, (timestamp - state.lastTimestamp) / 1000);
  state.lastTimestamp = timestamp;

  update(dt);
  render();

  requestAnimationFrame(gameLoop);
}

// Event listeners
window.addEventListener("resize", resizeCanvas);

window.addEventListener("keydown", (event) => {
  keys.add(event.code);
  if (event.code === "Escape" || event.code === "KeyP") {
    togglePause();
  } else if (event.code === "Space") {
    event.preventDefault();
    toggleSplitHand();
  }
});

window.addEventListener("keyup", (event) => {
  keys.delete(event.code);
});

canvas.addEventListener("pointermove", (event) => {
  if (state.mode !== "playing") return;
  pointer.active = true;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  // Rotate crank toward the pointer angle relative to the dial center
  const targetAngle = Math.atan2(event.clientY - state.height / 2, event.clientX - state.width / 2);
  let diff = targetAngle - chrono.crankAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  chrono.crankVelocity = diff * 0.18;
});

canvas.addEventListener("pointerdown", (event) => {
  if (state.mode !== "playing") return;
  if (event.button === 2) {
    toggleSplitHand();
    return;
  }
  pointer.active = true;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
});

canvas.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

canvas.addEventListener(
  "wheel",
  (event) => {
    if (state.mode !== "playing") return;
    chrono.crankVelocity += Math.sign(event.deltaY) * 0.16;
  },
  { passive: true }
);

playBtn.addEventListener("click", () => startGame(1));
nextLevelBtn.addEventListener("click", () => startGame(2));
playAgainBtn.addEventListener("click", () => startGame(currentLevel));
restartBtn.addEventListener("click", () => startGame(currentLevel));
pauseBtn.addEventListener("click", togglePause);
resumeBtn.addEventListener("click", togglePause);

howToBtn.addEventListener("click", () => {
  howToPanel.classList.toggle("hidden");
});

const goToMenu = () => showScreen("menu");
menuBtn.addEventListener("click", goToMenu);
pauseMenuBtn.addEventListener("click", goToMenu);
overMenuBtn.addEventListener("click", goToMenu);

// Boot
resizeCanvas();
showScreen("menu");
requestAnimationFrame(gameLoop);
