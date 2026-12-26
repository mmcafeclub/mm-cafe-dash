import { describe, expect, it, beforeEach } from 'vitest';
import { MENU, RULES } from '../src/core/config.ts';
import {
  handleDishDropTap,
  handlePassWindowTap,
  handleTableTap,
  handleTraySlotTap,
  projectHands,
  reconcileOrphanedHands,
  seatGroupAtTable,
} from '../src/sim/actions.ts';
import { addFeverCharge, getComboTierInfo, registerComboAction } from '../src/sim/combo.ts';
import { placeFinishedDish } from '../src/sim/kitchen.ts';
import { createSeededRng, setRng } from '../src/sim/rng.ts';
import { computeStars, spawnGroup, updateSimulation } from '../src/sim/simulation.ts';
import { createGameState } from '../src/sim/state.ts';
import { openTablesidePrompt, tapTablesidePrompt } from '../src/sim/tableside.ts';

beforeEach(() => {
  setRng(createSeededRng(42));
});

describe('2-Window Kitchen Pass & Overflow Buffering', () => {
  it('places up to 2 ready dishes in windows and buffers overflow automatically', () => {
    const state = createGameState(1, 'hanna', 1280);
    placeFinishedDish(state, { id: 1, itemId: 'omurice', tableId: 1, isReorder: false });
    placeFinishedDish(state, { id: 2, itemId: 'pancakes', tableId: 2, isReorder: false });
    placeFinishedDish(state, { id: 3, itemId: 'sando', tableId: 4, isReorder: false });

    expect(state.passWindows[0].state).toBe('ready');
    expect(state.passWindows[1].state).toBe('ready');
    expect(state.readyOverflow).toHaveLength(1);
    expect(state.readyOverflow[0].itemId).toBe('sando');

    // Simulate pickup from window 0 -> overflow dish slides cleanly into window 0!
    state.waitress.hands = [];
    handlePassWindowTap(state, 0);
    // Run waitress to window 0 and complete pickup
    for (let i = 0; i < 120; i++) updateSimulation(state, 0.05);
    state.phase = 'playing';
    state.waitress.x = state.layout.kitchen.windows[0].stand.x;
    state.waitress.y = state.layout.kitchen.windows[0].stand.y;
    for (let i = 0; i < 40; i++) updateSimulation(state, 0.05);

    expect(state.waitress.hands[0]?.itemId).toBe('omurice');
    expect(state.passWindows[0].dish?.itemId).toBe('sando');
    expect(state.readyOverflow).toHaveLength(0);
  });
});

describe('Projected Hands & Walkout Orphan Recovery', () => {
  it('projects hands forward through queued pickup -> serve actions', () => {
    const state = createGameState(1, 'hanna', 1280);
    state.phase = 'playing';
    const tbl = state.tables[0];
    tbl.state = 'waiting_food';
    tbl.orderItemId = 'omurice';
    placeFinishedDish(state, { id: 10, itemId: 'omurice', tableId: tbl.id, isReorder: false });

    expect(handlePassWindowTap(state, 0)).toBe(true);
    expect(projectHands(state)).toHaveLength(1);
    expect(projectHands(state)[0].itemId).toBe('omurice');

    // Can immediately queue serving table 1 even though hands are still physically empty!
    expect(handleTableTap(state, tbl)).toBe(true);
    expect(projectHands(state)).toHaveLength(0);
  });

  it('marks held food orphaned after walkout and allows clearing at Dish Return or tray tap', () => {
    const state = createGameState(1, 'iris', 1280);
    state.phase = 'playing';
    state.waitress.hands.push({ kind: 'food', itemId: 'omurice', tableId: 1 });
    reconcileOrphanedHands(state);
    expect(state.waitress.hands[0].orphaned).toBe(true);

    // Dish Return must accept orphaned food
    expect(handleDishDropTap(state)).toBe(true);
    // And direct tray tap discards orphaned food instantly
    expect(handleTraySlotTap(state, 0)).toBe(true);
    expect(state.waitress.hands).toHaveLength(0);
  });
});

describe('Arcade Systems: Color-Match, Combo, Fever & Tableside Finishing', () => {
  it('awards color-match bonus and restores hearts on matching table', () => {
    const state = createGameState(1, 'wai', 1280);
    state.phase = 'playing';
    spawnGroup(state);
    const g = state.queue[0];
    const matchTbl = state.tables.find((t) => t.seats >= g.size && t.color === g.colorTag)!;
    expect(matchTbl).toBeDefined();

    const ok = seatGroupAtTable(state, g.id, matchTbl.id);
    expect(ok).toBe(true);
    expect(state.colorMatches).toBe(1);
    expect(matchTbl.colorMatched).toBe(true);
    expect(state.score).toBeGreaterThanOrEqual(RULES.score.seat + RULES.score.colorMatch);
  });

  it('escalates combo multiplier tiers and auto-triggers Fever Time at 100', () => {
    const state = createGameState(3, 'hanna', 1280);
    state.phase = 'playing';
    expect(getComboTierInfo(1).mult).toBe(1.0);
    expect(getComboTierInfo(4).mult).toBe(1.25);
    expect(getComboTierInfo(8).mult).toBe(1.5);
    expect(getComboTierInfo(13).mult).toBe(2.0);
    expect(getComboTierInfo(28).mult).toBe(3.0);

    for (let i = 0; i < 8; i++) registerComboAction(state, 400, 300);
    expect(state.comboCount).toBe(8);
    expect(state.comboTier).toBe(2);

    addFeverCharge(state, 100);
    expect(state.feverTimer).toBe(state.feverDuration);
    expect(state.feverCount).toBe(1);
  });

  it('resolves Tableside Finishing perfect bonus after 6 taps', () => {
    const state = createGameState(1, 'wai', 1280);
    state.phase = 'playing';
    const tbl = state.tables[0];
    tbl.group = {
      id: 99,
      typeKey: 'casual',
      spec: { id: 'casual', name: 'Friends', size: [1, 2], patience: 1, menu: [1, 2], eat: [4, 5], tip: 1, reorder: 0, maxReorders: 0, hearts: 5 },
      size: 2,
      members: [],
      colorTag: tbl.color,
      x: tbl.x,
      y: tbl.y,
      targetX: tbl.x,
      targetY: tbl.y,
      hearts: 2.5,
      maxHearts: 5,
      bobSeed: 0,
      favoriteId: null,
    };
    tbl.hearts = 2.5;
    expect(MENU.omurice.signature).toBe('glaze');

    openTablesidePrompt(state, tbl, 'omurice', 'glaze');
    expect(state.tablesidePrompt).not.toBeNull();
    for (let i = 0; i < 6; i++) tapTablesidePrompt(state);

    expect(state.tablesidePrompt).toBeNull();
    expect(state.tablesidePerfects).toBe(1);
    expect(tbl.flairTipMult).toBe(1.6);
    expect(tbl.hearts).toBe(5);
    expect(state.score).toBe(RULES.score.tablesidePerfect);
  });

  it('computes 0..5 star ratings properly', () => {
    const state = createGameState(1, 'hanna', 1280);
    const lv = state.level;
    expect(computeStars(99999, lv, false)).toBe(0);
    expect(computeStars(lv.stars[0] - 1, lv, true)).toBe(0);
    expect(computeStars(lv.stars[0], lv, true)).toBe(1);
    expect(computeStars(lv.stars[2], lv, true)).toBe(3);
    expect(computeStars(lv.stars[4], lv, true)).toBe(5);
  });
});

import {
  awardScore,
  cancelQueuedAction,
  launchFlyingCoins,
  reconcileActionQueue,
  sayLine,
  simulateActionPlan,
  spawnConfetti,
  spawnParticles,
  triggerSuper,
  undoLastAction,
} from '../src/sim/actions.ts';
import { buildContextualCoachingTip } from '../src/sim/coaching.ts';
import { purgeTableFromKitchen } from '../src/sim/kitchen.ts';
import { computeWalkPath } from '../src/sim/pathing.ts';
import { rand, setCosmeticRng } from '../src/sim/rng.ts';
import { handleWalkout } from '../src/sim/simulation.ts';

function makeGuest(id: number, colorTag: 'crimson' | 'gold' | 'sage' | 'plum' = 'crimson') {
  return {
    id,
    typeKey: 'casual' as const,
    spec: {
      id: 'casual' as const,
      name: 'Friends',
      size: [1, 2] as [number, number],
      patience: 1,
      menu: [1, 2] as [number, number],
      eat: [4, 5] as [number, number],
      tip: 1,
      reorder: 0,
      maxReorders: 0,
      hearts: 5,
    },
    size: 2,
    members: [],
    colorTag,
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
    hearts: 4,
    maxHearts: 5,
    bobSeed: 0,
    favoriteId: null,
  };
}

describe('Build A Regression Suite — Trustworthy Service', () => {
  it('prunes dependent delivery when either pickup is cancelled while keeping the other route intact', () => {
    const state = createGameState(1, 'hanna', 1280);
    state.phase = 'playing';
    const t1 = state.tables[0];
    const t2 = state.tables[1];
    t1.state = 'waiting_food';
    t1.orderItemId = 'omurice';
    t1.group = makeGuest(1, t1.color);
    t2.state = 'waiting_food';
    t2.orderItemId = 'pancakes';
    t2.group = makeGuest(2, t2.color);

    placeFinishedDish(state, { id: 101, itemId: 'omurice', tableId: t1.id, isReorder: false });
    placeFinishedDish(state, { id: 102, itemId: 'pancakes', tableId: t2.id, isReorder: false });

    // Queue pickup 0 -> pickup 1 -> serve t1 -> serve t2
    expect(handlePassWindowTap(state, 0)).toBe(true);
    expect(handlePassWindowTap(state, 1)).toBe(true);
    expect(handleTableTap(state, t1)).toBe(true);
    expect(handleTableTap(state, t2)).toBe(true);
    expect(state.waitress.actionQueue).toHaveLength(4);

    // Check planned tray previews show both dishes before pickup finishes
    const plan = simulateActionPlan(state);
    expect(plan.plannedPickups.map((p) => p.itemId)).toEqual(['omurice', 'pancakes']);

    // Cancel pickup 0 (omurice): serve t1 MUST be pruned, pickup 1 + serve t2 MUST survive!
    expect(cancelQueuedAction(state, 0)).toBe(true);
    expect(state.waitress.actionQueue.map((a) => `${a.type}:${a.targetId}`)).toEqual([
      'pickup_food:1',
      `serve_food:${t2.id}`,
    ]);
    expect(state.skippedMarkers.some((m) => m.label === 'SKIPPED')).toBe(true);
  });

  it('supports undoLastAction for both queued stops and in-progress walk', () => {
    const state = createGameState(1, 'hanna', 1280);
    state.phase = 'playing';
    const t1 = state.tables[0];
    t1.state = 'waiting_food';
    t1.orderItemId = 'omurice';
    t1.group = makeGuest(1, t1.color);
    placeFinishedDish(state, { id: 201, itemId: 'omurice', tableId: t1.id, isReorder: false });

    handlePassWindowTap(state, 0);
    handleTableTap(state, t1);
    expect(state.waitress.actionQueue).toHaveLength(2);

    expect(undoLastAction(state)).toBe(true);
    expect(state.waitress.actionQueue).toHaveLength(1);

    // Move pickup into currentAction (still walking, taskTimer === 0)
    state.waitress.currentAction = state.waitress.actionQueue.shift()!;
    state.waitress.taskTimer = 0;
    expect(undoLastAction(state)).toBe(true);
    expect(state.waitress.currentAction).toBeNull();
  });

  it('never cancels an unrelated pickup at window index 1 when Table 1 walks out (including overflow & duplicate dishes)', () => {
    const state = createGameState(1, 'hanna', 1280);
    state.phase = 'playing';
    const t1 = state.tables.find((t) => t.id === 1)!;
    const t2 = state.tables.find((t) => t.id === 2)!;
    const t4 = state.tables.find((t) => t.id === 4)!;

    t1.state = 'waiting_food';
    t1.orderItemId = 'omurice';
    t1.group = makeGuest(1, t1.color);

    t2.state = 'waiting_food';
    t2.orderItemId = 'omurice'; // identical meal!
    t2.group = makeGuest(2, t2.color);

    t4.state = 'waiting_food';
    t4.orderItemId = 'sando';
    t4.group = makeGuest(3, t4.color);

    placeFinishedDish(state, { id: 301, itemId: 'omurice', tableId: 1, isReorder: false }); // window 0
    placeFinishedDish(state, { id: 302, itemId: 'omurice', tableId: 2, isReorder: false }); // window 1
    placeFinishedDish(state, { id: 303, itemId: 'sando', tableId: 4, isReorder: false }); // overflow

    // Active pickup is Window 1 (ticket 302 for Table 2 — window idx === 1 === Table 1's id!)
    handlePassWindowTap(state, 1);
    state.waitress.currentAction = state.waitress.actionQueue.shift()!;

    // Table 1 walks out -> purges ticket 301, overflow 303 slides into window 0
    purgeTableFromKitchen(state, 1);
    t1.state = 'empty';
    t1.group = null;
    t1.orderItemId = null;
    reconcileOrphanedHands(state);
    reconcileActionQueue(state, true);

    expect(state.passWindows[0].dish?.id).toBe(303);
    expect(state.passWindows[1].dish?.id).toBe(302);
    expect(state.waitress.currentAction?.type).toBe('pickup_food');
    expect(state.waitress.currentAction?.dishTicketId).toBe(302);

    // Also verify if a pickup bound to ticket 301 is queued, it IS pruned even though 303 slid into window 0!
    state.waitress.actionQueue.push({
      uid: 9999,
      type: 'pickup_food',
      targetId: 0,
      dishTicketId: 301,
      x: 400,
      y: 200,
    });
    reconcileActionQueue(state, true);
    expect(state.waitress.actionQueue).toHaveLength(0);
  });

  it('triggers live star_pop when Chef\'s Touch crosses threshold and drops starsReached on walkout deduction', () => {
    const state = createGameState(1, 'hanna', 1280);
    state.phase = 'playing';
    state.score = 490;
    state.starsReached = 0;
    state.highestStarPopped = 0;

    const tbl = state.tables[0];
    tbl.group = makeGuest(10, tbl.color);
    openTablesidePrompt(state, tbl, 'omurice', 'glaze');
    for (let i = 0; i < 6; i++) tapTablesidePrompt(state);

    // Flat 120 pts: 490 -> 610 (crosses Level 1 1★ target 600!)
    expect(state.score).toBe(610);
    expect(state.starsReached).toBe(1);
    expect(state.events.some((e) => e.type === 'star_pop' && e.level === 1)).toBe(true);

    // Deduction brings score below 600: live starsReached MUST match computeStars (0)
    state.events = [];
    handleWalkout(state, 300, 300); // -40 => 570
    expect(state.score).toBe(570);
    expect(state.starsReached).toBe(computeStars(570, state.level, true));
    expect(state.starsReached).toBe(0);

    // Re-crossing 600 does NOT replay star_pop 1 fanfare
    awardScore(state, { base: 50, x: 300, y: 300, multMode: 'flat' });
    expect(state.score).toBe(620);
    expect(state.starsReached).toBe(1);
    expect(state.events.some((e) => e.type === 'star_pop' && e.level === 1)).toBe(false);
  });

  it('uses continuous serviceElapsed clock for Double Serve across playing and closing', () => {
    const state = createGameState(1, 'hanna', 1280);
    state.phase = 'playing';
    const t1 = state.tables[0];
    const t2 = state.tables[1];

    const prepServe = (tbl: typeof t1) => {
      tbl.state = 'waiting_food';
      tbl.orderItemId = 'omurice';
      tbl.group = makeGuest(tbl.id, tbl.color);
      state.waitress.hands = [{ kind: 'food', itemId: 'omurice', tableId: tbl.id }];
      handleTableTap(state, tbl);
      state.waitress.currentAction = state.waitress.actionQueue.shift()!;
      state.waitress.x = state.waitress.currentAction.x;
      state.waitress.y = state.waitress.currentAction.y;
    };

    // Serve 1 near end of playing
    prepServe(t1);
    state.elapsed = state.level.duration - 1;
    state.serviceElapsed = 74;
    updateSimulation(state, 0.05);
    for (let i = 0; i < 12; i++) updateSimulation(state, 0.05);
    expect(state.serveStreak).toBe(1);
    const firstServeAt = state.lastServeTime;

    // Advance into closing: 6.2s later -> Double Serve!
    state.phase = 'closing';
    state.closingLeft = 38;
    state.tablesidePrompt = null;
    state.serviceElapsed = firstServeAt + 6.2 - 0.32;
    prepServe(t2);
    for (let i = 0; i < 12; i++) updateSimulation(state, 0.05);
    expect(state.serveStreak).toBe(2);

    // Advance 12 seconds during closing (elapsed frozen, serviceElapsed runs) -> resets streak to 1!
    state.phase = 'closing';
    state.closingLeft = 24;
    state.tablesidePrompt = null;
    state.serviceElapsed = state.lastServeTime + 12;
    prepServe(t1);
    for (let i = 0; i < 12; i++) updateSimulation(state, 0.05);
    expect(state.serveStreak).toBe(1);
  });

  it('keeps gameplay RNG stream completely isolated from cosmetic FX calls', () => {
    setRng(createSeededRng(777));
    const expected = [rand(), rand(), rand()];

    setRng(createSeededRng(777));
    setCosmeticRng(createSeededRng(12345));
    const state = createGameState(1, 'hanna', 1280);
    const first = rand();
    sayLine(state, 'welcome');
    spawnParticles(state, 400, 300, 20, 'sparkle', '#E3B04B');
    spawnConfetti(state, 400, 300, 30);
    launchFlyingCoins(state, 400, 300, 8);
    const second = rand();
    spawnParticles(state, 500, 300, 12, 'heart', '#C41E2A');
    const third = rand();

    expect([first, second, third]).toEqual(expected);
  });

  it('computes direct unobstructed paths and avoids cutting through tables when blocked', () => {
    const state = createGameState(3, 'hanna', 1280);
    const topLeft = state.layout.kitchen.windows[0].stand;
    const t1 = state.tables.find((t) => t.id === 1)!;

    // Directly along the top pass aisle -> straight line ([to])
    const direct = computeWalkPath(
      state.layout,
      state.tables,
      topLeft,
      state.layout.kitchen.windows[1].stand,
    );
    expect(direct).toHaveLength(1);

    // From behind top row straight across Row 1 table 2 down to bottom center -> detours cleanly (>1 point)
    const fromBehind = { x: state.tables[1].x, y: state.layout.kitchen.y + state.layout.kitchen.h + 26 };
    const acrossToBottom = { x: state.tables[4].x, y: state.layout.floor.y + state.layout.floor.h - 28 };
    const routed = computeWalkPath(state.layout, state.tables, fromBehind, acrossToBottom, new Set([t1.id]));
    expect(routed.length).toBeGreaterThanOrEqual(2);
    expect(routed[routed.length - 1]).toEqual(acrossToBottom);
  });

  it('shows double-plate-return coaching tip only when a pair opportunity actually occurred', () => {
    const state = createGameState(1, 'hanna', 1280);
    expect(buildContextualCoachingTip(state)).not.toMatch(/two dirty plates/i);
    state.shiftMetrics.singleDirtyDropsWhenPairAvailable = 1;
    expect(buildContextualCoachingTip(state)).toMatch(/two dirty plates/i);
  });
});

import {
  clearAdditiveSheets,
  registerAdditiveSheet,
  resolveCharacterAnimation,
} from '../src/render/assets.ts';
import { computeCheckPayout } from '../src/sim/scoring.ts';
import {
  tapTableAccent,
  triggerSignatureFinish,
  updateTableFlourishesAndAccent,
} from '../src/sim/tableside.ts';

describe("Build B Suite — On-Table Accent, Pair Finish, Character Rewards & Additive Atlas", () => {
  it('spawns non-blocking on-table accent at 1.0x speed, awards flat bonus on sweet-spot tap, and expires cleanly', () => {
    const state = createGameState(1, 'hanna', 1280, undefined, false, 'accent');
    state.phase = 'playing';
    state.score = 500;
    const tbl = state.tables[0];
    tbl.state = 'eating';
    tbl.orderItemId = 'omurice';
    tbl.eatDuration = 5;
    tbl.eatTimer = 5;
    tbl.group = makeGuest(1, tbl.color);
    tbl.hearts = 2.0;

    triggerSignatureFinish(state, tbl, 'omurice', 'glaze');
    expect(state.tablesidePrompt).toBeNull();
    expect(state.tableAccent).not.toBeNull();
    expect(state.tableFlourishes).toHaveLength(1);
    expect(state.shiftMetrics.controlInterruptions).toBe(0);

    // Simulation runs at full 1.0x speed while accent is open (no bullet-time slow-mo!)
    const prevService = state.serviceElapsed;
    updateSimulation(state, 0.05);
    expect(state.serviceElapsed - prevService).toBeCloseTo(0.05, 5);

    // Grace window rejects immediate accidental tap
    state.tableAccent!.elapsed = 0.02;
    expect(tapTableAccent(state)).toBe(false);

    // Sweet-spot hit awards flat 110 pts (crossing 600 -> live star_pop 1!)
    state.tableAccent!.elapsed = state.tableAccent!.duration * 0.6;
    expect(tapTableAccent(state)).toBe(true);
    expect(state.tableAccent).toBeNull();
    expect(state.score).toBe(500 + RULES.score.accentPerfect);
    expect(state.starsReached).toBe(1);
    expect(tbl.flairTipMult).toBe(1.55);
    expect(tbl.hearts).toBeCloseTo(4.5, 5);
    expect(state.events.some((e) => e.type === 'star_pop' && e.level === 1)).toBe(true);

    // Expiry never penalizes score or reputation
    const prevScore = state.score;
    const prevRep = state.reputation;
    triggerSignatureFinish(state, tbl, 'omurice', 'glaze');
    updateTableFlourishesAndAccent(state, RULES.accentDuration + 0.1);
    expect(state.tableAccent).toBeNull();
    expect(state.score).toBe(prevScore);
    expect(state.reputation).toBe(prevRep);
  });

  it('merges a rapid double signature serve into ONE paired accent boosting both tables', () => {
    const state = createGameState(3, 'hanna', 1280, undefined, false, 'accent');
    state.phase = 'playing';
    const t1 = state.tables[0];
    const t2 = state.tables[1];
    t1.state = 'eating';
    t1.orderItemId = 'omurice';
    t1.group = makeGuest(1, t1.color);
    t1.hearts = 2.0;

    t2.state = 'waiting_food';
    t2.orderItemId = 'napolitan';
    t2.group = makeGuest(2, t2.color);
    t2.hearts = 2.0;
    state.waitress.hands = [{ kind: 'food', itemId: 'napolitan', tableId: t2.id }];

    // Serve #1 sees second signature dish in hand -> flourish only, defers playable accent!
    triggerSignatureFinish(state, t1, 'omurice', 'glaze');
    expect(state.tableAccent).toBeNull();
    expect(state.pendingPairAccentTableIds).toEqual([t1.id]);

    // Serve #2 now completes -> opens ONE paired accent linked to t1!
    t2.state = 'eating';
    state.waitress.hands = [];
    triggerSignatureFinish(state, t2, 'napolitan', 'pepper');
    expect(state.tableAccent).not.toBeNull();
    expect(state.tableAccent!.linkedTableIds).toEqual([t1.id]);
    expect(state.shiftMetrics.pairAccentsOffered).toBe(1);

    state.tableAccent!.elapsed = state.tableAccent!.duration * 0.6;
    expect(tapTableAccent(state)).toBe(true);
    expect(t1.flairTipMult).toBe(1.55);
    expect(t2.flairTipMult).toBe(1.55);
    expect(t1.hearts).toBeCloseTo(4.0, 5);
    expect(t2.hearts).toBeCloseTo(4.0, 5);
    expect(state.score).toBe(RULES.score.accentPairPerfect);
  });

  it('keeps classic 6-tap mode fully functional via chefsTouchMode switch', () => {
    const state = createGameState(1, 'wai', 1280, undefined, false, 'classic');
    state.phase = 'playing';
    const tbl = state.tables[0];
    tbl.group = makeGuest(1, tbl.color);

    triggerSignatureFinish(state, tbl, 'omurice', 'glaze');
    expect(state.tablesidePrompt).not.toBeNull();
    expect(state.tableAccent).toBeNull();
    expect(state.shiftMetrics.controlInterruptions).toBe(1);
    for (let i = 0; i < 6; i++) tapTablesidePrompt(state);
    expect(state.tablesidePrompt).toBeNull();
    expect(state.score).toBe(RULES.score.tablesidePerfect);
  });

  it('allows normal kitchen/table service taps while an on-table accent is open', () => {
    const state = createGameState(1, 'hanna', 1280, undefined, false, 'accent');
    state.phase = 'playing';
    const t1 = state.tables[0];
    const t2 = state.tables[1];
    t1.state = 'eating';
    t1.orderItemId = 'omurice';
    t1.group = makeGuest(1, t1.color);
    t2.state = 'ready_order';
    t2.group = makeGuest(2, t2.color);
    placeFinishedDish(state, { id: 801, itemId: 'pancakes', tableId: 4, isReorder: false });

    triggerSignatureFinish(state, t1, 'omurice', 'glaze');
    expect(state.tableAccent).not.toBeNull();
    // Normal floor taps still queue immediately!
    expect(handlePassWindowTap(state, 0)).toBe(true);
    expect(handleTableTap(state, t2)).toBe(true);
    expect(state.waitress.actionQueue).toHaveLength(2);
  });

  it('computes exact Iris Starlight Charm tip bonus and Wai 5-heart care bonus', () => {
    const iris = createGameState(5, 'iris', 1280);
    const tIris = iris.tables[0];
    tIris.group = makeGuest(1, tIris.color);
    tIris.billAmount = 200;
    tIris.hearts = 5;
    const baseIris = computeCheckPayout(iris, tIris);
    iris.specialTimer = 5;
    const charmedIris = computeCheckPayout(iris, tIris);
    expect(charmedIris.charmExtraTip).toBeGreaterThan(0);
    expect(charmedIris.totalTip).toBe(baseIris.baseTip + charmedIris.charmExtraTip);
    expect(charmedIris.totalTip).toBeGreaterThan(baseIris.totalTip);

    const wai = createGameState(5, 'wai', 1280);
    const tWai = wai.tables[0];
    tWai.group = makeGuest(2, tWai.color);
    tWai.billAmount = 200;
    tWai.hearts = 4.8;
    const cleanWai = computeCheckPayout(wai, tWai);
    expect(cleanWai.waiCareBonus).toBe(Math.round(200 * RULES.waiCareBonusRateClean));
    wai.walkouts = 1;
    const afterWalkoutWai = computeCheckPayout(wai, tWai);
    expect(afterWalkoutWai.waiCareBonus).toBe(Math.round(200 * RULES.waiCareBonusRateNormal));
  });

  it('tracks Wai Warm Hospitality rescues and exact hearts restored', () => {
    const state = createGameState(3, 'wai', 1280);
    state.phase = 'playing';
    state.specialCharge = 100;
    const t1 = state.tables[0];
    const t2 = state.tables[1];
    t1.group = makeGuest(1, t1.color);
    t1.hearts = 1.5; // crisis rescue
    t2.group = makeGuest(2, t2.color);
    t2.hearts = 4.0; // gentle top-up

    expect(state.shiftMetrics.waiRescues).toBe(0);
    expect(triggerSuper(state)).toBe(true);
    expect(t1.hearts).toBe(5);
    expect(t2.hearts).toBe(5);
    expect(state.shiftMetrics.waiRescues).toBe(1);
    expect(state.shiftMetrics.waiHeartsRestored).toBeCloseTo(4.5, 5);
  });

  it('resolves additive atlas sheets first and falls back cleanly to base 25-cell frames', () => {
    clearAdditiveSheets();
    const fallback = resolveCharacterAnimation('hanna', 'serve_contact');
    expect(fallback?.source).toBe('fallback');
    expect(fallback?.resolvedAnimName).toBe('reach');

    const fakeImg = {} as HTMLImageElement;
    registerAdditiveSheet(
      'hanna',
      {
        id: 'test_handoff',
        image: 'assets/atlas/test.webp',
        cols: 4,
        cell: { w: 208, h: 240, footX: 104, footY: 236 },
        anims: { serve_contact: [0, 1, 2] },
      },
      fakeImg,
    );
    const overridden = resolveCharacterAnimation('hanna', 'serve_contact');
    expect(overridden?.source).toBe('additive');
    expect(overridden?.frames).toEqual([0, 1, 2]);
    clearAdditiveSheets();
  });
});

