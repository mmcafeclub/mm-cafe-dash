import { beforeEach, describe, expect, it } from 'vitest';
import { ATLAS_MANIFEST } from '../src/core/atlasManifest.ts';
import { CHARACTER_MAP, LEVELS, MENU, RULES } from '../src/core/config.ts';
import { computeVenueLayout } from '../src/core/venue.ts';
import {
  clearAdditiveSheets,
  registerAdditiveSheet,
  resolveCharacterAnimation,
} from '../src/render/assets.ts';
import type { BgmTrackId, ProgressData } from '../src/core/types.ts';
import {
  computeChecksum,
  fetchTop10,
  getLeaderboardMode,
  isParentBridgeEnabled,
  LB_MESSAGE_TYPES,
  sanitizeName,
  submitScore,
} from '../src/services/leaderboard.ts';
import { isLevelUnlocked } from '../src/services/storage.ts';
import {
  awardScore,
  closeOrderDialog,
  handleDishDropTap,
  handleFloorSpillTap,
  handlePassWindowTap,
  handleStageTap,
  handleTableTap,
  handleTraySlotTap,
  launchFlyingCoins,
  reconcileCurrentAction,
  reconcileOrphanedHands,
  sayLine,
  seatGroupAtTable,
  setActiveHoldTarget,
  spawnConfetti,
  spawnParticles,
  tapOrderDialogSeat,
  triggerSuper,
} from '../src/sim/actions.ts';
import { beginChekiPose, resetChekiFocus, rollChekiOffer } from '../src/sim/cheki.ts';
import { buildContextualCoachingTip } from '../src/sim/coaching.ts';
import { addFeverCharge, getComboTierInfo, registerComboAction } from '../src/sim/combo.ts';
import { createGuestMember } from '../src/sim/guestAppearance.ts';
import { placeFinishedDish, purgeTableFromKitchen } from '../src/sim/kitchen.ts';
import { computePathLength, computeWalkPath, pickBestStandPoint } from '../src/sim/pathing.ts';
import { createSeededRng, rand, setCosmeticRng, setRng } from '../src/sim/rng.ts';
import { computeCheckPayout } from '../src/sim/scoring.ts';
import {
  computeStars,
  handleWalkout,
  spawnFloorSpill,
  spawnGroup,
  updateSimulation,
} from '../src/sim/simulation.ts';
import {
  pickNextStageAct,
  stageInputDown,
  stageInputUp,
  startStagePerformance,
  updateStageOffer,
  updateStagePerformance,
} from '../src/sim/stage.ts';
import { createGameState, relayoutGameState } from '../src/sim/state.ts';
import { runPolicyShift } from './bot.ts';
import {
  openTablesidePrompt,
  tapTableAccent,
  tapTablesidePrompt,
  triggerSignatureFinish,
  updateTableFlourishesAndAccent,
} from '../src/sim/tableside.ts';

function makeGuest(id: number, size = 2, colorTag: 'crimson' | 'gold' | 'sage' | 'plum' = 'crimson') {
  return {
    id,
    typeKey: 'casual' as const,
    spec: {
      id: 'casual' as const,
      name: 'Friends',
      size: [1, 6] as [number, number],
      patience: 1,
      menu: [1, 2] as [number, number],
      eat: [4, 5] as [number, number],
      tip: 1,
      reorder: 0,
      maxReorders: 0,
      hearts: 5,
    },
    size,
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

    state.phase = 'playing';
    state.waitress.hands = [];
    handlePassWindowTap(state, 0);
    state.waitress.x = state.layout.kitchen.windows[0].stand.x;
    state.waitress.y = state.layout.kitchen.windows[0].stand.y;
    for (let i = 0; i < 40; i++) updateSimulation(state, 0.05);

    expect(state.waitress.hands[0]?.itemId).toBe('omurice');
    expect(state.passWindows[0].dish?.itemId).toBe('sando');
    expect(state.readyOverflow).toHaveLength(0);
  });
});

describe('Direct Steering & Orphan Recovery (No Action Queue)', () => {
  it('redirects immediately mid-walk, stays idempotent on same target, and protects active handoff', () => {
    const state = createGameState(1, 'hanna', 1280);
    state.phase = 'playing';
    const t1 = state.tables[0];
    const t2 = state.tables[1];
    t1.state = 'ready_order';
    t1.group = makeGuest(1, 2, t1.color);
    t2.state = 'ready_check';
    t2.group = makeGuest(2, 2, t2.color);

    expect(handleTableTap(state, t1)).toBe(true);
    expect(state.waitress.currentAction?.targetId).toBe(t1.id);
    expect(state.shiftMetrics.midWalkRedirects).toBe(0);

    // Tapping exact same target again is idempotent (no redirect penalty)
    expect(handleTableTap(state, t1)).toBe(true);
    expect(state.shiftMetrics.midWalkRedirects).toBe(0);

    // Tapping t2 mid-walk pivots immediately
    expect(handleTableTap(state, t2)).toBe(true);
    expect(state.waitress.currentAction?.targetId).toBe(t2.id);
    expect(state.waitress.currentAction?.type).toBe('collect_check');
    expect(state.shiftMetrics.midWalkRedirects).toBe(1);

    // Active brief contact handoff (taskTimer > 0) cannot be aborted mid-handoff
    state.waitress.taskTimer = 0.2;
    expect(handleTableTap(state, t1)).toBe(false);
    expect(state.waitress.currentAction?.targetId).toBe(t2.id);
  });

  it('marks held food orphaned after walkout and clears via Dish Return or tray tap', () => {
    const state = createGameState(1, 'iris', 1280);
    state.phase = 'playing';
    state.waitress.hands.push({ kind: 'food', itemId: 'omurice', tableId: 1 });
    reconcileOrphanedHands(state);
    expect(state.waitress.hands[0].orphaned).toBe(true);

    expect(handleDishDropTap(state)).toBe(true);
    expect(handleTraySlotTap(state, 0)).toBe(true);
    expect(state.waitress.hands).toHaveLength(0);
  });

  it('never cancels an unrelated pickup at window index 1 when Table 1 walks out', () => {
    const state = createGameState(1, 'hanna', 1280);
    state.phase = 'playing';
    const t1 = state.tables.find((t) => t.id === 1)!;
    const t2 = state.tables.find((t) => t.id === 2)!;
    const t4 = state.tables.find((t) => t.id === 4)!;
    t1.state = 'waiting_food'; t1.orderItemId = 'omurice'; t1.group = makeGuest(1, 2, t1.color);
    t2.state = 'waiting_food'; t2.orderItemId = 'omurice'; t2.group = makeGuest(2, 2, t2.color);
    t4.state = 'waiting_food'; t4.orderItemId = 'sando'; t4.group = makeGuest(3, 2, t4.color);

    placeFinishedDish(state, { id: 301, itemId: 'omurice', tableId: 1, isReorder: false });
    placeFinishedDish(state, { id: 302, itemId: 'omurice', tableId: 2, isReorder: false });
    placeFinishedDish(state, { id: 303, itemId: 'sando', tableId: 4, isReorder: false });

    handlePassWindowTap(state, 1);
    purgeTableFromKitchen(state, 1);
    t1.state = 'empty'; t1.group = null; t1.orderItemId = null;
    reconcileOrphanedHands(state);
    reconcileCurrentAction(state, true);

    expect(state.passWindows[0].dish?.id).toBe(303);
    expect(state.passWindows[1].dish?.id).toBe(302);
    expect(state.waitress.currentAction?.dishTicketId).toBe(302);
  });
});

describe('Hold-to-Clean, Spills, Slip Hazard & Anchor Clearance', () => {
  it('requires free hand, freezes progress with zero decay on release, and resumes to completion', () => {
    const state = createGameState(1, 'iris', 1280);
    state.phase = 'playing';
    const tbl = state.tables[0];
    tbl.state = 'dirty';

    // Full hands rejected with soft_deny
    state.waitress.hands = [
      { kind: 'dirty', itemId: 'dirty', tableId: 2 },
      { kind: 'dirty', itemId: 'dirty', tableId: 4 },
    ];
    expect(handleTableTap(state, tbl)).toBe(false);
    expect(state.events.some((e) => e.type === 'soft_deny')).toBe(true);

    // One free hand allows hold-to-clean
    state.waitress.hands = [];
    expect(handleTableTap(state, tbl)).toBe(true);
    state.waitress.x = state.waitress.currentAction!.x;
    state.waitress.y = state.waitress.currentAction!.y;
    setActiveHoldTarget(state, { kind: 'table_dirty', targetId: tbl.id });
    for (let i = 0; i < 4; i++) updateSimulation(state, 0.05); // 0.20s held on 2-seat table
    expect(state.waitress.cleaning?.active).toBe(true);
    const partial = tbl.cleanProgress;
    const partialAnim = state.waitress.cleaning!.animPhase;
    expect(partial).toBeGreaterThan(0.2);
    expect(partial).toBeLessThan(0.9);

    // Release early: ZERO decay & animation phase frozen!
    setActiveHoldTarget(state, null);
    for (let i = 0; i < 20; i++) updateSimulation(state, 0.05);
    expect(tbl.cleanProgress).toBeCloseTo(partial, 5);
    expect(state.waitress.cleaning?.active).toBe(false);
    expect(state.waitress.cleaning?.animPhase).toBeCloseTo(partialAnim, 5);

    // Resume holding to 100% -> dirty stack added, table empty
    setActiveHoldTarget(state, { kind: 'table_dirty', targetId: tbl.id });
    for (let i = 0; i < 50 && tbl.state === 'dirty'; i++) updateSimulation(state, 0.05);
    expect(tbl.state).toBe('empty');
    expect(tbl.cleanProgress).toBe(0);
    expect(state.waitress.hands).toHaveLength(1);
    expect(state.waitress.hands[0].kind).toBe('dirty');
  });

  it('cleans table spill for bonus & applies penalty + 0.75x tip multiplier when missed', () => {
    const state = createGameState(4, 'hanna', 1280);
    state.phase = 'playing';
    const t1 = state.tables[0];
    t1.state = 'eating';
    t1.orderItemId = 'omurice';
    t1.billAmount = 200;
    t1.eatDuration = 10;
    t1.eatTimer = 8;
    t1.group = makeGuest(1, 2, t1.color);
    t1.hearts = 3.0;
    t1.spill = { progress: 0, timer: 8, maxTimer: 8, kind: 'coffee' };

    // Clean requires free hand
    state.waitress.hands = [
      { kind: 'dirty', itemId: 'dirty', tableId: 2 },
      { kind: 'dirty', itemId: 'dirty', tableId: 4 },
    ];
    expect(handleTableTap(state, t1)).toBe(false);

    state.waitress.hands = [];
    expect(handleTableTap(state, t1)).toBe(true);
    state.waitress.x = state.waitress.currentAction!.x;
    state.waitress.y = state.waitress.currentAction!.y;
    setActiveHoldTarget(state, { kind: 'table_spill', targetId: t1.id });
    updateSimulation(state, 0.05); // arrives and begins actively scrubbing
    expect(state.waitress.cleaning?.active).toBe(true);
    const eatFrozen = t1.eatTimer;
    for (let i = 0; i < 6; i++) updateSimulation(state, 0.05);
    expect(t1.eatTimer).toBe(eatFrozen);
    for (let i = 0; i < 40 && t1.spill; i++) updateSimulation(state, 0.05);
    expect(t1.spill).toBeNull();
    expect(state.shiftMetrics.tableSpillsCleaned).toBe(1);
    expect(state.score).toBeGreaterThanOrEqual(RULES.score.tableSpillClean);
    expect(t1.hearts).toBeGreaterThan(3.0);

    // Missed table spill penalty & 0.75x tip check multiplier
    const t2 = state.tables[1];
    t2.state = 'eating';
    t2.orderItemId = 'omurice';
    t2.billAmount = 200;
    t2.eatDuration = 5;
    t2.eatTimer = 0.03;
    t2.group = makeGuest(2, 2, t2.color);
    t2.hearts = 4.0;
    t2.spill = { progress: 0, timer: 0.03, maxTimer: 5, kind: 'sauce' };
    state.score = 300;
    const cleanPayout = computeCheckPayout(state, { ...t2, spillPenaltyApplied: false });
    updateSimulation(state, 0.05);
    expect(t2.spill).toBeNull();
    expect(t2.spillPenaltyApplied).toBe(true);
    expect(state.shiftMetrics.tableSpillsMissed).toBe(1);
    expect(state.score).toBe(300 + RULES.score.tableSpillPenalty);
    const messyPayout = computeCheckPayout(state, t2);
    expect(messyPayout.baseTip).toBeLessThan(cleanPayout.baseTip);
  });

  it('places floor spill anchors with >= 24px clearance across 1152, 1280, and 1560 widths', () => {
    for (const width of [1152, 1280, 1560]) {
      for (const hasBooth of [false, true]) {
        const layout = computeVenueLayout(width, { top: 0, right: 0, bottom: 0, left: 0 }, hasBooth);
        expect(layout.floorSpillAnchors.length).toBeGreaterThanOrEqual(4);
        for (const a of layout.floorSpillAnchors) {
          expect(a.x).toBeGreaterThan(layout.queueZone.x + layout.queueZone.w + 24);
          expect(a.x).toBeLessThan(width - 122 - 24);
          expect(a.y).toBeGreaterThan(layout.kitchen.y + layout.kitchen.h + 24);
          expect(a.y).toBeLessThan(layout.floor.y + layout.floor.h - 24);
          for (const tbl of layout.tables) {
            const dx = Math.max(0, Math.abs(a.x - tbl.x) - tbl.w / 2);
            const dy = Math.max(0, Math.abs(a.y - tbl.y) - tbl.h / 2);
            expect(Math.hypot(dx, dy), `w=${width} booth=${hasBooth} anchor (${a.x},${a.y}) too close to T${tbl.id}`).toBeGreaterThanOrEqual(24);
          }
        }
      }
    }
  });

  it('treats floor spills as rare blocking obstacles, detours around them, cleans in 1.5s base for +120, and applies -60 on timeout', () => {
    expect(RULES.floorSpillCleanDuration).toBe(1.5);
    for (const lv of LEVELS) {
      if (lv.id <= 6) {
        expect(lv.floorSpillMaxPerShift, `L${lv.id} floorSpillMaxPerShift`).toBe(0);
      } else {
        expect(lv.floorSpillMaxPerShift, `L${lv.id} floorSpillMaxPerShift`).toBe(1);
        expect(lv.floorSpillChancePerMin, `L${lv.id} rarity cap`).toBeLessThanOrEqual(0.25);
      }
    }

    const state = createGameState(7, 'hanna', 1280);
    state.phase = 'playing';
    expect(spawnFloorSpill(state, 0)).toBe(true);
    const sp = state.floorSpills[0];

    // Straight path directly across spill center must detour around the spill obstacle box
    const fromPt = { x: sp.x - 95, y: sp.y };
    const toPt = { x: sp.x + 95, y: sp.y };
    const clearPath = computeWalkPath(state.layout, [], fromPt, toPt);
    const detourPath = computeWalkPath(state.layout, [], fromPt, toPt, undefined, state.floorSpills);
    expect(detourPath.length).toBeGreaterThan(1);
    expect(computePathLength(fromPt, detourPath)).toBeGreaterThan(computePathLength(fromPt, clearPath) + 1);
    // Confirm detour waypoints never cut through the spill center box
    for (const wp of detourPath) {
      const inside =
        Math.abs(wp.x - sp.x) < RULES.floorSpillObstacleHalfW - 0.5 &&
        Math.abs(wp.y - sp.y) < RULES.floorSpillObstacleHalfH - 0.5;
      expect(inside).toBe(false);
    }

    // Center-overlap safety fallback slip check
    state.waitress.x = sp.x;
    state.waitress.y = sp.y;
    state.waitress.moving = true;
    state.waitress.currentAction = { uid: 99, type: 'collect_check', targetId: 1, x: sp.x + 200, y: sp.y };
    updateSimulation(state, 0.05);
    expect(state.waitress.slipTimer).toBeGreaterThan(0);
    expect(state.shiftMetrics.floorSlips).toBe(1);

    // Clean puddle (ignores its own spill obstacle to reach adjacent stand point)
    state.waitress.slipTimer = 0;
    state.waitress.currentAction = null;
    expect(handleFloorSpillTap(state, sp.id)).toBe(true);
    const targetDistToSpill = Math.hypot(
      state.waitress.currentAction!.x - sp.x,
      state.waitress.currentAction!.y - sp.y,
    );
    expect(targetDistToSpill).toBeGreaterThanOrEqual(24);
    state.waitress.x = state.waitress.currentAction!.x;
    state.waitress.y = state.waitress.currentAction!.y;
    setActiveHoldTarget(state, { kind: 'floor_spill', targetId: sp.id });
    let ticks = 0;
    for (let i = 0; i < 60 && state.floorSpills.length > 0; i++) {
      updateSimulation(state, 0.05);
      ticks++;
    }
    expect(state.floorSpills).toHaveLength(0);
    // Hanna busTime=0.85 * 1.5s = 1.275s -> ~26 ticks (+1 tick to enter cleaning)
    expect(ticks * 0.05).toBeLessThanOrEqual(1.65);
    expect(state.shiftMetrics.floorSpillsCleaned).toBe(1);
    expect(state.score).toBeGreaterThanOrEqual(RULES.score.floorSpillClean);
    expect(state.waitress.activePath).toHaveLength(0);

    // Timeout penalty
    state.score = 200;
    expect(spawnFloorSpill(state, 1)).toBe(true);
    state.floorSpills[0].lifeLeft = 0.02;
    updateSimulation(state, 0.05);
    expect(state.floorSpills).toHaveLength(0);
    expect(state.shiftMetrics.floorSpillsMissed).toBe(1);
    expect(state.score).toBe(200 + RULES.score.floorSpillPenalty);
  });
});

describe('Multi-Guest Order Dialog & 3-Star Unlock Gate', () => {
  it('auto-completes 1-guest tables with zero dialog and opens tabletop dialog for 2+ guests at 0.7x slow-mo', () => {
    const state = createGameState(1, 'wai', 1280);
    state.phase = 'playing';

    // Solo guest -> auto-completes without dialog
    const tSolo = state.tables[0];
    tSolo.state = 'ready_order';
    tSolo.group = makeGuest(1, 1, tSolo.color);
    handleTableTap(state, tSolo);
    state.waitress.x = state.waitress.currentAction!.x;
    state.waitress.y = state.waitress.currentAction!.y;
    for (let i = 0; i < 16; i++) updateSimulation(state, 0.05);
    expect(state.orderDialog).toBeNull();
    expect(tSolo.state).toBe('waiting_food');

    // 4-seat table -> opens dialog, runs room at 0.7x, freezes ordering table hearts, saves partial seats on close!
    const tFour = state.tables[1];
    tFour.state = 'ready_order';
    tFour.group = makeGuest(2, 4, tFour.color);
    tFour.hearts = 3.5;
    handleTableTap(state, tFour);
    state.waitress.x = state.waitress.currentAction!.x;
    state.waitress.y = state.waitress.currentAction!.y;
    updateSimulation(state, 0.05);
    expect(state.orderDialog).not.toBeNull();
    expect(state.orderDialog!.seats).toHaveLength(4);

    const frozenHearts = tFour.hearts;
    const prevService = state.serviceElapsed;
    updateSimulation(state, 0.1);
    expect(state.serviceElapsed - prevService).toBeCloseTo(0.1 * RULES.orderDialogSlowMo, 5);
    expect(tFour.hearts).toBe(frozenHearts);

    // Tap 2 of 4 seats, close early, reopen -> partial progress preserved!
    expect(tapOrderDialogSeat(state, 0)).toBe(true);
    expect(tapOrderDialogSeat(state, 2)).toBe(true);
    closeOrderDialog(state);
    expect(state.orderDialog).toBeNull();
    expect(tFour.orderedSeatIndices).toEqual([0, 2]);

    handleTableTap(state, tFour);
    state.waitress.x = state.waitress.currentAction!.x;
    state.waitress.y = state.waitress.currentAction!.y;
    updateSimulation(state, 0.05);
    expect(state.orderDialog!.seats[0].tapped).toBe(true);
    expect(state.orderDialog!.seats[2].tapped).toBe(true);
    expect(state.orderDialog!.seats[1].tapped).toBe(false);

    tapOrderDialogSeat(state, 1);
    tapOrderDialogSeat(state, 3);
    expect(state.orderDialog).toBeNull();
    expect(tFour.state).toBe('waiting_food');
    expect(state.flyingTickets).toHaveLength(1); // single combined ticket launched for 4-seat table
    const totalTickets =
      state.flyingTickets.length +
      state.cookingOrders.length +
      state.passWindows.filter((w) => w.state === 'ready').length;
    expect(totalTickets).toBe(2); // 1 solo (already landed) + 1 combined 4-seat ticket
    expect(state.shiftMetrics.multiGuestOrdersCompleted).toBe(1);
  });

  it('requires only 1-2 waving guests on multi-guest reorder dialog', () => {
    const state = createGameState(3, 'hanna', 1280);
    state.phase = 'playing';
    const tbl = state.tables[0];
    tbl.state = 'ready_reorder';
    tbl.group = makeGuest(9, 4, tbl.color);
    tbl.reorderSeatIndices = [1, 3];
    handleTableTap(state, tbl);
    state.waitress.x = state.waitress.currentAction!.x;
    state.waitress.y = state.waitress.currentAction!.y;
    updateSimulation(state, 0.05);
    expect(state.orderDialog!.isReorder).toBe(true);
    expect(state.orderDialog!.seats.filter((s) => s.required).map((s) => s.seatIdx)).toEqual([1, 3]);
    expect(tapOrderDialogSeat(state, 0)).toBe(false);
    expect(tapOrderDialogSeat(state, 1)).toBe(true);
    expect(tapOrderDialogSeat(state, 3)).toBe(true);
    expect(state.orderDialog).toBeNull();
    expect(tbl.state).toBe('waiting_food');
  });

  it('gates level unlocking strictly at 3★ while preserving v4 progress schema', () => {
    const twoStars: ProgressData = { version: 4, stars: { '1': 2 }, bestScores: { '1': 1200 } };
    const threeStars: ProgressData = { version: 4, stars: { '1': 3 }, bestScores: { '1': 3200 } };
    expect(isLevelUnlocked(1, twoStars, false)).toBe(true);
    expect(isLevelUnlocked(2, twoStars, false)).toBe(false);
    expect(isLevelUnlocked(2, threeStars, false)).toBe(true);
    expect(isLevelUnlocked(2, twoStars, true)).toBe(true);
  });
});

describe('Arcade Systems, Build A & Build B Regression Suite', () => {
  it('awards color-match bonus and restores hearts on matching table', () => {
    const state = createGameState(1, 'wai', 1280);
    state.phase = 'playing';
    spawnGroup(state);
    const g = state.queue[0];
    const matchTbl = state.tables.find((t) => t.seats >= g.size && t.color === g.colorTag)!;
    expect(seatGroupAtTable(state, g.id, matchTbl.id)).toBe(true);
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
    tbl.group = makeGuest(99, 2, tbl.color);
    tbl.hearts = 2.5;
    expect(MENU.omurice.signature).toBe('glaze');

    openTablesidePrompt(state, tbl, 'omurice', 'glaze');
    for (let i = 0; i < 6; i++) tapTablesidePrompt(state);
    expect(state.tablesidePrompt).toBeNull();
    expect(state.tablesidePerfects).toBe(1);
    expect(tbl.flairTipMult).toBe(1.6);
    expect(tbl.hearts).toBe(5);
    expect(state.score).toBe(Math.round(RULES.score.tablesidePerfect * CHARACTER_MAP.wai.stats.scoreMult));
  });

  it('triggers live star_pop when Chef\'s Touch crosses 1★ threshold and drops starsReached on walkout', () => {
    const state = createGameState(1, 'hanna', 1280);
    const s1 = state.level.stars[0];
    state.phase = 'playing';
    state.score = s1 - 110;
    state.starsReached = 0;
    state.highestStarPopped = 0;

    const tbl = state.tables[0];
    tbl.group = makeGuest(10, 2, tbl.color);
    openTablesidePrompt(state, tbl, 'omurice', 'glaze');
    for (let i = 0; i < 6; i++) tapTablesidePrompt(state);

    expect(state.score).toBe(s1 + 10);
    expect(state.starsReached).toBe(1);
    expect(state.events.some((e) => e.type === 'star_pop' && e.level === 1)).toBe(true);

    state.events = [];
    handleWalkout(state, 300, 300);
    expect(state.score).toBe(s1 - 30);
    expect(state.starsReached).toBe(computeStars(state.score, state.level, true));
    expect(state.starsReached).toBe(0);

    awardScore(state, { base: 50, x: 300, y: 300, multMode: 'flat' });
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
      tbl.group = makeGuest(tbl.id, 2, tbl.color);
      state.waitress.hands = [{ kind: 'food', itemId: 'omurice', tableId: tbl.id }];
      handleTableTap(state, tbl);
      state.waitress.x = state.waitress.currentAction!.x;
      state.waitress.y = state.waitress.currentAction!.y;
    };

    prepServe(t1);
    state.serviceElapsed = 74;
    for (let i = 0; i < 14; i++) updateSimulation(state, 0.05);
    expect(state.serveStreak).toBe(1);
    const firstServeAt = state.lastServeTime;

    state.phase = 'closing';
    state.closingLeft = 38;
    state.tablesidePrompt = null;
    state.serviceElapsed = firstServeAt + 6.2 - 0.36;
    prepServe(t2);
    for (let i = 0; i < 14; i++) updateSimulation(state, 0.05);
    expect(state.serveStreak).toBe(2);

    state.phase = 'closing';
    state.closingLeft = 24;
    state.tablesidePrompt = null;
    state.serviceElapsed = state.lastServeTime + 14;
    prepServe(t1);
    for (let i = 0; i < 14; i++) updateSimulation(state, 0.05);
    expect(state.serveStreak).toBe(1);
  });

  it('keeps gameplay RNG isolated from cosmetic FX and routes around blocked tables', () => {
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

    const s3 = createGameState(3, 'hanna', 1280);
    const direct = computeWalkPath(
      s3.layout,
      s3.tables,
      s3.layout.kitchen.windows[0].stand,
      s3.layout.kitchen.windows[1].stand,
    );
    expect(direct).toHaveLength(1);
    const fromBehind = { x: s3.tables[1].x, y: s3.layout.kitchen.y + s3.layout.kitchen.h + 26 };
    const acrossToBottom = { x: s3.tables[4].x, y: s3.layout.floor.y + s3.layout.floor.h - 28 };
    const routed = computeWalkPath(s3.layout, s3.tables, fromBehind, acrossToBottom, new Set([s3.tables[0].id]));
    expect(routed.length).toBeGreaterThanOrEqual(2);

    expect(buildContextualCoachingTip(s3)).not.toMatch(/hold on spills/i);
    s3.shiftMetrics.tableSpillsMissed = 1;
    expect(buildContextualCoachingTip(s3)).toMatch(/hold on spills/i);
    s3.shiftMetrics.tableSpillsMissed = 0;
    s3.shiftMetrics.midWalkRedirects = 12;
    expect(buildContextualCoachingTip(s3)).toMatch(/redirecting mid-aisle/i);
  });

  it('keeps on-table accent, paired accent, classic switch, Iris/Wai rewards, and additive atlas working', () => {
    const state = createGameState(1, 'hanna', 1280, undefined, false, 'accent');
    state.phase = 'playing';
    const s1 = state.level.stars[0];
    state.score = s1 - 100;
    const tbl = state.tables[0];
    tbl.state = 'eating'; tbl.orderItemId = 'omurice'; tbl.eatDuration = 5; tbl.eatTimer = 5;
    tbl.group = makeGuest(1, 2, tbl.color); tbl.hearts = 2.0;

    triggerSignatureFinish(state, tbl, 'omurice', 'glaze');
    expect(state.tableAccent).not.toBeNull();
    expect(state.shiftMetrics.controlInterruptions).toBe(0);
    state.tableAccent!.elapsed = 0.02;
    expect(tapTableAccent(state)).toBe(false);
    state.tableAccent!.elapsed = state.tableAccent!.duration * 0.6;
    expect(tapTableAccent(state)).toBe(true);
    expect(state.score).toBe(s1 - 100 + RULES.score.accentPerfect);
    expect(state.starsReached).toBe(1);

    const prevScore = state.score;
    triggerSignatureFinish(state, tbl, 'omurice', 'glaze');
    updateTableFlourishesAndAccent(state, RULES.accentDuration + 0.1);
    expect(state.tableAccent).toBeNull();
    expect(state.score).toBe(prevScore);

    // Paired accent
    const s3 = createGameState(3, 'hanna', 1280, undefined, false, 'accent');
    s3.phase = 'playing';
    const a1 = s3.tables[0]; const a2 = s3.tables[1];
    a1.state = 'eating'; a1.orderItemId = 'omurice'; a1.group = makeGuest(1, 2, a1.color); a1.hearts = 2;
    a2.state = 'waiting_food'; a2.orderItemId = 'napolitan'; a2.group = makeGuest(2, 2, a2.color); a2.hearts = 2;
    s3.waitress.hands = [{ kind: 'food', itemId: 'napolitan', tableId: a2.id }];
    triggerSignatureFinish(s3, a1, 'omurice', 'glaze');
    a2.state = 'eating'; s3.waitress.hands = [];
    triggerSignatureFinish(s3, a2, 'napolitan', 'pepper');
    expect(s3.tableAccent?.linkedTableIds).toEqual([a1.id]);
    s3.tableAccent!.elapsed = s3.tableAccent!.duration * 0.6;
    expect(tapTableAccent(s3)).toBe(true);
    expect(s3.score).toBe(RULES.score.accentPairPerfect);

    // Iris Charm & Wai Care (swapped to Fever Time / Peak Hour)
    const iris = createGameState(5, 'iris', 1280);
    const ti = iris.tables[0]; ti.group = makeGuest(1, 2, ti.color); ti.billAmount = 200; ti.hearts = 5;
    const baseI = computeCheckPayout(iris, ti); iris.feverTimer = 5;
    expect(computeCheckPayout(iris, ti).totalTip).toBeGreaterThan(baseI.totalTip);

    const wai = createGameState(5, 'wai', 1280);
    const tw = wai.tables[0]; tw.group = makeGuest(2, 2, tw.color); tw.billAmount = 200; tw.hearts = 4.8;
    expect(computeCheckPayout(wai, tw).waiCareBonus).toBe(Math.round(200 * RULES.waiCareBonusRateClean));
    wai.walkouts = 1;
    expect(computeCheckPayout(wai, tw).waiCareBonus).toBe(Math.round(200 * RULES.waiCareBonusRateNormal));

    // Wai rescue via Fever Time
    wai.phase = 'playing'; tw.hearts = 1.5;
    addFeverCharge(wai, 100);
    expect(wai.shiftMetrics.waiRescues).toBe(1);
    expect(tw.hearts).toBe(5);

    // Additive sheet resolution
    clearAdditiveSheets();
    expect(resolveCharacterAnimation('hanna', 'serve_contact')?.source).toBe('fallback');
    registerAdditiveSheet(
      'hanna',
      { id: 't', image: 'assets/atlas/t.webp', cols: 4, cell: { w: 208, h: 240, footX: 104, footY: 236 }, anims: { serve_contact: [0, 1] } },
      {} as HTMLImageElement,
    );
    expect(resolveCharacterAnimation('hanna', 'serve_contact')?.source).toBe('additive');
    clearAdditiveSheets();
  });
});

describe('Build B.6 Patch Suite', () => {
  it('fixes Clean First sticky selection bug when tapping or dragging onto a dirty table', () => {
    const state = createGameState(1, 'hanna', 1280);
    state.phase = 'playing';
    spawnGroup(state);
    const q = state.queue[0];
    const dirtyTbl = state.tables[0];
    dirtyTbl.state = 'dirty';

    // Select queue guest then tap dirty table -> clears selectedQueueId & starts bus_table immediately
    state.selectedQueueId = q.id;
    expect(handleTableTap(state, dirtyTbl)).toBe(true);
    expect(state.selectedQueueId).toBeNull();
    expect(state.waitress.currentAction?.type).toBe('bus_table');
    expect(state.events.some((e) => e.type === 'soft_deny')).toBe(false);

    // Drag-drop attempt onto dirty table clears selectedQueueId, next tap cleans immediately
    state.waitress.currentAction = null;
    state.selectedQueueId = q.id;
    state.events = [];
    expect(seatGroupAtTable(state, q.id, dirtyTbl.id)).toBe(false);
    expect(state.selectedQueueId).toBeNull();
    expect(handleTableTap(state, dirtyTbl)).toBe(true);
    const nextAction = state.waitress.currentAction as { type?: string } | null;
    expect(nextAction?.type).toBe('bus_table');
  });

  it('gives all 10 levels distinct layouts/colors, valid non-overlapping geometry, and >= 24px spill clearance', () => {
    const posSignatures = new Set<string>();
    const colorSignatures = new Set<string>();

    for (const lv of LEVELS) {
      const hasBooth = Boolean(lv.boothTableId);
      const layout1280 = computeVenueLayout(1280, { top: 0, right: 0, bottom: 0, left: 0 }, hasBooth, lv.id);
      const activeSet = new Set(lv.activeTables);
      const activeTables = layout1280.tables.filter((t) => activeSet.has(t.id));

      posSignatures.add(activeTables.map((t) => `${t.id}:${t.x},${t.y}`).join('|'));
      colorSignatures.add(activeTables.map((t) => `${t.id}:${t.color}`).join('|'));

      if (lv.id >= 8) {
        const booth = activeTables.find((t) => t.seats === 6 && t.isBooth);
        expect(booth, `L${lv.id} should include a 6-seat booth`).toBeDefined();
        const totalW = Object.values(lv.weights).reduce((s, n) => s + (n ?? 0), 0);
        expect((lv.weights.party ?? 0) / Math.max(1, totalW)).toBeLessThanOrEqual(0.085);
      }

      for (const width of [1152, 1280, 1560]) {
        const layout = computeVenueLayout(width, { top: 0, right: 0, bottom: 0, left: 0 }, hasBooth, lv.id);
        const actives = layout.tables.filter((t) => activeSet.has(t.id));

        // Zero overlapping active table footprints
        for (let i = 0; i < actives.length; i++) {
          for (let j = i + 1; j < actives.length; j++) {
            const a = actives[i];
            const b = actives[j];
            const ox = Math.abs(a.x - b.x) - (a.w / 2 + b.w / 2);
            const oy = Math.abs(a.y - b.y) - (a.h / 2 + b.h / 2);
            expect(Math.max(ox, oy), `L${lv.id} w=${width} T${a.id} overlaps T${b.id}`).toBeGreaterThanOrEqual(16);
          }
        }

        // Dynamic floor spill anchors keep >= 24px clearance from every table & bounds
        expect(layout.floorSpillAnchors.length).toBeGreaterThanOrEqual(4);
        for (const a of layout.floorSpillAnchors) {
          expect(a.x).toBeGreaterThan(layout.queueZone.x + layout.queueZone.w + 24);
          expect(a.x).toBeLessThan(width - 122 - 24);
          expect(a.y).toBeGreaterThan(layout.kitchen.y + layout.kitchen.h + 24);
          expect(a.y).toBeLessThan(layout.floor.y + layout.floor.h - 24);
          for (const tbl of layout.tables) {
            const dx = Math.max(0, Math.abs(a.x - tbl.x) - tbl.w / 2);
            const dy = Math.max(0, Math.abs(a.y - tbl.y) - tbl.h / 2);
            expect(Math.hypot(dx, dy), `L${lv.id} w=${width} spill too close to T${tbl.id}`).toBeGreaterThanOrEqual(24);
          }
        }
      }
    }

    expect(posSignatures.size).toBe(10);
    expect(colorSignatures.size).toBe(10);
  });

  it('chooses the closest reachable table stand side and shortest visibility-graph detour', () => {
    const state = createGameState(3, 'hanna', 1280);
    const t1 = state.tables[0]; // 2-seat top-left (standPoints top & bottom)
    expect(t1.standPoints.length).toBeGreaterThanOrEqual(2);

    const fromAbove = { x: state.layout.kitchen.windows[0].stand.x, y: state.layout.kitchen.windows[0].stand.y };
    const picked = pickBestStandPoint(state.layout, state.tables, fromAbove, t1.standPoints, new Set([t1.id]));
    const farStand = t1.standPoints.reduce((worst, pt) => (pt.y > worst.y ? pt : worst), t1.standPoints[0]);
    const farLen = computePathLength(fromAbove, computeWalkPath(state.layout, state.tables, fromAbove, farStand, new Set([t1.id])));

    expect(picked.point.y).toBeLessThan(t1.y);
    expect(picked.length).toBeLessThan(farLen);

    // Obstacle detour never cuts through a blocking table rect
    const block = state.tables[1];
    const start = { x: block.x - 10, y: state.layout.kitchen.y + state.layout.kitchen.h + 26 };
    const goal = { x: block.x + 10, y: state.layout.floor.y + state.layout.floor.h - 24 };
    const path = computeWalkPath(state.layout, state.tables, start, goal);
    expect(path.length).toBeGreaterThanOrEqual(2);
    const len = computePathLength(start, path);
    const wideManualDetour = Math.abs(start.x - (state.layout.queueZone.x + state.layout.queueZone.w + 26)) + Math.abs(goal.y - start.y) + Math.abs(goal.x - (state.layout.queueZone.x + state.layout.queueZone.w + 26));
    expect(len).toBeLessThan(wideManualDetour);
  });

  it('enforces 100/90/85% speeds, universal 10s RUSH cooldown, Wai scoreMult, and swapped Fever/Peak bonuses', () => {
    const hannaCfg = CHARACTER_MAP.hanna;
    const irisCfg = CHARACTER_MAP.iris;
    const waiCfg = CHARACTER_MAP.wai;
    expect(irisCfg.stats.speed / hannaCfg.stats.speed).toBeCloseTo(0.9, 5);
    expect(waiCfg.stats.speed / hannaCfg.stats.speed).toBeCloseTo(0.85, 5);
    expect(RULES.feverSpeedMult).toBe(1.0);
    expect(waiCfg.stats.scoreMult).toBeGreaterThan(hannaCfg.stats.scoreMult);

    // Universal 10s RUSH + cooldown recharge (same for all 3 staff)
    for (const cid of ['hanna', 'iris', 'wai'] as const) {
      const s = createGameState(1, cid, 1280);
      s.phase = 'playing';
      s.specialCharge = 100;
      expect(triggerSuper(s)).toBe(true);
      expect(s.specialTimer).toBe(RULES.rushDuration);
      expect(s.specialCharge).toBe(0);
      updateSimulation(s, 0.05); // consumes triggerSuper hitStopTimer (0.035s)
      for (let i = 0; i < 200; i++) updateSimulation(s, 0.05);
      expect(s.specialTimer).toBe(0);
      for (let i = 0; i < 445; i++) updateSimulation(s, 0.05);
      expect(s.specialCharge).toBe(100);
    }

    // Fever does NOT change movement speed
    const spdTest = createGameState(1, 'hanna', 1280);
    spdTest.phase = 'playing';
    spdTest.tables[0].state = 'ready_order';
    spdTest.tables[0].group = makeGuest(1, 2, spdTest.tables[0].color);
    spdTest.waitress.x = spdTest.layout.kitchen.windows[1].stand.x;
    spdTest.waitress.y = spdTest.layout.kitchen.windows[1].stand.y;
    spdTest.waitress.currentAction = { uid: 1, type: 'take_order', targetId: 99, x: spdTest.waitress.x + 500, y: spdTest.waitress.y };
    const x0 = spdTest.waitress.x;
    updateSimulation(spdTest, 0.1);
    const dBase = spdTest.waitress.x - x0;
    spdTest.feverTimer = 5;
    const x1 = spdTest.waitress.x;
    updateSimulation(spdTest, 0.1);
    const dFever = spdTest.waitress.x - x1;
    expect(dFever).toBeCloseTo(dBase, 3);

    // Hanna cleans 2x faster during Fever AND Peak Hour
    const measureClean = (fever: number, peak: number) => {
      const hs = createGameState(1, 'hanna', 1280);
      hs.phase = 'playing';
      hs.feverTimer = fever;
      hs.peakHourTimer = peak;
      const tbl = hs.tables[0];
      tbl.state = 'dirty';
      handleTableTap(hs, tbl);
      hs.waitress.x = hs.waitress.currentAction!.x;
      hs.waitress.y = hs.waitress.currentAction!.y;
      setActiveHoldTarget(hs, { kind: 'table_dirty', targetId: tbl.id });
      updateSimulation(hs, 0.05); // start cleaning
      tbl.cleanProgress = 0;
      updateSimulation(hs, 0.1);
      return tbl.cleanProgress;
    };
    const pNorm = measureClean(0, 0);
    const pFever = measureClean(5, 0);
    const pPeak = measureClean(0, 5);
    expect(pFever / pNorm).toBeCloseTo(2.0, 2);
    expect(pPeak / pNorm).toBeCloseTo(2.0, 2);

    // Iris doubles tips during Peak Hour too (+2 hearts on Fever trigger)
    const iris = createGameState(3, 'iris', 1280);
    iris.phase = 'playing';
    const ti = iris.tables[0];
    ti.group = makeGuest(1, 2, ti.color);
    ti.hearts = 2.0;
    ti.billAmount = 200;
    const normalTip = computeCheckPayout(iris, ti).totalTip;
    iris.peakHourTimer = 5;
    expect(computeCheckPayout(iris, ti).totalTip).toBeGreaterThan(normalTip);
    iris.peakHourTimer = 0;
    addFeverCharge(iris, 100);
    expect(ti.hearts).toBe(4.0);
    expect(iris.shiftMetrics.irisCharmActivations).toBe(1);

    // Wai freezes patience hearts during Peak Hour
    const wai = createGameState(3, 'wai', 1280);
    wai.phase = 'playing';
    const tw = wai.tables[0];
    tw.state = 'ready_order';
    tw.group = makeGuest(2, 2, tw.color);
    tw.hearts = 3.0;
    wai.peakHourTimer = 5;
    updateSimulation(wai, 0.5);
    expect(tw.hearts).toBe(3.0);

    // Wai earns higher positive score than Hanna on identical base award
    const hScore = createGameState(1, 'hanna', 1280);
    const wScore = createGameState(1, 'wai', 1280);
    awardScore(hScore, { base: 100, x: 0, y: 0, multMode: 'flat' });
    awardScore(wScore, { base: 100, x: 0, y: 0, multMode: 'flat' });
    expect(wScore.score).toBeGreaterThan(hScore.score);
  });
});

describe('Build C — Live Performance Stage & Music Overhaul', () => {
  it('gates Stage offers to Shift 4+ and respects the stageEnabled kill switch', () => {
    for (const lv of LEVELS) {
      if (lv.id <= 3) expect(lv.stageOffersMax, `L${lv.id} must have 0 Stage offers`).toBe(0);
      else if (lv.id <= 5) expect(lv.stageOffersMax, `L${lv.id} cap`).toBe(1);
      else if (lv.id <= 8) expect(lv.stageOffersMax, `L${lv.id} cap`).toBe(2);
      else expect(lv.stageOffersMax, `L${lv.id} cap`).toBe(3);
    }

    const s1 = runPolicyShift({ levelId: 1, charId: 'hanna', seed: 4101, policy: 'hanna_route' });
    const s3 = runPolicyShift({ levelId: 3, charId: 'hanna', seed: 4103, policy: 'hanna_route' });
    expect(s1.stageOffersShown).toBe(0);
    expect(s1.stageShowsCompleted).toBe(0);
    expect(s3.stageOffersShown).toBe(0);
    expect(s3.stageShowsCompleted).toBe(0);

    const s4Off = runPolicyShift({ levelId: 4, charId: 'hanna', seed: 4104, policy: 'hanna_route', stageEnabled: false });
    expect(s4Off.stageOffersShown).toBe(0);
    expect(s4Off.stageShowsCompleted).toBe(0);

    const s4On = runPolicyShift({ levelId: 4, charId: 'hanna', seed: 4104, policy: 'hanna_route', stageEnabled: true });
    expect(s4On.stageOffersShown).toBe(1);
    expect(s4On.stageShowsCompleted).toBe(1);
  });

  it('penalizes arriving at Stage with occupied hands without freezing, scoring, discarding, or consuming the offer', () => {
    const state = createGameState(4, 'hanna', 1280);
    state.phase = 'playing';
    state.stageOffer = { id: 901, act: 'sing', timeLeft: 12, duration: 12 };
    state.waitress.hands = [{ kind: 'food', itemId: 'omurice', tableId: state.tables[0].id }];

    expect(handleStageTap(state)).toBe(true);
    expect(state.waitress.currentAction?.type).toBe('perform_stage');
    state.waitress.x = state.waitress.currentAction!.x;
    state.waitress.y = state.waitress.currentAction!.y;
    updateSimulation(state, 0.05);

    expect(state.shiftMetrics.stageHandsFullMisses).toBe(1);
    expect(state.waitress.taskTimer).toBeCloseTo(RULES.stageHandsFullWasteTime, 2);
    expect(state.events.some((e) => e.type === 'stage_hands_full')).toBe(true);
    expect(state.stagePerf).toBeNull();
    expect(state.score).toBe(0);
    expect(state.waitress.hands).toHaveLength(1);
    expect(state.stageOffer).not.toBeNull();

    // Finish the wasted-time stumble, clear hands, and re-tap Stage -> valid show starts
    for (let i = 0; i < 30; i++) updateSimulation(state, 0.05);
    expect(state.waitress.taskTimer).toBe(0);
    state.waitress.hands = [];
    expect(handleStageTap(state)).toBe(true);
    state.waitress.x = state.waitress.currentAction!.x;
    state.waitress.y = state.waitress.currentAction!.y;
    updateSimulation(state, 0.05);
    expect(state.stagePerf).not.toBeNull();
    expect(state.stageOffer).toBeNull();
  });

  it('freezes the entire restaurant room while a valid Stage performance runs', () => {
    const state = createGameState(4, 'hanna', 1280);
    state.phase = 'playing';
    state.timeLeft = 95;
    state.elapsed = 43;
    state.serviceElapsed = 43;
    state.comboTimer = 5.5;
    state.feverTimer = 6.0;
    state.specialTimer = 4.0;
    state.specialCharge = 40;
    state.cookingOrders = [{ id: 1, itemId: 'omurice', tableId: state.tables[0].id, isReorder: false, cookTimer: 3.0, cookDuration: 3.0 }];
    state.queue = [makeGuest(1, 2, 'crimson')];
    state.queue[0].hearts = 3.5;
    const t0 = state.tables[0];
    t0.state = 'eating';
    t0.group = makeGuest(2, 2, t0.color);
    t0.hearts = 3.2;
    t0.eatDuration = 6.0;
    t0.eatTimer = 4.5;

    state.stageOffer = { id: 902, act: 'sing', timeLeft: 10, duration: 10 };
    expect(startStagePerformance(state)).toBe(true);
    expect(state.stagePerf).not.toBeNull();

    const snap = {
      timeLeft: state.timeLeft,
      elapsed: state.elapsed,
      serviceElapsed: state.serviceElapsed,
      comboTimer: state.comboTimer,
      feverTimer: state.feverTimer,
      specialTimer: state.specialTimer,
      specialCharge: state.specialCharge,
      cookTimer: state.cookingOrders[0].cookTimer,
      qHearts: state.queue[0].hearts,
      tHearts: t0.hearts,
      eatTimer: t0.eatTimer,
    };

    for (let i = 0; i < 50; i++) updateSimulation(state, 0.05);
    expect(state.stagePerf?.phase).toBe('active');
    expect(state.stagePerf?.phaseElapsed).toBeGreaterThan(1.4);
    expect(state.timeLeft).toBe(snap.timeLeft);
    expect(state.elapsed).toBe(snap.elapsed);
    expect(state.serviceElapsed).toBe(snap.serviceElapsed);
    expect(state.comboTimer).toBe(snap.comboTimer);
    expect(state.feverTimer).toBe(snap.feverTimer);
    expect(state.specialTimer).toBe(snap.specialTimer);
    expect(state.specialCharge).toBe(snap.specialCharge);
    expect(state.cookingOrders[0].cookTimer).toBe(snap.cookTimer);
    expect(state.queue[0].hearts).toBe(snap.qHearts);
    expect(t0.hearts).toBe(snap.tHearts);
    expect(t0.eatTimer).toBe(snap.eatTimer);
  });

  it('deals all 4 acts in a non-repeating bag, grades all 4 acts with flat unmultiplied score, restores hearts, and penalizes dance_b rest taps', () => {
    const bagState = createGameState(6, 'hanna', 1280);
    let prev = '';
    for (let round = 0; round < 5; round++) {
      const seen = new Set<string>();
      for (let i = 0; i < 4; i++) {
        const next = pickNextStageAct(bagState);
        expect(next, 'immediate repeat across bag boundary').not.toBe(prev);
        prev = next;
        seen.add(next);
      }
      expect(seen.size).toBe(4);
    }

    // Play each act perfectly both WITHOUT Fever/combo and WITH Fever=10, combo=25
    const playAct = (
      act: 'sing' | 'guitar' | 'dance_a' | 'dance_b',
      charId: 'hanna' | 'wai',
      feverAndCombo: boolean,
      tapRest = false,
    ) => {
      const s = createGameState(4, charId, 1280);
      s.phase = 'playing';
      if (feverAndCombo) {
        s.feverTimer = 10;
        s.comboCount = 25;
      }
      s.queue = [makeGuest(10, 2, 'crimson')];
      s.queue[0].hearts = 2.0;
      const t0 = s.tables[0];
      t0.state = 'waiting_food';
      t0.group = makeGuest(11, 2, t0.color);
      t0.hearts = 4.6;
      s.stageOffer = { id: 1000, act, timeLeft: 10, duration: 10 };
      expect(startStagePerformance(s)).toBe(true);

      // Advance past count_in
      for (let i = 0; i < 20 && s.stagePerf?.phase === 'count_in'; i++) {
        updateStagePerformance(s, 0.05);
      }
      const p = s.stagePerf!;
      expect(p.phase).toBe('active');

      if (act === 'sing') {
        p.phaseElapsed = 0.5;
        stageInputDown(s);
        p.phaseElapsed = p.activeDuration * 0.80;
        stageInputUp(s);
      } else if (act === 'guitar') {
        for (const b of p.beats) {
          p.phaseElapsed = b.time;
          stageInputDown(s);
        }
        updateStagePerformance(s, p.activeDuration);
      } else if (act === 'dance_a') {
        for (let i = 0; i < p.targetTaps; i++) stageInputDown(s);
        updateStagePerformance(s, 0.4);
      } else {
        for (const b of p.beats) {
          p.phaseElapsed = p.echoDemoDuration + b.time;
          if (!b.isRest || tapRest) stageInputDown(s);
        }
        updateStagePerformance(s, p.activeDuration);
      }

      expect(s.stagePerf?.phase).toBe('resolve');
      const grade = s.stagePerf!.grade;
      const score = s.score;
      const qHearts = s.queue[0].hearts;
      const tHearts = t0.hearts;
      const echoErrors = s.stagePerf!.echoErrors;

      // Advance past resolve -> returns waitress to stageSpot.stand & emits stage_perf_end
      updateStagePerformance(s, RULES.stageResolveDuration + 0.1);
      expect(s.stagePerf).toBeNull();
      expect(s.waitress.x).toBe(s.layout.stageSpot.stand.x);
      expect(s.waitress.y).toBe(s.layout.stageSpot.stand.y);
      expect(s.events.some((e) => e.type === 'stage_perf_end')).toBe(true);
      return { grade, score, qHearts, tHearts, echoErrors };
    };

    for (const act of ['sing', 'guitar', 'dance_a', 'dance_b'] as const) {
      const hBase = playAct(act, 'hanna', false);
      const hFever = playAct(act, 'hanna', true);
      expect(hBase.grade).toBe('perfect');
      expect(hFever.grade).toBe('perfect');
      expect(hBase.score).toBe(RULES.stageScore.perfect);
      expect(hFever.score).toBe(RULES.stageScore.perfect);
      expect(hBase.qHearts).toBe(2.0 + RULES.stageHeartRestore.perfect);
      expect(hBase.tHearts).toBe(5);

      const wBase = playAct(act, 'wai', false);
      expect(wBase.score).toBe(Math.round(RULES.stageScore.perfect * CHARACTER_MAP.wai.stats.scoreMult));
    }

    const restFail = playAct('dance_b', 'hanna', false, true);
    expect(restFail.echoErrors).toBe(1);
    expect(restFail.grade).not.toBe('perfect');
  });

  it('keeps stageSpot clear of all tables across all levels/widths, provides 4 BGM tracks, SHIFT codes, and hands-full coaching', () => {
    const tracks = new Set<BgmTrackId>();
    for (const lv of LEVELS) {
      expect(lv.code).toMatch(/^SHIFT \d+$/);
      tracks.add(lv.bgmTrack);
      const activeSet = new Set(lv.activeTables);
      for (const width of [1152, 1280, 1560]) {
        const layout = computeVenueLayout(width, { top: 0, right: 0, bottom: 0, left: 0 }, Boolean(lv.boothTableId), lv.id);
        const st = layout.stageSpot;
        const dd = layout.dishDrop;
        expect(st.x, `L${lv.id} w=${width}`).toBeGreaterThanOrEqual(dd.x + dd.w + 12);
        expect(st.x + st.w, `L${lv.id} w=${width}`).toBeLessThanOrEqual(layout.floor.x + layout.floor.w);
        expect(st.y, `L${lv.id} w=${width}`).toBeGreaterThanOrEqual(layout.floor.y);
        for (const tbl of layout.tables.filter((t) => activeSet.has(t.id))) {
          const ox = Math.max(tbl.x - tbl.w / 2 - (st.x + st.w), st.x - (tbl.x + tbl.w / 2));
          const oy = Math.max(tbl.y - tbl.h / 2 - (st.y + st.h), st.y - (tbl.y + tbl.h / 2));
          expect(Math.max(ox, oy), `L${lv.id} w=${width} stageSpot too close to T${tbl.id}`).toBeGreaterThanOrEqual(16);
        }
        // Stage spot is never in layout.tables
        expect(layout.tables.every((t) => !(t.x === st.center.x && t.y === st.center.y))).toBe(true);
      }
    }
    expect(tracks.size).toBe(4);

    const tipState = createGameState(4, 'hanna', 1280);
    tipState.shiftMetrics.stageHandsFullMisses = 1;
    expect(buildContextualCoachingTip(tipState)).toMatch(/Clear both hands before stepping onto the live Stage/i);

    // Also verify updateStageOffer triggers cleanly inside Shift 4
    tipState.phase = 'playing';
    tipState.elapsed = tipState.level.duration * tipState.level.stageOfferWindows[0];
    tipState.timeLeft = tipState.level.duration - tipState.elapsed;
    updateStageOffer(tipState, 0.05);
    expect(tipState.stageOffer).not.toBeNull();
  });
});

describe('Build D — Cheki at the Table', () => {
  it('gates Cheki to Shift 4+, respects chekiEnabled kill switch, weights solo > pair > group, and stays mutually exclusive with Stage', () => {
    for (const lv of LEVELS) {
      if (lv.id <= 3) {
        expect(lv.chekiOffersMax, `L${lv.id} must have 0 Cheki offers`).toBe(0);
      } else {
        expect(lv.chekiOffersMax, `L${lv.id} cap`).toBeGreaterThan(0);
        expect(lv.chekiSoloChance).toBeGreaterThan(lv.chekiPairChance);
        expect(lv.chekiPairChance).toBeGreaterThan(lv.chekiGroupChance);
        expect(lv.chekiGroupChance).toBeGreaterThan(0);
      }
    }

    const s1 = runPolicyShift({ levelId: 1, charId: 'hanna', seed: 5101, policy: 'hanna_route', forceCheki: true });
    const s3 = runPolicyShift({ levelId: 3, charId: 'hanna', seed: 5103, policy: 'hanna_route', forceCheki: true });
    expect(s1.chekiOffersShown).toBe(0);
    expect(s3.chekiOffersShown).toBe(0);

    const s4Off = runPolicyShift({ levelId: 4, charId: 'hanna', seed: 5104, policy: 'hanna_route', chekiEnabled: false, forceCheki: true });
    expect(s4Off.chekiOffersShown).toBe(0);
    expect(s4Off.chekiCompleted).toBe(0);

    const s4On = runPolicyShift({ levelId: 4, charId: 'hanna', seed: 5104, policy: 'hanna_route', chekiEnabled: true, forceCheki: true });
    expect(s4On.chekiOffersShown).toBe(1);
    expect(s4On.chekiCompleted).toBe(1);

    // Mutual exclusion with active Stage offer and active Stage performance
    const excl = createGameState(4, 'hanna', 1280, { top: 0, right: 0, bottom: 0, left: 0 }, false, 'accent', true, true, true);
    excl.phase = 'playing';
    const t0 = excl.tables[0];
    t0.state = 'eating';
    t0.group = makeGuest(1, 1, t0.color);
    excl.stageOffer = { id: 1, act: 'sing', timeLeft: 10, duration: 10 };
    expect(rollChekiOffer(excl, t0)).toBe(false);
    excl.stageOffer = null;
    excl.stagePerf = {
      id: 1,
      act: 'sing',
      phase: 'active',
      phaseElapsed: 0,
      countInDuration: 0.6,
      activeDuration: 3.6,
      resolveDuration: 0.8,
      lastCountNum: 0,
      isHolding: false,
      holdStartTime: null,
      holdEndTime: null,
      holdSweetStart: 0.7,
      holdSweetEnd: 0.9,
      beats: [],
      taps: 0,
      targetTaps: 0,
      echoDemoDuration: 0,
      echoPlayedMask: [],
      echoHits: 0,
      echoErrors: 0,
      visualPulse: 0,
      poseStep: 0,
      feedbackText: '',
      feedbackTimer: 0,
      accuracy: 0,
      grade: null,
      pointsAwarded: 0,
      heartsRestored: 0,
    };
    expect(rollChekiOffer(excl, t0)).toBe(false);
    excl.stagePerf = null;
    expect(rollChekiOffer(excl, t0)).toBe(true);
    expect(t0.state).toBe('ready_cheki');
    // While Cheki offer is active, Stage offer must not spawn
    excl.elapsed = excl.level.duration * excl.level.stageOfferWindows[0];
    excl.timeLeft = excl.level.duration - excl.elapsed;
    updateStageOffer(excl, 0.05);
    expect(excl.stageOffer).toBeNull();
  });

  it('tracks continuous hold with zero walk-time focus, drift/release resets, wobble cooldown, and Tap-to-Steady mode', () => {
    const state = createGameState(4, 'hanna', 1280, { top: 0, right: 0, bottom: 0, left: 0 }, false, 'accent', true, true, true);
    state.phase = 'playing';
    const tbl = state.tables[0];
    tbl.state = 'ready_cheki';
    tbl.group = makeGuest(2, 2, tbl.color);
    tbl.chekiOfferDuration = RULES.chekiOfferDuration;
    tbl.chekiOfferTimer = RULES.chekiOfferDuration;
    state.waitress.x = tbl.x + 260;
    state.waitress.y = tbl.y + 80;

    // Continuous hold begins while walking -> zero focus accrued until arrival
    expect(handleTableTap(state, tbl)).toBe(true);
    state.chekiHoldTableId = tbl.id;
    updateSimulation(state, 0.25);
    expect(state.waitress.cheki).toBeNull();
    expect(tbl.chekiFocus).toBe(0);

    // Arrive at stand point -> pose begins, focus still 0
    state.waitress.x = state.waitress.currentAction!.x;
    state.waitress.y = state.waitress.currentAction!.y;
    updateSimulation(state, 0.05);
    expect(state.waitress.cheki?.tableId).toBe(tbl.id);
    expect(state.waitress.cheki?.holding).toBe(true);

    // Build partial focus, then drift -> resets focus & triggers wobble cooldown
    updateSimulation(state, 0.45);
    expect(state.waitress.cheki!.focusProgress).toBeGreaterThan(0.4);
    resetChekiFocus(state, 'drift');
    expect(state.waitress.cheki!.focusProgress).toBe(0);
    expect(tbl.chekiFocus).toBe(0);
    expect(state.shiftMetrics.chekiDriftResets).toBe(1);
    expect(state.waitress.cheki!.wobbleTimer).toBeCloseTo(RULES.chekiWobbleCooldown, 2);

    // During wobble cooldown, focus stays 0
    updateSimulation(state, 0.1);
    expect(state.waitress.cheki!.focusProgress).toBe(0);

    // Early release resets focus without canceling offer or bill
    tbl.billAmount = 240;
    resetChekiFocus(state, 'release');
    expect(state.waitress.cheki!.holding).toBe(false);
    expect(state.waitress.cheki!.focusProgress).toBe(0);
    expect(tbl.state).toBe('ready_cheki');
    expect(tbl.billAmount).toBe(240);

    // Resume holding -> completes after wobble cooldown + RULES.chekiHoldDuration in real frames
    state.chekiHoldTableId = tbl.id;
    const steps = Math.ceil((RULES.chekiWobbleCooldown + RULES.chekiHoldDuration + 0.2) / 0.05);
    for (let i = 0; i < steps && tbl.state === 'ready_cheki'; i++) {
      updateSimulation(state, 0.05);
    }
    expect(tbl.state).toBe('ready_check');
    expect(state.shiftMetrics.chekiCompleted).toBe(1);

    // Tap-to-Steady auto-steadies on arrival without chekiHoldTableId
    const tapState = createGameState(4, 'iris', 1280, { top: 0, right: 0, bottom: 0, left: 0 }, false, 'accent', true, true, true, true);
    tapState.phase = 'playing';
    const tTap = tapState.tables[0];
    tTap.state = 'ready_cheki';
    tTap.group = makeGuest(3, 1, tTap.color);
    tTap.chekiOfferTimer = RULES.chekiOfferDuration;
    expect(beginChekiPose(tapState, tTap)).toBe(true);
    expect(tapState.waitress.cheki?.holding).toBe(true);
    updateSimulation(tapState, RULES.chekiHoldDuration + 0.1);
    expect(tTap.state).toBe('ready_check');
    expect(tapState.shiftMetrics.chekiCompleted).toBe(1);
  });

  it('keeps the restaurant running during Cheki while pausing only the posing table, and preserves a full 2-item tray', () => {
    const state = createGameState(4, 'hanna', 1280);
    state.phase = 'playing';
    const poseTbl = state.tables[0];
    const otherTbl = state.tables[1];
    poseTbl.state = 'ready_cheki';
    poseTbl.group = makeGuest(10, 2, poseTbl.color);
    poseTbl.hearts = 3.2;
    poseTbl.chekiOfferTimer = 11.0;

    otherTbl.state = 'ready_order';
    otherTbl.group = makeGuest(11, 2, otherTbl.color);
    otherTbl.hearts = 4.0;

    state.cookingOrders = [{ id: 50, itemId: 'omurice', tableId: otherTbl.id, isReorder: false, cookTimer: 4.0, cookDuration: 4.0 }];
    state.waitress.hands = [
      { kind: 'food', itemId: 'omurice', tableId: otherTbl.id },
      { kind: 'dirty', itemId: 'dirty', tableId: poseTbl.id },
    ];

    state.chekiHoldTableId = poseTbl.id;
    expect(beginChekiPose(state, poseTbl)).toBe(true);
    updateSimulation(state, 0.5);

    expect(poseTbl.hearts).toBe(3.2);
    expect(poseTbl.chekiOfferTimer).toBe(11.0);
    expect(otherTbl.hearts).toBeLessThan(4.0);
    expect(state.cookingOrders[0].cookTimer).toBeLessThan(4.0);

    // Finish snap -> full 2-item tray preserved intact!
    updateSimulation(state, 0.5);
    expect(poseTbl.state).toBe('ready_check');
    expect(state.waitress.hands).toHaveLength(2);
    expect(state.waitress.hands[0]).toMatchObject({ kind: 'food', itemId: 'omurice' });
    expect(state.waitress.hands[1]).toMatchObject({ kind: 'dirty', itemId: 'dirty' });
  });

  it('preserves bill/tip/colorMatched, awards flat unmultiplied score (Wai scoreMult), expires cleanly, handles walkout/closing, and snapshots party sizes 1..6', () => {
    const runSnap = (charId: 'hanna' | 'wai', feverAndCombo: boolean, size: number) => {
      const s = createGameState(8, charId, 1280);
      s.phase = 'playing';
      if (feverAndCombo) {
        s.feverTimer = 10;
        s.comboCount = 20;
      }
      const tbl = s.tables.find((t) => t.seats >= size)!;
      const members = Array.from({ length: size }, (_, i) => createGuestMember('casual', i, size));
      const g = { ...makeGuest(20 + size, size, tbl.color), members };
      tbl.state = 'ready_cheki';
      tbl.group = g;
      tbl.hearts = 3.0;
      tbl.billAmount = 320;
      tbl.flairTipMult = 1.45;
      tbl.colorMatched = true;
      tbl.chekiOfferTimer = RULES.chekiOfferDuration;
      s.chekiHoldTableId = tbl.id;
      expect(beginChekiPose(s, tbl)).toBe(true);
      updateSimulation(s, RULES.chekiHoldDuration + 0.1);

      expect(tbl.state).toBe('ready_check');
      expect(tbl.billAmount).toBe(320);
      expect(tbl.flairTipMult).toBe(1.45);
      expect(tbl.colorMatched).toBe(true);
      expect(tbl.hearts).toBeCloseTo(4.0, 2);
      expect(s.cookingOrders).toHaveLength(0);
      expect(s.flyingTickets).toHaveLength(0);
      expect(s.chekiPrints).toHaveLength(1);
      expect(s.chekiPrints[0].charId).toBe(charId);
      expect(s.chekiPrints[0].members).toHaveLength(size);
      expect(s.chekiPrints[0].members.map((m) => m.hairColor)).toEqual(g.members.map((m) => m.hairColor));
      return s.score;
    };

    expect(runSnap('hanna', false, 1)).toBe(RULES.score.cheki);
    expect(runSnap('hanna', true, 2)).toBe(RULES.score.cheki);
    expect(runSnap('hanna', false, 4)).toBe(RULES.score.cheki);
    expect(runSnap('hanna', false, 6)).toBe(RULES.score.cheki);
    expect(runSnap('wai', false, 1)).toBe(Math.round(RULES.score.cheki * CHARACTER_MAP.wai.stats.scoreMult));

    // Zero-penalty offer expiration transitions politely to ready_check
    const exp = createGameState(4, 'hanna', 1280);
    exp.phase = 'playing';
    const te = exp.tables[0];
    te.state = 'ready_cheki';
    te.group = makeGuest(30, 1, te.color);
    te.hearts = 3.5;
    te.chekiOfferTimer = 0.08;
    updateSimulation(exp, 0.15);
    expect(te.state).toBe('ready_check');
    expect(exp.walkouts).toBe(0);
    expect(exp.shiftMetrics.chekiOffersExpired).toBe(1);

    // Walkout en route clears action & closing end clears Cheki state/prints
    const wk = createGameState(4, 'hanna', 1280);
    wk.phase = 'playing';
    const tw = wk.tables[0];
    tw.state = 'ready_cheki';
    tw.group = makeGuest(31, 2, tw.color);
    tw.hearts = 0.01;
    tw.chekiOfferTimer = 10;
    wk.waitress.x = tw.x + 280;
    expect(handleTableTap(wk, tw)).toBe(true);
    updateSimulation(wk, 0.25);
    expect(tw.state).toBe('empty');
    expect(wk.waitress.currentAction).toBeNull();
    expect(wk.waitress.cheki).toBeNull();

    const cl = createGameState(4, 'hanna', 1280);
    cl.phase = 'closing';
    cl.closingLeft = 0.05;
    cl.chekiHoldTableId = cl.tables[0].id;
    cl.waitress.cheki = { tableId: cl.tables[0].id, holding: true, focusProgress: 0.4, wobbleTimer: 0, snapTimer: 0, animElapsed: 0.2 };
    cl.chekiPrints.push({
      id: 99,
      tableId: 1,
      charId: 'hanna',
      guestType: 'regular',
      members: makeGuest(32, 1, 'crimson').members,
      tableColor: 'crimson',
      isVip: false,
      size: 1,
      startX: 400,
      startY: 300,
      life: 2,
      maxLife: 3.6,
      tiltRad: 0.08,
    });
    updateSimulation(cl, 0.1);
    expect(cl.phase).toBe('ended');
    expect(cl.waitress.cheki).toBeNull();
    expect(cl.chekiHoldTableId).toBeNull();
    expect(cl.chekiPrints).toHaveLength(0);
  });

  it('registers additive 3x1 Cheki sprite sheets and tray-free fallbacks for all 3 staff characters', () => {
    for (const id of ['hanna', 'iris', 'wai'] as const) {
      const entry = ATLAS_MANIFEST.characters[id];
      const chekiSheet = entry.additiveSheets?.find((s) => s.id === 'cheki');
      expect(chekiSheet, `${id} cheki sheet`).toBeDefined();
      expect(chekiSheet!.image).toBe(`assets/atlas/${id}_cheki.webp`);
      expect(chekiSheet!.imagePng).toBe(`assets/atlas/${id}_cheki.png`);
      expect(chekiSheet!.cols).toBe(3);
      expect(chekiSheet!.cell).toEqual({ w: 208, h: 240, footX: 104, footY: 236 });
      expect(chekiSheet!.anims.cheki_anticipate).toEqual([0]);
      expect(chekiSheet!.anims.cheki_pose).toEqual([1]);
      expect(chekiSheet!.anims.cheki_snap).toEqual([2]);
      expect(entry.fallbackAnims?.cheki_anticipate).toBe('idle_front');
      expect(entry.fallbackAnims?.cheki_pose).toBe('cheer');
      expect(entry.fallbackAnims?.cheki_snap).toBe('cheer');
    }
  });

  it('reduces table cleaning time by 2s for 1-2 guests and 1s for 3+ guests on dirty tables and table spills', () => {
    const measureDirtyProgress = (partySize: number) => {
      const s = createGameState(4, 'iris', 1280);
      s.phase = 'playing';
      const tbl = s.tables.find((t) => t.seats >= 4)!;
      tbl.state = 'dirty';
      tbl.dirtyGuestCount = partySize;
      handleTableTap(s, tbl);
      s.waitress.x = s.waitress.currentAction!.x;
      s.waitress.y = s.waitress.currentAction!.y;
      setActiveHoldTarget(s, { kind: 'table_dirty', targetId: tbl.id });
      updateSimulation(s, 0.05); // enter cleaning state
      tbl.cleanProgress = 0;
      updateSimulation(s, 0.2);
      return tbl.cleanProgress;
    };

    const pSmall = measureDirtyProgress(2); // base 0.5s * 0.95 = 0.475s -> 0.2/0.475 ≈ 0.421
    const pLarge = measureDirtyProgress(3); // base 1.5s * 0.95 = 1.425s -> 0.2/1.425 ≈ 0.140
    expect(pSmall / pLarge).toBeCloseTo(3.0, 2);

    const measureSpillProgress = (partySize: number) => {
      const s = createGameState(4, 'iris', 1280);
      s.phase = 'playing';
      const tbl = s.tables.find((t) => t.seats >= 4)!;
      tbl.state = 'eating';
      tbl.eatDuration = 10;
      tbl.eatTimer = 8;
      tbl.group = makeGuest(40 + partySize, partySize, tbl.color);
      tbl.spill = { progress: 0, timer: 8, maxTimer: 8, kind: 'coffee' };
      handleTableTap(s, tbl);
      s.waitress.x = s.waitress.currentAction!.x;
      s.waitress.y = s.waitress.currentAction!.y;
      setActiveHoldTarget(s, { kind: 'table_spill', targetId: tbl.id });
      updateSimulation(s, 0.05);
      tbl.spill.progress = 0;
      updateSimulation(s, 0.15);
      return tbl.spill.progress;
    };

    const spSmall = measureSpillProgress(2); // base max(0.35, -0.25) = 0.35s
    const spLarge = measureSpillProgress(4); // base 0.75s
    expect(spSmall).toBeGreaterThan(spLarge * 2.0);
  });
});

describe('Build E — Campaign Polish, Layout Swap & Global Leaderboard Bridge', () => {
  it('clears >= 3 stars across all 10 shifts and all 3 staff without optional bonuses (service_only)', () => {
    for (const lv of LEVELS) {
      for (const ch of ['hanna', 'iris', 'wai'] as const) {
        const res = runPolicyShift({
          levelId: lv.id,
          charId: ch,
          seed: 7000 + lv.id * 29 + ch.length,
          policy: 'service_only',
          playChefTouch: false,
          playStage: false,
          playCheki: false,
        });
        expect(res.phase).toBe('ended');
        expect(res.stageShowsCompleted).toBe(0);
        expect(res.chekiCompleted).toBe(0);
        expect(
          res.stars,
          `L${lv.id} ${ch} service-only below 3★ (${res.score} vs ${lv.stars[2]})`,
        ).toBeGreaterThanOrEqual(RULES.unlockMinStars);
      }
    }
  }, 15000);

  it('swaps venue layouts cleanly across widths and booth configurations while invalidating activePath', () => {
    const s = createGameState(4, 'hanna', 1152);
    s.waitress.activePath = [{ x: 400, y: 400 }];
    s.waitress.activePathKey = 'old-key';
    for (const [levelId, width, hasBooth] of [
      [4, 1152, false],
      [8, 1280, true],
      [10, 1560, true],
    ] as const) {
      const nextLayout = computeVenueLayout(width, { top: 0, right: 0, bottom: 0, left: 0 }, hasBooth, levelId);
      relayoutGameState(s, nextLayout);
      expect(s.waitress.activePath).toHaveLength(0);
      expect(s.waitress.activePathKey).toBe('');
      expect(nextLayout.stageSpot.x).toBeGreaterThanOrEqual(nextLayout.dishDrop.x + nextLayout.dishDrop.w + 12);
      expect(nextLayout.stageSpot.x + nextLayout.stageSpot.w).toBeLessThanOrEqual(nextLayout.floor.x + nextLayout.floor.w);
      expect(nextLayout.floorSpillAnchors.length).toBeGreaterThanOrEqual(4);
      for (const a of nextLayout.floorSpillAnchors) {
        expect(a.x).toBeGreaterThan(nextLayout.queueZone.x + nextLayout.queueZone.w + 20);
        expect(a.x).toBeLessThan(nextLayout.stageW - 120);
      }
    }
  });

  it('emits rate-limited urgent_table cue only when a table crosses below 1.5 hearts', () => {
    const s = createGameState(4, 'hanna', 1280);
    s.phase = 'playing';
    s.serviceElapsed = 12;
    const t0 = s.tables[0];
    const t1 = s.tables[1];
    t0.state = 'ready_order';
    t0.group = makeGuest(80, 1, t0.color);
    t0.hearts = 1.501;
    t1.state = 'ready_order';
    t1.group = makeGuest(81, 1, t1.color);
    t1.hearts = 1.501;
    updateSimulation(s, 0.25);
    const urgentEvents = s.events.filter((e) => e.type === 'urgent_table');
    expect(urgentEvents).toHaveLength(1);
    s.events = [];
    updateSimulation(s, 0.25);
    expect(s.events.filter((e) => e.type === 'urgent_table')).toHaveLength(0);
  });

  it('bridges global leaderboard fetch/submit over postMessage when embedded and keeps deterministic checksums', async () => {
    expect(sanitizeName('  <Alice>!!  ')).toBe('ALICE');
    expect(sanitizeName('')).toBe('GUEST');
    const c1 = computeChecksum({
      name: 'HANNA',
      levelId: 4,
      characterId: 'hanna',
      score: 12340,
      stars: 4,
      served: 18,
      maxCombo: 9,
    });
    const c2 = computeChecksum({
      name: 'HANNA',
      levelId: 4,
      characterId: 'hanna',
      score: 12340,
      stars: 4,
      served: 18,
      maxCombo: 9,
    });
    expect(c1).toBe(c2);
    expect(c1).toMatch(/^[0-9a-f]{8}$/);

    // Standalone Node environment falls back to local mode
    expect(isParentBridgeEnabled()).toBe(false);
    expect(getLeaderboardMode()).toBe('local');

    const prevWindow = (globalThis as { window?: unknown }).window;
    const listeners: Array<(ev: { source: unknown; data: unknown }) => void> = [];
    const fakeParent = {
      postMessage(msg: { type: string; requestId: string; payload: Record<string, unknown> }) {
        queueMicrotask(() => {
          const response =
            msg.type === LB_MESSAGE_TYPES.GET
              ? {
                  entries: [
                    {
                      id: 'g1',
                      name: 'GLOBAL1',
                      level_id: 4,
                      character_id: 'iris',
                      score: 21000,
                      stars: 5,
                      served: 22,
                      max_combo: 15,
                      submitted_at: '2026-12-28T10:00:00Z',
                    },
                  ],
                }
              : {
                  entry: {
                    id: 'g2',
                    name: msg.payload.name,
                    level_id: msg.payload.levelId,
                    character_id: msg.payload.characterId,
                    score: msg.payload.score,
                    stars: msg.payload.stars,
                    served: msg.payload.served,
                    max_combo: msg.payload.maxCombo,
                    submitted_at: '2026-12-28T10:05:00Z',
                  },
                  rank: 2,
                  entries: [],
                };
          for (const fn of listeners) {
            fn({
              source: fakeParent,
              data: { type: LB_MESSAGE_TYPES.RESULT, requestId: msg.requestId, ok: true, data: response },
            });
          }
        });
      },
    };
    const fakeWindow = {
      location: { search: '?embed=1' },
      parent: fakeParent,
      addEventListener(name: string, fn: (ev: { source: unknown; data: unknown }) => void) {
        if (name === 'message') listeners.push(fn);
      },
    };
    (globalThis as { window?: unknown }).window = fakeWindow;

    try {
      expect(isParentBridgeEnabled()).toBe(true);
      expect(getLeaderboardMode()).toBe('global');

      const top = await fetchTop10('4');
      expect(top).toHaveLength(1);
      expect(top[0].name).toBe('GLOBAL1');
      expect(top[0].levelId).toBe(4);
      expect(top[0].maxCombo).toBe(15);

      const submitted = await submitScore({
        name: 'marco',
        levelId: 4,
        characterId: 'hanna',
        score: 18500,
        stars: 4,
        served: 20,
        maxCombo: 11,
      });
      expect(submitted.entry.id).toBe('g2');
      expect(submitted.entry.name).toBe('MARCO');
      expect(submitted.rank).toBe(2);
    } finally {
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});





