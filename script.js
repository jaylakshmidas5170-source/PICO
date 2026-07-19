// State Management
let stats = {
  totalSlaps: 0,
  cryIntensity: 0,
  maxSlapPower: 0,
  unlockedAchievements: []
};

// Speed calculation variables
let slapTimestamps = [];
let lastMousePos = { x: 0, y: 0, time: 0 };
let currentSlapPower = 0;
let lastSlapDirection = 'left';

// Canvas particle system variables
const canvas = document.getElementById('effects-canvas');
const ctx = canvas.getContext('2d');
let particles = [];
let splashParticles = [];
let puddleHeight = 0; // Puddle level at bottom of screen
const gravity = 0.25;

// Audio variables
let audioCtx = null;
let soundVolume = 0.7;
let soundType = 'classic';

// Rank configuration
const RANKS = [
  { limit: 0, title: "Pacifist" },
  { limit: 1, title: "Gentle Patter" },
  { limit: 10, title: "Novice Smacker" },
  { limit: 50, title: "Professional Slapper" },
  { limit: 200, title: "Slap Master" },
  { limit: 500, title: "Slap Overlord" }
];

// Achievements configuration
const ACHIEVEMENTS = [
  { id: 'ach-1', title: "First Contact", desc: "Slap the face for the first time.", req: (s) => s.totalSlaps >= 1 },
  { id: 'ach-2', title: "Heavy Hitter", desc: "Hit with a slap power of 90% or more.", req: (s) => s.maxSlapPower >= 90 },
  { id: 'ach-3', title: "Cry Me A River", desc: "Reach 100% crying intensity.", req: (s) => s.cryIntensity >= 100 },
  { id: 'ach-4', title: "Speed Demon", desc: "Slap at least 5 times in one second.", req: (s) => {
    const now = Date.now();
    const count = slapTimestamps.filter(t => now - t < 1000).length;
    return count >= 5;
  }},
  { id: 'ach-5', title: "Slap Overlord", desc: "Reach 500 total slaps.", req: (s) => s.totalSlaps >= 500 }
];

// DOM Elements
const faceStage = document.getElementById('face-stage');
const faceWrapper = document.getElementById('face-wrapper');
const victimFace = document.getElementById('victim-face');
const slapOverlay = document.getElementById('slap-overlay');
const slapHand = document.getElementById('slap-hand');

const leftEye = document.getElementById('eye-left');
const rightEye = document.getElementById('eye-right');

const statTotalSlaps = document.getElementById('stat-total-slaps');
const statSlapSpeed = document.getElementById('stat-slap-speed');
const statCryIntensity = document.getElementById('stat-cry-intensity');
const cryIntensityBar = document.getElementById('cry-intensity-bar');

const powerIndicator = document.getElementById('power-indicator');
const powerBar = document.getElementById('power-bar');
const powerGrade = document.getElementById('power-grade');

const selectSlapType = document.getElementById('slap-type');
const sliderVolume = document.getElementById('volume-slider');
const labelVolume = document.getElementById('volume-value');
const btnReset = document.getElementById('btn-reset');

const rankBadge = document.getElementById('rank-badge');
const rankNext = document.getElementById('rank-next');

// Initial Setup
function init() {
  loadData();
  setupCanvas();
  setupEventListeners();
  updateUI();
  
  // Start game loops
  requestAnimationFrame(gameLoop);
  setInterval(slowUpdate, 100);
}

// Canvas Setup
function setupCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

window.addEventListener('resize', setupCanvas);

// LocalStorage Load/Save
function loadData() {
  const savedData = localStorage.getItem('slap_o_matic_data');
  if (savedData) {
    try {
      const parsed = JSON.parse(savedData);
      stats = { ...stats, ...parsed };
    } catch (e) {
      console.error("Error loading save data", e);
    }
  }

  // Load volume and sound settings
  const savedVol = localStorage.getItem('slap_volume');
  if (savedVol !== null) {
    soundVolume = parseFloat(savedVol);
    sliderVolume.value = soundVolume;
    labelVolume.textContent = `${Math.round(soundVolume * 100)}%`;
  }
  
  const savedType = localStorage.getItem('slap_type');
  if (savedType) {
    soundType = savedType;
    selectSlapType.value = soundType;
  }
}

function saveData() {
  localStorage.setItem('slap_o_matic_data', JSON.stringify(stats));
  localStorage.setItem('slap_volume', soundVolume);
  localStorage.setItem('slap_type', soundType);
}

// Event Listeners
function setupEventListeners() {
  // Sound setup
  sliderVolume.addEventListener('input', (e) => {
    soundVolume = parseFloat(e.target.value);
    labelVolume.textContent = `${Math.round(soundVolume * 100)}%`;
    saveData();
  });

  selectSlapType.addEventListener('change', (e) => {
    soundType = e.target.value;
    saveData();
  });

  btnReset.addEventListener('click', () => {
    if (confirm("Are you sure you want to reset all slaps and achievements?")) {
      stats = {
        totalSlaps: 0,
        cryIntensity: 0,
        maxSlapPower: 0,
        unlockedAchievements: []
      };
      puddleHeight = 0;
      saveData();
      updateUI();
      // Relock achievements visually
      ACHIEVEMENTS.forEach(ach => {
        const el = document.getElementById(ach.id);
        if (el) {
          el.className = 'achievement-item locked';
        }
      });
    }
  });

  // Cursor hand following
  document.addEventListener('mousemove', (e) => {
    slapHand.style.left = `${e.clientX}px`;
    slapHand.style.top = `${e.clientY}px`;
    
    // Calculate speed based on mouse position changes
    const now = Date.now();
    const dt = now - lastMousePos.time;
    if (dt > 10) {
      const dx = e.clientX - lastMousePos.x;
      const dy = e.clientY - lastMousePos.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // Speed in pixels per millisecond
      const speed = dist / dt;
      
      // Calculate slap power from speed (cap at ~2.5 pixels/ms)
      currentSlapPower = Math.min(100, Math.round((speed / 2.5) * 100));
      if (currentSlapPower < 10) currentSlapPower = 10; // base minimum power

      lastMousePos = { x: e.clientX, y: e.clientY, time: now };
    }
  });

  // Click on Face Wrapper (Slap target)
  faceWrapper.addEventListener('mousedown', (e) => {
    triggerSlap(e);
  });

  // Prevent drag issues
  victimFace.addEventListener('dragstart', (e) => e.preventDefault());
}

// Procedural Audio Synthesizer (Web Audio API)
function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
}

function playSlapSound(volume, type) {
  initAudio();
  if (!audioCtx) return;

  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }

  const dest = audioCtx.destination;
  const time = audioCtx.currentTime;
  
  // Master gain node
  const masterGain = audioCtx.createGain();
  masterGain.gain.setValueAtTime(volume, time);
  masterGain.connect(dest);

  if (type === 'classic' || type === 'heavy' || type === 'crack') {
    // White Noise Buffer creation (0.2s duration)
    const bufferSize = audioCtx.sampleRate * 0.2;
    const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noiseNode = audioCtx.createBufferSource();
    noiseNode.buffer = noiseBuffer;

    const noiseFilter = audioCtx.createBiquadFilter();
    const noiseGain = audioCtx.createGain();
    
    noiseNode.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(masterGain);

    // Oscillator for low-end punch
    const osc = audioCtx.createOscillator();
    const oscGain = audioCtx.createGain();
    osc.connect(oscGain);
    oscGain.connect(masterGain);

    if (type === 'classic') {
      // Crisp mid-range bandpass
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(1200, time);
      noiseFilter.Q.setValueAtTime(1.5, time);
      noiseGain.gain.setValueAtTime(0.7, time);
      noiseGain.gain.exponentialRampToValueAtTime(0.01, time + 0.08);

      // Thump sine wave sweeping downwards
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, time);
      osc.frequency.exponentialRampToValueAtTime(55, time + 0.07);
      oscGain.gain.setValueAtTime(0.9, time);
      oscGain.gain.exponentialRampToValueAtTime(0.01, time + 0.08);

      noiseNode.start(time);
      noiseNode.stop(time + 0.1);
      osc.start(time);
      osc.stop(time + 0.1);
      
    } else if (type === 'heavy') {
      // Darker lowpass noise
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.setValueAtTime(650, time);
      noiseGain.gain.setValueAtTime(0.6, time);
      noiseGain.gain.exponentialRampToValueAtTime(0.01, time + 0.16);

      // Heavy bass thud oscillator
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, time);
      osc.frequency.exponentialRampToValueAtTime(40, time + 0.14);
      oscGain.gain.setValueAtTime(1.1, time);
      oscGain.gain.exponentialRampToValueAtTime(0.01, time + 0.16);

      noiseNode.start(time);
      noiseNode.stop(time + 0.2);
      osc.start(time);
      osc.stop(time + 0.2);
      
    } else if (type === 'crack') {
      // High-pitched whip crack style
      noiseFilter.type = 'highpass';
      noiseFilter.frequency.setValueAtTime(1800, time);
      noiseGain.gain.setValueAtTime(1.0, time);
      noiseGain.gain.exponentialRampToValueAtTime(0.005, time + 0.035);

      // Sizzling bandpass mid
      const midFilter = audioCtx.createBiquadFilter();
      midFilter.type = 'bandpass';
      midFilter.frequency.setValueAtTime(1300, time);
      midFilter.Q.setValueAtTime(4, time);
      
      const midGain = audioCtx.createGain();
      midGain.gain.setValueAtTime(0.5, time);
      midGain.gain.exponentialRampToValueAtTime(0.01, time + 0.09);
      
      const midNoiseNode = audioCtx.createBufferSource();
      midNoiseNode.buffer = noiseBuffer;
      midNoiseNode.connect(midFilter);
      midFilter.connect(midGain);
      midGain.connect(masterGain);

      // Quick triangle pitch sweep
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(350, time);
      osc.frequency.exponentialRampToValueAtTime(80, time + 0.06);
      oscGain.gain.setValueAtTime(0.4, time);
      oscGain.gain.exponentialRampToValueAtTime(0.01, time + 0.06);

      noiseNode.start(time);
      noiseNode.stop(time + 0.05);
      midNoiseNode.start(time);
      midNoiseNode.stop(time + 0.1);
      osc.start(time);
      osc.stop(time + 0.08);
    }
  } else if (type === 'funny') {
    // Squeak toy double tone
    const osc = audioCtx.createOscillator();
    const oscGain = audioCtx.createGain();
    osc.connect(oscGain);
    oscGain.connect(masterGain);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(450, time);
    osc.frequency.linearRampToValueAtTime(950, time + 0.05);
    osc.frequency.linearRampToValueAtTime(500, time + 0.12);

    oscGain.gain.setValueAtTime(0.7, time);
    oscGain.gain.linearRampToValueAtTime(0.7, time + 0.07);
    oscGain.gain.exponentialRampToValueAtTime(0.01, time + 0.14);

    osc.start(time);
    osc.stop(time + 0.15);
  }
}

// Slap Trigger Action
function triggerSlap(e) {
  // Get face wrapper coordinates
  const rect = faceWrapper.getBoundingClientRect();
  const faceCenterX = rect.left + rect.width / 2;
  const clickX = e.clientX;
  const clickY = e.clientY;
  
  // Determine direction based on click position
  lastSlapDirection = (clickX < faceCenterX) ? 'left' : 'right';
  
  // Power is derived from current mouse velocity. If it was clicked without moving much, randomize slightly.
  let power = currentSlapPower;
  if (power < 15) {
    power = Math.floor(Math.random() * 30) + 20; // 20 - 50% random fallback
  }
  
  // Update state values
  stats.totalSlaps++;
  stats.cryIntensity = Math.min(100, stats.cryIntensity + Math.round(power / 4));
  if (power > stats.maxSlapPower) {
    stats.maxSlapPower = power;
  }
  
  // Register slap timestamp for speed calculations
  const now = Date.now();
  slapTimestamps.push(now);

  // Play synthesized slap sound (Volume scaling with slap power)
  const actualVolume = soundVolume * (power / 100);
  playSlapSound(actualVolume, soundType);

  // Trigger animations
  animateFace(lastSlapDirection);
  animateCursorHand(lastSlapDirection);
  showSlapImpact(clickX, clickY, power);
  
  // Spawn tear particles from eye anchors
  spawnTears(Math.ceil(power / 5));

  // Update UI and save
  updateUI();
  checkAchievements();
  saveData();
}

// Face movement animation
function animateFace(direction) {
  // Remove existing tilt states
  faceWrapper.classList.remove('slap-tilt-left', 'slap-tilt-right', 'hurt');
  void faceWrapper.offsetWidth; // Trigger reflow
  
  const tiltClass = (direction === 'left') ? 'slap-tilt-left' : 'slap-tilt-right';
  faceWrapper.classList.add(tiltClass, 'hurt');
  
  // Trigger general screen shake
  document.body.classList.remove('shake-animation');
  void document.body.offsetWidth;
  document.body.classList.add('shake-animation');
  
  // Highlight slap mark
  slapOverlay.classList.remove('active');
  void slapOverlay.offsetWidth;
  slapOverlay.classList.add('active');

  setTimeout(() => {
    slapOverlay.classList.remove('active');
  }, 100);

  setTimeout(() => {
    faceWrapper.classList.remove('hurt');
  }, 300);
}

// Custom Cursor hand slap swing animation
function animateCursorHand(direction) {
  slapHand.classList.remove('slap-left', 'slap-right');
  void slapHand.offsetWidth;
  
  const slapClass = (direction === 'left') ? 'slap-left' : 'slap-right';
  slapHand.classList.add(slapClass);
  
  setTimeout(() => {
    slapHand.classList.remove('slap-left', 'slap-right');
  }, 120);
}

// Visual Comic Text Pop ("SLAP!")
function showSlapImpact(x, y, power) {
  const impacts = ["SLAP!", "WHACK!", "POW!", "SMACK!", "CRACK!", "BANG!"];
  const text = impacts[Math.floor(Math.random() * impacts.length)];
  
  const bubble = document.createElement('div');
  bubble.className = 'comic-impact';
  bubble.textContent = text;
  
  // Determine scale based on power
  const scale = 0.5 + (power / 100) * 0.8;
  bubble.style.setProperty('--dx', `${x - window.innerWidth / 2}px`);
  bubble.style.setProperty('--dy', `${y - window.innerHeight / 2 - 40}px`);
  bubble.style.transform = `translate(var(--dx), var(--dy)) scale(${scale})`;
  
  // Random color logic
  const colors = ['#f59e0b', '#f43f5e', '#a855f7', '#06b6d4', '#eab308'];
  bubble.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
  
  document.body.appendChild(bubble);
  
  setTimeout(() => {
    bubble.remove();
  }, 400);

  // Update last slap stats visually
  powerIndicator.textContent = `${power}%`;
  powerBar.style.width = `${power}%`;
  
  let grade = 'Patsy';
  if (power > 90) grade = 'GODLIKE';
  else if (power > 75) grade = 'BRUTAL';
  else if (power > 50) grade = 'HEAVY';
  else if (power > 25) grade = 'NORMAL';
  powerGrade.textContent = grade;
}

// Spawning Tears from Eye Nodes
function spawnTears(amount) {
  const eyePositions = getEyePositions();
  
  for (let i = 0; i < amount; i++) {
    // Spawn left eye tear (shoots left and up)
    particles.push({
      x: eyePositions.left.x,
      y: eyePositions.left.y,
      vx: -1.5 - Math.random() * 3.5,
      vy: -2.5 - Math.random() * 4.5,
      radius: 3 + Math.random() * 5,
      alpha: 0.95,
      life: 1.0,
      decay: 0.003 + Math.random() * 0.006
    });

    // Spawn right eye tear (shoots right and up)
    particles.push({
      x: eyePositions.right.x,
      y: eyePositions.right.y,
      vx: 1.5 + Math.random() * 3.5,
      vy: -2.5 - Math.random() * 4.5,
      radius: 3 + Math.random() * 5,
      alpha: 0.95,
      life: 1.0,
      decay: 0.003 + Math.random() * 0.006
    });
  }
}

// Continuous trickle tear spawning based on crying intensity
function triggerContinuousTears() {
  if (stats.cryIntensity <= 0) return;
  
  // Chance to spawn increases with crying intensity
  const spawnChance = (stats.cryIntensity / 100) * 0.4;
  if (Math.random() < spawnChance) {
    const eyePositions = getEyePositions();
    const trickleSpeed = 0.5 + (stats.cryIntensity / 100) * 1.5;
    
    // Spawn trickle drops from both eyes
    particles.push({
      x: eyePositions.left.x + (Math.random() * 4 - 2),
      y: eyePositions.left.y,
      vx: -0.2 - Math.random() * 0.8,
      vy: Math.random() * 1, // falls directly downwards mostly
      radius: 2 + Math.random() * 4,
      alpha: 0.9,
      life: 1.0,
      decay: 0.002 + Math.random() * 0.005
    });

    particles.push({
      x: eyePositions.right.x + (Math.random() * 4 - 2),
      y: eyePositions.right.y,
      vx: 0.2 + Math.random() * 0.8,
      vy: Math.random() * 1,
      radius: 2 + Math.random() * 4,
      alpha: 0.9,
      life: 1.0,
      decay: 0.002 + Math.random() * 0.005
    });
  }
}

// Get precise eye locations relative to viewport
function getEyePositions() {
  const leftRect = leftEye.getBoundingClientRect();
  const rightRect = rightEye.getBoundingClientRect();
  return {
    left: {
      x: window.scrollX + leftRect.left + leftRect.width / 2,
      y: window.scrollY + leftRect.top + leftRect.height / 2
    },
    right: {
      x: window.scrollX + rightRect.left + rightRect.width / 2,
      y: window.scrollY + rightRect.top + rightRect.height / 2
    }
  };
}

// Particle update & draw loops
function gameLoop() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  // Handle continuous tear trickle
  triggerContinuousTears();

  // Draw Puddle at bottom of screen
  if (puddleHeight > 0.1) {
    // Evaporate puddle slowly
    puddleHeight = Math.max(0, puddleHeight - 0.04);
    
    // Draw wavy puddle
    ctx.beginPath();
    ctx.moveTo(0, canvas.height);
    
    const waveCount = 8;
    const waveHeight = Math.min(20, 2 + puddleHeight * 0.3);
    const time = Date.now() * 0.005;
    
    ctx.lineTo(0, canvas.height - puddleHeight);
    for (let x = 0; x <= canvas.width; x += 10) {
      const angle = (x / canvas.width) * waveCount * Math.PI + time;
      const y = canvas.height - puddleHeight + Math.sin(angle) * waveHeight;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(canvas.width, canvas.height);
    ctx.closePath();
    
    // Gradient blue puddle
    const grad = ctx.createLinearGradient(0, canvas.height - puddleHeight - 20, 0, canvas.height);
    grad.addColorStop(0, 'rgba(6, 182, 212, 0.4)');
    grad.addColorStop(1, 'rgba(99, 102, 241, 0.8)');
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // Update & Draw Tears
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    
    // Physics
    p.vy += gravity;
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;
    p.alpha = Math.max(0, p.life);

    // Collision with bottom screen boundary
    const bottomLimit = canvas.height - puddleHeight;
    if (p.y >= bottomLimit) {
      // Create splatters
      spawnSplashes(p.x, bottomLimit, p.radius);
      // Grow puddle
      puddleHeight = Math.min(100, puddleHeight + p.radius * 0.25);
      // Remove tear
      particles.splice(i, 1);
      continue;
    }

    // Fade out / death
    if (p.alpha <= 0) {
      particles.splice(i, 1);
      continue;
    }

    // Draw Teardrop shape
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - p.radius * 1.5);
    ctx.quadraticCurveTo(p.x + p.radius, p.y, p.x + p.radius, p.y + p.radius);
    ctx.arc(p.x, p.y + p.radius, p.radius, 0, Math.PI);
    ctx.quadraticCurveTo(p.x - p.radius, p.y, p.x, p.y - p.radius * 1.5);
    ctx.closePath();

    const pGrad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.radius * 1.5);
    pGrad.addColorStop(0, `rgba(186, 230, 253, ${p.alpha})`); // light sky blue core
    pGrad.addColorStop(0.5, `rgba(14, 165, 233, ${p.alpha * 0.8})`); // deep sky blue
    pGrad.addColorStop(1, `rgba(3, 105, 161, 0)`); // alpha transparent edge
    ctx.fillStyle = pGrad;
    ctx.fill();
  }

  // Update & Draw Splash Particles
  for (let i = splashParticles.length - 1; i >= 0; i--) {
    const sp = splashParticles[i];
    
    sp.vy += gravity;
    sp.x += sp.vx;
    sp.y += sp.vy;
    sp.alpha -= 0.03;

    if (sp.alpha <= 0) {
      splashParticles.splice(i, 1);
      continue;
    }

    // Draw small splash bubble
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(14, 165, 233, ${sp.alpha})`;
    ctx.fill();
  }

  requestAnimationFrame(gameLoop);
}

// Splashes when tear hits the ground
function spawnSplashes(x, y, radius) {
  const count = 4 + Math.floor(Math.random() * 3);
  for (let i = 0; i < count; i++) {
    splashParticles.push({
      x: x,
      y: y,
      vx: (Math.random() * 4 - 2),
      vy: -1.5 - Math.random() * 3,
      radius: radius * 0.35,
      alpha: 0.9
    });
  }
}

// Stats & state slowly updating (crying recovery, speed check)
function slowUpdate() {
  const now = Date.now();

  // Decay crying intensity slowly over time
  if (stats.cryIntensity > 0) {
    stats.cryIntensity = Math.max(0, stats.cryIntensity - 1);
    updateUI();
  }

  // Calculate slaps per second in real-time
  slapTimestamps = slapTimestamps.filter(t => now - t < 1000);
  const slapsPerSecond = slapTimestamps.length;
  statSlapSpeed.textContent = slapsPerSecond.toFixed(1);

  // Check passive speed-based achievements
  checkAchievements();
}

// Update DOM elements based on state
function updateUI() {
  statTotalSlaps.textContent = stats.totalSlaps;
  statCryIntensity.textContent = stats.cryIntensity;
  cryIntensityBar.style.width = `${stats.cryIntensity}%`;

  // Calculate Rank Title
  let currentRank = RANKS[0].title;
  let nextRankLimit = RANKS[1].limit;
  let nextRankTitle = RANKS[1].title;

  for (let i = 0; i < RANKS.length; i++) {
    if (stats.totalSlaps >= RANKS[i].limit) {
      currentRank = RANKS[i].title;
      if (i + 1 < RANKS.length) {
        nextRankLimit = RANKS[i + 1].limit;
        nextRankTitle = RANKS[i + 1].title;
      } else {
        nextRankLimit = -1; // max rank reached
      }
    }
  }

  rankBadge.textContent = currentRank;
  if (nextRankLimit !== -1) {
    const remaining = nextRankLimit - stats.totalSlaps;
    rankNext.textContent = `${remaining} slap${remaining > 1 ? 's' : ''} to unlock "${nextRankTitle}"`;
  } else {
    rankNext.textContent = "Max rank reached! You are god.";
  }
}

// Achievements checking logic
function checkAchievements() {
  ACHIEVEMENTS.forEach(ach => {
    if (!stats.unlockedAchievements.includes(ach.id)) {
      if (ach.req(stats)) {
        // Unlock achievement
        stats.unlockedAchievements.push(ach.id);
        saveData();
        
        // Visual Unlock
        const el = document.getElementById(ach.id);
        if (el) {
          el.className = 'achievement-item unlocked';
        }
        
        showAchievementUnlockNotification(ach.title, ach.desc);
      }
    } else {
      // Visually unlock on page load
      const el = document.getElementById(ach.id);
      if (el && !el.classList.contains('unlocked')) {
        el.className = 'achievement-item unlocked';
      }
    }
  });
}

// Overlay notification toaster
function showAchievementUnlockNotification(title, desc) {
  const toaster = document.createElement('div');
  toaster.style.position = 'fixed';
  toaster.style.bottom = '20px';
  toaster.style.right = '20px';
  toaster.style.backgroundColor = 'var(--bg-secondary)';
  toaster.style.border = '2px solid var(--accent-green)';
  toaster.style.boxShadow = '0 0 15px rgba(16, 185, 129, 0.4)';
  toaster.style.borderRadius = '12px';
  toaster.style.padding = '1rem';
  toaster.style.display = 'flex';
  toaster.style.gap = '0.75rem';
  toaster.style.alignItems = 'center';
  toaster.style.zIndex = '2000';
  toaster.style.animation = 'pop-impact 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards';
  toaster.style.transform = 'translateY(0) scale(1)';
  
  // Custom slide-up animation overriding pop-impact for toaster
  toaster.animate([
    { transform: 'translateY(100px) scale(0.8)', opacity: 0 },
    { transform: 'translateY(0) scale(1)', opacity: 1 }
  ], {
    duration: 350,
    easing: 'cubic-bezier(0.175, 0.885, 0.32, 1.275)',
    fill: 'forwards'
  });

  toaster.innerHTML = `
    <div style="font-size: 2rem;">🏆</div>
    <div>
      <div style="font-weight: 700; color: var(--text-primary); font-size: 0.95rem;">ACHIEVEMENT UNLOCKED!</div>
      <div style="font-weight: 600; color: var(--accent-green); font-size: 1.1rem; margin: 0.1rem 0;">${title}</div>
      <div style="color: var(--text-secondary); font-size: 0.8rem;">${desc}</div>
    </div>
  `;
  
  document.body.appendChild(toaster);
  
  // Play sound if AudioContext exists
  initAudio();
  if (audioCtx) {
    const time = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(523.25, time); // C5
    osc.frequency.setValueAtTime(659.25, time + 0.1); // E5
    osc.frequency.setValueAtTime(783.99, time + 0.2); // G5
    osc.frequency.setValueAtTime(1046.50, time + 0.3); // C6
    
    gain.gain.setValueAtTime(0.15 * soundVolume, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + 0.5);
    
    osc.start(time);
    osc.stop(time + 0.5);
  }

  setTimeout(() => {
    // Fade out animation
    toaster.animate([
      { transform: 'translateY(0) scale(1)', opacity: 1 },
      { transform: 'translateY(-20px) scale(0.9)', opacity: 0 }
    ], {
      duration: 300,
      fill: 'forwards'
    }).onfinish = () => toaster.remove();
  }, 4000);
}

// Start everything
init();
