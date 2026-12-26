/**
 * Western Bistro Signature Mechanic: Tableside Finishing ("CHEF'S TOUCH")
 *
 * When serving a Signature ★ dish (e.g., Demi-Glace Omurice, Bistro Napolitan,
 * Sizzling Hamburg, Ribeye Steak Frites, Berry House Parfait, Artisan Café Latte),
 * a crisp 2.4s 6-tap flourish opens over the table while the shift slows to 0.25x:
 *   - 6 taps: PERFECT ("BON APPÉTIT!") -> 1.6x tip, full hearts, +25% Fever, +120 flat pts
 *   - 3-5 taps: GREAT -> 1.3x tip, +2 hearts, +65 flat pts
 *   - 1-2 taps: GOOD -> 1.1x tip, +1 heart, +25 flat pts
 *   - 0 taps: clean close with 1.0x (never punishes players who ignore it)
 */

import { RULES } from '../core/config.ts';
import type { DishId, GameState, SignatureFlair, TableState } from '../core/types.ts';
import { awardScore } from './actions.ts';
import { addFeverCharge } from './combo.ts';
import { cosmeticRange } from './rng.ts';

export function openTablesidePrompt(
  state: GameState,
  tbl: TableState,
  dishId: DishId,
  flairType: SignatureFlair,
): void {
  if (state.tablesidePrompt) return;
  state.tablesidePrompt = {
    tableId: tbl.id,
    dishId,
    flairType,
    taps: 0,
    targetTaps: RULES.tablesideTargetTaps,
    timeLeft: RULES.tablesideDuration,
    duration: RULES.tablesideDuration,
    x: tbl.x,
    y: tbl.y,
    tapFlash: 0,
  };
  state.events.push({ type: 'tableside_open', text: flairType, x: tbl.x, y: tbl.y });
}

export function tapTablesidePrompt(state: GameState): boolean {
  const prompt = state.tablesidePrompt;
  if (!prompt || state.phase === 'paused' || state.phase === 'ended') return false;

  prompt.taps += 1;
  prompt.tapFlash = 1.0;
  state.events.push({ type: 'tableside_tap', value: prompt.taps, x: prompt.x, y: prompt.y });

  const colorMap: Record<SignatureFlair, string> = {
    pepper: '#3A2E28',
    glaze: '#8E1B22',
    garnish: '#E3B04B',
  };
  const kind = prompt.flairType === 'pepper' ? 'pepper' : prompt.flairType === 'glaze' ? 'glaze' : 'star';
  for (let i = 0; i < 6; i++) {
    state.particles.push({
      x: prompt.x + cosmeticRange(-26, 26),
      y: prompt.y - 36 + cosmeticRange(-14, 10),
      vx: cosmeticRange(-68, 68),
      vy: cosmeticRange(-115, -45),
      size: prompt.flairType === 'pepper' ? cosmeticRange(3.2, 5.2) : cosmeticRange(5, 8.5),
      color: i % 2 === 0 ? colorMap[prompt.flairType] : '#E3B04B',
      kind,
      life: 0.6,
      maxLife: 0.6,
    });
  }

  if (prompt.taps >= prompt.targetTaps) {
    resolveTablesidePrompt(state);
  }
  return true;
}

export function resolveTablesidePrompt(state: GameState): void {
  const prompt = state.tablesidePrompt;
  if (!prompt) return;
  const taps = prompt.taps;
  const tbl = state.tables.find((t) => t.id === prompt.tableId);
  state.tablesidePrompt = null;

  if (!tbl) return;
  if (taps === 0) {
    state.shiftMetrics.missedTablesidePrompts += 1;
    return;
  }

  state.tablesideCount += 1;
  if (taps >= prompt.targetTaps) {
    tbl.flairTipMult = Math.max(tbl.flairTipMult, 1.6);
    tbl.flairQuality = 'perfect';
    if (tbl.group) tbl.hearts = tbl.maxHearts;
    state.tablesidePerfects += 1;
    awardScore(state, {
      base: RULES.score.tablesidePerfect,
      x: tbl.x,
      y: tbl.y - 84,
      multMode: 'flat',
      customLabel: `BON APPÉTIT! +${RULES.score.tablesidePerfect}`,
      color: '#C41E2A',
      size: 24,
      isStamp: true,
      life: 1.35,
      vy: -36,
    });
    state.specialCharge = Math.min(100, state.specialCharge + RULES.specialCharge.tableside);
    addFeverCharge(state, 14);
    state.hitStopTimer = Math.max(state.hitStopTimer, 0.04);
    state.shakeTimer = Math.max(state.shakeTimer, 0.16);
    state.shakeMag = Math.max(state.shakeMag, 4.5);
    state.events.push({ type: 'tableside_done', value: 3, x: tbl.x, y: tbl.y });
    for (let i = 0; i < 14; i++) {
      const a = cosmeticRange(0, Math.PI * 2);
      state.particles.push({
        x: tbl.x,
        y: tbl.y - 24,
        vx: Math.cos(a) * cosmeticRange(60, 140),
        vy: Math.sin(a) * cosmeticRange(60, 140) - 24,
        size: cosmeticRange(6, 9.5),
        color: i % 2 === 0 ? '#E3B04B' : '#EA7484',
        kind: i % 3 === 0 ? 'heart' : 'star',
        life: 0.72,
        maxLife: 0.72,
      });
    }
  } else if (taps >= 3) {
    tbl.flairTipMult = Math.max(tbl.flairTipMult, 1.3);
    tbl.flairQuality = 'great';
    if (tbl.group) tbl.hearts = Math.min(tbl.maxHearts, tbl.hearts + 2.0);
    awardScore(state, {
      base: RULES.score.tablesideGreat,
      x: tbl.x,
      y: tbl.y - 80,
      multMode: 'flat',
      customLabel: `GREAT FINISH! +${RULES.score.tablesideGreat}`,
      color: '#7A1F4B',
      size: 20,
      isStamp: true,
      life: 1.15,
      vy: -38,
    });
    addFeverCharge(state, 12);
    state.events.push({ type: 'tableside_done', value: 2, x: tbl.x, y: tbl.y });
  } else {
    tbl.flairTipMult = Math.max(tbl.flairTipMult, 1.1);
    tbl.flairQuality = 'good';
    if (tbl.group) tbl.hearts = Math.min(tbl.maxHearts, tbl.hearts + 1.0);
    awardScore(state, {
      base: RULES.score.tablesideGood,
      x: tbl.x,
      y: tbl.y - 76,
      multMode: 'flat',
      customLabel: `LOVELY TOUCH +${RULES.score.tablesideGood}`,
      color: '#4F8A6E',
      size: 18,
      life: 1.0,
      vy: -40,
    });
    state.events.push({ type: 'tableside_done', value: 1, x: tbl.x, y: tbl.y });
  }
}

export function updateTablesidePrompt(state: GameState, rawDt: number): void {
  const prompt = state.tablesidePrompt;
  if (!prompt) return;
  if (prompt.tapFlash > 0) {
    prompt.tapFlash = Math.max(0, prompt.tapFlash - rawDt * 6);
  }
  prompt.timeLeft -= rawDt;
  if (prompt.timeLeft <= 0) {
    resolveTablesidePrompt(state);
  }
}
