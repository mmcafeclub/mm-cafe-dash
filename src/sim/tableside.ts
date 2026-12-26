/**
 * Western Bistro Signature Mechanic: Tableside Finishing ("CHEF'S TOUCH")
 *
 * Supports two modes (switchable for A/B comparison & player preference):
 *   - 'accent' (default): Automatic on-table garnish flourish + ONE optional
 *     non-blocking timing tap ring right on the table. Rapid double signature
 *     serves collapse to ONE paired ring for both tables. Zero global slowdown,
 *     zero full-screen takeover, and zero punishment for ignoring it.
 *   - 'classic': Legacy 2.4s 6-tap modal prompt with 0.25x bullet-time.
 */

import { MENU, RULES } from '../core/config.ts';
import type { DishId, GameState, SignatureFlair, TableState } from '../core/types.ts';
import { awardScore } from './actions.ts';
import { addFeverCharge } from './combo.ts';
import { cosmeticRand, cosmeticRange } from './rng.ts';
import { nextUid } from './state.ts';

const FLAIR_COLOR_MAP: Record<SignatureFlair, string> = {
  pepper: '#3A2E28',
  glaze: '#8E1B22',
  garnish: '#E3B04B',
};

function spawnFlairParticles(
  state: GameState,
  x: number,
  y: number,
  flairType: SignatureFlair,
  count: number,
  burst = false,
): void {
  const kind = flairType === 'pepper' ? 'pepper' : flairType === 'glaze' ? 'glaze' : 'star';
  for (let i = 0; i < count; i++) {
    const a = cosmeticRange(0, Math.PI * 2);
    state.particles.push({
      x: x + cosmeticRange(burst ? -8 : -22, burst ? 8 : 22),
      y: y - (burst ? 20 : 12) + cosmeticRange(-10, 8),
      vx: burst ? Math.cos(a) * cosmeticRange(55, 130) : cosmeticRange(-52, 52),
      vy: burst ? Math.sin(a) * cosmeticRange(55, 130) - 24 : cosmeticRange(-95, -35),
      size: flairType === 'pepper' ? cosmeticRange(3.2, 5.2) : cosmeticRange(5, 8.5),
      color: i % 2 === 0 ? FLAIR_COLOR_MAP[flairType] : '#E3B04B',
      kind,
      life: burst ? 0.68 : 0.52,
      maxLife: burst ? 0.68 : 0.52,
    });
  }
}

function hasOtherSignatureDeliveryPending(state: GameState, excludeTableId: number): boolean {
  const hasSecondSigInHand = state.waitress.hands.some(
    (h) =>
      h.kind === 'food' &&
      !h.orphaned &&
      Boolean(MENU[h.itemId as DishId]?.signature) &&
      state.tables.some((t) => t.id !== excludeTableId && t.state === 'waiting_food' && t.orderItemId === h.itemId),
  );
  if (hasSecondSigInHand) return true;
  return state.waitress.actionQueue.some((a) => {
    if (a.type !== 'serve_food' || typeof a.targetId !== 'number' || a.targetId === excludeTableId) {
      return false;
    }
    const targetTbl = state.tables.find((t) => t.id === a.targetId);
    return Boolean(targetTbl?.orderItemId && MENU[targetTbl.orderItemId]?.signature);
  });
}

function createTableAccent(
  state: GameState,
  tbl: TableState,
  dishId: DishId,
  flairType: SignatureFlair,
  linkedTableIds: number[],
): void {
  state.tableAccent = {
    id: nextUid(),
    tableId: tbl.id,
    linkedTableIds,
    dishId,
    flairType,
    x: tbl.x,
    y: tbl.y - 6,
    elapsed: 0,
    duration: RULES.accentDuration,
    sweetStart: RULES.accentSweetStart,
    sweetEnd: RULES.accentSweetEnd,
  };
  state.shiftMetrics.accentPromptsOffered += 1;
  if (linkedTableIds.length > 0) {
    state.shiftMetrics.pairAccentsOffered += 1;
  }
  state.events.push({ type: 'accent_open', text: flairType, x: tbl.x, y: tbl.y });
}

export function triggerSignatureFinish(
  state: GameState,
  tbl: TableState,
  dishId: DishId,
  flairType: SignatureFlair,
): void {
  state.shiftMetrics.signatureServesTotal += 1;
  if (state.chefsTouchMode === 'classic') {
    openTablesidePrompt(state, tbl, dishId, flairType);
    return;
  }

  // Always show the automatic finishing motion visually on the table.
  state.tableFlourishes.push({
    id: nextUid(),
    tableId: tbl.id,
    dishId,
    flairType,
    x: tbl.x,
    y: tbl.y - 3,
    elapsed: 0,
    duration: 1.25,
    accented: false,
  });
  spawnFlairParticles(state, tbl.x, tbl.y, flairType, 5, false);

  // If a second signature dish is already in hand or queued, let Serve #1 resolve visually
  // and save the single playable accent ring for Serve #2 (paired bonus!).
  if (hasOtherSignatureDeliveryPending(state, tbl.id) && state.pendingPairAccentTableIds.length === 0) {
    state.pendingPairAccentTableIds.push(tbl.id);
    state.pendingPairAccentAt = state.serviceElapsed;
    return;
  }

  const linkedSet = new Set<number>();
  if (state.pendingPairAccentTableIds.length > 0) {
    if (state.serviceElapsed - state.pendingPairAccentAt <= RULES.doubleServeWindow) {
      for (const id of state.pendingPairAccentTableIds) {
        if (id === tbl.id) continue;
        const t = state.tables.find((x) => x.id === id);
        if (t && t.state === 'eating') linkedSet.add(id);
      }
    }
    state.pendingPairAccentTableIds = [];
  }

  // Never open two accent rings simultaneously: fold any active accent into this one.
  if (state.tableAccent) {
    const prev = state.tableAccent;
    for (const id of [prev.tableId, ...prev.linkedTableIds]) {
      if (id === tbl.id) continue;
      const t = state.tables.find((x) => x.id === id);
      if (t && t.state === 'eating') linkedSet.add(id);
    }
  }

  const linkedTableIds = Array.from(linkedSet);
  // If player just tapped an accent on Serve #1 of a rapid pair, let Serve #2 stay visual-only.
  if (
    linkedTableIds.length === 0 &&
    state.serveStreak >= 2 &&
    state.serviceElapsed - state.lastAccentPlayedAt <= RULES.accentPairCooldown
  ) {
    return;
  }

  createTableAccent(state, tbl, dishId, flairType, linkedTableIds);
}

export function tapTableAccent(state: GameState): boolean {
  const accent = state.tableAccent;
  if (!accent || state.phase === 'paused' || state.phase === 'ended') return false;
  if (accent.elapsed < RULES.accentGraceIn) return false;

  const u = accent.elapsed / Math.max(0.01, accent.duration);
  const isPerfect = u >= accent.sweetStart && u <= accent.sweetEnd;

  const primaryTbl = state.tables.find((t) => t.id === accent.tableId);
  const affectedTables: TableState[] = [];
  if (primaryTbl && primaryTbl.state === 'eating') affectedTables.push(primaryTbl);
  for (const id of accent.linkedTableIds) {
    const t = state.tables.find((x) => x.id === id);
    if (t && t.state === 'eating' && t.id !== accent.tableId) affectedTables.push(t);
  }

  const flairType = accent.flairType;
  const fallbackX = accent.x;
  const fallbackY = accent.y;
  state.tableAccent = null;
  state.lastAccentPlayedAt = state.serviceElapsed;

  if (!affectedTables.length) return false;

  const affectedIds = new Set(affectedTables.map((t) => t.id));
  for (const fl of state.tableFlourishes) {
    if (affectedIds.has(fl.tableId)) fl.accented = true;
  }

  const anchor = affectedTables[0];
  const isPair = affectedTables.length >= 2;
  state.tablesideCount += 1;
  state.shiftMetrics.accentHits += 1;

  if (isPerfect) {
    state.tablesidePerfects += 1;
    state.shiftMetrics.accentPerfects += 1;
    for (const tbl of affectedTables) {
      tbl.flairTipMult = Math.max(tbl.flairTipMult, 1.55);
      tbl.flairQuality = 'perfect';
      if (tbl.group) tbl.hearts = Math.min(tbl.maxHearts, tbl.hearts + (isPair ? 2.0 : 2.5));
      tbl.reactionTimer = 0.6;
    }
    const pts = isPair ? RULES.score.accentPairPerfect : RULES.score.accentPerfect;
    awardScore(state, {
      base: pts,
      x: anchor.x ?? fallbackX,
      y: (anchor.y ?? fallbackY) - 82,
      multMode: 'flat',
      customLabel: isPair ? `PAIR BON APPÉTIT! +${pts}` : `BON APPÉTIT! +${pts}`,
      color: '#C41E2A',
      size: isPair ? 23 : 21,
      isStamp: true,
      life: 1.25,
      vy: -36,
    });
    state.specialCharge = Math.min(100, state.specialCharge + 10);
    addFeverCharge(state, 12);
    spawnFlairParticles(state, anchor.x, anchor.y, flairType, 12, true);
    state.events.push({ type: 'accent_hit', value: 3, x: anchor.x, y: anchor.y });
  } else {
    for (const tbl of affectedTables) {
      tbl.flairTipMult = Math.max(tbl.flairTipMult, 1.3);
      tbl.flairQuality = tbl.flairQuality === 'perfect' ? 'perfect' : 'great';
      if (tbl.group) tbl.hearts = Math.min(tbl.maxHearts, tbl.hearts + (isPair ? 1.2 : 1.5));
      tbl.reactionTimer = 0.45;
    }
    const pts = isPair ? RULES.score.accentPairGreat : RULES.score.accentGreat;
    awardScore(state, {
      base: pts,
      x: anchor.x ?? fallbackX,
      y: (anchor.y ?? fallbackY) - 78,
      multMode: 'flat',
      customLabel: isPair ? `PAIR FINISH! +${pts}` : `GREAT FINISH! +${pts}`,
      color: '#7A1F4B',
      size: 19,
      isStamp: true,
      life: 1.1,
      vy: -38,
    });
    state.specialCharge = Math.min(100, state.specialCharge + 6);
    addFeverCharge(state, 8);
    spawnFlairParticles(state, anchor.x, anchor.y, flairType, 7, true);
    state.events.push({ type: 'accent_hit', value: 2, x: anchor.x, y: anchor.y });
  }

  return true;
}

export function updateTableFlourishesAndAccent(state: GameState, dt: number): void {
  for (let i = state.tableFlourishes.length - 1; i >= 0; i--) {
    const fl = state.tableFlourishes[i];
    fl.elapsed += dt;
    if (fl.elapsed < 0.5 && cosmeticRand() < dt * 7) {
      spawnFlairParticles(state, fl.x, fl.y, fl.flairType, 1, false);
    }
    if (fl.elapsed >= fl.duration) {
      state.tableFlourishes.splice(i, 1);
    }
  }

  // Resolve deferred pair accent if the second signature serve gets cancelled or stalls.
  if (state.pendingPairAccentTableIds.length > 0) {
    const firstId = state.pendingPairAccentTableIds[0];
    const waited = state.serviceElapsed - state.pendingPairAccentAt;
    const stillPending = hasOtherSignatureDeliveryPending(state, firstId);
    if (waited > 2.4 || !stillPending) {
      const t = state.tables.find((x) => x.id === firstId);
      state.pendingPairAccentTableIds = [];
      if (t && t.state === 'eating' && t.orderItemId && waited < 1.1 && !state.tableAccent) {
        const sig = MENU[t.orderItemId].signature;
        if (sig) createTableAccent(state, t, t.orderItemId, sig, []);
      }
    }
  }

  if (state.tableAccent) {
    const accent = state.tableAccent;
    const tbl = state.tables.find((t) => t.id === accent.tableId);
    if (!tbl || tbl.state !== 'eating') {
      state.tableAccent = null;
      return;
    }
    accent.elapsed += dt;
    if (accent.elapsed >= accent.duration) {
      state.tableAccent = null;
      state.shiftMetrics.missedTablesidePrompts += 1;
    }
  }
}

/* ------------------------------------------------------------------------- */
/* Classic 6-Tap Overlay Mode (Preserved for A/B comparison & preference)    */
/* ------------------------------------------------------------------------- */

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
  state.shiftMetrics.controlInterruptions += 1;
  state.events.push({ type: 'tableside_open', text: flairType, x: tbl.x, y: tbl.y });
}

export function tapTablesidePrompt(state: GameState): boolean {
  const prompt = state.tablesidePrompt;
  if (!prompt || state.phase === 'paused' || state.phase === 'ended') return false;

  prompt.taps += 1;
  prompt.tapFlash = 1.0;
  state.events.push({ type: 'tableside_tap', value: prompt.taps, x: prompt.x, y: prompt.y });
  spawnFlairParticles(state, prompt.x, prompt.y - 24, prompt.flairType, 6, false);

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
