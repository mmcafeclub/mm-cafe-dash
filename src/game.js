/**
 * MM Cafe Dash — Stage 3 Arcade Edition Engine
 * - True 16:9 (1280x720) uniformly scaled stage (desktop + mobile landscape ready)
 * - Smash Bros / Street Fighter style character select with Hero Key Art
 * - 5-Stage Campaign Map with saved star ratings & progressive tables/menu/guests/reorders
 * - Zero-text diegetic icon bubbles + Stage 1 bouncing golden guide arrows (8-year-old proof!)
 * - Flying order tickets, flying gold coin arcs, Super Cut-In banner, confetti bursts, and celebratory Stage Clear
 */

import {
  GAME_TITLE,
  STAGE_W,
  STAGE_H,
  CHARACTERS,
  CHARACTER_MAP,
  MENU,
  GUEST_TYPES,
  HEART_DRAIN,
  LEVELS,
  LEVEL_MAP,
  RULES,
  LAYOUT,
} from './config.js';
import {
  preloadAllAssets,
  pickWalkDirection,
  drawCharacterFrame,
  drawRoundedRect,
  drawHeldTray,
  drawActionBubble,
  drawGuideArrow,
  drawDishIcon,
  drawGuestAvatar,
  drawHeartMeter,
  drawHeartShape,
  drawStarShape,
  drawSpeechBubble,
} from './sprites.js';
import { sound } from './audio.js';
import {
  loadProgress,
  saveLevelResult,
  fetchTop10,
  submitScore,
} from './leaderboard.js';

const SKIN_TONES = ['#fce2ce', '#f4d1b6', '#e7bc99', '#fad9c1'];
const HAIR_TONES = ['#362925', '#5a4033', '#23202a', '#7c5339', '#4c3e52'];
const SHIRT_TONES = ['#5a7d9a', '#8c6a7c', '#6a8e7f', '#a67b5b', '#6d7588', '#b4656f'];
const HAIR_STYLES = ['short', 'bob', 'bun'];
const CONFETTI_COLORS = ['#ffc837', '#e63950', '#38bdf8', '#22c55e', '#fb923c', '#ffffff'];

const WALK_SHOWCASE = [
  { anim: 'walk_s', flipX: false },
  { anim: 'walk_se', flipX: false },
  { anim: 'walk_e', flipX: false },
  { anim: 'walk_ne', flipX: false },
  { anim: 'walk_n', flipX: false },
  { anim: 'walk_ne', flipX: true },
  { anim: 'walk_e', flipX: true },
  { anim: 'walk_se', flipX: true },
];

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const dom = {
  viewport: document.getElementById('viewport'),
  stageRoot: document.getElementById('stage-root'),
  rotatePill: document.getElementById('rotate-pill'),

  // Screens
  screenSelect: document.getElementById('screen-select'),
  screenStages: document.getElementById('screen-stages'),
  screenPlay: document.getElementById('screen-play'),

  // Fighter Select
  heroBgSlash: document.getElementById('hero-bg-slash'),
  heroWatermark: document.getElementById('hero-watermark'),
  heroArtImg: document.getElementById('hero-art-img'),
  heroQuote: document.getElementById('hero-quote'),
  selectChibiCanvas: document.getElementById('select-chibi-canvas'),
  heroRoleTag: document.getElementById('hero-role-tag'),
  heroName: document.getElementById('hero-name'),
  heroStatBars: document.getElementById('hero-stat-bars'),
  heroSuperIcon: document.getElementById('hero-super-icon'),
  heroSuperName: document.getElementById('hero-super-name'),
  rosterList: document.getElementById('roster-list'),
  btnToStages: document.getElementById('btn-to-stages'),
  btnSelLb: document.getElementById('btn-sel-lb'),
  btnSelBgm: document.getElementById('btn-sel-bgm'),
  btnSelSfx: document.getElementById('btn-sel-sfx'),

  // Stage Map
  btnBackStaff: document.getElementById('btn-back-staff'),
  stagesBust: document.getElementById('stages-bust'),
  totalStarsCount: document.getElementById('total-stars-count'),
  btnStagesLb: document.getElementById('btn-stages-lb'),
  stageCardsRow: document.getElementById('stage-cards-row'),
  stageSelCode: document.getElementById('stage-sel-code'),
  stageSelTitle: document.getElementById('stage-sel-title'),
  stageSelTargets: document.getElementById('stage-sel-targets'),
  btnLaunchStage: document.getElementById('btn-launch-stage'),

  // Play HUD
  hudBust: document.getElementById('hud-bust'),
  hudScore: document.getElementById('hud-score'),
  hudStarFill: document.getElementById('hud-star-fill'),
  hudPins: [
    document.getElementById('hud-pin-1'),
    document.getElementById('hud-pin-2'),
    document.getElementById('hud-pin-3'),
  ],
  hudStagePill: document.getElementById('hud-stage-pill'),
  hudTimerPill: document.getElementById('hud-timer-pill'),
  hudTimer: document.getElementById('hud-timer'),
  hudComboPop: document.getElementById('hud-combo-pop'),
  hudHearts: document.getElementById('hud-hearts'),
  btnHudBgm: document.getElementById('btn-hud-bgm'),
  btnHudSfx: document.getElementById('btn-hud-sfx'),
  btnHudPause: document.getElementById('btn-hud-pause'),
  trayOrbs: [
    document.getElementById('tray-slot-0'),
    document.getElementById('tray-slot-1'),
  ],
  btnSuper: document.getElementById('btn-super'),
  superRingArc: document.getElementById('super-ring-arc'),
  superOrbIcon: document.getElementById('super-orb-icon'),
  superOrbPct: document.getElementById('super-orb-pct'),
  bannerLayer: document.getElementById('banner-layer'),
  bannerText: document.getElementById('banner-text'),
  superCutin: document.getElementById('super-cutin'),
  cutinHero: document.getElementById('cutin-hero'),
  cutinChar: document.getElementById('cutin-char'),
  cutinMove: document.getElementById('cutin-move'),

  // Overlays
  overlayPause: document.getElementById('overlay-pause'),
  btnResume: document.getElementById('btn-resume'),
  btnPauseRetry: document.getElementById('btn-pause-retry'),
  btnPauseStages: document.getElementById('btn-pause-stages'),
  btnPauseStaff: document.getElementById('btn-pause-staff'),

  overlayResults: document.getElementById('overlay-results'),
  resultsRibbon: document.getElementById('results-ribbon'),
  resultsHeroImg: document.getElementById('results-hero-img'),
  resStars: [
    document.getElementById('res-star-1'),
    document.getElementById('res-star-2'),
    document.getElementById('res-star-3'),
  ],
  newBestPill: document.getElementById('new-best-pill'),
  resScoreNum: document.getElementById('res-score-num'),
  resServed: document.getElementById('res-served'),
  resTips: document.getElementById('res-tips'),
  resChain: document.getElementById('res-chain'),
  scoreSubmitForm: document.getElementById('score-submit-form'),
  playerNameInput: document.getElementById('player-name-input'),
  btnSubmitScore: document.getElementById('btn-submit-score'),
  submitFeedback: document.getElementById('submit-feedback'),
  btnNextStage: document.getElementById('btn-next-stage'),
  btnResRetry: document.getElementById('btn-res-retry'),
  btnResStages: document.getElementById('btn-res-stages'),

  overlayLb: document.getElementById('overlay-leaderboard'),
  btnCloseLb: document.getElementById('btn-close-lb'),
  lbFilterRow: document.getElementById('lb-filter-row'),
  lbList: document.getElementById('lb-list'),
};

let activeScreen = 'select'; // 'select' | 'stages' | 'play'
let selectedCharId = 'hanna';
let selectedLevelId = 1;
let lbFilter = 'all';
let lastSubmittedId = null;

// One-time visual guide flags (zero-text Stage 1 onboarding)
const seenTips = { seat: false, order: false, pickup: false, serve: false, check: false, clear: false, drop: false };

let gameState = null;
let rafId = null;
let lastFrameTime = 0;
let uiClock = 0;
let hoverTarget = null;
let draggingQueueId = null;
let dragPos = { x: 0, y: 0 };
let pointerDownPos = { x: 0, y: 0 };
let pointerMovedEnough = false;
let uidCounter = 1;
let quoteTimeout = null;
let cutinTimeout = null;
let bannerTimeout = null;
let resultTimers = [];
let trayRenderSig = '';

function nextId() { return uidCounter++; }
function randChoice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function randRange(min, max) { return min + Math.random() * (max - min); }
function randInt(min, max) { return Math.floor(min + Math.random() * (max - min + 1)); }
function lerp(a, b, t) { return a + (b - a) * t; }

function samplePacing(pacing, progress) {
  const p = Math.max(0, Math.min(1, progress));
  for (let i = 0; i < pacing.length - 1; i++) {
    const [p0, v0] = pacing[i];
    const [p1, v1] = pacing[i + 1];
    if (p >= p0 && p <= p1) {
      return lerp(v0, v1, (p - p0) / Math.max(0.0001, p1 - p0));
    }
  }
  return pacing[pacing.length - 1][1];
}

function pickWeighted(weights) {
  const entries = Object.entries(weights);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = Math.random() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r <= 0) return k;
  }
  return entries[0][0];
}

function createMember() {
  return {
    skinColor: randChoice(SKIN_TONES),
    hairColor: randChoice(HAIR_TONES),
    shirtColor: randChoice(SHIRT_TONES),
    hairStyle: randChoice(HAIR_STYLES),
  };
}

/* =========================================================================
 * 16:9 Uniform Responsive Stage Scaling (Mobile Landscape + Desktop)
 * ========================================================================= */

function fitStageToViewport() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const scale = Math.min(vw / STAGE_W, vh / STAGE_H);
  dom.stageRoot.style.transform = `translate(-50%, -50%) scale(${scale})`;

  const isPortraitPhone = vh > vw && vw < 680;
  dom.rotatePill.classList.toggle('hidden', !isPortraitPhone);
}

function setupHiDPICanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = STAGE_W * dpr;
  canvas.height = STAGE_H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/* =========================================================================
 * Audio Button Sync
 * ========================================================================= */

function syncAudioButtons() {
  const sfxOff = sound.sfxMuted;
  const bgmOff = sound.bgmMuted;
  [dom.btnSelSfx, dom.btnHudSfx].forEach((b) => {
    b.classList.toggle('muted', sfxOff);
    b.textContent = sfxOff ? '🔇' : '🔊';
  });
  [dom.btnSelBgm, dom.btnHudBgm].forEach((b) => {
    b.classList.toggle('muted', bgmOff);
    b.textContent = bgmOff ? '♪̸' : '♪';
  });
}

function toggleSfx() {
  sound.unlock();
  sound.setSfxMuted(!sound.sfxMuted);
  syncAudioButtons();
  if (!sound.sfxMuted) sound.click();
}

function toggleBgm() {
  sound.unlock();
  sound.setBgmMuted(!sound.bgmMuted);
  syncAudioButtons();
}

/* =========================================================================
 * Screen Navigation & Fighter Select
 * ========================================================================= */

function applyCharacterTheme(ch) {
  const root = document.documentElement.style;
  root.setProperty('--hero-accent', ch.accent);
  root.setProperty('--hero-light', ch.accentLight);
  root.setProperty('--hero-dark', ch.accentDark);
}

function buildRoster() {
  dom.rosterList.innerHTML = '';
  for (const ch of CHARACTERS) {
    const card = document.createElement('button');
    card.type = 'button';
    card.id = `roster-${ch.id}`;
    card.className = `roster-card${ch.id === selectedCharId ? ' selected' : ''}`;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(ch.id === selectedCharId));
    card.style.setProperty('--card-accent', ch.accent);
    card.style.setProperty('--card-light', ch.accentLight);
    card.innerHTML = `
      <span class="roster-p1">1P</span>
      <div class="roster-bust-wrap">
        <img src="${ch.bustArt}" alt="${ch.displayName}" class="roster-bust" />
      </div>
      <div class="roster-meta">
        <span class="roster-name">${ch.name}</span>
        <span class="roster-tag">${ch.roleTag}</span>
        <span class="roster-super-mini">${ch.special.icon} ${ch.special.name}</span>
      </div>
    `;
    card.addEventListener('click', () => {
      sound.unlock();
      if (selectedCharId !== ch.id) {
        sound.select();
        selectCharacter(ch.id, true);
      } else {
        sound.click();
        showHeroQuote(ch);
      }
    });
    dom.rosterList.appendChild(card);
  }
  selectCharacter(selectedCharId, false);
}

function showHeroQuote(ch) {
  clearTimeout(quoteTimeout);
  dom.heroQuote.textContent = randChoice(ch.lines.select);
  dom.heroQuote.classList.remove('hidden');
  quoteTimeout = setTimeout(() => dom.heroQuote.classList.add('hidden'), 1500);
}

function selectCharacter(charId, animate = true) {
  const ch = CHARACTER_MAP[charId];
  if (!ch) return;
  selectedCharId = charId;
  applyCharacterTheme(ch);

  for (const item of CHARACTERS) {
    const el = document.getElementById(`roster-${item.id}`);
    if (el) {
      const on = item.id === charId;
      el.classList.toggle('selected', on);
      el.setAttribute('aria-checked', String(on));
    }
  }

  dom.heroWatermark.textContent = ch.name;
  dom.heroRoleTag.textContent = ch.roleTag;
  dom.heroName.textContent = ch.name;
  dom.heroSuperIcon.textContent = ch.special.icon;
  dom.heroSuperName.textContent = ch.special.name;

  dom.heroArtImg.classList.remove('enter');
  dom.heroArtImg.src = ch.heroArt;
  dom.heroArtImg.alt = ch.displayName;
  if (animate) {
    void dom.heroArtImg.offsetWidth;
    dom.heroArtImg.classList.add('enter');
    showHeroQuote(ch);
  }

  // Visual stat pips (no reading needed)
  const statDefs = [
    { icon: '⚡', label: 'SPEED', val: ch.pips.speed },
    { icon: '★', label: 'TIPS', val: ch.pips.tips },
    { icon: '♥', label: 'CHARM', val: ch.pips.service },
  ];
  dom.heroStatBars.innerHTML = statDefs
    .map((s) => `
      <div class="stat-row">
        <span class="stat-ic">${s.icon}</span>
        <span class="stat-lbl">${s.label}</span>
        <div class="stat-pips">
          ${[1, 2, 3, 4, 5].map((i) => `<span class="stat-pip${i <= s.val ? ' on' : ''}"></span>`).join('')}
        </div>
      </div>
    `)
    .join('');

  dom.stagesBust.src = ch.bustArt;
  dom.hudBust.src = ch.bustArt;
}

function renderSelectChibi(t) {
  if (activeScreen !== 'select') return;
  const cv = dom.selectChibiCanvas;
  const c = cv.getContext('2d');
  c.clearRect(0, 0, cv.width, cv.height);
  c.fillStyle = 'rgba(0,0,0,0.22)';
  c.beginPath();
  c.ellipse(55, 108, 22, 6, 0, 0, Math.PI * 2);
  c.fill();
  const dir = WALK_SHOWCASE[Math.floor(t * 0.85) % WALK_SHOWCASE.length];
  const frame = Math.floor(t * 6) % 3;
  drawCharacterFrame(c, selectedCharId, dir.anim, frame, 55, 109, 102, dir.flipX);
}

/* =========================================================================
 * 5-Stage Campaign Map
 * ========================================================================= */

function buildStageMap() {
  const prog = loadProgress();
  let totalStars = 0;
  let firstUnclear = null;
  for (const lv of LEVELS) {
    const earned = prog.stars[lv.id] || 0;
    totalStars += earned;
    if (earned === 0 && firstUnclear === null) firstUnclear = lv.id;
  }
  dom.totalStarsCount.textContent = String(totalStars);
  dom.stagesBust.src = CHARACTER_MAP[selectedCharId].bustArt;

  dom.stageCardsRow.innerHTML = '';
  for (const lv of LEVELS) {
    const earned = prog.stars[lv.id] || 0;
    const isNext = firstUnclear === lv.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `stage-node-${lv.id}`;
    btn.className = `stage-node${lv.id === selectedLevelId ? ' selected' : ''}`;
    btn.innerHTML = `
      ${isNext ? '<span class="stage-next-tag">NEXT!</span>' : ''}
      <div class="stage-num-badge">${lv.id}</div>
      <canvas class="stage-dish-canvas" width="72" height="64" data-dish="${lv.featureIcon}"></canvas>
      <div class="stage-node-title">${lv.title}</div>
      <span class="stage-node-chip">${lv.badge}</span>
      <div class="stage-stars">
        ${[1, 2, 3].map((i) => `<span class="stage-star${i <= earned ? ' on' : ''}">★</span>`).join('')}
      </div>
    `;
    btn.addEventListener('click', () => {
      sound.unlock();
      sound.select();
      selectStage(lv.id);
    });
    btn.addEventListener('dblclick', () => {
      sound.unlock();
      selectStage(lv.id);
      launchStage(lv.id);
    });
    dom.stageCardsRow.appendChild(btn);

    const dcv = btn.querySelector('.stage-dish-canvas');
    const dctx = dcv.getContext('2d');
    drawDishIcon(dctx, lv.featureIcon, 36, 36, 1.55);
  }
  selectStage(selectedLevelId);
}

function selectStage(levelId) {
  const lv = LEVEL_MAP[levelId];
  if (!lv) return;
  selectedLevelId = levelId;
  for (const item of LEVELS) {
    const el = document.getElementById(`stage-node-${item.id}`);
    if (el) el.classList.toggle('selected', item.id === levelId);
  }
  dom.stageSelCode.textContent = lv.code;
  dom.stageSelTitle.textContent = lv.title;
  dom.stageSelTargets.textContent = `★ ${lv.stars[0].toLocaleString()} · ★★ ${lv.stars[1].toLocaleString()} · ★★★ ${lv.stars[2].toLocaleString()}`;
}

function showScreen(name) {
  activeScreen = name;
  dom.screenSelect.classList.toggle('hidden', name !== 'select');
  dom.screenStages.classList.toggle('hidden', name !== 'stages');
  dom.screenPlay.classList.toggle('hidden', name !== 'play');
  dom.overlayPause.classList.add('hidden');
  dom.overlayResults.classList.add('hidden');
  if (name === 'stages') buildStageMap();
  if (name !== 'play') sound.stopBgm();
}

/* =========================================================================
 * Gameplay State & Stage Launch
 * ========================================================================= */

function createGameState(levelId) {
  const ch = CHARACTER_MAP[selectedCharId];
  const lv = LEVEL_MAP[levelId];
  const activeSet = new Set(lv.activeTables);

  return {
    phase: 'countdown', // 'countdown' | 'playing' | 'closing' | 'paused' | 'ended'
    countdown: 2.6,
    lastCountNum: 4,
    elapsed: 0,
    timeLeft: lv.duration,
    closingLeft: RULES.closingGrace,
    score: 0,
    displayScore: 0,
    tipScore: 0,
    starsReached: 0,
    servedGuests: 0,
    reordersServed: 0,
    reputation: RULES.reputation,
    chainType: null,
    chainCount: 1,
    maxChain: 1,
    specialCharge: 0,
    specialTimer: 0,
    shakeTimer: 0,
    hitFlashTimer: 0,
    spawnTimer: lv.firstArrival,
    selectedQueueId: null,
    scoreSubmitted: false,
    character: ch,
    level: lv,

    waitress: {
      x: LAYOUT.spawn.x,
      y: LAYOUT.spawn.y,
      anim: 'idle_front',
      flipX: false,
      dir: 'S',
      moving: false,
      walkPhase: 0,
      poseTimer: 0,
      poseAnim: null,
      speech: null,
      hands: [],
      actionQueue: [],
      currentAction: null,
      taskTimer: 0,
      taskDuration: 0,
      dustTimer: 0,
    },

    queue: [],
    walkingGuests: [],
    flyingTickets: [],
    flyingCoins: [],
    kitchenQueue: [],
    kitchenSlots: LAYOUT.kitchen.slots.map((slot, idx) => ({
      idx,
      x: slot.x,
      y: slot.y,
      stand: slot.stand,
      state: 'empty',
      itemId: null,
      tableId: null,
      isReorder: false,
      cookTimer: 0,
      cookDuration: 0,
      pulse: 0,
    })),

    tables: LAYOUT.tables
      .filter((t) => activeSet.has(t.id))
      .map((cfg) => ({
        ...cfg,
        state: 'empty', // empty | walking_in | browsing | ready_order | waiting_food | eating | ready_reorder | ready_check | dirty
        group: null,
        orderItemId: null,
        isReorderOrder: false,
        reordersDone: 0,
        menuTimer: 0,
        eatTimer: 0,
        eatDuration: 1,
        hearts: 5,
        maxHearts: 5,
        pulseTimer: 0,
        billAmount: 0,
      })),

    floatingTexts: [],
    particles: [],
    confetti: [],
  };
}

function showBanner(text, duration = 0.7) {
  clearTimeout(bannerTimeout);
  dom.bannerText.textContent = text;
  dom.bannerLayer.classList.remove('hidden');
  // Re-trigger pop animation
  dom.bannerText.style.animation = 'none';
  void dom.bannerText.offsetWidth;
  dom.bannerText.style.animation = '';
  bannerTimeout = setTimeout(() => dom.bannerLayer.classList.add('hidden'), duration * 1000);
}

function launchStage(levelId) {
  sound.unlock();
  sound.confirm();
  clearResultTimers();
  trayRenderSig = '';
  selectedLevelId = levelId;
  gameState = createGameState(levelId);

  const ch = gameState.character;
  const lv = gameState.level;
  applyCharacterTheme(ch);

  // Position star pins accurately along the HUD score bar
  const maxS = lv.stars[2];
  dom.hudPins[0].style.left = `${Math.round((lv.stars[0] / maxS) * 100)}%`;
  dom.hudPins[1].style.left = `${Math.round((lv.stars[1] / maxS) * 100)}%`;
  dom.hudPins[2].style.left = '98%';
  dom.hudPins.forEach((p) => p.classList.remove('lit'));

  dom.hudBust.src = ch.bustArt;
  dom.hudStagePill.textContent = lv.code;
  dom.superOrbIcon.textContent = ch.special.icon;
  dom.cutinHero.src = ch.heroArt;
  dom.cutinChar.textContent = ch.name;
  dom.cutinMove.textContent = `${ch.special.name}!`;

  showScreen('play');
  updateHUD(true);
  sound.startBgm(120 + (lv.id - 1) * 5);
}

/* =========================================================================
 * Juice Helpers (Coins, Tickets, Confetti, Voice, Score)
 * ========================================================================= */

function sayLine(cat, duration = 1.35) {
  const list = gameState?.character.lines[cat];
  if (!list || !list.length) return;
  gameState.waitress.speech = { text: randChoice(list), timer: duration };
}

function holdPose(animName, duration = 0.5) {
  gameState.waitress.poseAnim = animName;
  gameState.waitress.poseTimer = duration;
}

function addFloat(x, y, text, color = '#1e1b24', size = 19) {
  gameState.floatingTexts.push({ x, y, text, color, size, life: 1.0, maxLife: 1.0, vy: -44 });
}

function spawnParticles(x, y, count, kind = 'sparkle', color = '#ffc837') {
  for (let i = 0; i < count; i++) {
    const a = randRange(0, Math.PI * 2);
    const spd = kind === 'dust' ? randRange(14, 34) : randRange(44, 125);
    gameState.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - (kind === 'heart' ? 36 : 16),
      size: kind === 'heart' ? randRange(6, 9) : randRange(4.5, 8),
      color,
      kind,
      life: randRange(0.42, 0.82),
      maxLife: 0.82,
    });
  }
}

function spawnConfetti(cx, cy, count = 28) {
  for (let i = 0; i < count; i++) {
    const a = randRange(-Math.PI * 0.9, -Math.PI * 0.1);
    const spd = randRange(120, 320);
    gameState.confetti.push({
      x: cx + randRange(-20, 20),
      y: cy,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      rot: randRange(0, Math.PI * 2),
      vrot: randRange(-9, 9),
      w: randRange(7, 12),
      h: randRange(4, 7),
      color: randChoice(CONFETTI_COLORS),
      life: randRange(0.9, 1.5),
    });
  }
}

function launchFlyingCoins(x, y, count = 5) {
  for (let i = 0; i < count; i++) {
    gameState.flyingCoins.push({
      sx: x + randRange(-18, 18),
      sy: y + randRange(-12, 12),
      tx: 168,
      ty: 30,
      t: -i * 0.06,
      dur: 0.52,
    });
  }
}

function addCharge(kind) {
  if (!gameState || gameState.specialTimer > 0) return;
  gameState.specialCharge = Math.min(100, gameState.specialCharge + (RULES.specialCharge[kind] || 7));
}

function advanceChain(type, x, y) {
  if (gameState.chainType === type) {
    gameState.chainCount = Math.min(5, gameState.chainCount + 1);
  } else {
    gameState.chainType = type;
    gameState.chainCount = 1;
  }
  if (gameState.chainCount > gameState.maxChain) gameState.maxChain = gameState.chainCount;
  if (gameState.chainCount >= 2) {
    const bonus = (gameState.chainCount - 1) * RULES.score.chainStep;
    grantPoints(bonus, 0, x, y - 24, `×${gameState.chainCount}`);
  }
}

function grantPoints(base, tip, x, y, prefix = '') {
  const b = Math.round(base);
  const t = Math.round(tip);
  gameState.tipScore += Math.max(0, t);
  gameState.score = Math.max(0, gameState.score + b + t);

  const total = b + t;
  const label = prefix ? `${prefix} ${total >= 0 ? '+' : ''}${total}` : `${total >= 0 ? '+' : ''}${total}`;
  addFloat(x, y, label, total < 0 ? '#e63950' : (t > 20 ? '#d98a00' : '#1ea968'), total >= 100 ? 22 : 17);

  // Live 1★ / 2★ / 3★ pop celebrations!
  const thresholds = gameState.level.stars;
  for (let s = gameState.starsReached; s < 3; s++) {
    if (gameState.score >= thresholds[s]) {
      gameState.starsReached = s + 1;
      dom.hudPins[s].classList.add('lit');
      sound.starPop(s + 1);
      const pinX = 95 + (thresholds[s] / thresholds[2]) * 220;
      spawnConfetti(pinX, 56, 22);
      if (s === 2) gameState.shakeTimer = 0.22;
    }
  }
}

function restoreHearts(tbl, amt) {
  if (tbl && tbl.group) tbl.hearts = Math.min(tbl.maxHearts, tbl.hearts + amt);
}

/* =========================================================================
 * Core Diner Dash Actions (Streamlined + Zero-Text Friendly)
 * ========================================================================= */

function spawnGroup() {
  const lv = gameState.level;
  if (gameState.queue.length >= lv.maxQueue) return;

  const typeKey = pickWeighted(lv.weights);
  const spec = GUEST_TYPES[typeKey];
  const maxSeat = Math.max(2, ...gameState.tables.map((t) => t.seats));
  const minS = Math.min(spec.size[0], maxSeat);
  const maxS = Math.min(spec.size[1], maxSeat);
  const size = randInt(minS, Math.max(minS, maxS));
  const members = Array.from({ length: size }, () => createMember());
  const slot = LAYOUT.queueSlots[gameState.queue.length];

  gameState.queue.push({
    id: nextId(),
    typeKey,
    spec,
    size,
    members,
    x: LAYOUT.door.x,
    y: LAYOUT.door.y,
    targetX: slot.x,
    targetY: slot.y,
    hearts: spec.hearts,
    maxHearts: spec.hearts,
    bobSeed: Math.random() * Math.PI * 2,
    favoriteId: spec.hasFavorite ? randChoice(lv.mains) : null,
  });
  sound.arrival();
}

function shiftQueueTargets() {
  gameState.queue.forEach((g, idx) => {
    const slot = LAYOUT.queueSlots[idx];
    if (slot) {
      g.targetX = slot.x;
      g.targetY = slot.y;
    }
  });
}

function seatGroupAtTable(groupId, tableId) {
  const qIdx = gameState.queue.findIndex((g) => g.id === groupId);
  const tbl = gameState.tables.find((t) => t.id === tableId);
  if (qIdx === -1 || !tbl || tbl.state !== 'empty' || tbl.seats < gameState.queue[qIdx].size) return false;

  const [group] = gameState.queue.splice(qIdx, 1);
  shiftQueueTargets();
  if (gameState.selectedQueueId === groupId) gameState.selectedQueueId = null;
  seenTips.seat = true;

  tbl.state = 'walking_in';
  tbl.group = group;
  tbl.hearts = Math.min(group.maxHearts, group.hearts + 0.7);
  tbl.maxHearts = group.maxHearts;
  tbl.reordersDone = 0;
  tbl.orderItemId = null;
  tbl.isReorderOrder = false;
  tbl.billAmount = 0;
  tbl.pulseTimer = 0.35;

  gameState.walkingGuests.push({
    kind: 'to_seat',
    tableId: tbl.id,
    group,
    x: group.x,
    y: group.y,
    targetX: tbl.x,
    targetY: tbl.y,
    phase: 0,
  });

  sound.seat();
  holdPose('bow', 0.45);
  sayLine('welcome', 1.2);
  grantPoints(RULES.score.seat * (group.spec.vip ? 2 : 1), 0, tbl.x, tbl.y - 68);
  advanceChain('seat', tbl.x, tbl.y - 54);
  addCharge('seat');
  spawnParticles(tbl.x, tbl.y - 12, 6, 'heart', group.spec.vip ? '#ffc837' : '#e63950');
  return true;
}

function enqueueAction(action) {
  const w = gameState.waitress;
  if (w.actionQueue.length >= RULES.maxQueuedActions) return;
  const last = w.actionQueue[w.actionQueue.length - 1] || w.currentAction;
  if (last && last.type === action.type && last.targetId === action.targetId) return;
  w.actionQueue.push(action);
  sound.click();
}

function handleTableClick(tbl) {
  const w = gameState.waitress;

  if (gameState.selectedQueueId !== null && tbl.state === 'empty') {
    const g = gameState.queue.find((q) => q.id === gameState.selectedQueueId);
    if (g && tbl.seats >= g.size) {
      seatGroupAtTable(g.id, tbl.id);
      return;
    }
    if (g && g.size > tbl.seats) {
      sound.angry();
      addFloat(tbl.x, tbl.y - 46, `${g.size}P!`, '#e63950', 18);
      return;
    }
  }

  if (tbl.state === 'ready_order' || tbl.state === 'ready_reorder') {
    enqueueAction({ type: 'take_order', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
    return;
  }

  if (tbl.state === 'waiting_food') {
    const hasMatch = w.hands.some((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
    if (hasMatch) {
      enqueueAction({ type: 'serve_food', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
    }
    return;
  }

  if (tbl.state === 'ready_check') {
    enqueueAction({ type: 'collect_check', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
    return;
  }

  if (tbl.state === 'dirty') {
    const queuedBus = w.actionQueue.filter((a) => a.type === 'bus_table').length
      + (w.currentAction && w.currentAction.type === 'bus_table' ? 1 : 0);
    if (w.hands.length + queuedBus >= RULES.handSlots) {
      sound.angry();
      return;
    }
    enqueueAction({ type: 'bus_table', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
  }
}

function handleKitchenSlotClick(slot) {
  if (slot.state !== 'ready') return;
  const w = gameState.waitress;
  const queued = w.actionQueue.filter((a) => a.type === 'pickup_food').length
    + (w.currentAction && w.currentAction.type === 'pickup_food' ? 1 : 0);
  if (w.hands.length + queued >= RULES.handSlots) {
    sound.angry();
    return;
  }
  enqueueAction({ type: 'pickup_food', targetId: slot.idx, x: slot.stand.x, y: slot.stand.y });
}

function handleDishDropClick() {
  const w = gameState.waitress;
  const hasDirty = w.hands.some((h) => h.kind === 'dirty');
  const queuedBus = w.actionQueue.some((a) => a.type === 'bus_table')
    || (w.currentAction && w.currentAction.type === 'bus_table');
  if (!hasDirty && !queuedBus) return;
  enqueueAction({ type: 'drop_dishes', targetId: 'dish_drop', x: LAYOUT.dishDrop.stand.x, y: LAYOUT.dishDrop.stand.y });
}

function beginTask(action) {
  const w = gameState.waitress;
  const ch = gameState.character;
  if (action.type === 'take_order') {
    const tbl = gameState.tables.find((t) => t.id === action.targetId);
    if (!tbl || (tbl.state !== 'ready_order' && tbl.state !== 'ready_reorder')) {
      w.currentAction = null;
      return;
    }
    w.taskDuration = RULES.orderTime * ch.stats.orderTime;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'order_think';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'pickup_food') {
    w.taskDuration = RULES.pickupTime;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'reach';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'serve_food') {
    w.taskDuration = RULES.serveTime;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'serve';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'collect_check') {
    w.taskDuration = RULES.checkTime;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'bow';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'bus_table') {
    w.taskDuration = RULES.busTime * ch.stats.busTime;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'wipe';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'drop_dishes') {
    w.taskDuration = RULES.dropTime;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'reach';
    w.poseTimer = w.taskDuration;
  } else {
    finishTask(action);
    w.currentAction = null;
  }
}

function finishTask(action) {
  const w = gameState.waitress;
  const ch = gameState.character;
  const lv = gameState.level;

  if (action.type === 'take_order') {
    const tbl = gameState.tables.find((t) => t.id === action.targetId);
    if (!tbl || (tbl.state !== 'ready_order' && tbl.state !== 'ready_reorder')) return;
    seenTips.order = true;
    const isReorder = tbl.state === 'ready_reorder';
    let dishId;
    if (isReorder && lv.extras.length) dishId = randChoice(lv.extras);
    else if (tbl.group.favoriteId && lv.mains.includes(tbl.group.favoriteId)) dishId = tbl.group.favoriteId;
    else dishId = randChoice(lv.mains);

    tbl.orderItemId = dishId;
    tbl.isReorderOrder = isReorder;
    tbl.state = 'waiting_food';
    restoreHearts(tbl, 0.9);

    // Send a glowing flying ticket arc straight to Kitchen Pass!
    const targetSlot = gameState.kitchenSlots.find((s) => s.state === 'empty') || gameState.kitchenSlots[0];
    gameState.flyingTickets.push({
      sx: w.x,
      sy: w.y - 68,
      tx: targetSlot.x,
      ty: targetSlot.y,
      t: 0,
      dur: 0.42,
      payload: { tableId: tbl.id, itemId: dishId, isReorder },
    });

    sound.order();
    holdPose('order_write', 0.42);
    sayLine('order', 1.15);
    grantPoints(RULES.score.order * (tbl.group.spec.vip ? 2 : 1), 0, tbl.x, tbl.y - 72);
    advanceChain('order', tbl.x, tbl.y - 54);
    addCharge('order');
  } else if (action.type === 'pickup_food') {
    const slot = gameState.kitchenSlots[action.targetId];
    if (!slot || slot.state !== 'ready' || w.hands.length >= RULES.handSlots) return;
    seenTips.pickup = true;
    w.hands.push({ kind: 'food', itemId: slot.itemId, tableId: slot.tableId, isReorder: slot.isReorder });
    slot.state = 'empty';
    slot.itemId = null;
    slot.tableId = null;
    slot.isReorder = false;
    sound.pickup();
    spawnParticles(slot.x, slot.y, 5, 'sparkle', '#1ea968');
    pumpKitchenQueue();
  } else if (action.type === 'serve_food') {
    const tbl = gameState.tables.find((t) => t.id === action.targetId);
    if (!tbl || tbl.state !== 'waiting_food') return;
    const hIdx = w.hands.findIndex((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
    if (hIdx === -1) return;
    w.hands.splice(hIdx, 1);
    seenTips.serve = true;

    const dish = MENU[tbl.orderItemId];
    const isFav = tbl.group.favoriteId === tbl.orderItemId;
    const isReorder = tbl.isReorderOrder;
    tbl.billAmount += dish.price;
    tbl.state = 'eating';
    tbl.eatDuration = randRange(tbl.group.spec.eat[0], tbl.group.spec.eat[1]) * (isReorder ? 0.7 : 1.0);
    tbl.eatTimer = tbl.eatDuration;
    tbl.pulseTimer = 0.4;

    restoreHearts(tbl, 1.0 + ch.stats.serveHearts);
    if (isReorder) gameState.reordersServed += 1;

    holdPose('serve', 0.52);
    sayLine('serve', 1.3);
    sound.serve(gameState.chainCount);
    advanceChain('serve', tbl.x, tbl.y - 56);
    addCharge('serve');
    grantPoints(Math.round(dish.price * 0.45), isFav ? 50 : 0, tbl.x, tbl.y - 74, isFav ? '♥' : '');
    spawnParticles(tbl.x, tbl.y - 18, isFav ? 12 : 8, 'heart', tbl.group.spec.vip ? '#ffc837' : '#e63950');
  } else if (action.type === 'collect_check') {
    const tbl = gameState.tables.find((t) => t.id === action.targetId);
    if (!tbl || tbl.state !== 'ready_check') return;
    seenTips.check = true;

    const ratio = Math.max(0, Math.min(1, tbl.hearts / tbl.maxHearts));
    const sparkleBonus = ch.special.id === 'sparkle' && gameState.specialTimer > 0 ? 1.3 : 1.0;
    const tipMult = tbl.group.spec.tip * ch.stats.tip * sparkleBonus * (tbl.group.favoriteId ? RULES.favoriteTipMult : 1.0);
    const tip = Math.round(tbl.billAmount * RULES.tipRate * ratio * tipMult);

    gameState.servedGuests += tbl.group.size;
    sound.coin();
    holdPose('bow', 0.5);
    sayLine('check', 1.25);
    launchFlyingCoins(tbl.x, tbl.y - 18, tbl.group.spec.vip ? 8 : 5);
    grantPoints(tbl.billAmount, tip, tbl.x, tbl.y - 74, tbl.group.spec.vip ? 'VIP' : '');
    advanceChain('check', tbl.x, tbl.y - 52);
    addCharge('check');
    spawnParticles(tbl.x, tbl.y - 18, 10, 'star', '#ffc837');

    gameState.walkingGuests.push({
      kind: 'to_exit',
      group: tbl.group,
      x: tbl.x,
      y: tbl.y,
      targetX: LAYOUT.door.x,
      targetY: LAYOUT.door.y,
      phase: 0,
    });
    tbl.state = 'dirty';
    tbl.group = null;
    tbl.orderItemId = null;
    tbl.billAmount = 0;
  } else if (action.type === 'bus_table') {
    const tbl = gameState.tables.find((t) => t.id === action.targetId);
    if (!tbl || tbl.state !== 'dirty' || w.hands.length >= RULES.handSlots) return;
    seenTips.clear = true;
    w.hands.push({ kind: 'dirty', itemId: 'dirty', tableId: tbl.id });
    tbl.state = 'empty';
    tbl.pulseTimer = 0.28;
    sound.bus();
    holdPose('wipe', 0.35);
    sayLine('bus', 1.1);
    grantPoints(RULES.score.bus, 0, tbl.x, tbl.y - 54);
    advanceChain('bus', tbl.x, tbl.y - 38);
    addCharge('bus');
    spawnParticles(tbl.x, tbl.y - 8, 7, 'sparkle', '#38bdf8');
  } else if (action.type === 'drop_dishes') {
    const dirtyCount = w.hands.filter((h) => h.kind === 'dirty').length;
    if (dirtyCount === 0) return;
    seenTips.drop = true;
    w.hands = w.hands.filter((h) => h.kind !== 'dirty');
    const isDouble = dirtyCount >= 2;
    sound.dump(isDouble);
    const pts = dirtyCount * RULES.score.drop + (isDouble ? RULES.score.doubleDrop : 0);
    grantPoints(pts, 0, LAYOUT.dishDrop.x + 105, LAYOUT.dishDrop.y + 124, isDouble ? '×2 BONUS!' : '');
    addCharge('drop');
    spawnParticles(LAYOUT.dishDrop.x + 105, LAYOUT.dishDrop.y + 52, isDouble ? 14 : 6, 'star', '#1ea968');
  }
}

function pumpKitchenQueue() {
  const lv = gameState.level;
  const cooking = gameState.kitchenSlots.filter((s) => s.state === 'cooking').length;
  let freeCooks = lv.cooks - cooking;

  while (freeCooks > 0 && gameState.kitchenQueue.length > 0) {
    const slot = gameState.kitchenSlots.find((s) => s.state === 'empty');
    if (!slot) break;
    const tk = gameState.kitchenQueue.shift();
    const dish = MENU[tk.itemId];
    slot.state = 'cooking';
    slot.itemId = tk.itemId;
    slot.tableId = tk.tableId;
    slot.isReorder = tk.isReorder;
    slot.cookDuration = dish.cook;
    slot.cookTimer = dish.cook;
    freeCooks -= 1;
  }
}

function triggerSuper() {
  if (!gameState || (gameState.phase !== 'playing' && gameState.phase !== 'closing')) return;
  if (gameState.specialTimer > 0 || gameState.specialCharge < 100) return;

  const ch = gameState.character;
  sound.unlock();
  sound.special();
  gameState.specialCharge = 0;
  gameState.specialTimer = ch.special.duration;
  gameState.shakeTimer = 0.25;
  holdPose('cheer', 0.9);
  sayLine('special', 1.8);

  if (ch.special.id === 'sparkle') {
    for (const g of gameState.queue) g.hearts = Math.min(g.maxHearts, g.hearts + 2);
    for (const t of gameState.tables) if (t.group) t.hearts = Math.min(t.maxHearts, t.hearts + 2);
  } else if (ch.special.id === 'kyun') {
    for (const g of gameState.queue) g.hearts = g.maxHearts;
    for (const t of gameState.tables) if (t.group) t.hearts = t.maxHearts;
  }

  // Trigger Street Fighter / Persona style SUPER cut-in ribbon!
  clearTimeout(cutinTimeout);
  dom.superCutin.classList.remove('hidden');
  const band = document.getElementById('cutin-band');
  band.style.animation = 'none';
  void band.offsetWidth;
  band.style.animation = '';
  cutinTimeout = setTimeout(() => dom.superCutin.classList.add('hidden'), 740);

  spawnConfetti(gameState.waitress.x, gameState.waitress.y - 60, 22);
  updateHUD(true);
}

function handleWalkout(x, y) {
  gameState.reputation = Math.max(0, gameState.reputation - 1);
  gameState.chainType = null;
  gameState.chainCount = 1;
  gameState.hitFlashTimer = 0.42;
  gameState.shakeTimer = 0.2;
  grantPoints(RULES.score.walkout, 0, x, y, '-1♥');
  holdPose('worried', 0.85);
  sayLine('walkout', 1.4);
  sound.angry();

  if (gameState.reputation <= 0) {
    finishStage(false);
  }
}

/* =========================================================================
 * Simulation Loop
 * ========================================================================= */

function updateSimulation(dt) {
  if (!gameState || activeScreen !== 'play') return;

  // Smooth rolling score odometer
  if (gameState.displayScore !== gameState.score) {
    const diff = gameState.score - gameState.displayScore;
    const step = Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * Math.min(1, dt * 12)));
    gameState.displayScore += step;
    if (Math.sign(gameState.score - gameState.displayScore) !== Math.sign(diff)) {
      gameState.displayScore = gameState.score;
    }
  }

  if (gameState.phase === 'paused' || gameState.phase === 'ended') {
    updateParticlesAndConfetti(dt);
    return;
  }

  // 3.. 2.. 1.. OPEN! countdown
  if (gameState.phase === 'countdown') {
    gameState.countdown -= dt;
    const num = Math.ceil(gameState.countdown);
    if (num !== gameState.lastCountNum && num >= 1 && num <= 3) {
      gameState.lastCountNum = num;
      sound.countdown(false);
      showBanner(String(num), 0.72);
    }
    if (gameState.countdown <= 0) {
      gameState.phase = 'playing';
      sound.countdown(true);
      showBanner('OPEN!', 0.75);
      spawnGroup();
    }
    updateHUD();
    return;
  }

  const ch = gameState.character;
  const lv = gameState.level;
  const heartsFrozen = ch.special.id === 'kyun' && gameState.specialTimer > 0;

  if (gameState.phase === 'playing') {
    gameState.elapsed += dt;
    gameState.timeLeft = Math.max(0, lv.duration - gameState.elapsed);
    const prog = gameState.elapsed / Math.max(1, lv.duration);

    // Subtle BGM energy boost in final 25s!
    if (gameState.timeLeft < 25) sound.setBgmTempo(134 + lv.id * 4);

    gameState.spawnTimer -= dt;
    if (gameState.spawnTimer <= 0 && gameState.queue.length < lv.maxQueue) {
      spawnGroup();
      gameState.spawnTimer = samplePacing(lv.pacing, prog) * randRange(0.88, 1.14);
    }
    if (gameState.timeLeft <= 0) {
      gameState.phase = 'closing';
      gameState.closingLeft = RULES.closingGrace;
      sound.closing();
      showBanner('LAST ORDERS!', 1.0);
    }
  } else if (gameState.phase === 'closing') {
    gameState.closingLeft -= dt;
    const anyLeft = gameState.queue.length > 0
      || gameState.tables.some((t) => t.group !== null)
      || gameState.walkingGuests.some((wg) => wg.kind === 'to_seat');
    if (!anyLeft || gameState.closingLeft <= 0) {
      finishStage(true);
      return;
    }
  }

  if (gameState.specialTimer > 0) gameState.specialTimer = Math.max(0, gameState.specialTimer - dt);
  if (gameState.hitFlashTimer > 0) gameState.hitFlashTimer = Math.max(0, gameState.hitFlashTimer - dt);
  if (gameState.shakeTimer > 0) gameState.shakeTimer = Math.max(0, gameState.shakeTimer - dt);

  // Queue guests
  for (let i = gameState.queue.length - 1; i >= 0; i--) {
    const g = gameState.queue[i];
    const dx = g.targetX - g.x;
    const dy = g.targetY - g.y;
    const d = Math.hypot(dx, dy);
    if (d > 2) {
      const step = Math.min(d, RULES.guestSpeed * dt);
      g.x += (dx / d) * step;
      g.y += (dy / d) * step;
    }
    if (!heartsFrozen) {
      const secPerHeart = HEART_DRAIN.queue * g.spec.patience * ch.stats.patience * lv.drainScale;
      g.hearts -= dt / secPerHeart;
    }
    if (g.hearts <= 0) {
      if (gameState.selectedQueueId === g.id) gameState.selectedQueueId = null;
      if (draggingQueueId === g.id) draggingQueueId = null;
      gameState.queue.splice(i, 1);
      shiftQueueTargets();
      handleWalkout(LAYOUT.queueZone.x + 78, g.y - 24);
      if (gameState.phase === 'ended') return;
    }
  }

  // Walking guest transitions
  for (let i = gameState.walkingGuests.length - 1; i >= 0; i--) {
    const wg = gameState.walkingGuests[i];
    const dx = wg.targetX - wg.x;
    const dy = wg.targetY - wg.y;
    const dist = Math.hypot(dx, dy);
    wg.phase += dt * 10;
    if (dist <= 6) {
      if (wg.kind === 'to_seat') {
        const tbl = gameState.tables.find((t) => t.id === wg.tableId);
        if (tbl && tbl.state === 'walking_in') {
          tbl.state = 'browsing';
          tbl.menuTimer = randRange(wg.group.spec.menu[0], wg.group.spec.menu[1]);
        }
      }
      gameState.walkingGuests.splice(i, 1);
    } else {
      const step = Math.min(dist, RULES.guestSpeed * 1.18 * dt);
      wg.x += (dx / dist) * step;
      wg.y += (dy / dist) * step;
    }
  }

  // Flying tickets arriving at Kitchen Pass
  for (let i = gameState.flyingTickets.length - 1; i >= 0; i--) {
    const tk = gameState.flyingTickets[i];
    tk.t += dt;
    if (tk.t >= tk.dur) {
      gameState.kitchenQueue.push(tk.payload);
      spawnParticles(tk.tx, tk.ty, 4, 'sparkle', '#f59e0b');
      gameState.flyingTickets.splice(i, 1);
      pumpKitchenQueue();
    }
  }

  // Flying gold coin arcs into HUD score
  for (let i = gameState.flyingCoins.length - 1; i >= 0; i--) {
    const fc = gameState.flyingCoins[i];
    fc.t += dt;
    if (fc.t >= fc.dur) {
      gameState.flyingCoins.splice(i, 1);
    }
  }

  // Kitchen Pass cooking
  for (const slot of gameState.kitchenSlots) {
    if (slot.state === 'cooking') {
      slot.cookTimer -= dt;
      if (slot.cookTimer <= 0) {
        slot.state = 'ready';
        slot.cookTimer = 0;
        slot.pulse = 0;
        sound.ready();
        spawnParticles(slot.x, slot.y, 7, 'star', '#1ea968');
        pumpKitchenQueue();
      }
    } else if (slot.state === 'ready') {
      slot.pulse += dt * 5.5;
    }
  }

  // Tables lifecycle
  for (const tbl of gameState.tables) {
    if (tbl.pulseTimer > 0) tbl.pulseTimer = Math.max(0, tbl.pulseTimer - dt);

    if (tbl.state === 'browsing') {
      tbl.menuTimer -= dt;
      if (tbl.menuTimer <= 0) {
        tbl.state = 'ready_order';
        tbl.pulseTimer = 0.35;
      }
    } else if (tbl.state === 'ready_order' || tbl.state === 'ready_reorder' || tbl.state === 'waiting_food' || tbl.state === 'ready_check') {
      if (!heartsFrozen) {
        const baseSec = tbl.state === 'waiting_food' ? HEART_DRAIN.waiting
          : (tbl.state === 'ready_check' ? HEART_DRAIN.check : HEART_DRAIN.ready);
        const secPerHeart = baseSec * tbl.group.spec.patience * ch.stats.patience * lv.drainScale;
        tbl.hearts -= dt / secPerHeart;
      }
      if (tbl.hearts <= 0) {
        gameState.kitchenQueue = gameState.kitchenQueue.filter((q) => q.tableId !== tbl.id);
        gameState.flyingTickets = gameState.flyingTickets.filter((ft) => ft.payload.tableId !== tbl.id);
        gameState.kitchenSlots.forEach((ks) => {
          if (ks.tableId === tbl.id) {
            ks.state = 'empty';
            ks.itemId = null;
            ks.tableId = null;
          }
        });
        const tx = tbl.x;
        const ty = tbl.y;
        tbl.state = 'empty';
        tbl.group = null;
        tbl.orderItemId = null;
        tbl.billAmount = 0;
        handleWalkout(tx, ty - 56);
        if (gameState.phase === 'ended') return;
      }
    } else if (tbl.state === 'eating') {
      tbl.eatTimer -= dt;
      if (tbl.eatTimer <= 0) {
        const canReorder = lv.allowReorders && tbl.reordersDone < tbl.group.spec.maxReorders;
        if (canReorder && Math.random() < tbl.group.spec.reorder) {
          tbl.state = 'ready_reorder';
          tbl.reordersDone += 1;
          restoreHearts(tbl, 1.6);
          tbl.pulseTimer = 0.4;
          sound.reorder();
          spawnParticles(tbl.x, tbl.y - 44, 6, 'star', '#f59e0b');
        } else {
          tbl.state = 'ready_check';
          tbl.pulseTimer = 0.35;
        }
      }
    }
  }

  // Waitress movement & 8-dir animation
  const w = gameState.waitress;
  if (w.speech) {
    w.speech.timer -= dt;
    if (w.speech.timer <= 0) w.speech = null;
  }
  if (w.poseTimer > 0) {
    w.poseTimer -= dt;
    if (w.poseTimer <= 0) w.poseAnim = null;
  }

  if (!w.currentAction && w.actionQueue.length > 0) {
    w.currentAction = w.actionQueue.shift();
  }

  if (w.currentAction) {
    if (w.taskTimer > 0) {
      w.moving = false;
      w.taskTimer -= dt;
      if (w.taskTimer <= 0) {
        w.taskTimer = 0;
        const done = w.currentAction;
        w.currentAction = null;
        finishTask(done);
      }
    } else {
      const dx = w.currentAction.x - w.x;
      const dy = w.currentAction.y - w.y;
      const dist = Math.hypot(dx, dy);
      const rushMult = ch.special.id === 'rush' && gameState.specialTimer > 0 ? 1.6 : 1.0;
      const speedMult = ch.stats.speed * rushMult;
      const speed = RULES.baseSpeed * speedMult;

      if (dist <= 7) {
        w.x = w.currentAction.x;
        w.y = w.currentAction.y;
        w.moving = false;
        beginTask(w.currentAction);
      } else {
        const step = Math.min(dist, speed * dt);
        w.x += (dx / dist) * step;
        w.y += (dy / dist) * step;
        w.moving = true;

        const wd = pickWalkDirection(dx, dy);
        w.dir = wd.dir;
        w.anim = wd.anim;
        w.flipX = wd.flipX;
        w.walkPhase += dt * (speedMult > 1.3 ? 11.5 : 8.5);

        w.dustTimer -= dt;
        if (w.dustTimer <= 0) {
          w.dustTimer = speedMult > 1.3 ? 0.06 : 0.16;
          spawnParticles(w.x, w.y - 4, 1, speedMult > 1.3 ? 'star' : 'dust', speedMult > 1.3 ? '#ffc837' : '#d2d0c8');
        }
      }
    }
  } else {
    w.moving = false;
    w.walkPhase += dt * 2.2;
  }

  updateParticlesAndConfetti(dt);
  updateHUD();
}

function updateParticlesAndConfetti(dt) {
  for (let i = gameState.floatingTexts.length - 1; i >= 0; i--) {
    const ft = gameState.floatingTexts[i];
    ft.y += ft.vy * dt;
    ft.life -= dt;
    if (ft.life <= 0) gameState.floatingTexts.splice(i, 1);
  }
  for (let i = gameState.particles.length - 1; i >= 0; i--) {
    const p = gameState.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) gameState.particles.splice(i, 1);
  }
  for (let i = gameState.confetti.length - 1; i >= 0; i--) {
    const cf = gameState.confetti[i];
    cf.x += cf.vx * dt;
    cf.y += cf.vy * dt;
    cf.vy += 420 * dt;
    cf.rot += cf.vrot * dt;
    cf.life -= dt;
    if (cf.life <= 0) gameState.confetti.splice(i, 1);
  }
}

/* =========================================================================
 * HUD Sync
 * ========================================================================= */

function formatTimer(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function updateHUD(forceTray = false) {
  if (!gameState) return;
  const lv = gameState.level;
  dom.hudScore.textContent = gameState.displayScore.toLocaleString();
  const pct = Math.min(100, (gameState.score / Math.max(1, lv.stars[2])) * 100);
  dom.hudStarFill.style.width = `${pct}%`;

  if (gameState.phase === 'closing') {
    dom.hudTimer.textContent = formatTimer(gameState.closingLeft);
    dom.hudTimerPill.classList.add('closing');
    dom.hudTimerPill.classList.remove('urgent');
  } else {
    dom.hudTimer.textContent = formatTimer(gameState.timeLeft);
    dom.hudTimerPill.classList.remove('closing');
    dom.hudTimerPill.classList.toggle('urgent', gameState.phase === 'playing' && gameState.timeLeft <= 15);
  }

  if (gameState.chainCount >= 2) {
    dom.hudComboPop.textContent = `×${gameState.chainCount}`;
    dom.hudComboPop.classList.remove('hidden');
  } else {
    dom.hudComboPop.classList.add('hidden');
  }

  let heartsHtml = '';
  for (let i = 0; i < RULES.reputation; i++) {
    heartsHtml += `<span class="${i < gameState.reputation ? 'heart-on' : 'heart-off'}">♥</span>`;
  }
  dom.hudHearts.innerHTML = heartsHtml;

  // Tray Orbs (icon canvas instead of text!)
  const sig = gameState.waitress.hands.map((h) => `${h.kind}:${h.itemId}`).join('|');
  if (forceTray || sig !== trayRenderSig) {
    trayRenderSig = sig;
    for (let i = 0; i < 2; i++) {
      const orb = dom.trayOrbs[i];
      const item = gameState.waitress.hands[i];
      orb.classList.remove('filled', 'dirty');
      if (!item) {
        orb.innerHTML = '<span class="tray-empty-dot"></span>';
      } else {
        orb.classList.add(item.kind === 'dirty' ? 'dirty' : 'filled');
        orb.innerHTML = '<canvas width="46" height="46"></canvas>';
        const c = orb.querySelector('canvas').getContext('2d');
        drawDishIcon(c, item.kind === 'dirty' ? 'dirty' : item.itemId, 23, 25, 0.98);
      }
    }
  }

  // Super Orb Ring
  const isActive = gameState.specialTimer > 0;
  const isReady = gameState.specialCharge >= 100 && !isActive;
  dom.btnSuper.classList.toggle('active', isActive);
  dom.btnSuper.classList.toggle('ready', isReady);
  dom.btnSuper.disabled = !isReady || (gameState.phase !== 'playing' && gameState.phase !== 'closing');
  const ringLen = 276.46;
  const ringFrac = isActive ? (gameState.specialTimer / gameState.character.special.duration) : (gameState.specialCharge / 100);
  dom.superRingArc.style.strokeDashoffset = String(ringLen * (1 - Math.max(0, Math.min(1, ringFrac))));
  dom.superOrbPct.textContent = isActive ? `${gameState.specialTimer.toFixed(1)}s` : (isReady ? 'GO!' : `${Math.round(gameState.specialCharge)}%`);
}

/* =========================================================================
 * Canvas Rendering — Clean 16:9 Blank Testing Room (Zero Invented Interior)
 * ========================================================================= */

function drawEnvironmentPlaceholder(c) {
  const f = LAYOUT.floor;
  c.save();
  // Clean matte surround
  c.fillStyle = '#e7e5dd';
  c.fillRect(0, 0, STAGE_W, STAGE_H);

  // Neutral blank testing-room floor (NO cafe interior decor)
  c.fillStyle = '#f8f7f2';
  c.strokeStyle = '#c5c2b8';
  c.lineWidth = 2.5;
  drawRoundedRect(c, f.x, f.y, f.w, f.h, 18);
  c.fill();
  c.stroke();

  // Queue lane (minimal dashed outline)
  const q = LAYOUT.queueZone;
  c.fillStyle = '#f0efe8';
  c.strokeStyle = '#c9c6bc';
  c.lineWidth = 2;
  c.setLineDash([8, 6]);
  drawRoundedRect(c, q.x, q.y, q.w, q.h, 16);
  c.fill();
  c.stroke();
  c.setLineDash([]);

  LAYOUT.queueSlots.forEach((slot) => {
    c.strokeStyle = '#dad7cd';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(slot.x, slot.y + 8, 22, 0, Math.PI * 2);
    c.stroke();
  });

  // Subtle floor entry mat
  c.fillStyle = '#d8d5cb';
  drawRoundedRect(c, LAYOUT.door.x - 42, f.y + f.h - 10, 84, 10, 5);
  c.fill();

  c.restore();
}

function drawKitchenPass(c) {
  const kp = LAYOUT.kitchen;
  c.save();

  c.fillStyle = '#eeece4';
  c.strokeStyle = '#b4b0a5';
  c.lineWidth = 2.5;
  drawRoundedRect(c, kp.x, kp.y, kp.w, kp.h, 16);
  c.fill();
  c.stroke();

  for (const slot of gameState.kitchenSlots) {
    const isHover = hoverTarget?.type === 'kitchen_slot' && hoverTarget.id === slot.idx;
    const isReady = slot.state === 'ready';
    const pulse = isReady ? Math.sin(slot.pulse) * 3.5 : 0;

    c.save();
    c.fillStyle = isReady ? '#e8fbf0' : '#ffffff';
    c.strokeStyle = isReady ? (isHover ? '#147a4a' : '#1ea968') : '#cbc7bd';
    c.lineWidth = isReady ? (isHover ? 4 : 3) : 2;
    drawRoundedRect(c, slot.x - 52, slot.y - 38 - pulse * 0.35, 104, 76, 14);
    c.fill();
    c.stroke();

    if (slot.state === 'empty') {
      c.fillStyle = '#e5e2d9';
      c.beginPath();
      c.arc(slot.x, slot.y, 16, 0, Math.PI * 2);
      c.fill();
    } else if (slot.state === 'cooking') {
      const ratio = 1 - slot.cookTimer / Math.max(0.1, slot.cookDuration);
      // Radial cooking ring
      c.lineWidth = 5;
      c.strokeStyle = '#e5e2d9';
      c.beginPath();
      c.arc(slot.x, slot.y, 28, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = '#f59e0b';
      c.lineCap = 'round';
      c.beginPath();
      c.arc(slot.x, slot.y, 28, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
      c.stroke();
      drawDishIcon(c, slot.itemId, slot.x, slot.y + 1, 0.92);
    } else if (slot.state === 'ready') {
      drawDishIcon(c, slot.itemId, slot.x, slot.y - 3 - pulse * 0.5, 1.15);
      // Table number badge
      c.fillStyle = '#1ea968';
      c.strokeStyle = '#1e1b24';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(slot.x + 34, slot.y - 22, 13, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#ffffff';
      c.font = '900 13px system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText(`${slot.tableId}`, slot.x + 34, slot.y - 17.5);
    }
    c.restore();
  }
  c.restore();
}

function drawDishDrop(c) {
  const dd = LAYOUT.dishDrop;
  const isHover = hoverTarget?.type === 'dish_drop';
  const dirtyHeld = gameState.waitress.hands.filter((h) => h.kind === 'dirty').length;

  c.save();
  c.fillStyle = dirtyHeld > 0 ? '#faf0e6' : '#eeece4';
  c.strokeStyle = dirtyHeld > 0 ? (isHover ? '#6b4222' : '#9c6335') : (isHover ? '#7a766d' : '#b4b0a5');
  c.lineWidth = dirtyHeld > 0 ? 3.5 : 2.5;
  drawRoundedRect(c, dd.x, dd.y, dd.w, dd.h, 16);
  c.fill();
  c.stroke();

  c.fillStyle = '#ffffff';
  c.strokeStyle = dirtyHeld > 0 ? '#9c6335' : '#cbc7bd';
  c.lineWidth = 2;
  drawRoundedRect(c, dd.x + 28, dd.y + 16, dd.w - 56, dd.h - 32, 12);
  c.fill();
  c.stroke();
  drawDishIcon(c, 'dirty', dd.x + dd.w / 2, dd.y + dd.h / 2 + 2, 1.18);

  if (dirtyHeld >= 2) {
    c.fillStyle = '#ffc837';
    c.strokeStyle = '#1e1b24';
    c.lineWidth = 2.5;
    drawRoundedRect(c, dd.x + dd.w - 64, dd.y - 12, 68, 28, 12);
    c.fill();
    c.stroke();
    c.fillStyle = '#1e1b24';
    c.font = '900 14px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText('×2!', dd.x + dd.w - 30, dd.y + 7);
  }
  c.restore();
}

function getTableMood(tbl) {
  if (tbl.state === 'eating') return 'happy';
  if (tbl.hearts <= 1.5) return 'angry';
  if (tbl.hearts <= 3) return 'neutral';
  return 'happy';
}

function drawTable(c, tbl) {
  const isHover = hoverTarget?.type === 'table' && hoverTarget.id === tbl.id;
  const selGroup = gameState.selectedQueueId !== null
    ? gameState.queue.find((g) => g.id === gameState.selectedQueueId)
    : (draggingQueueId !== null ? gameState.queue.find((g) => g.id === draggingQueueId) : null);
  const canSeat = selGroup && tbl.state === 'empty' && tbl.seats >= selGroup.size;
  const pulse = tbl.pulseTimer > 0 ? Math.sin(tbl.pulseTimer * 18) * 3 : 0;
  const heartsFrozen = gameState.character.special.id === 'kyun' && gameState.specialTimer > 0;
  const hasMatchingFood = tbl.state === 'waiting_food'
    && gameState.waitress.hands.some((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);

  c.save();

  // Pulsing green ring around valid empty tables when seating
  if (canSeat) {
    const rp = 1 + Math.sin(uiClock * 9) * 0.05;
    c.strokeStyle = '#1ea968';
    c.lineWidth = 4;
    c.fillStyle = 'rgba(30, 169, 104, 0.14)';
    drawRoundedRect(c, tbl.x - (tbl.w / 2 + 18) * rp, tbl.y - (tbl.h / 2 + 18) * rp, (tbl.w + 36) * rp, (tbl.h + 36) * rp, 20);
    c.fill();
    c.stroke();
  }

  // Minimalist chairs (2-seat tables strictly on opposite left/right sides!)
  tbl.chairs.forEach((ch) => {
    c.fillStyle = '#e4e2d9';
    c.strokeStyle = '#b9b5aa';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(ch.x, ch.y + 8, 18, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  });

  // Seated guests behind/beside table
  const isSeated = tbl.group && tbl.state !== 'walking_in';
  if (isSeated) {
    for (let i = 0; i < tbl.group.size; i++) {
      const ch = tbl.chairs[i];
      if (!ch || ch.facing === 'back') continue;
      const bob = tbl.state === 'eating' ? Math.sin(uiClock * 10 + i) * 2.2 : 0;
      drawGuestAvatar(c, tbl.group.members[i], ch.x, ch.y, {
        mood: getTableMood(tbl),
        facing: ch.facing,
        guestType: tbl.group.typeKey,
        scale: 0.92,
        bob,
        readingMenu: tbl.state === 'browsing',
        isVip: tbl.group.spec.vip && i === 0,
        isRegular: tbl.group.spec.hasFavorite && i === 0,
      });
    }
  }

  // Table top
  const hw = tbl.w / 2;
  const hh = tbl.h / 2;
  let fill = '#ffffff';
  let stroke = '#8f8b81';
  let lw = 2.5;

  if (canSeat) {
    fill = '#e8fbf0';
    stroke = '#1ea968';
    lw = 3.5;
  } else if (hasMatchingFood) {
    fill = '#ebfff4';
    stroke = '#1ea968';
    lw = 3.5;
  } else if (tbl.state === 'ready_order' || tbl.state === 'ready_reorder') {
    fill = '#fffaf0';
    stroke = tbl.state === 'ready_reorder' ? '#f59e0b' : '#e63950';
    lw = 3;
  } else if (tbl.state === 'ready_check') {
    fill = '#fff9df';
    stroke = '#d98a00';
    lw = 3;
  } else if (tbl.state === 'dirty') {
    fill = '#f8eee4';
    stroke = '#9c6335';
    lw = 3;
  } else if (isHover) {
    stroke = '#1e1b24';
    lw = 3;
  }

  c.fillStyle = 'rgba(24, 26, 32, 0.1)';
  drawRoundedRect(c, tbl.x - hw + 3, tbl.y - hh + 6, tbl.w, tbl.h, 15);
  c.fill();

  c.fillStyle = fill;
  c.strokeStyle = stroke;
  c.lineWidth = lw;
  drawRoundedRect(c, tbl.x - hw - pulse * 0.3, tbl.y - hh - pulse * 0.3, tbl.w + pulse * 0.6, tbl.h + pulse * 0.6, 15);
  c.fill();
  c.stroke();

  // Crisp subtle table number badge on corner
  c.fillStyle = '#e5e2d9';
  c.beginPath();
  c.arc(tbl.x - hw + 15, tbl.y - hh + 15, 10, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#5c5850';
  c.font = '900 11px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText(`${tbl.id}`, tbl.x - hw + 15, tbl.y - hh + 19);

  // Table center contents
  if (tbl.state === 'eating') {
    drawDishIcon(c, tbl.orderItemId, tbl.x, tbl.y - 3, 0.98);
    const ratio = 1 - Math.max(0, tbl.eatTimer) / Math.max(0.1, tbl.eatDuration);
    c.fillStyle = '#e4e2d9';
    drawRoundedRect(c, tbl.x - 28, tbl.y + 18, 56, 6, 3);
    c.fill();
    c.fillStyle = '#1ea968';
    drawRoundedRect(c, tbl.x - 28, tbl.y + 18, 56 * Math.min(1, ratio), 6, 3);
    c.fill();
  } else if (tbl.state === 'dirty') {
    drawDishIcon(c, 'dirty', tbl.x, tbl.y - 2, 1.08);
  }

  // Front-row guests (4-seat tables)
  if (isSeated) {
    for (let i = 0; i < tbl.group.size; i++) {
      const ch = tbl.chairs[i];
      if (!ch || ch.facing !== 'back') continue;
      const bob = tbl.state === 'eating' ? Math.sin(uiClock * 10 + i) * 2.2 : 0;
      drawGuestAvatar(c, tbl.group.members[i], ch.x, ch.y, {
        mood: getTableMood(tbl),
        facing: 'back',
        guestType: tbl.group.typeKey,
        scale: 0.92,
        bob,
      });
    }
  }

  // Pure-icon arcade bubbles + 5-heart patience meter
  const bubbleY = tbl.y - (tbl.seats === 4 ? 80 : 62);
  if (tbl.state === 'ready_order') {
    drawActionBubble(c, tbl.x, bubbleY, 'order', { pulse: uiClock });
    drawHeartMeter(c, tbl.x, bubbleY - 36, tbl.hearts, tbl.maxHearts, heartsFrozen, uiClock);
  } else if (tbl.state === 'ready_reorder') {
    drawActionBubble(c, tbl.x, bubbleY, 'reorder', { pulse: uiClock });
    drawHeartMeter(c, tbl.x, bubbleY - 36, tbl.hearts, tbl.maxHearts, heartsFrozen, uiClock);
  } else if (tbl.state === 'waiting_food') {
    drawActionBubble(c, tbl.x, bubbleY, 'dish', { dishId: tbl.orderItemId, pulse: uiClock, highlight: hasMatchingFood });
    drawHeartMeter(c, tbl.x, bubbleY - 36, tbl.hearts, tbl.maxHearts, heartsFrozen, uiClock);
  } else if (tbl.state === 'ready_check') {
    drawActionBubble(c, tbl.x, bubbleY, 'check', { pulse: uiClock });
    drawHeartMeter(c, tbl.x, bubbleY - 36, tbl.hearts, tbl.maxHearts, heartsFrozen, uiClock);
  } else if (tbl.state === 'dirty') {
    drawActionBubble(c, tbl.x, tbl.y - 44, 'dirty', { pulse: uiClock });
  }

  c.restore();
}

function drawQueue(c) {
  for (const g of gameState.queue) {
    if (draggingQueueId === g.id) continue;
    drawQueueCard(c, g, g.x, g.y, g.id === gameState.selectedQueueId);
  }
  if (draggingQueueId !== null) {
    const g = gameState.queue.find((q) => q.id === draggingQueueId);
    if (g) drawQueueCard(c, g, dragPos.x, dragPos.y, true);
  }
}

function drawQueueCard(c, g, x, y, selected) {
  const isHover = hoverTarget?.type === 'queue' && hoverTarget.id === g.id;
  const heartsFrozen = gameState.character.special.id === 'kyun' && gameState.specialTimer > 0;
  c.save();

  c.fillStyle = selected ? '#fff0f3' : '#ffffff';
  c.strokeStyle = selected ? '#e63950' : (isHover ? '#1e1b24' : '#c5c2b8');
  c.lineWidth = selected ? 3.5 : 2;
  drawRoundedRect(c, x - 64, y - 42, 128, 84, 14);
  c.fill();
  c.stroke();

  const spacing = g.size >= 4 ? 22 : (g.size === 3 ? 27 : 32);
  const startX = x - ((g.size - 1) * spacing) / 2;
  const mood = g.hearts <= 1.5 ? 'angry' : (g.hearts <= 3 ? 'neutral' : 'happy');
  for (let i = 0; i < g.size; i++) {
    drawGuestAvatar(c, g.members[i], startX + i * spacing, y + 6, {
      mood,
      facing: 'front',
      guestType: g.typeKey,
      scale: g.size >= 4 ? 0.68 : 0.78,
      bob: Math.sin(uiClock * 4.5 + g.bobSeed + i) * 1.4,
      isVip: g.spec.vip && i === 0,
      isRegular: g.spec.hasFavorite && i === 0,
    });
  }

  // Party size badge (icon + number, no English words!)
  c.fillStyle = g.spec.vip ? '#f59e0b' : (g.spec.hasFavorite ? '#e63950' : '#1e1b24');
  drawRoundedRect(c, x - 56, y - 36, 40, 20, 10);
  c.fill();
  c.fillStyle = '#ffffff';
  c.font = '900 12px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText(`×${g.size}`, x - 36, y - 22);

  drawHeartMeter(c, x, y + 34, g.hearts, g.maxHearts, heartsFrozen, uiClock);
  c.restore();
}

function drawWalkingGuests(c) {
  for (const wg of gameState.walkingGuests) {
    const bob = Math.abs(Math.sin(wg.phase)) * -4;
    const count = wg.group.size;
    const spacing = 24;
    const startX = wg.x - ((count - 1) * spacing) / 2;
    for (let i = 0; i < count; i++) {
      drawGuestAvatar(c, wg.group.members[i], startX + i * spacing, wg.y, {
        mood: wg.kind === 'to_exit' ? 'happy' : 'neutral',
        facing: wg.kind === 'to_exit' ? 'front' : 'right',
        guestType: wg.group.typeKey,
        scale: 0.78,
        bob,
        isVip: wg.group.spec.vip && i === 0,
        isRegular: wg.group.spec.hasFavorite && i === 0,
      });
    }
  }
}

function drawActionWaypoints(c) {
  const w = gameState.waitress;
  const list = [];
  if (w.currentAction) list.push(w.currentAction);
  for (const a of w.actionQueue) list.push(a);
  if (list.length === 0) return;

  c.save();
  c.strokeStyle = 'rgba(30, 27, 36, 0.28)';
  c.lineWidth = 3;
  c.setLineDash([7, 6]);
  c.beginPath();
  c.moveTo(w.x, w.y - 4);
  list.forEach((a) => c.lineTo(a.x, a.y - 4));
  c.stroke();
  c.setLineDash([]);

  list.forEach((a, idx) => {
    c.fillStyle = idx === 0 ? '#e63950' : '#1e1b24';
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(a.x, a.y - 4, 12, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = '#ffffff';
    c.font = '900 12px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText(`${idx + 1}`, a.x, a.y);
  });
  c.restore();
}

function drawWaitress(c) {
  const w = gameState.waitress;
  const ch = gameState.character;
  const drawH = 122;
  const specialActive = gameState.specialTimer > 0;

  let animName = 'idle_front';
  let frameIdx = 0;
  let flipX = false;
  let bob = Math.sin(w.walkPhase) * -1.4;

  if (w.poseAnim && w.poseTimer > 0) {
    animName = w.poseAnim;
    bob = Math.sin(w.walkPhase * 1.4) * -1.5;
  } else if (w.moving) {
    animName = w.anim;
    frameIdx = Math.floor(w.walkPhase) % 3;
    flipX = w.flipX;
    bob = Math.abs(Math.sin(w.walkPhase * Math.PI)) * -2.4;
  }

  c.save();
  c.translate(w.x, w.y);

  if (specialActive) {
    const p = 1 + Math.sin(uiClock * 15) * 0.1;
    c.fillStyle = ch.special.id === 'kyun' ? 'rgba(230,57,80,0.22)' : 'rgba(255,200,55,0.26)';
    c.strokeStyle = ch.special.id === 'kyun' ? '#e63950' : '#f59e0b';
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(0, -3, 34 * p, 12 * p, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }

  c.fillStyle = 'rgba(24, 26, 32, 0.17)';
  c.beginPath();
  c.ellipse(0, -2, 24, 8, 0, 0, Math.PI * 2);
  c.fill();

  drawCharacterFrame(c, ch.id, animName, frameIdx, 0, bob, drawH, flipX);

  if (w.hands.length > 0 && animName !== 'walk_n') {
    const ox = animName === 'serve' ? 0 : (w.dir.includes('E') ? 26 : (w.dir.includes('W') ? -26 : 22));
    const oy = animName === 'serve' ? -56 : -62;
    drawHeldTray(c, w.hands, ox, oy, 0.96, bob);
  }

  if (w.taskTimer > 0 && w.taskDuration > 0) {
    const ratio = 1 - w.taskTimer / w.taskDuration;
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#1e1b24';
    c.lineWidth = 2;
    drawRoundedRect(c, -32, -drawH - 18, 64, 12, 6);
    c.fill();
    c.stroke();
    c.fillStyle = '#e63950';
    drawRoundedRect(c, -29, -drawH - 15, 58 * ratio, 6, 3);
    c.fill();
  }

  if (w.speech) {
    drawSpeechBubble(c, 0, -drawH - (w.taskTimer > 0 ? 24 : 10), w.speech.text, ch.accent);
  }

  c.restore();
}

function drawFlyingEffects(c) {
  // Flying order tickets
  for (const tk of gameState.flyingTickets) {
    const u = Math.max(0, Math.min(1, tk.t / tk.dur));
    const x = lerp(tk.sx, tk.tx, u);
    const y = lerp(tk.sy, tk.ty, u) - Math.sin(u * Math.PI) * 90;
    c.save();
    c.translate(x, y);
    c.rotate(u * Math.PI * 2);
    drawDishIcon(c, 'ticket', 0, 0, 0.9);
    c.restore();
  }

  // Flying gold coins zooming into Score counter!
  for (const fc of gameState.flyingCoins) {
    if (fc.t < 0) continue;
    const u = Math.max(0, Math.min(1, fc.t / fc.dur));
    const ease = 1 - Math.pow(1 - u, 3);
    const x = lerp(fc.sx, fc.tx, ease);
    const y = lerp(fc.sy, fc.ty, ease) - Math.sin(u * Math.PI) * 70;
    c.save();
    c.fillStyle = '#ffc837';
    c.strokeStyle = '#8b5700';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, 10 * (1 - u * 0.25), 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = '#fff5b8';
    c.beginPath();
    c.arc(x - 2.5, y - 2.5, 3, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
}

/**
 * Zero-text Stage 1 first-time visual guidance (bouncing golden arrow, vanishes once done!).
 */
function drawFirstTimeGuide(c) {
  if (gameState.level.id !== 1 || gameState.phase !== 'playing') return;

  if (!seenTips.seat && gameState.queue.length > 0) {
    if (gameState.selectedQueueId === null) {
      const g = gameState.queue[0];
      drawGuideArrow(c, g.x, g.y - 68, uiClock);
    } else {
      const g = gameState.queue.find((q) => q.id === gameState.selectedQueueId);
      const t = g && gameState.tables.find((tb) => tb.state === 'empty' && tb.seats >= g.size);
      if (t) drawGuideArrow(c, t.x, t.y - 60, uiClock);
    }
    return;
  }

  if (!seenTips.order) {
    const t = gameState.tables.find((tb) => tb.state === 'ready_order');
    if (t) {
      drawGuideArrow(c, t.x, t.y - 122, uiClock);
      return;
    }
  }

  if (!seenTips.pickup) {
    const s = gameState.kitchenSlots.find((ks) => ks.state === 'ready');
    if (s && gameState.waitress.hands.length < 2) {
      drawGuideArrow(c, s.x, s.y - 54, uiClock);
      return;
    }
  }

  if (!seenTips.serve && gameState.waitress.hands.some((h) => h.kind === 'food')) {
    const t = gameState.tables.find((tb) => tb.state === 'waiting_food'
      && gameState.waitress.hands.some((h) => h.kind === 'food' && h.itemId === tb.orderItemId));
    if (t) {
      drawGuideArrow(c, t.x, t.y - 124, uiClock);
      return;
    }
  }

  if (!seenTips.check) {
    const t = gameState.tables.find((tb) => tb.state === 'ready_check');
    if (t) {
      drawGuideArrow(c, t.x, t.y - 122, uiClock);
      return;
    }
  }

  if (!seenTips.clear) {
    const t = gameState.tables.find((tb) => tb.state === 'dirty');
    if (t) {
      drawGuideArrow(c, t.x, t.y - 84, uiClock);
      return;
    }
  }

  if (!seenTips.drop && gameState.waitress.hands.some((h) => h.kind === 'dirty')) {
    drawGuideArrow(c, LAYOUT.dishDrop.x + LAYOUT.dishDrop.w / 2, LAYOUT.dishDrop.y - 12, uiClock);
  }
}

function drawParticlesAndText(c) {
  for (const p of gameState.particles) {
    c.save();
    c.globalAlpha = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'heart') drawHeartShape(c, p.x, p.y, p.size, p.color);
    else if (p.kind === 'star') drawStarShape(c, p.x, p.y, p.size, p.color);
    else {
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  for (const cf of gameState.confetti) {
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, cf.life * 1.4));
    c.translate(cf.x, cf.y);
    c.rotate(cf.rot);
    c.fillStyle = cf.color;
    c.fillRect(-cf.w / 2, -cf.h / 2, cf.w, cf.h);
    c.restore();
  }

  for (const ft of gameState.floatingTexts) {
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, ft.life / (ft.maxLife * 0.6)));
    c.font = `900 italic ${ft.size}px system-ui, -apple-system, sans-serif`;
    c.textAlign = 'center';
    c.lineWidth = 5;
    c.strokeStyle = '#ffffff';
    c.strokeText(ft.text, ft.x, ft.y);
    c.fillStyle = ft.color;
    c.fillText(ft.text, ft.x, ft.y);
    c.restore();
  }
}

function renderScene() {
  if (!gameState || activeScreen !== 'play') return;
  ctx.save();
  ctx.clearRect(0, 0, STAGE_W, STAGE_H);

  if (gameState.shakeTimer > 0) {
    const mag = 5 * (gameState.shakeTimer / 0.25);
    ctx.translate(randRange(-mag, mag), randRange(-mag, mag));
  }

  drawEnvironmentPlaceholder(ctx);
  drawKitchenPass(ctx);
  drawDishDrop(ctx);
  drawActionWaypoints(ctx);

  const drawables = [];
  for (const t of gameState.tables) drawables.push({ y: t.y, draw: () => drawTable(ctx, t) });
  drawables.push({ y: gameState.waitress.y, draw: () => drawWaitress(ctx) });
  drawables.sort((a, b) => a.y - b.y);
  drawables.forEach((d) => d.draw());

  drawWalkingGuests(ctx);
  drawQueue(ctx);
  drawFlyingEffects(ctx);
  drawFirstTimeGuide(ctx);
  drawParticlesAndText(ctx);

  if (gameState.hitFlashTimer > 0) {
    ctx.strokeStyle = `rgba(230, 57, 80, ${Math.min(0.65, gameState.hitFlashTimer * 1.8)})`;
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, STAGE_W - 14, STAGE_H - 14);
  }
  ctx.restore();
}

function mainLoop(timestamp) {
  if (!lastFrameTime) lastFrameTime = timestamp;
  const dt = Math.min(0.05, (timestamp - lastFrameTime) / 1000);
  lastFrameTime = timestamp;
  uiClock += dt;

  renderSelectChibi(uiClock);
  updateSimulation(dt);
  renderScene();
  rafId = requestAnimationFrame(mainLoop);
}

/* =========================================================================
 * Pointer / Touch Hit-Testing (Generous Mobile Landscape Hitboxes)
 * ========================================================================= */

function getCanvasCoords(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / rect.width) * STAGE_W,
    y: ((ev.clientY - rect.top) / rect.height) * STAGE_H,
  };
}

function hitTest(x, y) {
  if (!gameState) return null;

  for (const slot of gameState.kitchenSlots) {
    if (x >= slot.x - 56 && x <= slot.x + 56 && y >= slot.y - 44 && y <= slot.y + 46) {
      return { type: 'kitchen_slot', id: slot.idx, obj: slot };
    }
  }

  const dd = LAYOUT.dishDrop;
  if (x >= dd.x - 8 && x <= dd.x + dd.w + 8 && y >= dd.y - 8 && y <= dd.y + dd.h + 8) {
    return { type: 'dish_drop', id: 'dish_drop', obj: dd };
  }

  for (const g of gameState.queue) {
    if (x >= g.x - 68 && x <= g.x + 68 && y >= g.y - 46 && y <= g.y + 46) {
      return { type: 'queue', id: g.id, obj: g };
    }
  }

  for (const tbl of gameState.tables) {
    const hw = tbl.w / 2 + (tbl.seats === 2 ? 56 : 22);
    const hh = tbl.h / 2 + 22;
    if (x >= tbl.x - hw && x <= tbl.x + hw && y >= tbl.y - hh - 74 && y <= tbl.y + hh + 30) {
      return { type: 'table', id: tbl.id, obj: tbl };
    }
  }
  return null;
}

canvas.addEventListener('pointerdown', (ev) => {
  if (ev.button === 2) return;
  if (!gameState || (gameState.phase !== 'playing' && gameState.phase !== 'closing')) return;
  sound.unlock();

  const pt = getCanvasCoords(ev);
  pointerDownPos = pt;
  pointerMovedEnough = false;
  const hit = hitTest(pt.x, pt.y);

  if (hit && hit.type === 'queue') {
    draggingQueueId = hit.id;
    dragPos = pt;
    gameState.selectedQueueId = hit.id;
    sound.click();
    try { canvas.setPointerCapture(ev.pointerId); } catch {}
    return;
  }

  if (hit && hit.type === 'table') handleTableClick(hit.obj);
  else if (hit && hit.type === 'kitchen_slot') handleKitchenSlotClick(hit.obj);
  else if (hit && hit.type === 'dish_drop') handleDishDropClick();
  else gameState.selectedQueueId = null;
});

canvas.addEventListener('pointermove', (ev) => {
  const pt = getCanvasCoords(ev);
  hoverTarget = hitTest(pt.x, pt.y);
  canvas.style.cursor = hoverTarget ? 'pointer' : 'default';
  if (draggingQueueId !== null) {
    dragPos = pt;
    if (Math.hypot(pt.x - pointerDownPos.x, pt.y - pointerDownPos.y) > 8) pointerMovedEnough = true;
  }
});

canvas.addEventListener('pointerup', (ev) => {
  if (draggingQueueId === null) return;
  const pt = getCanvasCoords(ev);
  const droppedId = draggingQueueId;
  draggingQueueId = null;
  if (pointerMovedEnough) {
    const hit = hitTest(pt.x, pt.y);
    if (hit && hit.type === 'table') {
      if (!seatGroupAtTable(droppedId, hit.obj.id)) sound.angry();
    }
  }
});

canvas.addEventListener('contextmenu', (ev) => {
  ev.preventDefault();
  if (!gameState || (gameState.phase !== 'playing' && gameState.phase !== 'closing')) return;
  gameState.waitress.actionQueue = [];
  gameState.selectedQueueId = null;
});

/* =========================================================================
 * Stage Clear / Results Celebration & Top 10 Board
 * ========================================================================= */

function clearResultTimers() {
  resultTimers.forEach((id) => clearTimeout(id));
  resultTimers = [];
}

function computeStars(score, lv, reputation) {
  if (reputation <= 0) return 0;
  if (score >= lv.stars[2]) return 3;
  if (score >= lv.stars[1]) return 2;
  if (score >= lv.stars[0]) return 1;
  return 0;
}

function finishStage(survived) {
  gameState.phase = 'ended';
  gameState.displayScore = gameState.score;
  sound.stopBgm();
  updateHUD(true);

  const ch = gameState.character;
  const lv = gameState.level;
  const stars = survived ? computeStars(gameState.score, lv, gameState.reputation) : 0;
  const cleared = stars >= 1;
  gameState._finalStars = stars;

  const { isNewRecord } = saveLevelResult(lv.id, stars, gameState.score);

  dom.resultsRibbon.textContent = cleared ? (stars === 3 ? 'PERFECT CLEAR!' : 'STAGE CLEAR!') : 'TRY AGAIN!';
  dom.resultsRibbon.classList.toggle('fail', !cleared);
  dom.resultsHeroImg.src = ch.heroArt;
  dom.resServed.textContent = String(gameState.servedGuests);
  dom.resTips.textContent = `+${gameState.tipScore.toLocaleString()}`;
  dom.resChain.textContent = `×${gameState.maxChain}`;
  dom.newBestPill.classList.toggle('hidden', !isNewRecord || !cleared);
  dom.btnSubmitScore.disabled = false;
  dom.submitFeedback.textContent = '';
  dom.btnNextStage.classList.toggle('hidden', !cleared || lv.id >= LEVELS.length);

  dom.resStars.forEach((el) => el.classList.remove('earned'));
  dom.resScoreNum.textContent = '0';
  dom.overlayResults.classList.remove('hidden');

  if (cleared) {
    sound.victory();
    spawnConfetti(STAGE_W / 2, 160, 48);
  } else {
    sound.fail();
  }

  // Rolling score counter animation
  const finalScore = gameState.score;
  const rollStart = performance.now();
  const rollDur = 750;
  function rollStep(now) {
    if (dom.overlayResults.classList.contains('hidden')) return;
    const u = Math.min(1, (now - rollStart) / rollDur);
    const eased = 1 - Math.pow(1 - u, 3);
    dom.resScoreNum.textContent = Math.round(finalScore * eased).toLocaleString();
    if (u < 1) requestAnimationFrame(rollStep);
  }
  requestAnimationFrame(rollStep);

  // Staggered star slam pops!
  clearResultTimers();
  for (let i = 0; i < stars; i++) {
    const tid = setTimeout(() => {
      dom.resStars[i].classList.add('earned');
      sound.starPop(i + 1);
      spawnConfetti(STAGE_W * 0.62, 220, 22);
    }, 320 + i * 340);
    resultTimers.push(tid);
  }
}

function togglePause() {
  if (!gameState || activeScreen !== 'play') return;
  if (gameState.phase === 'playing' || gameState.phase === 'closing') {
    gameState._prevPhase = gameState.phase;
    gameState.phase = 'paused';
    dom.overlayPause.classList.remove('hidden');
  } else if (gameState.phase === 'paused') {
    gameState.phase = gameState._prevPhase || 'playing';
    dom.overlayPause.classList.add('hidden');
  }
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function renderLeaderboard() {
  dom.lbFilterRow.querySelectorAll('.lb-chip').forEach((b) => {
    b.classList.toggle('active', b.dataset.lbLevel === lbFilter);
  });
  dom.lbList.innerHTML = '<div class="lb-empty">...</div>';
  try {
    const rows = await fetchTop10(lbFilter);
    if (!rows.length) {
      dom.lbList.innerHTML = '<div class="lb-empty">No records yet!</div>';
      return;
    }
    dom.lbList.innerHTML = rows
      .map((r, i) => {
        const ch = CHARACTER_MAP[r.characterId] || CHARACTERS[0];
        const isNew = r.id && r.id === lastSubmittedId;
        const medals = ['🥇', '🥈', '🥉'];
        const rankStr = medals[i] || `#${i + 1}`;
        const starsStr = '★'.repeat(r.stars || 0) + '☆'.repeat(Math.max(0, 3 - (r.stars || 0)));
        return `
          <div class="lb-row rank-${i + 1}${isNew ? ' is-new' : ''}">
            <span class="lb-rank">${rankStr}</span>
            <img src="${ch.bustArt}" alt="${ch.displayName}" class="lb-bust" />
            <span class="lb-name">${escapeHtml(r.name)}</span>
            <span class="lb-stage">S${r.levelId}</span>
            <span class="lb-stars">${starsStr}</span>
            <span class="lb-score tabular">${Number(r.score).toLocaleString()}</span>
          </div>
        `;
      })
      .join('');
  } catch {
    dom.lbList.innerHTML = '<div class="lb-empty">Could not load records</div>';
  }
}

function openLeaderboard() {
  sound.unlock();
  sound.click();
  if (activeScreen === 'play' && gameState && (gameState.phase === 'playing' || gameState.phase === 'closing')) {
    togglePause();
  }
  dom.overlayLb.classList.remove('hidden');
  renderLeaderboard();
}

/* =========================================================================
 * Wire UI Controls
 * ========================================================================= */

dom.btnToStages.addEventListener('click', () => {
  sound.unlock();
  sound.confirm();
  showScreen('stages');
});

dom.btnBackStaff.addEventListener('click', () => {
  sound.unlock();
  sound.click();
  showScreen('select');
});

dom.btnLaunchStage.addEventListener('click', () => launchStage(selectedLevelId));

dom.btnSelLb.addEventListener('click', openLeaderboard);
dom.btnStagesLb.addEventListener('click', openLeaderboard);
dom.btnCloseLb.addEventListener('click', () => dom.overlayLb.classList.add('hidden'));

dom.lbFilterRow.querySelectorAll('.lb-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.click();
    lbFilter = btn.dataset.lbLevel;
    renderLeaderboard();
  });
});

dom.btnSelSfx.addEventListener('click', toggleSfx);
dom.btnHudSfx.addEventListener('click', toggleSfx);
dom.btnSelBgm.addEventListener('click', toggleBgm);
dom.btnHudBgm.addEventListener('click', toggleBgm);

dom.btnHudPause.addEventListener('click', togglePause);
dom.btnResume.addEventListener('click', togglePause);
dom.btnPauseRetry.addEventListener('click', () => launchStage(selectedLevelId));
dom.btnPauseStages.addEventListener('click', () => showScreen('stages'));
dom.btnPauseStaff.addEventListener('click', () => showScreen('select'));

dom.btnSuper.addEventListener('click', triggerSuper);
dom.btnNextStage.addEventListener('click', () => launchStage(Math.min(LEVELS.length, selectedLevelId + 1)));
dom.btnResRetry.addEventListener('click', () => launchStage(selectedLevelId));
dom.btnResStages.addEventListener('click', () => showScreen('stages'));

dom.scoreSubmitForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!gameState || gameState.scoreSubmitted) return;
  const name = dom.playerNameInput.value.trim() || 'PLAYER';
  dom.btnSubmitScore.disabled = true;
  try {
    const res = await submitScore({
      name,
      levelId: gameState.level.id,
      characterId: gameState.character.id,
      score: gameState.score,
      stars: gameState._finalStars || 0,
      served: gameState.servedGuests,
      maxChain: gameState.maxChain,
    });
    gameState.scoreSubmitted = true;
    lastSubmittedId = res.entry.id;
    sound.starPop(3);
    dom.submitFeedback.textContent = res.rank ? `🏆 RANK #${res.rank}!` : 'SAVED!';
  } catch {
    dom.btnSubmitScore.disabled = false;
    dom.submitFeedback.textContent = 'Save failed';
  }
});

window.addEventListener('keydown', (ev) => {
  if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
  if (ev.code === 'Space') {
    ev.preventDefault();
    if (activeScreen === 'play') triggerSuper();
  } else if (ev.code === 'Escape') {
    if (!dom.overlayLb.classList.contains('hidden')) dom.overlayLb.classList.add('hidden');
    else if (activeScreen === 'play') togglePause();
  }
});

window.addEventListener('resize', fitStageToViewport);
window.addEventListener('orientationchange', fitStageToViewport);

/* =========================================================================
 * Boot
 * ========================================================================= */

async function init() {
  document.title = GAME_TITLE;
  fitStageToViewport();
  setupHiDPICanvas();
  syncAudioButtons();
  buildRoster();
  showScreen('select');

  await preloadAllAssets();
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(mainLoop);
}

init();
