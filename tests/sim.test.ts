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
