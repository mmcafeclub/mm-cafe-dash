import { MENU, RULES, TABLE_COLOR_META } from '../core/config.ts';
import type {
  ActionItem,
  ActiveHoldTarget,
  CleanTargetKind,
  DishId,
  GameState,
  OrderDialogSeat,
  SeenTips,
  TableState,
} from '../core/types.ts';
import { addFeverCharge, getScoreMultiplier, registerComboAction } from './combo.ts';
import { beginChekiPose } from './cheki.ts';
import { fillPassWindows } from './kitchen.ts';
import { getFloorSpillStandCandidates, pickBestStandPoint } from './pathing.ts';
import { cosmeticChoice, cosmeticRange, randChoice, randRange } from './rng.ts';
import { computeCheckPayout, computeStars } from './scoring.ts';
import { nextUid } from './state.ts';
import { startStagePerformance } from './stage.ts';
import { triggerSignatureFinish } from './tableside.ts';

const CONFETTI_COLORS = ['#C41E2A', '#E3B04B', '#EA7484', '#4F8A6E', '#7A1F4B', '#FBF4EA'] as const;

export function sayLine(state: GameState, cat: keyof GameState['character']['lines'], duration = 1.3): void {
  const list = state.character.lines[cat];
  if (!list || !list.length) return;
  state.waitress.speech = { text: cosmeticChoice(list), timer: duration };
}

export function holdPose(state: GameState, animName: string, duration = 0.48): void {
  state.waitress.poseAnim = animName;
  state.waitress.poseTimer = duration;
}

export function addFloat(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color = '#1C1719',
  size = 18,
  isStamp = false,
): void {
  state.floatingTexts.push({ x, y, text, color, size, life: 1.05, maxLife: 1.05, vy: -42, isStamp });
}

export function addTapRipple(
  state: GameState,
  x: number,
  y: number,
  color = '#E3B04B',
  radius = 44,
): void {
  if (state.tapRipples.length > 24) state.tapRipples.shift();
  state.tapRipples.push({ x, y, color, life: 0.34, maxLife: 0.34, radius });
}

export function addSkippedMarker(state: GameState, x: number, y: number, label = 'SKIPPED'): void {
  if (state.skippedMarkers.length > 16) state.skippedMarkers.shift();
  state.skippedMarkers.push({ x, y: y - 10, label, life: 0.95, maxLife: 0.95 });
}

function softDeny(state: GameState, x: number, y: number, reason: string): void {
  state.events.push({ type: 'soft_deny', text: reason, x, y });
  addFloat(state, x, y, reason, '#7A6F68', 14);
}

export function spawnParticles(
  state: GameState,
  x: number,
  y: number,
  count: number,
  kind: GameState['particles'][number]['kind'] = 'sparkle',
  color = '#E3B04B',
): void {
  const cap = 300;
  for (let i = 0; i < count; i++) {
    if (state.particles.length >= cap) break;
    const a = cosmeticRange(0, Math.PI * 2);
    const spd =
      kind === 'dust' ? cosmeticRange(12, 30) : kind === 'steam' ? cosmeticRange(6, 16) : cosmeticRange(42, 125);
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: kind === 'steam' ? -cosmeticRange(24, 48) : Math.sin(a) * spd - (kind === 'heart' ? 32 : 14),
      size: kind === 'heart' ? cosmeticRange(6, 9) : kind === 'steam' ? cosmeticRange(5, 9) : cosmeticRange(4.5, 8),
      color,
      kind,
      life: cosmeticRange(0.42, 0.85),
      maxLife: 0.85,
    });
  }
}

export function spawnConfetti(state: GameState, cx: number, cy: number, count = 26): void {
  for (let i = 0; i < count; i++) {
    if (state.confetti.length >= 220) break;
    const a = cosmeticRange(-Math.PI * 0.92, -Math.PI * 0.08);
    const spd = cosmeticRange(120, 310);
    state.confetti.push({
      x: cx + cosmeticRange(-22, 22),
      y: cy,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      rot: cosmeticRange(0, Math.PI * 2),
      vrot: cosmeticRange(-9, 9),
      w: cosmeticRange(7, 12),
      h: cosmeticRange(4, 7),
      color: cosmeticChoice(CONFETTI_COLORS),
      life: cosmeticRange(0.9, 1.5),
    });
  }
}

export function launchFlyingCoins(state: GameState, x: number, y: number, count = 5): void {
  for (let i = 0; i < count; i++) {
    state.flyingCoins.push({
      sx: x + cosmeticRange(-18, 18),
      sy: y + cosmeticRange(-12, 12),
      tx: 162,
      ty: 34,
      t: -i * 0.055,
      dur: 0.5,
    });
  }
}

export function addSpecialCharge(_state: GameState, _kind: keyof typeof RULES.specialCharge): void {
  // Universal RUSH now recharges purely via time-based cooldown (RULES.rushCooldown) in simulation.ts.
}

/**
 * Keeps live star rating in sync with `state.score` and `computeStars`
 * (including deductions), while firing each star-pop fanfare at most once.
 */
export function syncLiveStars(state: GameState): void {
  const thresholds = state.level.stars;
  const liveStars = computeStars(state.score, state.level, state.reputation > 0);
  state.starsReached = liveStars;

  if (liveStars > state.highestStarPopped) {
    for (let s = state.highestStarPopped; s < liveStars; s++) {
      const pinX = 95 + (thresholds[s] / Math.max(1, thresholds[4])) * 230;
      spawnConfetti(state, pinX, 56, 20 + s * 4);
      state.events.push({ type: 'star_pop', level: s + 1 });
      if (s >= 2) {
        state.shakeTimer = Math.max(state.shakeTimer, 0.22);
        state.shakeMag = Math.max(state.shakeMag, 5);
      }
    }
    state.highestStarPopped = liveStars;
  }
}

export interface AwardScoreOptions {
  base: number;
  tip?: number;
  x: number;
  y: number;
  prefix?: string;
  multMode?: 'combo_and_fever' | 'flat';
  customLabel?: string;
  color?: string;
  size?: number;
  isStamp?: boolean;
  life?: number;
  vy?: number;
}

/**
 * Single authoritative score & live star-milestone path used by every reward
 * (service, bonuses, walkout deductions, and Chef's Touch).
 */
export function awardScore(state: GameState, opts: AwardScoreOptions): number {
  const tipRaw = opts.tip ?? 0;
  const multMode = opts.multMode ?? (opts.base > 0 ? 'combo_and_fever' : 'flat');
  const applyMult = multMode === 'combo_and_fever';
  const mult = applyMult && opts.base > 0 ? getScoreMultiplier(state) : 1.0;
  const charMult = opts.base > 0 ? state.character.stats.scoreMult : 1.0;
  const b = Math.round(opts.base * mult * charMult);
  const t = Math.round(tipRaw * (applyMult && state.feverTimer > 0 ? 1.5 : 1.0));
  state.tipScore += Math.max(0, t);
  state.score = Math.max(0, state.score + b + t);

  const total = b + t;
  const label =
    opts.customLabel ??
    (opts.prefix
      ? `${opts.prefix} ${total >= 0 ? '+' : ''}${total}`
      : `${total >= 0 ? '+' : ''}${total}`);
  const color = opts.color ?? (total < 0 ? '#C41E2A' : t > 25 ? '#B87A14' : '#3C7A5C');
  const size = opts.size ?? (total >= 140 ? 22 : 17);
  const life = opts.life ?? 1.05;
  state.floatingTexts.push({
    x: opts.x,
    y: opts.y,
    text: label,
    color,
    size,
    life,
    maxLife: life,
    vy: opts.vy ?? -42,
    isStamp: opts.isStamp,
  });

  syncLiveStars(state);
  return total;
}

export function grantPoints(
  state: GameState,
  base: number,
  tip: number,
  x: number,
  y: number,
  prefix = '',
  applyMult = true,
): void {
  awardScore(state, {
    base,
    tip,
    x,
    y,
    prefix,
    multMode: applyMult && base > 0 ? 'combo_and_fever' : 'flat',
  });
}

export function restoreHearts(tbl: TableState, amt: number): void {
  if (tbl.group) {
    tbl.hearts = Math.min(tbl.maxHearts, tbl.hearts + amt);
  }
}

export function shiftQueueTargets(state: GameState): void {
  state.queue.forEach((g, idx) => {
    const slot = state.layout.queueSlots[idx];
    if (slot) {
      g.targetX = slot.x;
      g.targetY = slot.y;
    }
  });
}

export function clearHandoff(state: GameState): void {
  state.waitress.handoffDishId = null;
  state.waitress.handoffHandIndex = -1;
}

function isActionValid(state: GameState, act: ActionItem): boolean {
  const w = state.waitress;
  if (act.type === 'take_order' && typeof act.targetId === 'number') {
    const tbl = state.tables.find((t) => t.id === act.targetId);
    return Boolean(tbl && (tbl.state === 'ready_order' || tbl.state === 'ready_reorder'));
  }
  if (act.type === 'pickup_food' && typeof act.targetId === 'number') {
    const win = state.passWindows[act.targetId];
    if (!win || win.state !== 'ready' || !win.dish) return false;
    if (act.dishTicketId !== undefined && win.dish.id !== act.dishTicketId) return false;
    return w.hands.length < RULES.handSlots;
  }
  if (act.type === 'serve_food' && typeof act.targetId === 'number') {
    const tbl = state.tables.find((t) => t.id === act.targetId);
    if (!tbl || tbl.state !== 'waiting_food' || !tbl.orderItemId) return false;
    return w.hands.some((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
  }
  if (act.type === 'collect_check' && typeof act.targetId === 'number') {
    const tbl = state.tables.find((t) => t.id === act.targetId);
    return Boolean(tbl && tbl.state === 'ready_check');
  }
  if (act.type === 'bus_table' && typeof act.targetId === 'number') {
    const tbl = state.tables.find((t) => t.id === act.targetId);
    return Boolean(tbl && tbl.state === 'dirty' && w.hands.length < RULES.handSlots);
  }
  if (act.type === 'clean_table_spill' && typeof act.targetId === 'number') {
    const tbl = state.tables.find((t) => t.id === act.targetId);
    return Boolean(tbl && tbl.spill !== null && w.hands.length < RULES.handSlots);
  }
  if (act.type === 'clean_floor_spill' && typeof act.targetId === 'number') {
    const sp = state.floorSpills.find((s) => s.id === act.targetId);
    return Boolean(sp && w.hands.length < RULES.handSlots);
  }
  if (act.type === 'drop_dishes') {
    return w.hands.some((h) => h.kind === 'dirty' || h.orphaned);
  }
  if (act.type === 'perform_stage') {
    return Boolean(state.stageOffer);
  }
  if (act.type === 'take_cheki' && typeof act.targetId === 'number') {
    const tbl = state.tables.find((t) => t.id === act.targetId);
    return Boolean(tbl && tbl.state === 'ready_cheki' && tbl.group !== null);
  }
  return false;
}

/**
 * Re-validates the waitress's single active destination against live world state.
 * Clears it (with an optional SKIPPED marker) if the target vanished or became impossible.
 */
export function reconcileCurrentAction(state: GameState, emitSkippedMarkers = true): boolean {
  const w = state.waitress;
  if (!w.currentAction) return true;
  if (isActionValid(state, w.currentAction)) return true;

  if (emitSkippedMarkers) {
    addSkippedMarker(state, w.currentAction.x, w.currentAction.y, 'SKIPPED');
  }
  w.currentAction = null;
  w.cleaning = null;
  w.cheki = null;
  w.taskTimer = 0;
  w.taskDuration = 0;
  clearHandoff(state);
  w.activePath = [];
  w.activePathKey = '';
  w.moving = false;
  state.activeHoldTarget = null;
  state.chekiHoldTableId = null;
  return false;
}

/**
 * Recompute orphaned flags on held food whenever table orders change or a guest walks out.
 * Guarantees hands can NEVER soft-lock with an un-deliverable dish.
 */
export function reconcileOrphanedHands(state: GameState): void {
  const neededCounts = new Map<string, number>();
  for (const tbl of state.tables) {
    if (tbl.state === 'waiting_food' && tbl.orderItemId) {
      neededCounts.set(tbl.orderItemId, (neededCounts.get(tbl.orderItemId) ?? 0) + 1);
    }
  }
  for (const h of state.waitress.hands) {
    if (h.kind !== 'food') continue;
    const avail = neededCounts.get(h.itemId) ?? 0;
    if (avail > 0) {
      h.orphaned = false;
      neededCounts.set(h.itemId, avail - 1);
    } else {
      h.orphaned = true;
    }
  }
}

export function seatGroupAtTable(state: GameState, groupId: number, tableId: number, seenTips?: SeenTips): boolean {
  const qIdx = state.queue.findIndex((g) => g.id === groupId);
  const tbl = state.tables.find((t) => t.id === tableId);
  if (qIdx === -1 || !tbl) return false;
  if (tbl.state !== 'empty') {
    if (state.selectedQueueId === groupId) state.selectedQueueId = null;
    softDeny(state, tbl.x, tbl.y - 46, tbl.state === 'dirty' ? 'Clean First' : 'Occupied');
    return false;
  }
  if (tbl.seats < state.queue[qIdx].size) {
    softDeny(state, tbl.x, tbl.y - 46, `Needs ${state.queue[qIdx].size} Seats`);
    return false;
  }

  const group = state.queue[qIdx];
  const hadColorMatchAvailable = state.tables.some(
    (t) => t.state === 'empty' && t.seats >= group.size && t.color === group.colorTag,
  );

  state.queue.splice(qIdx, 1);
  shiftQueueTargets(state);
  if (state.selectedQueueId === groupId) state.selectedQueueId = null;
  if (seenTips) seenTips.seat = true;

  const matched = group.colorTag === tbl.color;
  if (!matched && hadColorMatchAvailable) {
    state.shiftMetrics.colorMissesWhenMatchAvailable += 1;
  }

  tbl.state = 'walking_in';
  tbl.group = group;
  tbl.hearts = Math.min(group.maxHearts, group.hearts + 0.7);
  tbl.maxHearts = group.maxHearts;
  tbl.reordersDone = 0;
  tbl.orderItemId = null;
  tbl.isReorderOrder = false;
  tbl.billAmount = 0;
  tbl.pulseTimer = 0.35;
  tbl.squashTimer = 0.25;
  tbl.colorMatched = matched;
  tbl.flairTipMult = 1.0;
  tbl.flairQuality = 'none';
  tbl.reactionTimer = matched ? 0.45 : 0;
  tbl.cleanProgress = 0;
  tbl.dirtyGuestCount = 0;
  tbl.chekiOfferTimer = 0;
  tbl.chekiFocus = 0;
  tbl.chekiFlashTimer = 0;
  tbl.spill = null;
  tbl.hadSpillThisVisit = false;
  tbl.spillPenaltyApplied = false;
  tbl.orderedSeatIndices = [];
  tbl.reorderSeatIndices = [];

  addTapRipple(state, tbl.x, tbl.y, matched ? '#E3B04B' : '#4F8A6E', Math.max(tbl.w, tbl.h) * 0.62);

  state.walkingGuests.push({
    kind: 'to_seat',
    tableId: tbl.id,
    group,
    x: group.x,
    y: group.y,
    targetX: tbl.x,
    targetY: tbl.y,
    phase: 0,
  });

  state.events.push({ type: 'seat' });
  holdPose(state, 'bow', 0.44);
  sayLine(state, 'welcome', 1.15);
  registerComboAction(state, tbl.x, tbl.y - 54);
  grantPoints(state, RULES.score.seat * (group.spec.vip ? 2 : 1), 0, tbl.x, tbl.y - 68);
  addSpecialCharge(state, 'seat');
  addFeverCharge(state, RULES.feverCharge.seat);

  if (matched) {
    state.colorMatches += 1;
    state.colorMatchStreak += 1;
    restoreHearts(tbl, 1.0);
    const meta = TABLE_COLOR_META[tbl.color];
    const vipBonus = group.spec.wantsColorMatch ? RULES.score.vipColorBonus : 0;
    grantPoints(
      state,
      RULES.score.colorMatch + vipBonus,
      0,
      tbl.x,
      tbl.y - 96,
      group.spec.wantsColorMatch ? 'VIP MATCH!' : 'COLOR MATCH!',
    );
    addFeverCharge(state, RULES.feverCharge.colorMatch);
    state.events.push({ type: 'color_match', x: tbl.x, y: tbl.y });
    spawnParticles(state, tbl.x, tbl.y - 16, 10, 'heart', meta.fill);

    if (state.colorMatchStreak >= 3) {
      state.colorMatchStreak = 0;
      grantPoints(state, RULES.score.perfectHost, 0, tbl.x, tbl.y - 122, 'PERFECT HOST!');
      state.events.push({ type: 'perfect_host', x: tbl.x, y: tbl.y });
      spawnConfetti(state, tbl.x, tbl.y - 30, 18);
    }
  } else {
    state.colorMatchStreak = 0;
    if (group.spec.wantsColorMatch) {
      tbl.hearts = Math.max(1.2, tbl.hearts - 1.0);
      addFloat(state, tbl.x, tbl.y - 92, 'Wrong Table -1♥', '#C41E2A', 16);
    }
    spawnParticles(state, tbl.x, tbl.y - 12, 6, 'heart', group.spec.vip ? '#E3B04B' : '#EA7484');
  }

  return true;
}

/**
 * Direct-steering destination replacement.
 * No action queue: the latest valid tap immediately pivots the waitress mid-walk.
 * Brief contact handoffs (`taskTimer > 0`) stay protected so near-finished serves aren't aborted.
 */
export function setDestinationAction(state: GameState, action: Omit<ActionItem, 'uid'>): boolean {
  const w = state.waitress;
  if (state.orderDialog) return false;
  if (w.taskTimer > 0) return false;

  const cur = w.currentAction;
  if (
    cur &&
    cur.type === action.type &&
    cur.targetId === action.targetId &&
    cur.dishTicketId === action.dishTicketId
  ) {
    return true;
  }

  if (cur) {
    state.shiftMetrics.midWalkRedirects += 1;
  }

  w.cleaning = null;
  if (!(action.type === 'take_cheki' && w.cheki?.tableId === action.targetId)) {
    w.cheki = null;
  }
  w.activePath = [];
  w.activePathKey = '';
  clearHandoff(state);
  if (action.type !== 'take_cheki') {
    state.chekiHoldTableId = null;
  }
  if (
    state.activeHoldTarget &&
    !(
      (action.type === 'bus_table' && state.activeHoldTarget.kind === 'table_dirty' && state.activeHoldTarget.targetId === action.targetId) ||
      (action.type === 'clean_table_spill' && state.activeHoldTarget.kind === 'table_spill' && state.activeHoldTarget.targetId === action.targetId) ||
      (action.type === 'clean_floor_spill' && state.activeHoldTarget.kind === 'floor_spill' && state.activeHoldTarget.targetId === action.targetId)
    )
  ) {
    state.activeHoldTarget = null;
  }

  w.currentAction = { ...action, uid: nextUid() };
  addTapRipple(state, action.x, action.y, '#C41E2A', 36);
  state.events.push({ type: 'click' });
  return true;
}

export function setActiveHoldTarget(state: GameState, target: ActiveHoldTarget | null): void {
  state.activeHoldTarget = target;
  const w = state.waitress;
  if (w.cleaning) {
    w.cleaning.active = Boolean(
      target && w.cleaning.kind === target.kind && w.cleaning.targetId === target.targetId,
    );
  }
}

export function handleTableTap(state: GameState, tbl: TableState, seenTips?: SeenTips): boolean {
  const w = state.waitress;

  if (state.selectedQueueId !== null) {
    const g = state.queue.find((q) => q.id === state.selectedQueueId);
    if (!g) {
      state.selectedQueueId = null;
    } else if (tbl.state === 'empty') {
      if (tbl.seats >= g.size) {
        return seatGroupAtTable(state, g.id, tbl.id, seenTips);
      }
      softDeny(state, tbl.x, tbl.y - 46, `Needs ${g.size} Seats`);
      return false;
    } else if (
      tbl.state === 'dirty' ||
      tbl.spill !== null ||
      tbl.state === 'ready_order' ||
      tbl.state === 'ready_reorder' ||
      tbl.state === 'ready_cheki' ||
      tbl.state === 'ready_check' ||
      (tbl.state === 'waiting_food' && w.hands.some((h) => h.kind === 'food' && h.itemId === tbl.orderItemId))
    ) {
      state.selectedQueueId = null;
    } else {
      state.selectedQueueId = null;
      softDeny(state, tbl.x, tbl.y - 46, 'Occupied');
      return false;
    }
  }

  const targetStand = pickBestStandPoint(
    state.layout,
    state.tables,
    { x: w.x, y: w.y },
    tbl.standPoints.length ? tbl.standPoints : [tbl.stand],
    new Set([tbl.id]),
    state.floorSpills,
  ).point;

  // Table spill takes priority while guests are eating
  if (tbl.spill) {
    if (w.hands.length >= RULES.handSlots) {
      softDeny(state, tbl.x, tbl.y - 48, 'Free a Hand!');
      return false;
    }
    const ok = setDestinationAction(state, {
      type: 'clean_table_spill',
      targetId: tbl.id,
      x: targetStand.x,
      y: targetStand.y,
    });
    if (ok) addTapRipple(state, tbl.x, tbl.y, '#D49A24', Math.max(tbl.w, tbl.h) * 0.56);
    return ok;
  }

  if (tbl.state === 'ready_order' || tbl.state === 'ready_reorder') {
    const ok = setDestinationAction(state, { type: 'take_order', targetId: tbl.id, x: targetStand.x, y: targetStand.y });
    if (ok) addTapRipple(state, tbl.x, tbl.y, '#C41E2A', Math.max(tbl.w, tbl.h) * 0.52);
    return ok;
  }

  if (tbl.state === 'ready_cheki') {
    const ok = setDestinationAction(state, { type: 'take_cheki', targetId: tbl.id, x: targetStand.x, y: targetStand.y });
    if (ok) addTapRipple(state, tbl.x, tbl.y, '#EA7484', Math.max(tbl.w, tbl.h) * 0.56);
    return ok;
  }

  if (tbl.state === 'waiting_food') {
    const hasMatch = w.hands.some((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
    if (hasMatch) {
      const ok = setDestinationAction(state, { type: 'serve_food', targetId: tbl.id, x: targetStand.x, y: targetStand.y });
      if (ok) addTapRipple(state, tbl.x, tbl.y, '#4F8A6E', Math.max(tbl.w, tbl.h) * 0.54);
      return ok;
    }
    const holdsOtherFood = w.hands.some((h) => h.kind === 'food');
    softDeny(state, tbl.x, tbl.y - 48, holdsOtherFood ? 'Wrong Dish' : 'Wait for Pass');
    return false;
  }

  if (tbl.state === 'ready_check') {
    const ok = setDestinationAction(state, { type: 'collect_check', targetId: tbl.id, x: targetStand.x, y: targetStand.y });
    if (ok) addTapRipple(state, tbl.x, tbl.y, '#E3B04B', Math.max(tbl.w, tbl.h) * 0.52);
    return ok;
  }

  if (tbl.state === 'dirty') {
    if (w.hands.length >= RULES.handSlots) {
      softDeny(state, tbl.x, tbl.y - 46, 'Free a Hand!');
      return false;
    }
    const ok = setDestinationAction(state, { type: 'bus_table', targetId: tbl.id, x: targetStand.x, y: targetStand.y });
    if (ok) addTapRipple(state, tbl.x, tbl.y, '#7D5438', Math.max(tbl.w, tbl.h) * 0.52);
    return ok;
  }

  return false;
}

export function handleFloorSpillTap(state: GameState, spillId: number): boolean {
  const sp = state.floorSpills.find((s) => s.id === spillId);
  if (!sp) return false;
  if (state.waitress.hands.length >= RULES.handSlots) {
    softDeny(state, sp.x, sp.y - 34, 'Free a Hand!');
    return false;
  }
  const candidates = getFloorSpillStandCandidates(state.layout, state.tables, sp.x, sp.y, sp.stand);
  const targetStand = pickBestStandPoint(
    state.layout,
    state.tables,
    { x: state.waitress.x, y: state.waitress.y },
    candidates,
    undefined,
    state.floorSpills,
    new Set([sp.id]),
  ).point;
  const ok = setDestinationAction(state, {
    type: 'clean_floor_spill',
    targetId: sp.id,
    x: targetStand.x,
    y: targetStand.y,
  });
  if (ok) addTapRipple(state, sp.x, sp.y, '#D49A24', 44);
  return ok;
}

export function handlePassWindowTap(state: GameState, windowIdx: number): boolean {
  const win = state.passWindows[windowIdx];
  const lw = state.layout.kitchen.windows[windowIdx];
  if (!win || !lw) return false;
  if (win.state !== 'ready' || !win.dish) {
    if (state.cookingOrders.length > 0) {
      softDeny(state, lw.x, lw.y - 36, 'Cooking…');
    }
    return false;
  }
  if (state.waitress.hands.length >= RULES.handSlots) {
    softDeny(state, lw.x, lw.y - 38, 'Tray Full');
    return false;
  }
  const ok = setDestinationAction(state, {
    type: 'pickup_food',
    targetId: windowIdx,
    dishTicketId: win.dish.id,
    dishItemId: win.dish.itemId,
    dishTableId: win.dish.tableId,
    x: lw.stand.x,
    y: lw.stand.y,
  });
  if (ok) addTapRipple(state, lw.x, lw.y, '#4F8A6E', 52);
  return ok;
}

export function handleDishDropTap(state: GameState): boolean {
  const dd = state.layout.dishDrop;
  const canClear = state.waitress.hands.some((h) => h.kind === 'dirty' || h.orphaned);
  if (!canClear) {
    softDeny(state, dd.x + dd.w / 2, dd.y + dd.h / 2 - 18, 'Nothing to Return');
    return false;
  }
  const ok = setDestinationAction(state, {
    type: 'drop_dishes',
    targetId: 'dish_drop',
    x: dd.stand.x,
    y: dd.stand.y,
  });
  if (ok) addTapRipple(state, dd.x + dd.w / 2, dd.y + dd.h / 2, '#E3B04B', 54);
  return ok;
}

export function handleStageTap(state: GameState): boolean {
  const spot = state.layout.stageSpot;
  if (!state.stageOffer) {
    softDeny(state, spot.center.x, spot.y + 12, state.stageEnabled && state.level.stageOffersMax > 0 ? 'Stage Quiet' : 'No Show');
    return false;
  }
  state.selectedQueueId = null;
  const ok = setDestinationAction(state, {
    type: 'perform_stage',
    targetId: 'stage_spot',
    x: spot.stand.x,
    y: spot.stand.y,
  });
  if (ok) {
    addTapRipple(state, spot.center.x, spot.center.y, state.waitress.hands.length > 0 ? '#C41E2A' : '#F6C95B', 62);
  }
  return ok;
}

export function handleTraySlotTap(state: GameState, slotIdx: number): boolean {
  const item = state.waitress.hands[slotIdx];
  if (!item) return false;
  if (item.orphaned) {
    state.waitress.hands.splice(slotIdx, 1);
    reconcileCurrentAction(state, true);
    state.events.push({ type: 'dump' });
    addFloat(state, state.waitress.x, state.waitress.y - 108, 'Discarded', '#7A6F68', 15);
    return true;
  }
  // Convenient shortcut: tapping a held food tray slot redirects directly to the matching waiting table
  if (item.kind === 'food') {
    const matchTbl =
      state.tables.find((t) => t.state === 'waiting_food' && t.id === item.tableId && t.orderItemId === item.itemId) ??
      state.tables.find((t) => t.state === 'waiting_food' && t.orderItemId === item.itemId);
    if (matchTbl) return handleTableTap(state, matchTbl);
  }
  return false;
}

export function pickDishForTable(state: GameState, tbl: TableState, isReorder: boolean): DishId {
  const lv = state.level;
  if (!tbl.group) return lv.mains[0] ?? 'omurice';
  if (isReorder && lv.extras.length) {
    if (tbl.group.spec.prefersSignature) {
      const sigExtras = lv.extras.filter((id) => MENU[id].signature);
      return sigExtras.length ? randChoice(sigExtras) : randChoice(lv.extras);
    }
    return randChoice(lv.extras);
  }
  if (tbl.group.favoriteId && lv.mains.includes(tbl.group.favoriteId)) {
    return tbl.group.favoriteId;
  }
  if (tbl.group.spec.prefersSignature) {
    const sigMains = lv.mains.filter((id) => MENU[id].signature);
    return sigMains.length ? randChoice(sigMains) : randChoice(lv.mains);
  }
  return randChoice(lv.mains);
}

export function completeTableOrder(
  state: GameState,
  tbl: TableState,
  isReorder: boolean,
  chosenDishId: DishId,
  requiredGuestCount: number,
  seenTips?: SeenTips,
): void {
  if (!tbl.group) return;
  const w = state.waitress;
  if (seenTips) {
    seenTips.order = true;
    if (requiredGuestCount >= 2) seenTips.multiOrder = true;
  }
  if (requiredGuestCount >= 2) {
    state.shiftMetrics.multiGuestOrdersCompleted += 1;
  }

  tbl.orderItemId = chosenDishId;
  tbl.isReorderOrder = isReorder;
  tbl.state = 'waiting_food';
  tbl.orderedSeatIndices = [];
  tbl.reorderSeatIndices = [];
  tbl.squashTimer = 0.22;
  restoreHearts(tbl, 0.9);

  state.flyingTickets.push({
    sx: w.x,
    sy: w.y - 68,
    tx: state.layout.kitchen.x + state.layout.kitchen.w / 2,
    ty: state.layout.kitchen.y + 22,
    t: 0,
    dur: 0.36,
    payload: { tableId: tbl.id, itemId: chosenDishId, isReorder },
  });

  state.events.push({ type: 'order' });
  holdPose(state, 'order_write', 0.32);
  sayLine(state, 'order', 1.1);
  registerComboAction(state, tbl.x, tbl.y - 54);
  const basePts = (RULES.score.order + requiredGuestCount * RULES.score.orderPerGuest) * (tbl.group.spec.vip ? 2 : 1);
  grantPoints(state, basePts, 0, tbl.x, tbl.y - 72);
  addSpecialCharge(state, 'order');
  addFeverCharge(state, RULES.feverCharge.order);
}

export function openOrderDialog(state: GameState, tbl: TableState): void {
  if (!tbl.group || (tbl.state !== 'ready_order' && tbl.state !== 'ready_reorder')) return;
  const isReorder = tbl.state === 'ready_reorder';
  const size = tbl.group.size;
  const reqIndices = isReorder
    ? (tbl.reorderSeatIndices.length > 0 ? tbl.reorderSeatIndices : [0])
    : Array.from({ length: size }, (_, i) => i);
  const reqSet = new Set(reqIndices);
  const primaryDish = pickDishForTable(state, tbl, isReorder);
  const pool = isReorder && state.level.extras.length ? state.level.extras : state.level.mains;

  let firstRequiredAssigned = false;
  const seats: OrderDialogSeat[] = Array.from({ length: size }, (_, i) => {
    const required = reqSet.has(i);
    const tapped = required && tbl.orderedSeatIndices.includes(i);
    let previewDishId: DishId = pool[(tbl.id + i) % Math.max(1, pool.length)] ?? primaryDish;
    if (required && !firstRequiredAssigned) {
      previewDishId = primaryDish;
      firstRequiredAssigned = true;
    }
    return { seatIdx: i, required, tapped, previewDishId };
  });

  const w = state.waitress;
  w.currentAction = null;
  w.cleaning = null;
  w.taskTimer = 0;
  w.taskDuration = 0;
  w.moving = false;
  w.activePath = [];
  w.activePathKey = '';
  state.activeHoldTarget = null;
  clearHandoff(state);

  state.orderDialog = { tableId: tbl.id, isReorder, seats };
  w.poseAnim = 'order_write';
  w.poseTimer = 60;

  if (seats.filter((s) => s.required).every((s) => s.tapped)) {
    closeOrderDialog(state);
    completeTableOrder(state, tbl, isReorder, primaryDish, reqSet.size);
  }
}

export function closeOrderDialog(state: GameState): void {
  if (!state.orderDialog) return;
  state.orderDialog = null;
  if (state.waitress.poseAnim === 'order_write' && state.waitress.poseTimer > 1) {
    state.waitress.poseAnim = null;
    state.waitress.poseTimer = 0;
  }
}

export function tapOrderDialogSeat(state: GameState, seatIdx: number, seenTips?: SeenTips): boolean {
  const dlg = state.orderDialog;
  if (!dlg) return false;
  const seat = dlg.seats.find((s) => s.seatIdx === seatIdx);
  if (!seat || !seat.required || seat.tapped) return false;
  const tbl = state.tables.find((t) => t.id === dlg.tableId);
  if (!tbl || !tbl.group) {
    closeOrderDialog(state);
    return false;
  }

  seat.tapped = true;
  if (!tbl.orderedSeatIndices.includes(seatIdx)) {
    tbl.orderedSeatIndices.push(seatIdx);
  }
  state.events.push({ type: 'order_seat_tap', value: seatIdx, x: tbl.x, y: tbl.y });

  const requiredSeats = dlg.seats.filter((s) => s.required);
  if (requiredSeats.every((s) => s.tapped)) {
    const chosenDish = requiredSeats[0]?.previewDishId ?? pickDishForTable(state, tbl, dlg.isReorder);
    const isReorder = dlg.isReorder;
    const reqCount = requiredSeats.length;
    closeOrderDialog(state);
    completeTableOrder(state, tbl, isReorder, chosenDish, reqCount, seenTips);
  }
  return true;
}

export function completeCleaningTask(
  state: GameState,
  kind: CleanTargetKind,
  targetId: number,
  seenTips?: SeenTips,
): void {
  const w = state.waitress;
  let fxX = w.x;
  let fxY = w.y;

  if (kind === 'table_dirty') {
    const tbl = state.tables.find((t) => t.id === targetId);
    if (!tbl || tbl.state !== 'dirty' || w.hands.length >= RULES.handSlots) {
      w.cleaning = null;
      w.currentAction = null;
      state.activeHoldTarget = null;
      return;
    }
    fxX = tbl.x;
    fxY = tbl.y;
    if (seenTips) {
      seenTips.clear = true;
      seenTips.holdClean = true;
    }
    w.hands.push({ kind: 'dirty', itemId: 'dirty', tableId: tbl.id });
    tbl.state = 'empty';
    tbl.cleanProgress = 0;
    tbl.dirtyGuestCount = 0;
    tbl.pulseTimer = 0.28;
    tbl.squashTimer = 0.22;
    state.events.push({ type: 'bus' });
    sayLine(state, 'bus', 1.05);
    registerComboAction(state, tbl.x, tbl.y - 44);
    grantPoints(state, RULES.score.bus, 0, tbl.x, tbl.y - 56);
    addSpecialCharge(state, 'bus');
    addFeverCharge(state, RULES.feverCharge.bus);
    spawnParticles(state, tbl.x, tbl.y - 8, 9, 'sparkle', '#4F8A6E');
  } else if (kind === 'table_spill') {
    const tbl = state.tables.find((t) => t.id === targetId);
    if (!tbl || !tbl.spill) {
      w.cleaning = null;
      w.currentAction = null;
      state.activeHoldTarget = null;
      return;
    }
    fxX = tbl.x;
    fxY = tbl.y;
    tbl.spill = null;
    restoreHearts(tbl, 1.0);
    tbl.reactionTimer = 0.6;
    tbl.pulseTimer = 0.35;
    state.shiftMetrics.tableSpillsCleaned += 1;
    if (seenTips) seenTips.holdClean = true;
    registerComboAction(state, tbl.x, tbl.y - 52);
    grantPoints(state, RULES.score.tableSpillClean, 0, tbl.x, tbl.y - 68, 'SPOTLESS!');
    addSpecialCharge(state, 'spill');
    addFeverCharge(state, RULES.feverCharge.spill);
    spawnParticles(state, tbl.x, tbl.y - 10, 12, 'sparkle', '#4F8A6E');
  } else {
    const spIdx = state.floorSpills.findIndex((s) => s.id === targetId);
    if (spIdx === -1) {
      w.cleaning = null;
      w.currentAction = null;
      state.activeHoldTarget = null;
      return;
    }
    const [sp] = state.floorSpills.splice(spIdx, 1);
    w.activePath = [];
    w.activePathKey = '';
    fxX = sp.x;
    fxY = sp.y;
    state.shiftMetrics.floorSpillsCleaned += 1;
    if (seenTips) seenTips.holdClean = true;
    registerComboAction(state, sp.x, sp.y - 24);
    grantPoints(state, RULES.score.floorSpillClean, 0, sp.x, sp.y - 26, 'FLOOR CLEAN!');
    addSpecialCharge(state, 'spill');
    addFeverCharge(state, RULES.feverCharge.spill);
    spawnParticles(state, sp.x, sp.y - 4, 14, 'star', '#4F8A6E');
  }

  state.events.push({ type: 'clean_done', x: fxX, y: fxY });
  w.cleaning = null;
  w.currentAction = null;
  state.activeHoldTarget = null;
  holdPose(state, 'wipe', 0.24);
}

export function beginTask(state: GameState, action: ActionItem): void {
  const w = state.waitress;
  const ch = state.character;
  const rushTaskMult = state.specialTimer > 0 ? RULES.rushTaskMult : 1.0;

  clearHandoff(state);
  w.taskTargetX = action.x;
  w.taskTargetY = action.y;

  if (action.type === 'take_order') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || !tbl.group || (tbl.state !== 'ready_order' && tbl.state !== 'ready_reorder')) {
      w.currentAction = null;
      reconcileCurrentAction(state, true);
      return;
    }
    w.taskTargetX = tbl.x;
    w.taskTargetY = tbl.y;
    if (tbl.group.size <= 1) {
      w.taskDuration = RULES.orderTime * ch.stats.orderTime * rushTaskMult;
      w.taskTimer = w.taskDuration;
      w.poseAnim = 'order_think';
      w.poseTimer = w.taskDuration;
    } else {
      openOrderDialog(state, tbl);
    }
  } else if (action.type === 'pickup_food') {
    const winIdx = typeof action.targetId === 'number' ? action.targetId : -1;
    const win = state.passWindows[winIdx];
    const lw = state.layout.kitchen.windows[winIdx];
    if (
      !win ||
      win.state !== 'ready' ||
      !win.dish ||
      w.hands.length >= RULES.handSlots ||
      (action.dishTicketId !== undefined && win.dish.id !== action.dishTicketId)
    ) {
      addSkippedMarker(state, action.x, action.y, 'SKIPPED');
      w.currentAction = null;
      reconcileCurrentAction(state, true);
      return;
    }
    if (lw) {
      w.taskTargetX = lw.x;
      w.taskTargetY = lw.y;
    }
    w.taskDuration = RULES.pickupTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'reach';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'serve_food') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    let hIdx = -1;
    if (tbl && tbl.state === 'waiting_food' && tbl.orderItemId) {
      hIdx = w.hands.findIndex(
        (h) => h.kind === 'food' && h.itemId === tbl.orderItemId && h.tableId === tbl.id && !h.orphaned,
      );
      if (hIdx === -1) {
        hIdx = w.hands.findIndex((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
      }
    }
    if (!tbl || hIdx === -1 || !tbl.orderItemId) {
      addSkippedMarker(state, action.x, action.y, 'SKIPPED');
      w.currentAction = null;
      reconcileCurrentAction(state, true);
      return;
    }
    w.taskTargetX = tbl.x;
    w.taskTargetY = tbl.y;
    w.handoffDishId = tbl.orderItemId;
    w.handoffHandIndex = hIdx;
    w.taskDuration = RULES.serveTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'serve';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'collect_check') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || tbl.state !== 'ready_check') {
      w.currentAction = null;
      reconcileCurrentAction(state, true);
      return;
    }
    w.taskTargetX = tbl.x;
    w.taskTargetY = tbl.y;
    w.taskDuration = RULES.checkTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'bow';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'bus_table') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || tbl.state !== 'dirty' || w.hands.length >= RULES.handSlots) {
      w.currentAction = null;
      w.cleaning = null;
      state.activeHoldTarget = null;
      return;
    }
    w.taskTargetX = tbl.x;
    w.taskTargetY = tbl.y;
    w.taskTimer = 0;
    w.taskDuration = 0;
    w.poseAnim = 'wipe';
    w.poseTimer = 60;
    w.cleaning = {
      kind: 'table_dirty',
      targetId: tbl.id,
      active: Boolean(
        state.activeHoldTarget?.kind === 'table_dirty' && state.activeHoldTarget.targetId === tbl.id,
      ),
      animPhase: 0,
      scrubSfxTimer: 0.08,
    };
  } else if (action.type === 'clean_table_spill') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || !tbl.spill || w.hands.length >= RULES.handSlots) {
      w.currentAction = null;
      w.cleaning = null;
      state.activeHoldTarget = null;
      return;
    }
    w.taskTargetX = tbl.x;
    w.taskTargetY = tbl.y;
    w.taskTimer = 0;
    w.taskDuration = 0;
    w.poseAnim = 'wipe';
    w.poseTimer = 60;
    w.cleaning = {
      kind: 'table_spill',
      targetId: tbl.id,
      active: Boolean(
        state.activeHoldTarget?.kind === 'table_spill' && state.activeHoldTarget.targetId === tbl.id,
      ),
      animPhase: 0,
      scrubSfxTimer: 0.08,
    };
  } else if (action.type === 'clean_floor_spill') {
    const sp = state.floorSpills.find((s) => s.id === action.targetId);
    if (!sp || w.hands.length >= RULES.handSlots) {
      w.currentAction = null;
      w.cleaning = null;
      state.activeHoldTarget = null;
      return;
    }
    w.taskTargetX = sp.x;
    w.taskTargetY = sp.y;
    w.taskTimer = 0;
    w.taskDuration = 0;
    w.poseAnim = 'wipe';
    w.poseTimer = 60;
    w.cleaning = {
      kind: 'floor_spill',
      targetId: sp.id,
      active: Boolean(
        state.activeHoldTarget?.kind === 'floor_spill' && state.activeHoldTarget.targetId === sp.id,
      ),
      animPhase: 0,
      scrubSfxTimer: 0.08,
    };
  } else if (action.type === 'drop_dishes') {
    const hasClearable = w.hands.some((h) => h.kind === 'dirty' || h.orphaned);
    if (!hasClearable) {
      w.currentAction = null;
      reconcileCurrentAction(state, true);
      return;
    }
    w.taskTargetX = state.layout.dishDrop.x + state.layout.dishDrop.w / 2;
    w.taskTargetY = state.layout.dishDrop.y + state.layout.dishDrop.h / 2;
    w.taskDuration = RULES.dropTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'reach';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'perform_stage') {
    const spot = state.layout.stageSpot;
    if (!state.stageOffer) {
      w.currentAction = null;
      addFloat(state, spot.center.x, spot.y + 8, 'Show Ended', '#7A6F68', 15);
      return;
    }
    if (w.hands.length > 0) {
      state.shiftMetrics.stageHandsFullMisses += 1;
      w.taskTargetX = spot.center.x;
      w.taskTargetY = spot.center.y;
      w.taskDuration = RULES.stageHandsFullWasteTime;
      w.taskTimer = w.taskDuration;
      w.poseAnim = 'worried';
      w.poseTimer = w.taskDuration;
      sayLine(state, 'walkout', 1.1);
      addFloat(state, spot.center.x, spot.y + 8, 'HANDS FULL!', '#C41E2A', 17, true);
      state.events.push({ type: 'stage_hands_full', x: spot.center.x, y: spot.center.y });
      return;
    }
    startStagePerformance(state);
  } else if (action.type === 'take_cheki') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || !beginChekiPose(state, tbl)) {
      addSkippedMarker(state, action.x, action.y, 'SKIPPED');
      w.currentAction = null;
      reconcileCurrentAction(state, false);
    }
  } else {
    finishTask(state, action);
    w.currentAction = null;
  }
}

export function finishTask(state: GameState, action: ActionItem, seenTips?: SeenTips): void {
  const w = state.waitress;
  const ch = state.character;

  clearHandoff(state);

  if (action.type === 'take_order') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || (tbl.state !== 'ready_order' && tbl.state !== 'ready_reorder') || !tbl.group) return;
    const isReorder = tbl.state === 'ready_reorder';
    const dishId = pickDishForTable(state, tbl, isReorder);
    completeTableOrder(state, tbl, isReorder, dishId, 1, seenTips);
  } else if (action.type === 'pickup_food') {
    const winIdx = typeof action.targetId === 'number' ? action.targetId : -1;
    const win = state.passWindows[winIdx];
    if (!win || win.state !== 'ready' || !win.dish || w.hands.length >= RULES.handSlots) return;
    if (action.dishTicketId !== undefined && win.dish.id !== action.dishTicketId) return;
    if (seenTips) seenTips.pickup = true;

    const dish = win.dish;
    const otherWin = state.passWindows[winIdx === 0 ? 1 : 0];
    const otherReady = otherWin?.state === 'ready' && otherWin.dish !== null;

    w.hands.push({
      kind: 'food',
      itemId: dish.itemId,
      tableId: dish.tableId,
      isReorder: dish.isReorder,
      orphaned: false,
    });
    win.state = 'empty';
    win.dish = null;
    win.pulse = 0;

    if (otherReady && w.hands.length === 1) {
      state.shiftMetrics.singleServesWhenPairReady += 1;
    }

    const lw = state.layout.kitchen.windows[winIdx];
    state.events.push({ type: 'pickup' });
    addFeverCharge(state, RULES.feverCharge.pickup);
    spawnParticles(state, lw.x, lw.y, 6, 'sparkle', '#4F8A6E');
    fillPassWindows(state, true);
    reconcileOrphanedHands(state);
    reconcileCurrentAction(state, true);
  } else if (action.type === 'serve_food') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || tbl.state !== 'waiting_food' || !tbl.orderItemId || !tbl.group) return;
    let hIdx = w.hands.findIndex(
      (h) => h.kind === 'food' && h.itemId === tbl.orderItemId && h.tableId === tbl.id && !h.orphaned,
    );
    if (hIdx === -1) {
      hIdx = w.hands.findIndex((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
    }
    if (hIdx === -1) return;
    w.hands.splice(hIdx, 1);
    if (seenTips) seenTips.serve = true;

    const dish = MENU[tbl.orderItemId];
    const isFav = tbl.group.favoriteId === tbl.orderItemId;
    const isReorder = tbl.isReorderOrder;
    tbl.billAmount += isReorder ? dish.price : Math.round(dish.price * (1 + (tbl.group.size - 1) * 0.18));
    tbl.state = 'eating';
    tbl.eatDuration =
      randRange(tbl.group.spec.eat[0], tbl.group.spec.eat[1]) * (isReorder ? 0.68 : 1.0) * RULES.eatTimeScale;
    tbl.eatTimer = tbl.eatDuration;
    tbl.pulseTimer = 0.4;
    tbl.squashTimer = 0.3;
    tbl.reactionTimer = 0.55;

    restoreHearts(tbl, 1.0 + ch.stats.serveHearts);
    if (isReorder) state.reordersServed += 1;

    // Back-to-back delivery streak uses continuous serviceElapsed (runs during Last Orders, stops on pause).
    if (state.serviceElapsed - state.lastServeTime <= RULES.doubleServeWindow) {
      state.serveStreak += 1;
    } else {
      state.serveStreak = 1;
    }
    state.lastServeTime = state.serviceElapsed;
    if (state.serveStreak >= 2) {
      state.shiftMetrics.doubleServesCount += 1;
    }

    const rushActive = state.specialTimer > 0;
    if (ch.id === 'hanna' && rushActive && state.serveStreak >= 2) {
      state.shiftMetrics.hannaExpressStreakSaves += 1;
    }

    holdPose(state, w.hands.length > 0 ? 'present' : 'bow', 0.28);
    sayLine(state, 'serve', 1.25);
    registerComboAction(state, tbl.x, tbl.y - 54);
    state.events.push({ type: 'serve', value: state.comboCount });
    addSpecialCharge(state, 'serve');
    addFeverCharge(state, RULES.feverCharge.serve);
    grantPoints(state, Math.round(dish.price * 0.45), isFav ? 55 : 0, tbl.x, tbl.y - 74, isFav ? 'FAVORITE!' : '');
    spawnParticles(state, tbl.x, tbl.y - 18, isFav ? 12 : 8, 'heart', tbl.group.spec.vip ? '#E3B04B' : '#EA7484');

    if (state.serveStreak === 2) {
      grantPoints(
        state,
        RULES.score.doubleServe,
        0,
        tbl.x,
        tbl.y - 102,
        rushActive ? 'RUSH DOUBLE!' : 'DOUBLE SERVE!',
        true,
      );
      state.events.push({ type: 'double_serve', value: 2 });
    } else if (state.serveStreak >= 3) {
      grantPoints(
        state,
        RULES.score.tripleServe,
        0,
        tbl.x,
        tbl.y - 102,
        rushActive ? 'RUSH TRIPLE!' : 'TRIPLE SERVE!',
        true,
      );
      state.events.push({ type: 'double_serve', value: 3 });
    }

    // Trigger Western Bistro Tableside Finishing (on-table accent default or classic 6-tap switch)
    if (dish.signature) {
      triggerSignatureFinish(state, tbl, dish.id, dish.signature);
    }

    reconcileOrphanedHands(state);
    reconcileCurrentAction(state, true);
  } else if (action.type === 'collect_check') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || tbl.state !== 'ready_check' || !tbl.group) return;
    if (seenTips) seenTips.check = true;

    const payout = computeCheckPayout(state, tbl);
    state.cleanServeStreak += 1;
    state.servedGuests += tbl.group.size;
    state.events.push({ type: 'coin' });
    holdPose(state, 'bow', 0.42);
    sayLine(state, 'check', 1.2);
    registerComboAction(state, tbl.x, tbl.y - 54);
    launchFlyingCoins(state, tbl.x, tbl.y - 18, tbl.group.spec.vip ? 8 : 5);
    grantPoints(state, payout.bill, payout.totalTip, tbl.x, tbl.y - 74, tbl.group.spec.vip ? 'VIP' : '');

    if (payout.charmExtraTip > 0) {
      state.shiftMetrics.irisCharmChecks += 1;
      state.shiftMetrics.irisCharmBonusTips += payout.charmExtraTip;
      const shownExtra = Math.round(payout.charmExtraTip * (state.feverTimer > 0 ? 1.5 : 1));
      addFloat(state, tbl.x, tbl.y - 102, `✦ CHARM TIP +${shownExtra}`, '#D49A24', 18, true);
      state.events.push({ type: 'iris_charm_tip', value: payout.charmExtraTip, x: tbl.x, y: tbl.y });
    }
    if (payout.waiCareBonus > 0) {
      state.shiftMetrics.waiPerfectCareChecks += 1;
      state.shiftMetrics.waiPerfectCareBonus += payout.waiCareBonus;
      const shownCare = Math.round(payout.waiCareBonus * (state.feverTimer > 0 ? 1.5 : 1));
      addFloat(state, tbl.x, tbl.y - 102, `♥ 5★ CARE +${shownCare}`, '#4F8A6E', 18, true);
    }

    addSpecialCharge(state, 'check');
    addFeverCharge(state, RULES.feverCharge.check);
    spawnParticles(state, tbl.x, tbl.y - 18, 10, 'star', '#E3B04B');

    state.walkingGuests.push({
      kind: 'to_exit',
      group: tbl.group,
      x: tbl.x,
      y: tbl.y,
      targetX: state.layout.door.x,
      targetY: state.layout.door.y,
      phase: 0,
    });
    tbl.state = 'dirty';
    tbl.dirtyGuestCount = tbl.group.size;
    tbl.group = null;
    tbl.orderItemId = null;
    tbl.billAmount = 0;
    tbl.colorMatched = false;
    tbl.flairTipMult = 1.0;
    tbl.flairQuality = 'none';
    tbl.reactionTimer = 0;
    tbl.cleanProgress = 0;
    tbl.spill = null;
    tbl.hadSpillThisVisit = false;
    tbl.spillPenaltyApplied = false;
    tbl.orderedSeatIndices = [];
    tbl.reorderSeatIndices = [];
    tbl.squashTimer = 0.22;
  } else if (action.type === 'bus_table') {
    completeCleaningTask(state, 'table_dirty', Number(action.targetId), seenTips);
  } else if (action.type === 'clean_table_spill') {
    completeCleaningTask(state, 'table_spill', Number(action.targetId), seenTips);
  } else if (action.type === 'clean_floor_spill') {
    completeCleaningTask(state, 'floor_spill', Number(action.targetId), seenTips);
  } else if (action.type === 'drop_dishes') {
    const clearCount = w.hands.filter((h) => h.kind === 'dirty' || h.orphaned).length;
    if (clearCount === 0) return;
    const dirtyCount = w.hands.filter((h) => h.kind === 'dirty').length;
    if (seenTips) seenTips.drop = true;

    const isDouble = dirtyCount >= 2;
    if (!isDouble && dirtyCount === 1 && state.tables.some((t) => t.state === 'dirty')) {
      state.shiftMetrics.singleDirtyDropsWhenPairAvailable += 1;
    }

    w.hands = w.hands.filter((h) => h.kind === 'food' && !h.orphaned);
    state.events.push({ type: 'dump', flag: isDouble });
    if (dirtyCount > 0) {
      const pts = dirtyCount * RULES.score.drop + (isDouble ? RULES.score.doubleDrop : 0);
      grantPoints(
        state,
        pts,
        0,
        state.layout.dishDrop.x + state.layout.dishDrop.w / 2,
        state.layout.dishDrop.y + 120,
        isDouble ? '×2 CLEAR!' : '',
      );
      addSpecialCharge(state, 'drop');
      addFeverCharge(state, RULES.feverCharge.drop);
    } else {
      addFloat(state, state.layout.dishDrop.x + state.layout.dishDrop.w / 2, state.layout.dishDrop.y + 110, 'Cleared', '#7A6F68', 16);
    }
    spawnParticles(
      state,
      state.layout.dishDrop.x + state.layout.dishDrop.w / 2,
      state.layout.dishDrop.y + 52,
      isDouble ? 14 : 6,
      'star',
      '#4F8A6E',
    );
    reconcileCurrentAction(state, true);
  }
}

export function triggerSuper(state: GameState): boolean {
  if (state.phase !== 'playing' && state.phase !== 'closing') return false;
  if (state.specialTimer > 0 || state.specialCharge < 100) return false;

  state.specialCharge = 0;
  state.specialTimer = RULES.rushDuration;
  state.shakeTimer = Math.max(state.shakeTimer, 0.24);
  state.shakeMag = Math.max(state.shakeMag, 5.5);
  state.hitStopTimer = Math.max(state.hitStopTimer, 0.035);
  holdPose(state, 'cheer', 0.65);
  sayLine(state, 'special', 1.4);

  state.events.push({ type: 'special', text: 'RUSH' });
  spawnParticles(state, state.waitress.x, state.waitress.y - 36, 12, 'star', '#F6C95B');
  spawnConfetti(state, state.waitress.x, state.waitress.y - 60, 22);
  return true;
}
