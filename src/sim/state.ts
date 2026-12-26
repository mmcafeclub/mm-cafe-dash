import { CHARACTER_MAP, LEVEL_MAP, RULES } from '../core/config.ts';
import type { CharacterId, GameState, SafeInsets, TableState, VenueLayout } from '../core/types.ts';
import { computeVenueLayout } from '../core/venue.ts';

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
): GameState {
  const ch = CHARACTER_MAP[charId];
  const lv = LEVEL_MAP[levelId] ?? LEVEL_MAP[1];
  const hasBooth = Boolean(lv.boothTableId);
  const layout = computeVenueLayout(stageW, safeInsets, hasBooth);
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
    }));

  const shiftDuration = qaMode ? Math.min(lv.duration, 28) : lv.duration;

  return {
    phase: 'countdown',
    countdown: qaMode ? 0.9 : 2.6,
    lastCountNum: 4,
    elapsed: 0,
    serviceElapsed: 0,
    timeLeft: shiftDuration,
    closingLeft: qaMode ? 12 : RULES.closingGrace,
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
    colorMatchStreak: 0,
    colorMatches: 0,

    feverCharge: 0,
    feverTimer: 0,
    feverDuration: RULES.feverDuration,
    feverCount: 0,
    peakHoursTriggered: 0,
    peakHourTimer: 0,

    tablesidePrompt: null,
    tablesidePerfects: 0,
    tablesideCount: 0,

    specialCharge: 0,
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
      actionQueue: [],
      currentAction: null,
      activePath: [],
      activePathKey: '',
      taskTimer: 0,
      taskDuration: 0,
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
    tbl.stand = cfg.stand;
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

  const refreshAction = (a: { type: string; targetId: number | string; x: number; y: number } | null): void => {
    if (!a) return;
    if (a.type === 'pickup_food' && typeof a.targetId === 'number') {
      const win = newLayout.kitchen.windows[a.targetId];
      if (win) {
        a.x = win.stand.x;
        a.y = win.stand.y;
      }
    } else if (a.type === 'drop_dishes') {
      a.x = newLayout.dishDrop.stand.x;
      a.y = newLayout.dishDrop.stand.y;
    } else if (
      (a.type === 'take_order' ||
        a.type === 'serve_food' ||
        a.type === 'collect_check' ||
        a.type === 'bus_table') &&
      typeof a.targetId === 'number'
    ) {
      const tbl = state.tables.find((t) => t.id === a.targetId);
      if (tbl) {
        a.x = tbl.stand.x;
        a.y = tbl.stand.y;
      }
    }
  };
  refreshAction(state.waitress.currentAction);
  state.waitress.actionQueue.forEach(refreshAction);
}
