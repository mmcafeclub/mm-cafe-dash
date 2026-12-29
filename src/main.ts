import '@fontsource/anton/latin-400.css';
import '@fontsource/great-vibes/latin-400.css';
import '@fontsource/playfair-display/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';

import './styles/tokens.css';
import './styles/intro.css';
import './styles/screens.css';
import './styles/hud.css';
import './styles/modals.css';

import { sound } from './audio/audio.ts';
import {
  CHARACTERS,
  CHARACTER_MAP,
  GAME_TITLE,
  LEVELS,
  LEVEL_MAP,
  RULES,
  STAR_TITLES,
} from './core/config.ts';
import type {
  CharacterConfig,
  CharacterId,
  GameSettings,
  GameState,
  SeenTips,
  SignatureFlair,
  StageActId,
  StageGrade,
} from './core/types.ts';
import { computeVenueLayout } from './core/venue.ts';
import { drawCharacterFrame, preloadAllAssets } from './render/assets.ts';
import { drawDishIcon } from './render/dishes.ts';
import { invalidateEnvironmentCache } from './render/environment.ts';
import { drawGuestAvatar } from './render/guests.ts';
import { hitTestScene, renderGameScene, type HitTarget } from './render/renderer.ts';
import {
  fetchTop10,
  getLeaderboardMode,
  loadSavedPlayerName,
  submitScore,
} from './services/leaderboard.ts';
import {
  isLevelUnlocked,
  loadProgress,
  loadSettings,
  saveLevelResult,
  saveSettings,
} from './services/storage.ts';
import {
  closeOrderDialog,
  handleDishDropTap,
  handleFloorSpillTap,
  handlePassWindowTap,
  handleStageTap,
  handleTableTap,
  handleTraySlotTap,
  seatGroupAtTable,
  setActiveHoldTarget,
  tapOrderDialogSeat,
  triggerSuper,
} from './sim/actions.ts';
import { buildContextualCoachingTip } from './sim/coaching.ts';
import { resetChekiFocus } from './sim/cheki.ts';
import { getComboTierInfo } from './sim/combo.ts';
import { updateSimulation } from './sim/simulation.ts';
import { ACT_META, stageInputDown, stageInputUp } from './sim/stage.ts';
import { createGameState, relayoutGameState } from './sim/state.ts';
import { tapTableAccent, tapTablesidePrompt } from './sim/tableside.ts';
import {
  applyViewportToDOM,
  computeViewportMetrics,
  tryLockLandscape,
  type ViewportMetrics,
} from './ui/viewport.ts';

type ScreenName = 'intro' | 'select' | 'stages' | 'play';

const params = new URLSearchParams(window.location.search);
const QA_MODE = params.get('qa') === '1';
const UNLOCK_ALL = QA_MODE || params.get('unlockAll') === '1';
const DIRECT_LEVEL = params.get('level') ? Number(params.get('level')) : null;
const EMBED_MODE = params.get('embed') === '1';
const STAGE_ENABLED = params.get('stage') !== '0';
const CHEKI_ENABLED = params.get('cheki') !== '0';
const FORCE_CHEKI = params.get('forceCheki') === '1';
const CHEKI_TAP_PARAM = params.get('chekiTap') === '1';
const TOUCH_PARAM = params.get('touch');

function postToParent(type: string, payload?: Record<string, unknown>): void {
  if (!EMBED_MODE) return;
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(payload ? { type, payload } : { type }, '*');
    }
  } catch {
    // Ignore cross-origin frame restrictions
  }
}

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

const FLAIR_TITLES: Record<SignatureFlair, string> = {
  pepper: 'FRESH CRACKED PEPPER!',
  glaze: 'DEMI-GLACE SWIRL!',
  garnish: 'ARTISAN GARNISH!',
};

function el<T extends Element = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing DOM element #${id}`);
  return node as unknown as T;
}

const dom = {
  portraitGuard: el('portrait-guard'),
  stageRoot: el('stage-root'),

  // Screens
  screenIntro: el('screen-intro'),
  screenSelect: el('screen-select'),
  screenStages: el('screen-stages'),
  screenPlay: el('screen-play'),

  // Intro
  introLoader: el('intro-loader'),
  introLoadFill: el('intro-load-fill'),
  introLoadPct: el('intro-load-pct'),
  btnTapStart: el<HTMLButtonElement>('btn-tap-start'),
  btnIntroMute: el<HTMLButtonElement>('btn-intro-mute'),

  // Select
  btnSelLb: el<HTMLButtonElement>('btn-sel-lb'),
  btnSelMute: el<HTMLButtonElement>('btn-sel-mute'),
  heroWatermark: el('hero-watermark'),
  heroArtImg: el<HTMLImageElement>('hero-art-img'),
  heroQuote: el('hero-quote'),
  selectChibiCanvas: el<HTMLCanvasElement>('select-chibi-canvas'),
  heroRoleTag: el('hero-role-tag'),
  heroName: el('hero-name'),
  heroStatBars: el('hero-stat-bars'),
  heroSuperIcon: el('hero-super-icon'),
  heroSuperName: el('hero-super-name'),
  heroTacticHint: el('hero-tactic-hint'),
  rosterList: el('roster-list'),
  btnToStages: el<HTMLButtonElement>('btn-to-stages'),

  // Stage Map
  btnBackStaff: el<HTMLButtonElement>('btn-back-staff'),
  stagesBust: el<HTMLImageElement>('stages-bust'),
  totalStarsCount: el('total-stars-count'),
  btnStagesLb: el<HTMLButtonElement>('btn-stages-lb'),
  btnStagesMute: el<HTMLButtonElement>('btn-stages-mute'),
  stageCardsGrid: el('stage-cards-grid'),
  stageSelCode: el('stage-sel-code'),
  stageSelTitle: el('stage-sel-title'),
  stageSelHighlight: el('stage-sel-highlight'),
  stageSelTargets: el('stage-sel-targets'),
  btnLaunchStage: el<HTMLButtonElement>('btn-launch-stage'),

  // Gameplay HUD
  canvas: el<HTMLCanvasElement>('game-canvas'),
  hudBust: el<HTMLImageElement>('hud-bust'),
  hudScore: el('hud-score'),
  hudFeverChip: el('hud-fever-chip'),
  hudStarFill: el('hud-star-fill'),
  hudPins: [1, 2, 3, 4, 5].map((i) => el(`hud-pin-${i}`)),
  hudStagePill: el('hud-stage-pill'),
  hudTimerPill: el('hud-timer-pill'),
  hudTimer: el('hud-timer'),
  hudComboWrap: el('hud-combo-wrap'),
  hudComboVal: el('hud-combo-val'),
  hudComboMult: el('hud-combo-mult'),
  hudComboFill: el('hud-combo-fill'),
  hudFeverWrap: el('hud-fever-bar-wrap'),
  hudFeverLbl: el('hud-fever-lbl'),
  hudFeverFill: el('hud-fever-fill'),
  hudHearts: el('hud-hearts'),
  btnHudMute: el<HTMLButtonElement>('btn-hud-mute'),
  btnHudPause: el<HTMLButtonElement>('btn-hud-pause'),
  traySlots: [el<HTMLButtonElement>('tray-slot-0'), el<HTMLButtonElement>('tray-slot-1')],
  btnSuper: el<HTMLButtonElement>('btn-super'),
  superRingArc: el<SVGCircleElement>('super-ring-arc'),
  superOrbIcon: el('super-orb-icon'),
  superOrbPct: el('super-orb-pct'),

  // Live Stage Performance Overlay
  stagePerfOverlay: el('stage-perf-overlay'),
  spCard: el('sp-card'),
  spKicker: el('sp-kicker'),
  spTitle: el('sp-title'),
  spSub: el('sp-sub'),
  spVisual: el('sp-visual'),
  spGrade: el('sp-grade'),
  btnSpAction: el<HTMLButtonElement>('btn-sp-action'),
  spTimerFill: el('sp-timer-fill'),

  // Floating Multi-Guest Order Dialog
  orderDialog: el('order-dialog'),
  orderDialogTitle: el('order-dialog-title'),
  orderDialogSub: el('order-dialog-sub'),
  btnOrderClose: el<HTMLButtonElement>('btn-order-close'),
  orderDialogLayout: el('order-dialog-layout'),

  // Tableside Finishing Overlay
  tsOverlay: el('tableside-overlay'),
  tsCard: el('tableside-card'),
  tsTitle: el('ts-title'),
  tsDishCanvas: el<HTMLCanvasElement>('ts-dish-canvas'),
  tsDots: Array.from(el('ts-dots').querySelectorAll('.ts-dot')),
  tsTapCount: el('ts-tap-count'),
  tsTimerFill: el('ts-timer-fill'),

  // Coaching Pill, Banners & Cut-in
  coachPill: el('coach-pill'),
  coachText: el('coach-text'),
  btnCoachSkip: el<HTMLButtonElement>('btn-coach-skip'),
  preshiftPill: el('preshift-pill'),
  preshiftStage: el('preshift-stage'),
  preshiftHighlight: el('preshift-highlight'),
  bannerLayer: el('banner-layer'),
  bannerText: el('banner-text'),
  superCutin: el('super-cutin'),
  cutinBand: el('cutin-band'),
  cutinHero: el<HTMLImageElement>('cutin-hero'),
  cutinChar: el('cutin-char'),
  cutinMove: el('cutin-move'),

  // Pause & Settings
  overlayPause: el('overlay-pause'),
  btnSetMaster: el<HTMLButtonElement>('btn-set-master'),
  btnSetBgm: el<HTMLButtonElement>('btn-set-bgm'),
  btnSetSfx: el<HTMLButtonElement>('btn-set-sfx'),
  btnSetShake: el<HTMLButtonElement>('btn-set-shake'),
  btnSetTouch: el<HTMLButtonElement>('btn-set-touch'),
  btnSetCheki: el<HTMLButtonElement>('btn-set-cheki'),
  btnResume: el<HTMLButtonElement>('btn-resume'),
  btnPauseRetry: el<HTMLButtonElement>('btn-pause-retry'),
  btnPauseStages: el<HTMLButtonElement>('btn-pause-stages'),
  btnPauseStaff: el<HTMLButtonElement>('btn-pause-staff'),

  // Results
  overlayResults: el('overlay-results'),
  resultsRibbon: el('results-ribbon'),
  resultsHeroImg: el<HTMLImageElement>('results-hero-img'),
  resultsRankPill: el('results-rank-pill'),
  resStars: [1, 2, 3, 4, 5].map((i) => el(`res-star-${i}`)),
  resPins: [1, 2, 3, 4, 5].map((i) => el(`res-pin-${i}`)),
  newBestPill: el('new-best-pill'),
  resScoreNum: el('res-score-num'),
  resultsTargetFill: el('results-target-fill'),
  resultsTargetLabel: el('results-target-label'),
  resServed: el('res-served'),
  resTips: el('res-tips'),
  resCombo: el('res-combo'),
  resFever: el('res-fever'),
  resTouch: el('res-touch'),
  resWalkoutsChip: el('res-walkouts-chip'),
  resWalkouts: el('res-walkouts'),
  resultsCoachTip: el('results-coach-tip'),
  scoreSubmitForm: el<HTMLFormElement>('score-submit-form'),
  playerNameInput: el<HTMLInputElement>('player-name-input'),
  btnSubmitScore: el<HTMLButtonElement>('btn-submit-score'),
  submitFeedback: el('submit-feedback'),
  btnNextStage: el<HTMLButtonElement>('btn-next-stage'),
  btnResRetry: el<HTMLButtonElement>('btn-res-retry'),
  btnResStages: el<HTMLButtonElement>('btn-res-stages'),

  // Leaderboard
  overlayLb: el('overlay-leaderboard'),
  lbTitle: el('lb-title'),
  btnCloseLb: el<HTMLButtonElement>('btn-close-lb'),
  lbFilterRow: el('lb-filter-row'),
  lbList: el('lb-list'),
};

const ctx = dom.canvas.getContext('2d')!;

// App State
let settings: GameSettings = loadSettings();
let touchParamOverride: 'accent' | 'classic' | null =
  TOUCH_PARAM === 'classic' ? 'classic' : TOUCH_PARAM === 'accent' ? 'accent' : null;
const getActiveTouchMode = (): 'accent' | 'classic' =>
  touchParamOverride ?? (settings.chefsTouchMode === 'classic' ? 'classic' : 'accent');
let chekiTapParamOverride: boolean | null = CHEKI_TAP_PARAM ? true : null;
const getActiveChekiTapMode = (): boolean =>
  chekiTapParamOverride ?? Boolean(settings.chekiTapMode);
sound.applySettings(settings);

let viewport: ViewportMetrics = computeViewportMetrics();
let activeScreen: ScreenName = 'intro';
let selectedCharId: CharacterId = 'hanna';
let selectedLevelId = 1;
let lbFilter = 'all';
let lastSubmittedId: string | null = null;
let assetsReady = false;

let gameState: GameState | null = null;
let lastFrameTime = 0;
let uiClock = 0;
let hoverTarget: HitTarget | null = null;
let draggingQueueId: number | null = null;
let dragPos = { x: 0, y: 0 };
let pointerDownPos = { x: 0, y: 0 };
let pointerMovedEnough = false;
let queueWasAlreadySelected = false;
let holdPointerId: number | null = null;
let holdOrigin = { x: 0, y: 0 };
let chekiPointerId: number | null = null;
let chekiPointerType = 'mouse';
let chekiLiveCssPos = { x: 0, y: 0 };
let chekiSteadyOrigin: { x: number; y: number } | null = null;
let chekiWasPosing = false;
let spPointerId: number | null = null;

const seenTips: SeenTips = {
  seat: false,
  order: false,
  pickup: false,
  serve: false,
  check: false,
  clear: false,
  drop: false,
  holdClean: false,
  multiOrder: false,
  skipped: Boolean(settings.tutorialCompleted),
};

let quoteTimeout: number | null = null;
let cutinTimeout: number | null = null;
let bannerTimeout: number | null = null;
let resultTimers: number[] = [];

// Diff signatures to eliminate per-frame DOM churn
let lastHeartsSig = '';
let lastTraySig = '';
let lastOrderDialogSig = '';
let lastScoreStr = '';
let lastTimerStr = '';
let lastTsDishId = '';
let lastTsTaps = -1;
let lastSpKey = '';

/* ========================================================================= */
/* Viewport Adaptation & Portrait Guard                                      */
/* ========================================================================= */

function syncCanvasResolution(): void {
  const w = viewport.stageW;
  const h = viewport.stageH;
  const dpr = viewport.dpr;
  if (dom.canvas.width !== Math.round(w * dpr) || dom.canvas.height !== Math.round(h * dpr)) {
    dom.canvas.width = Math.round(w * dpr);
    dom.canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    invalidateEnvironmentCache();
  }
}

function handleResize(): void {
  viewport = computeViewportMetrics();
  applyViewportToDOM(dom.stageRoot, viewport);
  syncCanvasResolution();

  dom.portraitGuard.classList.toggle('hidden', !viewport.isPortrait);
  if (viewport.isPortrait && activeScreen === 'play' && gameState && (gameState.phase === 'playing' || gameState.phase === 'closing')) {
    pauseGame();
  }

  if (gameState) {
    const newLayout = computeVenueLayout(
      viewport.stageW,
      viewport.safeInsets,
      Boolean(gameState.level.boothTableId),
      gameState.level.id,
    );
    relayoutGameState(gameState, newLayout);
  }
}

/* ========================================================================= */
/* Settings & Mute Sync                                                      */
/* ========================================================================= */

function syncSettingsUI(): void {
  sound.applySettings(settings);
  saveSettings(settings);
  const muted = settings.masterMuted;
  [dom.btnIntroMute, dom.btnSelMute, dom.btnStagesMute, dom.btnHudMute].forEach((b) => {
    b.classList.toggle('muted', muted);
    b.textContent = muted ? '🔇' : '🔊';
  });
  dom.btnSetMaster.textContent = muted ? '🔇 Sound: OFF' : '🔊 Sound: ON';
  dom.btnSetMaster.classList.toggle('off', muted);
  dom.btnSetBgm.textContent = settings.bgmMuted ? '♪ Music: OFF' : '♪ Music: ON';
  dom.btnSetBgm.classList.toggle('off', settings.bgmMuted);
  dom.btnSetSfx.textContent = settings.sfxMuted ? '🔔 SFX: OFF' : '🔔 SFX: ON';
  dom.btnSetSfx.classList.toggle('off', settings.sfxMuted);
  dom.btnSetShake.textContent = settings.reducedShake ? '〰 Shake: OFF' : '〰 Shake: ON';
  dom.btnSetShake.classList.toggle('off', settings.reducedShake);
  const touchMode = getActiveTouchMode();
  dom.btnSetTouch.textContent = touchMode === 'classic' ? '★ Touch: 6-TAP CLASSIC' : '★ Touch: ON-TABLE';
  dom.btnSetTouch.classList.toggle('off', touchMode === 'classic');
  const chekiTap = getActiveChekiTapMode();
  dom.btnSetCheki.textContent = chekiTap ? '📷 Cheki: TAP STEADY' : '📷 Cheki: HOLD STILL';
  dom.btnSetCheki.classList.toggle('off', chekiTap);
}

function toggleMasterMute(): void {
  sound.unlock();
  settings.masterMuted = !settings.masterMuted;
  syncSettingsUI();
  if (!settings.masterMuted) sound.click();
}

/* ========================================================================= */
/* Screen Navigation                                                         */
/* ========================================================================= */

function applyCharacterTheme(ch: CharacterConfig): void {
  const root = document.documentElement.style;
  root.setProperty('--hero-accent', ch.accent);
  root.setProperty('--hero-light', ch.accentLight);
  root.setProperty('--hero-dark', ch.accentDark);
}

function showScreen(name: ScreenName): void {
  activeScreen = name;
  dom.screenIntro.classList.toggle('hidden', name !== 'intro');
  dom.screenSelect.classList.toggle('hidden', name !== 'select');
  dom.screenStages.classList.toggle('hidden', name !== 'stages');
  dom.screenPlay.classList.toggle('hidden', name !== 'play');
  dom.overlayPause.classList.add('hidden');
  dom.overlayResults.classList.add('hidden');
  dom.tsOverlay.classList.add('hidden');
  dom.stagePerfOverlay.classList.add('hidden');
  dom.orderDialog.classList.add('hidden');
  dom.preshiftPill.classList.add('hidden');
  dom.coachPill.classList.add('hidden');
  if (name === 'stages') buildStageMap();
  if (name !== 'play') {
    releaseChekiHold();
    sound.stopPerformanceMusic(false);
    sound.stopBgm();
  }
}

/* ========================================================================= */
/* Character Select                                                          */
/* ========================================================================= */

function buildRoster(): void {
  dom.rosterList.innerHTML = '';
  for (const ch of CHARACTERS) {
    const card = document.createElement('button');
    card.type = 'button';
    card.id = `roster-${ch.id}`;
    card.className = `roster-card${ch.id === selectedCharId ? ' selected' : ''}`;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(ch.id === selectedCharId));
    card.style.setProperty('--card-accent', ch.accent);
    card.innerHTML = `
      <span class="roster-p1">1P</span>
      <div class="roster-bust-wrap">
        <img src="${ch.bustArt}" alt="${ch.displayName}" class="roster-bust" />
      </div>
      <div class="roster-meta">
        <span class="roster-name">${ch.name}</span>
        <span class="roster-tag">${ch.roleTag}</span>
        <span class="roster-super-mini">${ch.feverBonus.icon} ${ch.feverBonus.name}</span>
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

function showHeroQuote(ch: CharacterConfig): void {
  if (quoteTimeout !== null) window.clearTimeout(quoteTimeout);
  dom.heroQuote.textContent = ch.lines.select[Math.floor(Math.random() * ch.lines.select.length)];
  dom.heroQuote.classList.remove('hidden');
  quoteTimeout = window.setTimeout(() => dom.heroQuote.classList.add('hidden'), 1500);
}

function selectCharacter(charId: CharacterId, animate: boolean): void {
  const ch = CHARACTER_MAP[charId];
  selectedCharId = charId;
  applyCharacterTheme(ch);

  for (const item of CHARACTERS) {
    const node = document.getElementById(`roster-${item.id}`);
    if (node) {
      const on = item.id === charId;
      node.classList.toggle('selected', on);
      node.setAttribute('aria-checked', String(on));
    }
  }

  dom.heroWatermark.textContent = ch.name;
  dom.heroRoleTag.textContent = ch.roleTag;
  dom.heroName.textContent = ch.name;
  dom.heroSuperIcon.textContent = ch.feverBonus.icon;
  dom.heroSuperName.textContent = ch.feverBonus.name;
  dom.heroTacticHint.textContent = ch.tacticHint;

  dom.heroArtImg.classList.remove('enter');
  dom.heroArtImg.src = ch.heroArt;
  dom.heroArtImg.alt = ch.displayName;
  if (animate) {
    void dom.heroArtImg.offsetWidth;
    dom.heroArtImg.classList.add('enter');
    showHeroQuote(ch);
  }

  const statDefs = [
    { icon: '⚡', label: 'SPEED', val: ch.pips.speed },
    { icon: '★', label: 'TIPS', val: ch.pips.tips },
    { icon: '♥', label: 'SERVICE', val: ch.pips.service },
  ];
  dom.heroStatBars.innerHTML = statDefs
    .map(
      (s) => `
      <div class="stat-row">
        <span class="stat-ic">${s.icon}</span>
        <span class="stat-lbl">${s.label}</span>
        <div class="stat-pips">
          ${[1, 2, 3, 4, 5].map((i) => `<span class="stat-pip${i <= s.val ? ' on' : ''}"></span>`).join('')}
        </div>
      </div>`,
    )
    .join('');

  dom.stagesBust.src = ch.bustArt;
  dom.hudBust.src = ch.bustArt;
}

function renderSelectChibi(t: number): void {
  if (activeScreen !== 'select') return;
  const c = dom.selectChibiCanvas.getContext('2d');
  if (!c) return;
  c.clearRect(0, 0, 110, 120);
  c.fillStyle = 'rgba(28, 23, 25, 0.25)';
  c.beginPath();
  c.ellipse(55, 108, 22, 6, 0, 0, Math.PI * 2);
  c.fill();
  const dir = WALK_SHOWCASE[Math.floor(t * 0.85) % WALK_SHOWCASE.length];
  const frame = Math.floor(t * 6) % 3;
  drawCharacterFrame(c, selectedCharId, dir.anim, frame, 55, 109, 102, dir.flipX);
}

/* ========================================================================= */
/* 10-Stage Campaign Map                                                     */
/* ========================================================================= */

function buildStageMap(): void {
  const prog = loadProgress();
  let totalStars = 0;
  let firstUnclear: number | null = null;

  for (const lv of LEVELS) {
    const earned = prog.stars[String(lv.id)] ?? 0;
    totalStars += earned;
    if (earned < RULES.unlockMinStars && firstUnclear === null && isLevelUnlocked(lv.id, prog, UNLOCK_ALL)) {
      firstUnclear = lv.id;
    }
  }
  dom.totalStarsCount.textContent = String(totalStars);
  dom.stagesBust.src = CHARACTER_MAP[selectedCharId].bustArt;

  if (!isLevelUnlocked(selectedLevelId, prog, UNLOCK_ALL)) {
    selectedLevelId = firstUnclear ?? 1;
  }

  dom.stageCardsGrid.innerHTML = '';
  for (const lv of LEVELS) {
    const earned = prog.stars[String(lv.id)] ?? 0;
    const unlocked = isLevelUnlocked(lv.id, prog, UNLOCK_ALL);
    const isNext = firstUnclear === lv.id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `stage-node-${lv.id}`;
    btn.disabled = !unlocked;
    btn.className = `stage-node${lv.id === selectedLevelId ? ' selected' : ''}${unlocked ? '' : ' locked'}`;
    btn.innerHTML = `
      ${isNext && unlocked ? '<span class="stage-next-tag">NEXT</span>' : ''}
      <div class="stage-node-head">
        <div class="stage-num-badge">${lv.id}</div>
        <span class="stage-node-chip">${lv.badge}</span>
      </div>
      <canvas class="stage-dish-canvas" width="68" height="58"></canvas>
      <div class="stage-node-title">${lv.title}</div>
      ${
        unlocked
          ? `<div class="stage-stars">${[1, 2, 3, 4, 5].map((i) => `<span class="stage-star${i <= earned ? ' on' : ''}">★</span>`).join('')}</div>`
          : '<div class="stage-lock-pill">🔒 3★ PREV</div>'
      }
    `;

    btn.addEventListener('click', () => {
      if (!unlocked) return;
      sound.unlock();
      sound.select();
      selectStage(lv.id);
    });
    btn.addEventListener('dblclick', () => {
      if (!unlocked) return;
      sound.unlock();
      launchStage(lv.id);
    });
    dom.stageCardsGrid.appendChild(btn);

    const dcv = btn.querySelector('canvas');
    const dctx = dcv?.getContext('2d');
    if (dctx) drawDishIcon(dctx, lv.featureIcon, 34, 32, 1.38, true);
  }

  selectStage(selectedLevelId);
}

function selectStage(levelId: number): void {
  const lv = LEVEL_MAP[levelId];
  if (!lv) return;
  selectedLevelId = levelId;
  for (const item of LEVELS) {
    const node = document.getElementById(`stage-node-${item.id}`);
    if (node) node.classList.toggle('selected', item.id === levelId);
  }
  dom.stageSelCode.textContent = lv.code;
  dom.stageSelTitle.textContent = lv.title;
  dom.stageSelHighlight.textContent = lv.newHighlight;
  dom.stageSelTargets.textContent = `1★ ${lv.stars[0].toLocaleString()} · 3★ ${lv.stars[2].toLocaleString()} · 5★ ${lv.stars[4].toLocaleString()}`;
}

/* ========================================================================= */
/* Launch, Events, HUD & Cut-Ins                                             */
/* ========================================================================= */

function clearResultTimers(): void {
  resultTimers.forEach((id) => window.clearTimeout(id));
  resultTimers = [];
}

function showBanner(text: string, duration = 0.78, feverStyle = false): void {
  if (bannerTimeout !== null) window.clearTimeout(bannerTimeout);
  dom.bannerText.textContent = text;
  dom.bannerText.classList.toggle('fever', feverStyle);
  dom.bannerLayer.classList.remove('hidden');
  dom.bannerText.style.animation = 'none';
  void dom.bannerText.offsetWidth;
  dom.bannerText.style.animation = '';
  bannerTimeout = window.setTimeout(() => dom.bannerLayer.classList.add('hidden'), duration * 1000);
}

function showCutin(kicker: string, headline: string): void {
  if (cutinTimeout !== null) window.clearTimeout(cutinTimeout);
  dom.cutinHero.src = CHARACTER_MAP[selectedCharId].heroArt;
  dom.cutinChar.textContent = kicker;
  dom.cutinMove.textContent = headline;
  dom.superCutin.classList.remove('hidden');
  dom.cutinBand.style.animation = 'none';
  void dom.cutinBand.offsetWidth;
  dom.cutinBand.style.animation = '';
  cutinTimeout = window.setTimeout(() => dom.superCutin.classList.add('hidden'), 740);
}

function releaseActiveHold(pointerId?: number): void {
  if (pointerId !== undefined && holdPointerId !== null && pointerId !== holdPointerId) return;
  holdPointerId = null;
  if (gameState && gameState.activeHoldTarget) {
    setActiveHoldTarget(gameState, null);
  }
}

function releaseChekiHold(pointerId?: number): void {
  if (pointerId !== undefined && chekiPointerId !== null && pointerId !== chekiPointerId) return;
  chekiPointerId = null;
  chekiSteadyOrigin = null;
  chekiWasPosing = false;
  if (gameState && !gameState.chekiTapMode) {
    if (gameState.waitress.cheki) {
      resetChekiFocus(gameState, 'release');
    }
    gameState.chekiHoldTableId = null;
  }
}

function launchStage(levelId: number): void {
  sound.unlock();
  sound.confirm();
  clearResultTimers();
  releaseActiveHold();
  releaseChekiHold();
  selectedLevelId = levelId;
  lastHeartsSig = '';
  lastTraySig = '';
  lastOrderDialogSig = '';
  lastScoreStr = '';
  lastTimerStr = '';
  lastTsDishId = '';
  lastTsTaps = -1;
  lastSpKey = '';
  spPointerId = null;

  gameState = createGameState(
    levelId,
    selectedCharId,
    viewport.stageW,
    viewport.safeInsets,
    QA_MODE,
    getActiveTouchMode(),
    STAGE_ENABLED,
    CHEKI_ENABLED,
    FORCE_CHEKI,
    getActiveChekiTapMode(),
  );
  const ch = gameState.character;
  const lv = gameState.level;
  applyCharacterTheme(ch);
  invalidateEnvironmentCache();

  const maxS = lv.stars[4];
  lv.stars.forEach((thresh, i) => {
    dom.hudPins[i].style.left = `${i === 4 ? 98 : Math.round((thresh / maxS) * 100)}%`;
    dom.hudPins[i].classList.remove('lit');
  });

  dom.hudBust.src = ch.bustArt;
  dom.hudStagePill.textContent = lv.code;
  dom.superOrbIcon.textContent = ch.special.icon;
  dom.preshiftStage.textContent = `${lv.code} · ${lv.title}`;
  dom.preshiftHighlight.textContent = lv.newHighlight;

  showScreen('play');
  dom.preshiftPill.classList.remove('hidden');
  updateHUD(true);
  sound.stopPerformanceMusic(false);
  sound.startBgm(114 + Math.min(18, (lv.id - 1) * 2.2), lv.bgmTrack);
}

function drainEvents(): void {
  if (!gameState || !gameState.events.length) return;
  const events = gameState.events;
  gameState.events = [];

  for (const ev of events) {
    switch (ev.type) {
      case 'click': sound.click(); break;
      case 'soft_deny': sound.softDeny(); break;
      case 'undo': sound.undo(); break;
      case 'arrival': sound.arrival(); break;
      case 'seat': sound.seat(); break;
      case 'color_match': sound.colorMatch(); break;
      case 'perfect_host': sound.perfectHost(); break;
      case 'order': sound.order(); break;
      case 'order_seat_tap': sound.orderSeatTap(ev.value ?? 0); break;
      case 'ready': sound.ready(); break;
      case 'pickup': sound.pickup(); break;
      case 'serve': sound.serve(ev.value ?? 1); break;
      case 'double_serve': sound.doubleServe(ev.value ?? 2); break;
      case 'reorder': sound.reorder(); break;
      case 'coin': sound.coin(); break;
      case 'bus': sound.bus(); break;
      case 'scrub_tick': sound.scrubTick(); break;
      case 'clean_done': sound.cleanDone(); break;
      case 'spill_spawn': sound.spillSpawn(); break;
      case 'slip': sound.slip(); break;
      case 'dump': sound.dump(Boolean(ev.flag)); break;
      case 'angry': sound.angry(); break;
      case 'urgent_table': sound.urgentWarning(); break;
      case 'combo_step': sound.comboStep(ev.value ?? 1.5); break;
      case 'star_pop': {
        const starNum = ev.level ?? 1;
        if (dom.hudPins[starNum - 1]) dom.hudPins[starNum - 1].classList.add('lit');
        sound.starPop(starNum);
        break;
      }
      case 'special':
        sound.special();
        showCutin(gameState.character.name, '⚡ RUSH!');
        break;
      case 'fever_start':
        sound.feverStart();
        break;
      case 'peak_hour':
        sound.peakHour();
        break;
      case 'tableside_tap':
        sound.tablesideTap(ev.value ?? 1);
        dom.tsCard.classList.remove('tap-bounce');
        void dom.tsCard.offsetWidth;
        dom.tsCard.classList.add('tap-bounce');
        break;
      case 'tableside_done':
        sound.tablesideComplete(ev.value ?? 1);
        break;
      case 'accent_open':
        sound.accentOpen();
        break;
      case 'accent_hit':
        sound.tablesideComplete(ev.value ?? 2);
        break;
      case 'wai_rescue':
        sound.waiRescue();
        break;
      case 'iris_charm_tip':
        sound.irisCharmTip();
        break;
      case 'stage_offer':
        sound.stageOffer();
        break;
      case 'stage_hands_full':
        sound.stageHandsFull();
        break;
      case 'stage_perf_start':
        releaseChekiHold();
        sound.startPerformanceMusic((ev.text as StageActId) ?? 'sing');
        break;
      case 'stage_count_in':
        sound.stageCountIn(Boolean(ev.flag));
        break;
      case 'stage_hold_start':
        sound.stageHoldStart();
        break;
      case 'stage_hold_release':
        sound.stageHoldRelease((ev.text as StageGrade) ?? 'miss');
        break;
      case 'stage_hit':
        if (ev.text === 'echo_cue') {
          sound.stageEchoCue(ev.level ?? 0, Boolean(ev.flag));
        } else if (ev.text === 'guitar') {
          sound.stageGuitarStrum(ev.level ?? 0, ev.value === 2 ? 'perfect' : ev.value === 1 ? 'good' : 'miss');
        } else if (ev.text === 'dance_a') {
          sound.stageDanceStep(ev.value ?? 1, false);
        } else if (ev.text === 'dance_b') {
          sound.stageDanceStep((ev.level ?? 0) + 1, (ev.value ?? 0) < 0);
        }
        dom.spCard.classList.remove('pulse');
        void dom.spCard.offsetWidth;
        dom.spCard.classList.add('pulse');
        break;
      case 'stage_resolve':
        sound.stageApplause((ev.text as StageGrade) ?? 'miss');
        break;
      case 'stage_perf_end':
        spPointerId = null;
        sound.stopPerformanceMusic(true);
        break;
      case 'cheki_offer':
        sound.chekiOffer();
        break;
      case 'cheki_focus_tick':
        sound.chekiFocusTick(ev.value ?? 0.5);
        break;
      case 'cheki_wobble':
        sound.chekiWobble();
        break;
      case 'cheki_snap':
        sound.chekiShutter();
        break;
      case 'cheki_expire':
        break;
      case 'closing':
        sound.closing();
        break;
      case 'countdown':
        sound.countdown(Boolean(ev.flag));
        if (ev.flag) dom.preshiftPill.classList.add('hidden');
        break;
      case 'banner':
        showBanner(ev.text ?? '', ev.text === 'FEVER TIME!' || ev.text === 'PEAK HOUR!' ? 0.95 : 0.72, ev.text === 'FEVER TIME!');
        break;
      case 'stage_end':
        openResults(Boolean(ev.flag), ev.value ?? 0);
        break;
    }
  }
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function syncOrderDialog(): void {
  if (!gameState || !gameState.orderDialog) {
    if (lastOrderDialogSig !== '') {
      lastOrderDialogSig = '';
      dom.orderDialog.classList.add('hidden');
    }
    return;
  }
  const dlg = gameState.orderDialog;
  const tbl = gameState.tables.find((t) => t.id === dlg.tableId);
  if (!tbl || !tbl.group) {
    dom.orderDialog.classList.add('hidden');
    lastOrderDialogSig = '';
    return;
  }

  const reqSeats = dlg.seats.filter((s) => s.required);
  const doneCount = reqSeats.filter((s) => s.tapped).length;
  const sig = `${dlg.tableId}:${dlg.isReorder ? 'R' : 'O'}:${dlg.seats.map((s) => `${s.seatIdx}${s.required ? 'r' : 'o'}${s.tapped ? '1' : '0'}`).join(',')}`;
  if (sig === lastOrderDialogSig) return;
  lastOrderDialogSig = sig;

  dom.orderDialog.classList.remove('hidden');
  dom.orderDialogTitle.textContent = `TABLE ${tbl.id} · ${dlg.isReorder ? 'REORDER' : 'ORDER'}`;
  dom.orderDialogSub.textContent = dlg.isReorder
    ? `Tap waving guest${reqSeats.length > 1 ? 's' : ''} (${doneCount}/${reqSeats.length})`
    : `Tap each guest (${doneCount}/${reqSeats.length})`;

  const size = tbl.group.size;
  const layoutCls = size <= 2 ? 'layout-2' : size <= 4 ? 'layout-4' : 'layout-6';
  dom.orderDialogLayout.className = `order-dialog-layout ${layoutCls}`;
  dom.orderDialogLayout.innerHTML = '';

  const makeSeatBtn = (seatIdx: number): HTMLButtonElement => {
    const seat = dlg.seats[seatIdx];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `order-seat-btn${seat.tapped ? ' tapped' : seat.required ? ' required' : ' optional'}`;
    btn.disabled = !seat.required || seat.tapped;
    btn.setAttribute('aria-label', seat.tapped ? `Guest ${seatIdx + 1} done` : seat.required ? `Take guest ${seatIdx + 1} order` : `Guest ${seatIdx + 1} relaxing`);
    const chipText = seat.tapped ? '✓' : seat.required ? 'TAP' : '·';
    const labelText = seat.tapped ? 'DONE' : seat.required ? 'ORDER' : 'SET';
    btn.innerHTML = `<span class="order-seat-chip">${chipText}</span><canvas width="56" height="56"></canvas><span class="order-seat-name">${labelText}</span>`;
    const c = btn.querySelector('canvas')?.getContext('2d');
    if (c && tbl.group?.members[seatIdx]) {
      drawGuestAvatar(c, tbl.group.members[seatIdx], 28, 34, {
        mood: seat.tapped ? 'happy' : seat.required ? 'neutral' : 'happy',
        facing: 'front',
        guestType: tbl.group.typeKey,
        scale: 0.72,
        clock: 0,
        isVip: Boolean(tbl.group.spec.vip && seatIdx === 0),
        isRegular: Boolean(tbl.group.spec.hasFavorite && !tbl.group.spec.impatient && seatIdx === 0),
        isImpatient: Boolean(tbl.group.spec.impatient && seatIdx === 0),
      });
    }
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!gameState) return;
      sound.unlock();
      tapOrderDialogSeat(gameState, seatIdx, seenTips);
      drainEvents();
      syncOrderDialog();
    });
    return btn;
  };

  const emblem = document.createElement('div');
  emblem.className = 'order-table-emblem';
  emblem.textContent = `T${tbl.id}`;

  if (size <= 2) {
    dom.orderDialogLayout.appendChild(makeSeatBtn(0));
    dom.orderDialogLayout.appendChild(emblem);
    if (size >= 2) dom.orderDialogLayout.appendChild(makeSeatBtn(1));
  } else if (size <= 4) {
    const topCount = Math.min(2, size);
    for (let i = 0; i < topCount; i++) dom.orderDialogLayout.appendChild(makeSeatBtn(i));
    dom.orderDialogLayout.appendChild(emblem);
    for (let i = topCount; i < size; i++) dom.orderDialogLayout.appendChild(makeSeatBtn(i));
  } else {
    const topCount = Math.min(3, size);
    for (let i = 0; i < topCount; i++) dom.orderDialogLayout.appendChild(makeSeatBtn(i));
    dom.orderDialogLayout.appendChild(emblem);
    for (let i = topCount; i < size; i++) dom.orderDialogLayout.appendChild(makeSeatBtn(i));
  }
}

function syncStageOverlay(): void {
  const p = gameState?.stagePerf;
  if (!p) {
    if (lastSpKey !== '') {
      lastSpKey = '';
      dom.stagePerfOverlay.classList.add('hidden');
      dom.btnSpAction.classList.remove('holding');
    }
    return;
  }

  dom.stagePerfOverlay.classList.remove('hidden');
  const meta = ACT_META[p.act];
  const phaseKey = `${p.id}:${p.phase}`;

  if (phaseKey !== lastSpKey) {
    lastSpKey = phaseKey;
    dom.spKicker.textContent = `LIVE STAGE ♪ · ${meta.kicker}`;
    dom.spTitle.textContent = meta.title;
    dom.spSub.textContent = meta.sub;
    dom.btnSpAction.textContent = meta.actionLabel;
    dom.spGrade.classList.add('hidden');

    if (p.phase === 'count_in') {
      dom.spVisual.innerHTML = '<div id="sp-count-big" class="sp-count-big">3</div>';
      dom.btnSpAction.disabled = true;
    } else if (p.phase === 'active') {
      dom.btnSpAction.disabled = false;
      if (p.act === 'sing') {
        dom.spVisual.innerHTML =
          '<div class="sp-sing-track"><div class="sp-sing-sweet"></div><div id="sp-sing-bar" class="sp-sing-bar"></div><div id="sp-sing-head" class="sp-sing-head"></div></div>';
      } else if (p.act === 'guitar') {
        dom.spVisual.innerHTML =
          `<div class="sp-beat-lane"><div class="sp-beat-hitline"></div>${p.beats.map((_, i) => `<div class="sp-beat-marker" id="sp-beat-${i}">♪</div>`).join('')}</div>`;
      } else if (p.act === 'dance_a') {
        dom.spVisual.innerHTML =
          `<div class="sp-dance-wrap"><div class="sp-dance-pips">${Array.from({ length: p.targetTaps }, (_, i) => `<span class="sp-dance-pip" id="sp-dp-${i}"></span>`).join('')}</div><span id="sp-dance-count" class="sp-dance-count">0 / ${p.targetTaps}</span></div>`;
      } else {
        dom.spVisual.innerHTML =
          `<div class="sp-echo-row">${p.beats.map((b, i) => `<div class="sp-echo-pad${b.isRest ? ' rest' : ''}" id="sp-ep-${i}">${b.isRest ? 'PAUSE' : `BEAT ${i + 1}`}</div>`).join('')}</div>`;
      }
    } else {
      dom.btnSpAction.disabled = true;
      dom.btnSpAction.classList.remove('holding');
      dom.spVisual.innerHTML = `<div class="sp-count-big">${p.heartsRestored > 0 ? `+${p.heartsRestored}♥` : '♪'}</div>`;
      dom.spGrade.textContent = p.pointsAwarded > 0 ? `${p.feedbackText} +${p.pointsAwarded}` : p.feedbackText;
      dom.spGrade.className = `sp-grade ${p.grade ?? 'miss'}`;
    }
  }

  dom.btnSpAction.classList.toggle('holding', p.isHolding);

  if (p.phase === 'count_in') {
    const rem = Math.max(0, p.countInDuration - p.phaseElapsed);
    const num = Math.max(1, Math.ceil((rem / Math.max(0.01, p.countInDuration)) * 3));
    const elCount = document.getElementById('sp-count-big');
    if (elCount) elCount.textContent = String(num);
    dom.spTimerFill.style.width = `${Math.max(0, Math.min(100, (rem / Math.max(0.1, p.countInDuration)) * 100))}%`;
    return;
  }

  if (p.phase === 'resolve') {
    const rem = Math.max(0, p.resolveDuration - p.phaseElapsed);
    dom.spTimerFill.style.width = `${Math.max(0, Math.min(100, (rem / Math.max(0.1, p.resolveDuration)) * 100))}%`;
    return;
  }

  // Active phase visual updates
  const remFrac = Math.max(0, Math.min(1, 1 - p.phaseElapsed / Math.max(0.1, p.activeDuration)));
  dom.spTimerFill.style.width = `${remFrac * 100}%`;

  if (p.act === 'sing') {
    const headFrac = Math.max(0, Math.min(1, p.phaseElapsed / Math.max(0.1, p.activeDuration)));
    const head = document.getElementById('sp-sing-head');
    const bar = document.getElementById('sp-sing-bar');
    if (head) head.style.left = `${headFrac * 100}%`;
    if (bar) {
      const start = p.holdStartTime ?? p.phaseElapsed;
      const startFrac = p.holdStartTime !== null ? start / Math.max(0.1, p.activeDuration) : headFrac;
      const endFrac = p.holdEndTime !== null ? p.holdEndTime / Math.max(0.1, p.activeDuration) : headFrac;
      bar.style.left = `${startFrac * 100}%`;
      bar.style.width = `${Math.max(0, (endFrac - startFrac) * 100)}%`;
    }
    dom.spSub.textContent = p.isHolding ? 'Release inside the gold zone!' : meta.sub;
  } else if (p.act === 'guitar') {
    p.beats.forEach((b, i) => {
      const node = document.getElementById(`sp-beat-${i}`);
      if (!node) return;
      const dt = b.time - p.phaseElapsed;
      const xPct = 22 + dt * 52;
      node.style.left = `${xPct}%`;
      node.style.opacity = xPct < -6 || xPct > 106 ? '0' : '1';
      node.className = `sp-beat-marker${b.state !== 'pending' ? ` ${b.state}` : ''}`;
    });
  } else if (p.act === 'dance_a') {
    for (let i = 0; i < p.targetTaps; i++) {
      const pip = document.getElementById(`sp-dp-${i}`);
      if (pip) pip.classList.toggle('on', i < p.taps);
    }
    const cnt = document.getElementById('sp-dance-count');
    if (cnt) cnt.textContent = `${p.taps} / ${p.targetTaps}${p.taps >= p.targetTaps ? ' · ENCORE!' : ''}`;
  } else {
    const inDemo = p.phaseElapsed < p.echoDemoDuration;
    dom.spSub.textContent = inDemo ? 'Watch the 4-beat cue…' : 'YOUR TURN! Skip the PAUSE beat!';
    dom.btnSpAction.disabled = inDemo && p.phaseElapsed < p.echoDemoDuration - 0.18;
    p.beats.forEach((b, i) => {
      const pad = document.getElementById(`sp-ep-${i}`);
      if (!pad) return;
      const demoLit = inDemo && p.phaseElapsed >= b.time && p.phaseElapsed <= b.time + 0.34;
      pad.className = `sp-echo-pad${b.isRest ? ' rest' : ''}${demoLit ? ' demo' : ''}${b.state !== 'pending' ? ` ${b.state}` : ''}`;
    });
  }
}

function updateHUD(force = false): void {
  if (!gameState) return;
  const lv = gameState.level;

  const scoreStr = gameState.displayScore.toLocaleString();
  if (force || scoreStr !== lastScoreStr) {
    lastScoreStr = scoreStr;
    dom.hudScore.textContent = scoreStr;
  }
  const pct = Math.min(100, (gameState.score / Math.max(1, lv.stars[4])) * 100);
  dom.hudStarFill.style.width = `${pct}%`;
  for (let i = 0; i < 5; i++) {
    dom.hudPins[i].classList.toggle('lit', i < gameState.starsReached);
  }

  const isClosing = gameState.phase === 'closing';
  const timerStr = formatTimer(isClosing ? gameState.closingLeft : gameState.timeLeft);
  if (force || timerStr !== lastTimerStr) {
    lastTimerStr = timerStr;
    dom.hudTimer.textContent = timerStr;
  }
  dom.hudTimerPill.classList.toggle('closing', isClosing);
  dom.hudTimerPill.classList.toggle('urgent', gameState.phase === 'playing' && gameState.timeLeft <= 15);

  if (gameState.comboCount >= 2) {
    const tierInfo = getComboTierInfo(gameState.comboCount);
    dom.hudComboWrap.classList.remove('hidden');
    dom.hudComboVal.textContent = `${gameState.comboCount} CHAIN`;
    dom.hudComboMult.textContent = `×${tierInfo.mult}`;
    dom.hudComboMult.classList.toggle('boosted', tierInfo.mult > 1);
    dom.hudComboFill.style.width = `${Math.max(0, Math.min(100, (gameState.comboTimer / gameState.comboDuration) * 100))}%`;
  } else {
    dom.hudComboWrap.classList.add('hidden');
  }

  const feverOn = gameState.feverTimer > 0;
  const peakOn = gameState.peakHourTimer > 0;
  const fb = gameState.character.feverBonus;
  dom.hudFeverChip.classList.toggle('hidden', !feverOn && !peakOn);
  if (feverOn || peakOn) {
    dom.hudFeverChip.textContent = feverOn ? `FEVER · ${fb.shortLabel}` : `PEAK · ${fb.shortLabel}`;
  }
  dom.hudFeverWrap.classList.toggle('active', feverOn || peakOn);
  dom.hudFeverLbl.textContent = feverOn
    ? `${fb.icon} ${fb.shortLabel} · ×2`
    : peakOn
      ? `PEAK · ${fb.shortLabel}`
      : 'FEVER';
  const feverPct = feverOn
    ? (gameState.feverTimer / gameState.feverDuration) * 100
    : gameState.feverCharge;
  dom.hudFeverFill.style.width = `${Math.max(0, Math.min(100, feverPct))}%`;

  if (!gameState.stagePerf) {
    sound.setBgmEnergy(
      114 + Math.min(18, (lv.id - 1) * 2) + (gameState.timeLeft < 20 || gameState.peakHourTimer > 0 ? 12 : 0),
      feverOn,
    );
  }

  const heartsSig = String(gameState.reputation);
  if (force || heartsSig !== lastHeartsSig) {
    lastHeartsSig = heartsSig;
    let html = '';
    for (let i = 0; i < RULES.reputation; i++) {
      html += `<span class="${i < gameState.reputation ? 'heart-on' : 'heart-off'}">♥</span>`;
    }
    dom.hudHearts.innerHTML = html;
  }

  // Tray Orbs: strictly live physically held items (direct steering — no planned previews!)
  const traySig = gameState.waitress.hands
    .map((h) => `${h.kind}:${h.itemId}:${h.orphaned ? 1 : 0}`)
    .join('|');
  if (force || traySig !== lastTraySig) {
    lastTraySig = traySig;
    for (let i = 0; i < 2; i++) {
      const orb = dom.traySlots[i];
      orb.classList.remove('filled', 'dirty', 'orphaned');
      const item = gameState.waitress.hands[i];
      if (item) {
        orb.classList.add(item.kind === 'dirty' ? 'dirty' : item.orphaned ? 'orphaned' : 'filled');
        orb.innerHTML = '<canvas width="50" height="50"></canvas>';
        const c = orb.querySelector('canvas')?.getContext('2d');
        if (c) drawDishIcon(c, item.kind === 'dirty' ? 'dirty' : item.itemId, 25, 27, 1.05, item.kind === 'food');
      } else {
        orb.innerHTML = '<span class="tray-empty-dot"></span>';
      }
    }
  }

  // Floating Multi-Guest Order Dialog & Live Stage Performance Overlay
  syncOrderDialog();
  syncStageOverlay();

  // Level 1 non-blocking coaching pill (hold-to-clean & multi-guest orders)
  if (
    lv.id === 1 &&
    gameState.phase === 'playing' &&
    !gameState.tablesidePrompt &&
    !settings.tutorialCompleted &&
    !seenTips.skipped
  ) {
    if (seenTips.holdClean && seenTips.multiOrder) {
      settings.tutorialCompleted = true;
      saveSettings(settings);
      dom.coachPill.classList.add('hidden');
    } else if (!seenTips.holdClean && gameState.tables.some((t) => t.state === 'dirty')) {
      dom.coachText.textContent = 'Press & HOLD on the dirty table to wipe it clean!';
      dom.coachPill.classList.remove('hidden');
    } else if (
      !seenTips.multiOrder &&
      (gameState.orderDialog || gameState.tables.some((t) => t.state === 'ready_order' && (t.group?.size ?? 0) >= 2))
    ) {
      dom.coachText.textContent = 'Tap each guest at the table to take their order!';
      dom.coachPill.classList.remove('hidden');
    } else {
      dom.coachPill.classList.add('hidden');
    }
  } else {
    dom.coachPill.classList.add('hidden');
  }

  // RUSH Orb (universal 10s speed boost on cooldown)
  const isActive = gameState.specialTimer > 0;
  const isReady = gameState.specialCharge >= 100 && !isActive;
  dom.btnSuper.classList.toggle('active', isActive);
  dom.btnSuper.classList.toggle('ready', isReady);
  dom.btnSuper.disabled = !isReady || (gameState.phase !== 'playing' && gameState.phase !== 'closing');
  const ringLen = 276.46;
  const ringFrac = isActive
    ? gameState.specialTimer / RULES.rushDuration
    : gameState.specialCharge / 100;
  dom.superRingArc.style.strokeDashoffset = String(ringLen * (1 - Math.max(0, Math.min(1, ringFrac))));
  const cdLeft = Math.ceil((1 - gameState.specialCharge / 100) * RULES.rushCooldown);
  dom.superOrbPct.textContent = isActive
    ? `${gameState.specialTimer.toFixed(1)}s`
    : isReady
      ? 'RUSH!'
      : `${cdLeft}s`;

  // Tableside Finishing Overlay sync
  const ts = gameState.tablesidePrompt;
  if (ts) {
    dom.tsOverlay.classList.remove('hidden');
    if (lastTsDishId !== ts.dishId) {
      lastTsDishId = ts.dishId;
      dom.tsTitle.textContent = FLAIR_TITLES[ts.flairType];
      const tc = dom.tsDishCanvas.getContext('2d');
      if (tc) {
        tc.clearRect(0, 0, 110, 80);
        drawDishIcon(tc, ts.dishId, 55, 42, 2.05, true);
      }
    }
    if (lastTsTaps !== ts.taps) {
      lastTsTaps = ts.taps;
      dom.tsTapCount.textContent = `${ts.taps}/${ts.targetTaps}`;
      dom.tsDots.forEach((dot, idx) => dot.classList.toggle('on', idx < ts.taps));
    }
    dom.tsTimerFill.style.width = `${Math.max(0, Math.min(100, (ts.timeLeft / ts.duration) * 100))}%`;
  } else {
    dom.tsOverlay.classList.add('hidden');
    lastTsDishId = '';
    lastTsTaps = -1;
  }
}

/* ========================================================================= */
/* Pause & Results                                                           */
/* ========================================================================= */

function pauseGame(): void {
  if (!gameState || activeScreen !== 'play') return;
  if (gameState.phase === 'playing' || gameState.phase === 'closing' || gameState.phase === 'countdown') {
    releaseActiveHold();
    releaseChekiHold();
    draggingQueueId = null;
    pointerMovedEnough = false;
    queueWasAlreadySelected = false;
    spPointerId = null;
    gameState.prevPhase = gameState.phase;
    gameState.phase = 'paused';
    sound.pauseMusic();
    dom.overlayPause.classList.remove('hidden');
  }
}

function resumeGame(): void {
  if (!gameState || activeScreen !== 'play' || gameState.phase !== 'paused') return;
  if (viewport.isPortrait) return;
  gameState.phase = gameState.prevPhase ?? 'playing';
  sound.resumeMusic();
  dom.overlayPause.classList.add('hidden');
}

function togglePause(): void {
  if (!gameState || activeScreen !== 'play') return;
  if (gameState.phase === 'paused') resumeGame();
  else pauseGame();
}

function openResults(cleared: boolean, stars: number): void {
  if (!gameState) return;
  sound.stopPerformanceMusic(false);
  sound.stopBgm();
  releaseActiveHold();
  releaseChekiHold();
  dom.tsOverlay.classList.add('hidden');
  dom.stagePerfOverlay.classList.add('hidden');
  dom.orderDialog.classList.add('hidden');
  dom.preshiftPill.classList.add('hidden');
  dom.coachPill.classList.add('hidden');
  updateHUD(true);

  const ch = gameState.character;
  const lv = gameState.level;
  const { isNewRecord } = saveLevelResult(lv.id, stars, gameState.score);
  postToParent('mm-dash:shift-complete', {
    levelId: lv.id,
    characterId: ch.id,
    score: gameState.score,
    stars,
    cleared,
  });

  dom.resultsRibbon.textContent = cleared
    ? stars === 5
      ? gameState.walkouts === 0
        ? 'M.M. PERFECTION!'
        : '5-STAR SHIFT!'
      : 'SHIFT CLEARED!'
    : stars > 0
      ? 'NEED 3★ TO ADVANCE'
      : 'TRY AGAIN!';
  dom.resultsRibbon.classList.toggle('fail', stars === 0);
  dom.resultsRibbon.classList.toggle('almost', !cleared && stars > 0);
  dom.resultsHeroImg.src = ch.heroArt;
  dom.resultsRankPill.textContent = STAR_TITLES[stars] ?? STAR_TITLES[0];
  dom.resServed.textContent = String(gameState.servedGuests);
  dom.resTips.textContent = `+${gameState.tipScore.toLocaleString()}`;
  dom.resCombo.textContent = String(gameState.maxCombo);
  dom.resFever.textContent = String(gameState.feverCount);
  dom.resTouch.textContent = String(gameState.tablesidePerfects);
  dom.resWalkouts.textContent = String(gameState.walkouts);
  dom.resWalkoutsChip.classList.toggle('warn', gameState.walkouts > 0);
  dom.resWalkoutsChip.classList.toggle('clean', gameState.walkouts === 0 && cleared);
  dom.resultsCoachTip.textContent = buildContextualCoachingTip(gameState);

  dom.newBestPill.classList.toggle('hidden', !isNewRecord || !cleared);
  if (!dom.playerNameInput.value.trim()) {
    const savedName = loadSavedPlayerName();
    if (savedName) dom.playerNameInput.value = savedName;
  }
  dom.playerNameInput.disabled = false;
  dom.btnSubmitScore.disabled = false;
  dom.btnSubmitScore.textContent = '🏆 SAVE';
  dom.btnSubmitScore.classList.remove('saved');
  dom.submitFeedback.textContent = '';

  const nextAvailable = cleared && lv.id < LEVELS.length;
  dom.btnNextStage.classList.toggle('hidden', !nextAvailable);

  const maxS = Math.max(1, lv.stars[4]);
  const pct5 = Math.min(100, (gameState.score / maxS) * 100);
  dom.resultsTargetFill.style.width = `${pct5}%`;
  lv.stars.forEach((thresh, i) => {
    dom.resPins[i].style.left = `${i === 4 ? 98 : Math.round((thresh / maxS) * 100)}%`;
    dom.resPins[i].classList.toggle('lit', i < stars);
  });

  if (stars < RULES.unlockMinStars) {
    const gate = lv.stars[RULES.unlockMinStars - 1];
    const gap = Math.max(0, gate - gameState.score);
    dom.resultsTargetLabel.textContent = `${gap.toLocaleString()} PTS TO ${RULES.unlockMinStars}★ ADVANCE (${gate.toLocaleString()})`;
  } else if (stars < 5) {
    const gap = Math.max(0, lv.stars[stars] - gameState.score);
    dom.resultsTargetLabel.textContent = `${gap.toLocaleString()} PTS TO ${stars + 1}★ (${lv.stars[stars].toLocaleString()})`;
  } else {
    dom.resultsTargetLabel.textContent = `ALL 5 STARS EARNED! (${lv.stars[4].toLocaleString()}+)`;
  }

  dom.resStars.forEach((s) => s.classList.remove('earned'));
  dom.resScoreNum.textContent = '0';
  dom.overlayResults.classList.remove('hidden');

  if (cleared) sound.victory();
  else sound.fail();

  const finalScore = gameState.score;
  const rollStart = performance.now();
  const rollDur = 700;
  const rollStep = (now: number): void => {
    if (dom.overlayResults.classList.contains('hidden')) return;
    const u = Math.min(1, (now - rollStart) / rollDur);
    dom.resScoreNum.textContent = Math.round(finalScore * (1 - Math.pow(1 - u, 3))).toLocaleString();
    if (u < 1) requestAnimationFrame(rollStep);
  };
  requestAnimationFrame(rollStep);

  clearResultTimers();
  for (let i = 0; i < stars; i++) {
    const tid = window.setTimeout(() => {
      dom.resStars[i].classList.add('earned');
      sound.starPop(i + 1);
    }, 260 + i * 240);
    resultTimers.push(tid);
  }
}

/* ========================================================================= */
/* Leaderboard                                                               */
/* ========================================================================= */

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildLbFilters(): void {
  dom.lbFilterRow.innerHTML = '';
  const all = ['all', ...LEVELS.map((l) => String(l.id))];
  for (const key of all) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `lb-chip${lbFilter === key ? ' active' : ''}`;
    b.dataset.lbLevel = key;
    b.textContent = key === 'all' ? 'ALL' : `S${key}`;
    b.addEventListener('click', () => {
      sound.click();
      lbFilter = key;
      void renderLeaderboard();
    });
    dom.lbFilterRow.appendChild(b);
  }
}

async function renderLeaderboard(): Promise<void> {
  const isGlobal = getLeaderboardMode() === 'global';
  dom.lbTitle.textContent = isGlobal ? '🏆 GLOBAL TOP 10' : '🏆 LOCAL TOP 10';
  dom.lbFilterRow.querySelectorAll('.lb-chip').forEach((b) => {
    b.classList.toggle('active', (b as HTMLElement).dataset.lbLevel === lbFilter);
  });
  dom.lbList.innerHTML = '<div class="lb-empty">Loading...</div>';
  try {
    const rows = await fetchTop10(lbFilter);
    if (!rows.length) {
      dom.lbList.innerHTML = '<div class="lb-empty">No scores recorded yet!</div>';
      return;
    }
    const medals = ['🥇', '🥈', '🥉'];
    dom.lbList.innerHTML = rows
      .map((r, i) => {
        const ch = CHARACTER_MAP[r.characterId] ?? CHARACTERS[0];
        const isNew = r.id === lastSubmittedId;
        const starsStr = '★'.repeat(r.stars) + '☆'.repeat(Math.max(0, 5 - r.stars));
        return `
          <div class="lb-row rank-${i + 1}${isNew ? ' is-new' : ''}">
            <span>${medals[i] ?? `#${i + 1}`}</span>
            <img src="${ch.bustArt}" alt="${ch.displayName}" class="lb-bust" />
            <span>${escapeHtml(r.name)}</span>
            <span class="lb-stage">S${r.levelId}</span>
            <span class="lb-stars">${starsStr}</span>
            <span class="lb-score tabular">${r.score.toLocaleString()}</span>
          </div>`;
      })
      .join('');
  } catch {
    dom.lbList.innerHTML = '<div class="lb-empty">Could not load scores</div>';
  }
}

function openLeaderboard(): void {
  sound.unlock();
  sound.click();
  if (activeScreen === 'play' && gameState && (gameState.phase === 'playing' || gameState.phase === 'closing')) {
    pauseGame();
  }
  dom.overlayLb.classList.remove('hidden');
  void renderLeaderboard();
}

/* ========================================================================= */
/* Pointer / Touch Input Mapping (Direct Steering + Continuous Hold-to-Clean)*/
/* ========================================================================= */

function getCanvasCoords(ev: PointerEvent): { x: number; y: number } {
  const rect = dom.canvas.getBoundingClientRect();
  const stageW = gameState ? gameState.layout.stageW : viewport.stageW;
  return {
    x: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * stageW,
    y: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * viewport.stageH,
  };
}

dom.canvas.addEventListener('pointerdown', (ev) => {
  if (ev.button === 2 || !gameState) return;
  if (gameState.phase !== 'playing' && gameState.phase !== 'closing') return;
  if (gameState.tablesidePrompt || gameState.stagePerf) return;
  // Ignore accidental second finger while holding steady for a Cheki shot
  if (chekiPointerId !== null && ev.pointerId !== chekiPointerId) return;
  sound.unlock();

  // Tapping outside the floating order dialog closes it and immediately processes the new tap!
  if (gameState.orderDialog) {
    closeOrderDialog(gameState);
    lastOrderDialogSig = '';
    dom.orderDialog.classList.add('hidden');
  }

  releaseActiveHold();
  releaseChekiHold();
  const pt = getCanvasCoords(ev);
  pointerDownPos = pt;
  pointerMovedEnough = false;
  const hit = hitTestScene(gameState, pt.x, pt.y);

  if (hit?.type === 'queue') {
    const id = Number(hit.id);
    queueWasAlreadySelected = gameState.selectedQueueId === id;
    draggingQueueId = id;
    dragPos = pt;
    gameState.selectedQueueId = id;
    sound.click();
    try { dom.canvas.setPointerCapture(ev.pointerId); } catch {}
    return;
  }

  if (hit?.type === 'floor_spill') {
    gameState.selectedQueueId = null;
    const spId = Number(hit.id);
    if (handleFloorSpillTap(gameState, spId) && gameState.waitress.hands.length < RULES.handSlots) {
      holdPointerId = ev.pointerId;
      holdOrigin = pt;
      setActiveHoldTarget(gameState, { kind: 'floor_spill', targetId: spId });
      try { dom.canvas.setPointerCapture(ev.pointerId); } catch {}
    }
  } else if (hit?.type === 'table_accent') {
    gameState.selectedQueueId = null;
    tapTableAccent(gameState);
  } else if (hit?.type === 'table') {
    const tbl = gameState.tables.find((t) => t.id === hit.id);
    if (tbl) {
      const ok = handleTableTap(gameState, tbl, seenTips);
      if (ok && gameState.selectedQueueId === null && tbl.state === 'ready_cheki' && !gameState.chekiTapMode) {
        chekiPointerId = ev.pointerId;
        chekiPointerType = ev.pointerType || 'mouse';
        chekiLiveCssPos = { x: ev.clientX, y: ev.clientY };
        gameState.chekiHoldTableId = tbl.id;
        if (gameState.waitress.cheki?.tableId === tbl.id) {
          chekiWasPosing = true;
          chekiSteadyOrigin = { x: ev.clientX, y: ev.clientY };
          gameState.waitress.cheki.holding = true;
        } else {
          // Do not measure drift while the waitress is still walking over!
          chekiWasPosing = false;
          chekiSteadyOrigin = null;
        }
        try { dom.canvas.setPointerCapture(ev.pointerId); } catch {}
      } else if (ok && gameState.selectedQueueId === null && gameState.waitress.hands.length < RULES.handSlots) {
        if (tbl.spill) {
          holdPointerId = ev.pointerId;
          holdOrigin = pt;
          setActiveHoldTarget(gameState, { kind: 'table_spill', targetId: tbl.id });
          try { dom.canvas.setPointerCapture(ev.pointerId); } catch {}
        } else if (tbl.state === 'dirty') {
          holdPointerId = ev.pointerId;
          holdOrigin = pt;
          setActiveHoldTarget(gameState, { kind: 'table_dirty', targetId: tbl.id });
          try { dom.canvas.setPointerCapture(ev.pointerId); } catch {}
        }
      }
    }
  } else if (hit?.type === 'kitchen_window') {
    gameState.selectedQueueId = null;
    handlePassWindowTap(gameState, Number(hit.id));
  } else if (hit?.type === 'dish_drop') {
    gameState.selectedQueueId = null;
    handleDishDropTap(gameState);
  } else if (hit?.type === 'stage_spot') {
    gameState.selectedQueueId = null;
    handleStageTap(gameState);
  } else {
    gameState.selectedQueueId = null;
  }
  drainEvents();
});

dom.canvas.addEventListener('pointermove', (ev) => {
  if (!gameState) return;
  const pt = getCanvasCoords(ev);
  hoverTarget = hitTestScene(gameState, pt.x, pt.y);
  dom.canvas.style.cursor = hoverTarget ? 'pointer' : 'default';
  if (draggingQueueId !== null) {
    dragPos = pt;
    if (Math.hypot(pt.x - pointerDownPos.x, pt.y - pointerDownPos.y) > 8) {
      pointerMovedEnough = true;
    }
  }
  if (holdPointerId === ev.pointerId && Math.hypot(pt.x - holdOrigin.x, pt.y - holdOrigin.y) > 76) {
    releaseActiveHold(ev.pointerId);
  }
  if (chekiPointerId === ev.pointerId) {
    chekiLiveCssPos = { x: ev.clientX, y: ev.clientY };
    if (chekiWasPosing && chekiSteadyOrigin && gameState.waitress.cheki && !gameState.chekiTapMode) {
      const maxDrift =
        chekiPointerType === 'touch' ? RULES.chekiTouchMaxDriftCssPx : RULES.chekiMaxDriftCssPx;
      if (Math.hypot(ev.clientX - chekiSteadyOrigin.x, ev.clientY - chekiSteadyOrigin.y) > maxDrift) {
        resetChekiFocus(gameState, 'drift');
        chekiSteadyOrigin = { x: ev.clientX, y: ev.clientY };
        drainEvents();
      }
    }
  }
});

dom.canvas.addEventListener('pointerup', (ev) => {
  releaseActiveHold(ev.pointerId);
  releaseChekiHold(ev.pointerId);
  if (draggingQueueId === null || !gameState) return;
  const pt = getCanvasCoords(ev);
  const droppedId = draggingQueueId;
  const wasAlreadySelected = queueWasAlreadySelected;
  draggingQueueId = null;
  queueWasAlreadySelected = false;
  if (pointerMovedEnough) {
    const hit = hitTestScene(gameState, pt.x, pt.y);
    if (hit?.type === 'table') {
      if (!seatGroupAtTable(gameState, droppedId, Number(hit.id), seenTips)) {
        sound.softDeny();
      }
    }
    gameState.selectedQueueId = null;
    drainEvents();
  } else if (wasAlreadySelected) {
    gameState.selectedQueueId = null;
  }
  pointerMovedEnough = false;
});

dom.canvas.addEventListener('pointercancel', (ev) => {
  releaseActiveHold(ev.pointerId);
  releaseChekiHold(ev.pointerId);
  draggingQueueId = null;
  pointerMovedEnough = false;
  queueWasAlreadySelected = false;
  if (gameState) gameState.selectedQueueId = null;
});

dom.canvas.addEventListener('lostpointercapture', (ev) => {
  releaseActiveHold(ev.pointerId);
  releaseChekiHold(ev.pointerId);
});

window.addEventListener('blur', () => {
  releaseActiveHold();
  releaseChekiHold();
  releaseSpHold();
  draggingQueueId = null;
  pointerMovedEnough = false;
  queueWasAlreadySelected = false;
});

dom.canvas.addEventListener('contextmenu', (ev) => {
  ev.preventDefault();
  if (!gameState) return;
  releaseActiveHold();
  releaseChekiHold();
  if (gameState.waitress.taskTimer <= 0) {
    gameState.waitress.currentAction = null;
    gameState.waitress.cleaning = null;
    gameState.waitress.cheki = null;
    gameState.waitress.activePath = [];
    gameState.waitress.activePathKey = '';
  }
  gameState.selectedQueueId = null;
});

/* ========================================================================= */
/* UI Event Wiring                                                           */
/* ========================================================================= */

dom.btnTapStart.addEventListener('click', () => {
  sound.unlock();
  sound.introSting();
  tryLockLandscape();
  if (DIRECT_LEVEL && LEVEL_MAP[DIRECT_LEVEL]) {
    launchStage(DIRECT_LEVEL);
  } else {
    showScreen('select');
  }
});

dom.screenIntro.addEventListener('click', (ev) => {
  const target = ev.target as HTMLElement | null;
  if (
    target === dom.btnIntroMute ||
    target === dom.btnTapStart ||
    target?.closest('[data-exit-lounge]')
  ) {
    return;
  }
  if (assetsReady && !dom.btnTapStart.classList.contains('hidden')) {
    dom.btnTapStart.click();
  }
});

function exitToLounge(): void {
  sound.stopPerformanceMusic(false);
  sound.stopBgm();
  if (gameState && (gameState.phase === 'playing' || gameState.phase === 'closing' || gameState.phase === 'countdown')) {
    pauseGame();
  }
  try {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  } catch {
    // Ignore fullscreen exit errors
  }
  postToParent('mm-dash:exit');
}

document.querySelectorAll<HTMLElement>('[data-exit-lounge]').forEach((btn) => {
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    sound.click();
    exitToLounge();
  });
});

window.addEventListener('message', (ev) => {
  const data = ev.data as { type?: string } | null;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'mm-dash:pause' && activeScreen === 'play') {
    pauseGame();
  }
});

[dom.btnIntroMute, dom.btnSelMute, dom.btnStagesMute, dom.btnHudMute].forEach((b) =>
  b.addEventListener('click', toggleMasterMute),
);

dom.btnSetMaster.addEventListener('click', toggleMasterMute);
dom.btnSetBgm.addEventListener('click', () => {
  sound.unlock();
  settings.bgmMuted = !settings.bgmMuted;
  syncSettingsUI();
});
dom.btnSetSfx.addEventListener('click', () => {
  sound.unlock();
  settings.sfxMuted = !settings.sfxMuted;
  syncSettingsUI();
  if (!settings.sfxMuted) sound.click();
});
dom.btnSetShake.addEventListener('click', () => {
  settings.reducedShake = !settings.reducedShake;
  syncSettingsUI();
  sound.click();
});
dom.btnSetTouch.addEventListener('click', () => {
  const nextMode = getActiveTouchMode() === 'classic' ? 'accent' : 'classic';
  touchParamOverride = null;
  settings.chefsTouchMode = nextMode;
  if (gameState) {
    gameState.chefsTouchMode = nextMode;
    gameState.tablesidePrompt = null;
    gameState.tableAccent = null;
    gameState.pendingPairAccentTableIds = [];
    dom.tsOverlay.classList.add('hidden');
  }
  syncSettingsUI();
  sound.click();
});
dom.btnSetCheki.addEventListener('click', () => {
  const nextTap = !getActiveChekiTapMode();
  chekiTapParamOverride = null;
  settings.chekiTapMode = nextTap;
  if (gameState) {
    gameState.chekiTapMode = nextTap;
    if (nextTap) {
      chekiPointerId = null;
      chekiSteadyOrigin = null;
      chekiWasPosing = false;
      if (gameState.waitress.cheki) gameState.waitress.cheki.holding = true;
    } else if (gameState.waitress.cheki) {
      gameState.waitress.cheki.holding = false;
      gameState.chekiHoldTableId = null;
    }
  }
  syncSettingsUI();
  sound.click();
});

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

dom.btnHudPause.addEventListener('click', togglePause);
dom.btnResume.addEventListener('click', resumeGame);
dom.btnPauseRetry.addEventListener('click', () => launchStage(selectedLevelId));
dom.btnPauseStages.addEventListener('click', () => showScreen('stages'));
dom.btnPauseStaff.addEventListener('click', () => showScreen('select'));

dom.btnOrderClose.addEventListener('click', (ev) => {
  ev.stopPropagation();
  if (!gameState) return;
  closeOrderDialog(gameState);
  lastOrderDialogSig = '';
  dom.orderDialog.classList.add('hidden');
  sound.click();
});

dom.btnCoachSkip.addEventListener('click', () => {
  seenTips.skipped = true;
  settings.tutorialCompleted = true;
  saveSettings(settings);
  dom.coachPill.classList.add('hidden');
  sound.click();
});

dom.btnSuper.addEventListener('click', () => {
  if (!gameState) return;
  sound.unlock();
  triggerSuper(gameState);
  drainEvents();
});

dom.traySlots.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    if (!gameState) return;
    sound.unlock();
    gameState.selectedQueueId = null;
    handleTraySlotTap(gameState, idx);
    drainEvents();
  });
});

dom.tsOverlay.addEventListener('pointerdown', (ev) => {
  ev.stopPropagation();
  if (!gameState) return;
  sound.unlock();
  tapTablesidePrompt(gameState);
  drainEvents();
});

const isActiveShiftPhase = (): boolean =>
  Boolean(gameState && (gameState.phase === 'playing' || gameState.phase === 'closing'));

const releaseSpHold = (pointerId?: number): void => {
  if (pointerId !== undefined && spPointerId !== null && pointerId !== spPointerId) return;
  spPointerId = null;
  if (gameState?.stagePerf && isActiveShiftPhase()) {
    stageInputUp(gameState);
    drainEvents();
  }
};

dom.btnSpAction.addEventListener('pointerdown', (ev) => {
  ev.stopPropagation();
  if (!gameState?.stagePerf || !isActiveShiftPhase()) return;
  sound.unlock();
  spPointerId = ev.pointerId;
  try { dom.btnSpAction.setPointerCapture(ev.pointerId); } catch {}
  stageInputDown(gameState);
  drainEvents();
});
dom.btnSpAction.addEventListener('pointerup', (ev) => {
  ev.stopPropagation();
  releaseSpHold(ev.pointerId);
});
dom.btnSpAction.addEventListener('pointercancel', (ev) => releaseSpHold(ev.pointerId));
dom.btnSpAction.addEventListener('lostpointercapture', (ev) => releaseSpHold(ev.pointerId));

dom.btnNextStage.addEventListener('click', () => launchStage(Math.min(LEVELS.length, selectedLevelId + 1)));
dom.btnResRetry.addEventListener('click', () => launchStage(selectedLevelId));
dom.btnResStages.addEventListener('click', () => showScreen('stages'));

dom.scoreSubmitForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!gameState || gameState.scoreSubmitted) return;
  const name = dom.playerNameInput.value.trim() || 'GUEST';
  dom.btnSubmitScore.disabled = true;
  try {
    const res = await submitScore({
      name,
      levelId: gameState.level.id,
      characterId: gameState.character.id,
      score: gameState.score,
      stars: gameState.finalStars,
      served: gameState.servedGuests,
      maxCombo: gameState.maxCombo,
    });
    gameState.scoreSubmitted = true;
    lastSubmittedId = res.entry.id;
    dom.playerNameInput.disabled = true;
    dom.btnSubmitScore.textContent = '✓ SAVED';
    dom.btnSubmitScore.classList.add('saved');
    sound.starPop(5);
    const isGlobal = getLeaderboardMode() === 'global';
    dom.submitFeedback.textContent = res.rank
      ? isGlobal
        ? `🏆 GLOBAL RANK #${res.rank}!`
        : `🏆 RANK #${res.rank}!`
      : isGlobal
        ? '🏆 SAVED TO GLOBAL BOARD!'
        : 'SAVED!';
  } catch {
    dom.btnSubmitScore.disabled = false;
    dom.submitFeedback.textContent = 'Save failed — please retry';
  }
});

window.addEventListener('keydown', (ev) => {
  const tag = (ev.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (ev.code === 'Space') {
    ev.preventDefault();
    if (activeScreen === 'intro' && assetsReady) {
      dom.btnTapStart.click();
    } else if (activeScreen === 'play' && gameState && isActiveShiftPhase()) {
      if (gameState.stagePerf) {
        if (!ev.repeat) {
          sound.unlock();
          stageInputDown(gameState);
          drainEvents();
        }
      } else if (gameState.tablesidePrompt) {
        tapTablesidePrompt(gameState);
        drainEvents();
      } else if (gameState.specialCharge >= 100 && gameState.specialTimer <= 0) {
        triggerSuper(gameState);
        drainEvents();
      } else if (gameState.tableAccent) {
        tapTableAccent(gameState);
        drainEvents();
      } else {
        triggerSuper(gameState);
        drainEvents();
      }
    }
  } else if (ev.code === 'Escape') {
    if (gameState?.orderDialog) {
      closeOrderDialog(gameState);
      lastOrderDialogSig = '';
      dom.orderDialog.classList.add('hidden');
    } else if (!dom.overlayLb.classList.contains('hidden')) {
      dom.overlayLb.classList.add('hidden');
    } else if (activeScreen === 'play') {
      togglePause();
    }
  }
});

window.addEventListener('keyup', (ev) => {
  if (ev.code === 'Space' && activeScreen === 'play' && gameState?.stagePerf && isActiveShiftPhase()) {
    stageInputUp(gameState);
    drainEvents();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && activeScreen === 'play') {
    releaseActiveHold();
    releaseChekiHold();
    pauseGame();
  }
});

window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', handleResize);

/* ========================================================================= */
/* Main Loop — Starts IMMEDIATELY (Fixes Blank Screen Race Condition!)       */
/* ========================================================================= */

function mainLoop(timestamp: number): void {
  if (!lastFrameTime) lastFrameTime = timestamp;
  const dt = Math.min(0.05, Math.max(0.001, (timestamp - lastFrameTime) / 1000));
  lastFrameTime = timestamp;
  uiClock += dt;

  renderSelectChibi(uiClock);

  if (gameState && activeScreen === 'play') {
    updateSimulation(gameState, dt, seenTips);
    if (chekiPointerId !== null) {
      if (
        !chekiWasPosing &&
        gameState.waitress.cheki &&
        gameState.waitress.cheki.tableId === gameState.chekiHoldTableId
      ) {
        chekiWasPosing = true;
        chekiSteadyOrigin = { ...chekiLiveCssPos };
      } else if (
        gameState.chekiHoldTableId === null &&
        !gameState.waitress.cheki &&
        gameState.waitress.currentAction?.type !== 'take_cheki'
      ) {
        chekiPointerId = null;
        chekiSteadyOrigin = null;
        chekiWasPosing = false;
      }
    }
    drainEvents();
    updateHUD();
    renderGameScene(ctx, gameState, {
      hoverTarget,
      draggingQueueId,
      dragPos,
      uiClock,
      dpr: viewport.dpr,
      reducedShake: settings.reducedShake,
      seenTips,
      showTutorialGuides: !settings.tutorialCompleted,
    });
  }

  requestAnimationFrame(mainLoop);
}

function boot(): void {
  document.title = GAME_TITLE;
  if (EMBED_MODE) {
    document.body.classList.add('embed-mode');
  }
  syncSettingsUI();
  handleResize();
  buildRoster();
  buildLbFilters();
  showScreen('intro');
  postToParent('mm-dash:ready');

  const bootStart = performance.now();
  // Start rendering loop immediately — NEVER block RAF on image loading!
  lastFrameTime = bootStart;
  requestAnimationFrame(mainLoop);

  void preloadAllAssets((pct) => {
    dom.introLoadFill.style.width = `${pct}%`;
    dom.introLoadPct.textContent = `LOADING ${pct}%`;
  }).then(() => {
    assetsReady = true;
    dom.introLoadFill.style.width = '100%';
    dom.introLoadPct.textContent = 'READY!';
    const delay = Math.max(320, 1050 - (performance.now() - bootStart));
    window.setTimeout(() => {
      dom.introLoader.classList.add('hidden');
      dom.btnTapStart.classList.remove('hidden');
    }, delay);
  });
}

boot();
