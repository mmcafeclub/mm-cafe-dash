import { CHARACTER_MAP, LEVEL_MAP, RULES } from '../core/config.ts';
import type { CharacterId, ChefsTouchMode, GameState, SafeInsets, TableState, VenueLayout } from '../core/types.ts';
import { computeVenueLayout } from '../core/venue.ts';
import { pickBestStandPoint } from './pathing.ts';

let uidCounter = 1;
export function nextUid(): number {
  return uidCounter++;
}

export function createGameState(
  levelId: number,
  charId: CharacterId,
  stageW = 1280,
  safeInsets: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 },
  qaMode = false,
  chefsTouchMode: ChefsTouchMode = 'accent',
  stageEnabled = true,
  chekiEnabled = true,
  forceCheki = false,
  chekiTapMode = false,
): GameState {
  const ch = CHARACTER_MAP[charId];
  const lv = LEVEL_MAP[levelId] ?? LEVEL_MAP[1];
  const hasBooth = Boolean(lv.boothTableId);
  const layout = computeVenueLayout(stageW, safeInsets, hasBooth, lv.id);
  const activeSet = new Set(lv.activeTables);

  const tables: TableState[] = layout.tables
    .filter((t) => activeSet.has(t.id))
    .map((cfg) => ({
      ...cfg,
      state: 'empty',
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
      squashTimer: 0,
      billAmount: 0,
      colorMatched: false,
      flairTipMult: 1.0,
      flairQuality: 'none',
      reactionTimer: 0,
      cleanProgress: 0,
      dirtyGuestCount: 0,
      spill: null,
      hadSpillThisVisit: false,
      spillPenaltyApplied: false,
      orderedSeatIndices: [],
      reorderSeatIndices: [],
      chekiOfferTimer: 0,
      chekiOfferDuration: RULES.chekiOfferDuration,
      chekiFocus: 0,
      chekiFlashTimer: 0,
    }));

  const shiftDuration = qaMode ? Math.min(lv.duration, 34) : lv.duration;

  return {
    phase: 'countdown',
    countdown: qaMode ? 0.9 : 2.6,
    lastCountNum: 4,
    elapsed: 0,
    serviceElapsed: 0,
    timeLeft: shiftDuration,
    closingLeft: qaMode ? 14 : RULES.closingGrace,
    score: 0,
    displayScore: 0,
    tipScore: 0,
    starsReached: 0,
    highestStarPopped: 0,
    servedGuests: 0,
    reordersServed: 0,
    walkouts: 0,
    reputation: RULES.reputation,

    comboCount: 0,
    maxCombo: 0,
    comboTimer: 0,
    comboDuration: RULES.comboDuration,
    comboTier: 0,
    lastServeTime: -999,
    serveStreak: 0,
    cleanServeStreak: 0,
    colorMatchStreak: 0,
    colorMatches: 0,

    feverCharge: 0,
    feverTimer: 0,
    feverDuration: RULES.feverDuration,
    feverCount: 0,
    peakHoursTriggered: 0,
    peakHourTimer: 0,

    chefsTouchMode,
    tablesidePrompt: null,
    tableAccent: null,
    tableFlourishes: [],
    pendingPairAccentTableIds: [],
    pendingPairAccentAt: -999,
    lastAccentPlayedAt: -999,
    tablesidePerfects: 0,
    tablesideCount: 0,

    activeHoldTarget: null,
    orderDialog: null,
    floorSpills: [],
    floorSpillsSpawnedCount: 0,
    floorSpillCooldown: 36,
    lastUrgentSfxAt: -999,

    stageEnabled,
    stageOffer: null,
    stagePerf: null,
    stageOffersTriggered: 0,
    stageActBag: [],
    lastStageAct: null,
    stageQuietTimer: 0,

    chekiEnabled,
    forceCheki,
    chekiOffersTriggered: 0,
    chekiQuietTimer: 0,
    chekiHoldTableId: null,
    chekiTapMode,
    chekiPrints: [],

    specialCharge: 65,
    specialTimer: 0,

    shakeTimer: 0,
    shakeMag: 0,
    hitFlashTimer: 0,
    hitStopTimer: 0,

    spawnTimer: lv.firstArrival,
    selectedQueueId: null,
    scoreSubmitted: false,
    finalStars: 0,
    character: ch,
    level: qaMode ? { ...lv, duration: shiftDuration } : lv,
    layout,
    qaMode,

    waitress: {
      x: layout.spawn.x,
      y: layout.spawn.y,
      anim: 'idle_front',
      flipX: false,
      dir: 'S',
      moving: false,
      walkPhase: 0,
      poseTimer: 0,
      poseAnim: null,
      speech: null,
      hands: [],
      currentAction: null,
      activePath: [],
      activePathKey: '',
      taskTimer: 0,
      taskDuration: 0,
      taskTargetX: layout.spawn.x,
      taskTargetY: layout.spawn.y,
      handoffDishId: null,
      handoffHandIndex: -1,
      cleaning: null,
      cheki: null,
      slipTimer: 0,
      slipImmunityTimer: 0,
      dustTimer: 0,
    },

    queue: [],
    walkingGuests: [],
    flyingTickets: [],
    flyingCoins: [],

    kitchenQueue: [],
    cookingOrders: [],
    passWindows: [
      { idx: 0, state: 'empty', dish: null, pulse: 0, slideIn: 0 },
      { idx: 1, state: 'empty', dish: null, pulse: 0, slideIn: 0 },
    ],
    readyOverflow: [],

    tables,
    floatingTexts: [],
    tapRipples: [],
    skippedMarkers: [],
    shiftMetrics: {
      singleDirtyDropsWhenPairAvailable: 0,
      singleServesWhenPairReady: 0,
      colorMissesWhenMatchAvailable: 0,
      specialReadyUnusedSeconds: 0,
      missedTablesidePrompts: 0,
      signatureServesTotal: 0,
      accentPromptsOffered: 0,
      accentHits: 0,
      accentPerfects: 0,
      pairAccentsOffered: 0,
      controlInterruptions: 0,
      doubleServesCount: 0,
      hannaExpressStreakSaves: 0,
      irisCharmActivations: 0,
      irisCharmChecks: 0,
      irisCharmBonusTips: 0,
      waiRescues: 0,
      waiHeartsRestored: 0,
      waiPerfectCareChecks: 0,
      waiPerfectCareBonus: 0,
      tableSpillsCleaned: 0,
      tableSpillsMissed: 0,
      floorSpillsCleaned: 0,
      floorSpillsMissed: 0,
      floorSlips: 0,
      multiGuestOrdersCompleted: 0,
      midWalkRedirects: 0,
      stageOffersShown: 0,
      stageShowsCompleted: 0,
      stagePerfects: 0,
      stageHandsFullMisses: 0,
      stagePointsEarned: 0,
      chekiOffersShown: 0,
      chekiOffersExpired: 0,
      chekiCompleted: 0,
      chekiSoloCompleted: 0,
      chekiPairCompleted: 0,
      chekiGroupCompleted: 0,
      chekiPointsEarned: 0,
      chekiDriftResets: 0,
    },
    particles: [],
    confetti: [],
    events: [],
  };
}

/**
 * Seamlessly reposition layout entities when viewport resizes (e.g. rotating tablet/resizing window).
 */
export function relayoutGameState(state: GameState, newLayout: VenueLayout): void {
  const prevSpawn = state.layout.spawn;
  const dxSpawn = newLayout.spawn.x - prevSpawn.x;
  const dySpawn = newLayout.spawn.y - prevSpawn.y;
  state.layout = newLayout;

  const byId = new Map(newLayout.tables.map((t) => [t.id, t]));
  for (const tbl of state.tables) {
    const cfg = byId.get(tbl.id);
    if (!cfg) continue;
    tbl.x = cfg.x;
    tbl.y = cfg.y;
    tbl.w = cfg.w;
    tbl.h = cfg.h;
    tbl.chairs = cfg.chairs;
    tbl.standPoints = cfg.standPoints;
    tbl.stand = cfg.stand;
    tbl.color = cfg.color;
  }

  for (const sp of state.floorSpills) {
    const anchor = newLayout.floorSpillAnchors[sp.anchorIndex];
    if (anchor) {
      sp.x = anchor.x;
      sp.y = anchor.y;
      sp.stand = anchor.stand;
    }
  }

  if (state.tableAccent) {
    const tbl = state.tables.find((t) => t.id === state.tableAccent!.tableId);
    if (tbl) {
      state.tableAccent.x = tbl.x;
      state.tableAccent.y = tbl.y - 6;
    }
  }
  for (const fl of state.tableFlourishes) {
    const tbl = state.tables.find((t) => t.id === fl.tableId);
    if (tbl) {
      fl.x = tbl.x;
      fl.y = tbl.y - 3;
    }
  }

  state.queue.forEach((g, idx) => {
    const slot = newLayout.queueSlots[idx];
    if (slot) {
      g.targetX = slot.x;
      g.targetY = slot.y;
      g.x = slot.x;
      g.y = slot.y;
    }
  });

  state.waitress.x = Math.max(
    newLayout.queueZone.x + newLayout.queueZone.w + 20,
    Math.min(newLayout.stageW - 90, state.waitress.x + dxSpawn * 0.25),
  );
  state.waitress.y = Math.max(
    newLayout.floor.y + 80,
    Math.min(newLayout.stageH - 30, state.waitress.y + dySpawn * 0.25),
  );
  // Invalidate cached walk path so movement immediately recomputes against new geometry.
  state.waitress.activePath = [];
  state.waitress.activePathKey = '';

  if (state.stagePerf) {
    state.waitress.x = newLayout.stageSpot.center.x;
    state.waitress.y = newLayout.stageSpot.center.y + 38;
    state.waitress.activePath = [];
    state.waitress.activePathKey = '';
  }

  const cur = state.waitress.currentAction;
  if (cur) {
    if (cur.type === 'pickup_food' && typeof cur.targetId === 'number') {
      const win = newLayout.kitchen.windows[cur.targetId];
      if (win) {
        cur.x = win.stand.x;
        cur.y = win.stand.y;
        if (state.waitress.taskTimer > 0) {
          state.waitress.taskTargetX = win.x;
          state.waitress.taskTargetY = win.y;
        }
      }
    } else if (cur.type === 'drop_dishes') {
      cur.x = newLayout.dishDrop.stand.x;
      cur.y = newLayout.dishDrop.stand.y;
      if (state.waitress.taskTimer > 0) {
        state.waitress.taskTargetX = newLayout.dishDrop.x + newLayout.dishDrop.w / 2;
        state.waitress.taskTargetY = newLayout.dishDrop.y + newLayout.dishDrop.h / 2;
      }
    } else if (cur.type === 'perform_stage') {
      cur.x = newLayout.stageSpot.stand.x;
      cur.y = newLayout.stageSpot.stand.y;
      state.waitress.taskTargetX = newLayout.stageSpot.center.x;
      state.waitress.taskTargetY = newLayout.stageSpot.center.y;
    } else if (cur.type === 'clean_floor_spill' && typeof cur.targetId === 'number') {
      const sp = state.floorSpills.find((s) => s.id === cur.targetId);
      if (sp) {
        cur.x = sp.stand.x;
        cur.y = sp.stand.y;
        state.waitress.taskTargetX = sp.x;
        state.waitress.taskTargetY = sp.y;
      }
    } else if (typeof cur.targetId === 'number') {
      const tbl = state.tables.find((t) => t.id === cur.targetId);
      if (tbl) {
        const best = pickBestStandPoint(
          newLayout,
          state.tables,
          { x: state.waitress.x, y: state.waitress.y },
          tbl.standPoints.length ? tbl.standPoints : [tbl.stand],
          new Set([tbl.id]),
          state.floorSpills,
        ).point;
        cur.x = best.x;
        cur.y = best.y;
        if (state.waitress.taskTimer > 0 || state.waitress.cleaning || state.waitress.cheki) {
          state.waitress.taskTargetX = tbl.x;
          state.waitress.taskTargetY = tbl.y;
        }
      }
    }
  }
}
