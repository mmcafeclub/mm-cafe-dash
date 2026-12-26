import { MENU, RULES, TABLE_COLOR_META } from '../core/config.ts';
import type {
  ActionItem,
  DishId,
  GameState,
  HandItem,
  PlannedTraySlot,
  SeenTips,
  TableState,
} from '../core/types.ts';
import { addFeverCharge, getScoreMultiplier, registerComboAction } from './combo.ts';
import { fillPassWindows } from './kitchen.ts';
import { cosmeticChoice, cosmeticRange, randChoice, randRange } from './rng.ts';
import { computeCheckPayout, computeStars } from './scoring.ts';
import { nextUid } from './state.ts';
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

export function addSpecialCharge(state: GameState, kind: keyof typeof RULES.specialCharge): void {
  if (state.specialTimer > 0) return;
  state.specialCharge = Math.min(100, state.specialCharge + RULES.specialCharge[kind]);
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
  const b = Math.round(opts.base * mult);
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

interface SimHandEntry extends HandItem {
  physicalIdx?: number;
}

export interface ActionPlanResult {
  projectedHands: HandItem[];
  plannedPickups: PlannedTraySlot[];
  spokenForPhysicalIndices: Set<number>;
}

/**
 * Validates one action step against the running simulated hand & claimed-target state.
 * Mutates `simHands` and claim sets only when valid.
 */
function stepActionValidation(
  state: GameState,
  act: ActionItem,
  simHands: SimHandEntry[],
  claims: {
    takeOrder: Set<number>;
    serve: Set<number>;
    check: Set<number>;
    bus: Set<number>;
    pickupTickets: Set<number>;
    pickupWindows: Set<number>;
  },
  onPlannedPickup?: (item: { kind: 'food' | 'dirty'; itemId: DishId | 'dirty'; tableId: number }) => void,
  onPhysicalConsumed?: (physicalIdx: number) => void,
): boolean {
  if (act.type === 'take_order' && typeof act.targetId === 'number') {
    const tbl = state.tables.find((t) => t.id === act.targetId);
    if (!tbl || (tbl.state !== 'ready_order' && tbl.state !== 'ready_reorder') || claims.takeOrder.has(tbl.id)) {
      return false;
    }
    claims.takeOrder.add(tbl.id);
    return true;
  }

  if (act.type === 'pickup_food' && typeof act.targetId === 'number') {
    const win = state.passWindows[act.targetId];
    if (!win || win.state !== 'ready' || !win.dish) return false;
    // Bind pickup strictly to the dish ticket ID so overflow slides or walkouts never hijack it.
    if (act.dishTicketId !== undefined && win.dish.id !== act.dishTicketId) return false;
    if (claims.pickupTickets.has(win.dish.id) || claims.pickupWindows.has(act.targetId)) return false;
    if (simHands.length >= RULES.handSlots) return false;
    claims.pickupTickets.add(win.dish.id);
    claims.pickupWindows.add(act.targetId);
    simHands.push({
      kind: 'food',
      itemId: win.dish.itemId,
      tableId: win.dish.tableId,
      isReorder: win.dish.isReorder,
    });
    onPlannedPickup?.({ kind: 'food', itemId: win.dish.itemId, tableId: win.dish.tableId });
    return true;
  }

  if (act.type === 'serve_food' && typeof act.targetId === 'number') {
    const tbl = state.tables.find((t) => t.id === act.targetId);
    if (!tbl || tbl.state !== 'waiting_food' || !tbl.orderItemId || claims.serve.has(tbl.id)) {
      return false;
    }
    // Prefer exact table ticket match first, then any matching dish.
    let idx = simHands.findIndex(
      (h) => h.kind === 'food' && h.itemId === tbl.orderItemId && h.tableId === tbl.id && !h.orphaned,
    );
    if (idx === -1) {
      idx = simHands.findIndex((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
    }
    if (idx === -1) return false;
    const [used] = simHands.splice(idx, 1);
    if (used.physicalIdx !== undefined) onPhysicalConsumed?.(used.physicalIdx);
    claims.serve.add(tbl.id);
    return true;
  }

  if (act.type === 'collect_check' && typeof act.targetId === 'number') {
    const tbl = state.tables.find((t) => t.id === act.targetId);
    if (!tbl || tbl.state !== 'ready_check' || claims.check.has(tbl.id)) return false;
    claims.check.add(tbl.id);
    return true;
  }

  if (act.type === 'bus_table' && typeof act.targetId === 'number') {
    const tbl = state.tables.find((t) => t.id === act.targetId);
    if (!tbl || tbl.state !== 'dirty' || claims.bus.has(tbl.id)) return false;
    if (simHands.length >= RULES.handSlots) return false;
    claims.bus.add(tbl.id);
    simHands.push({ kind: 'dirty', itemId: 'dirty', tableId: tbl.id });
    onPlannedPickup?.({ kind: 'dirty', itemId: 'dirty', tableId: tbl.id });
    return true;
  }

  if (act.type === 'drop_dishes') {
    let removedAny = false;
    for (let i = simHands.length - 1; i >= 0; i--) {
      if (simHands[i].kind === 'dirty' || simHands[i].orphaned) {
        const [removed] = simHands.splice(i, 1);
        if (removed.physicalIdx !== undefined) onPhysicalConsumed?.(removed.physicalIdx);
        removedAny = true;
      }
    }
    return removedAny;
  }

  return false;
}

function makeEmptyClaims() {
  return {
    takeOrder: new Set<number>(),
    serve: new Set<number>(),
    check: new Set<number>(),
    bus: new Set<number>(),
    pickupTickets: new Set<number>(),
    pickupWindows: new Set<number>(),
  };
}

/**
 * Simulates waitress hands forward through `currentAction` + `actionQueue`,
 * returning future hands, outlined planned pickups, and which physically held
 * slots are already spoken for.
 */
export function simulateActionPlan(state: GameState): ActionPlanResult {
  const simHands: SimHandEntry[] = state.waitress.hands.map((h, i) => ({ ...h, physicalIdx: i }));
  const plannedPickups: PlannedTraySlot[] = [];
  const spokenForPhysicalIndices = new Set<number>();
  const claims = makeEmptyClaims();

  const actions: ActionItem[] = [];
  if (state.waitress.currentAction) actions.push(state.waitress.currentAction);
  for (const a of state.waitress.actionQueue) actions.push(a);

  actions.forEach((act, stepIdx) => {
    stepActionValidation(
      state,
      act,
      simHands,
      claims,
      (pickup) => {
        plannedPickups.push({ ...pickup, stepIndex: stepIdx + 1 });
      },
      (physIdx) => {
        spokenForPhysicalIndices.add(physIdx);
      },
    );
  });

  return {
    projectedHands: simHands.map(({ physicalIdx: _p, ...rest }) => rest),
    plannedPickups,
    spokenForPhysicalIndices,
  };
}

export function projectHands(state: GameState): HandItem[] {
  return simulateActionPlan(state).projectedHands;
}

/**
 * Re-validates `currentAction` and `actionQueue` against live world state.
 * Removes impossible/dependent steps (e.g., cancelled pickup's delivery or purged
 * ticket), preserves independent steps, and drops a brief SKIPPED marker on each.
 */
export function clearHandoff(state: GameState): void {
  state.waitress.handoffDishId = null;
  state.waitress.handoffHandIndex = -1;
}

export function reconcileActionQueue(state: GameState, emitSkippedMarkers = true): ActionItem[] {
  const w = state.waitress;
  const simHands: SimHandEntry[] = w.hands.map((h, i) => ({ ...h, physicalIdx: i }));
  const claims = makeEmptyClaims();
  const pruned: ActionItem[] = [];

  if (w.currentAction) {
    const ok = stepActionValidation(state, w.currentAction, simHands, claims);
    if (!ok) {
      pruned.push(w.currentAction);
      if (emitSkippedMarkers) {
        addSkippedMarker(state, w.currentAction.x, w.currentAction.y, 'SKIPPED');
      }
      w.currentAction = null;
      w.taskTimer = 0;
      w.taskDuration = 0;
      clearHandoff(state);
      w.activePath = [];
      w.activePathKey = '';
      w.moving = false;
    }
  }

  const kept: ActionItem[] = [];
  for (const act of w.actionQueue) {
    const ok = stepActionValidation(state, act, simHands, claims);
    if (ok) {
      kept.push(act);
    } else {
      pruned.push(act);
      if (emitSkippedMarkers) {
        addSkippedMarker(state, act.x, act.y, 'SKIPPED');
      }
    }
  }
  w.actionQueue = kept;
  return pruned;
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

export function enqueueAction(state: GameState, action: Omit<ActionItem, 'uid'>): boolean {
  const w = state.waitress;
  if (w.actionQueue.length >= RULES.maxQueuedActions) {
    softDeny(state, action.x, action.y - 24, 'Queue Full');
    return false;
  }
  const last = w.actionQueue[w.actionQueue.length - 1] ?? w.currentAction;
  if (
    last &&
    last.type === action.type &&
    last.targetId === action.targetId &&
    last.dishTicketId === action.dishTicketId
  ) {
    return false;
  }
  // Prevent queueing a duplicate pickup for the same dish ticket already anywhere in the plan.
  if (action.type === 'pickup_food' && action.dishTicketId !== undefined) {
    const all: ActionItem[] = [];
    if (w.currentAction) all.push(w.currentAction);
    all.push(...w.actionQueue);
    if (all.some((a) => a.type === 'pickup_food' && a.dishTicketId === action.dishTicketId)) {
      return false;
    }
  }
  w.actionQueue.push({ ...action, uid: nextUid() });
  addTapRipple(state, action.x, action.y, '#C41E2A', 36);
  state.events.push({ type: 'click' });
  return true;
}

export function cancelQueuedAction(state: GameState, queueIndex: number): boolean {
  if (queueIndex < 0 || queueIndex >= state.waitress.actionQueue.length) return false;
  const [removed] = state.waitress.actionQueue.splice(queueIndex, 1);
  if (removed) addSkippedMarker(state, removed.x, removed.y, 'UNDONE');
  reconcileActionQueue(state, true);
  state.events.push({ type: 'undo' });
  return true;
}

export function undoLastAction(state: GameState): boolean {
  const w = state.waitress;
  if (w.actionQueue.length > 0) {
    const removed = w.actionQueue.pop()!;
    addSkippedMarker(state, removed.x, removed.y, 'UNDONE');
    reconcileActionQueue(state, true);
    state.events.push({ type: 'undo' });
    return true;
  }
  if (w.currentAction && w.taskTimer <= 0) {
    const removed = w.currentAction;
    w.currentAction = null;
    clearHandoff(state);
    w.activePath = [];
    w.activePathKey = '';
    w.moving = false;
    addSkippedMarker(state, removed.x, removed.y, 'UNDONE');
    state.events.push({ type: 'undo' });
    return true;
  }
  return false;
}

export function handleTableTap(state: GameState, tbl: TableState, seenTips?: SeenTips): boolean {
  if (state.selectedQueueId !== null) {
    const g = state.queue.find((q) => q.id === state.selectedQueueId);
    if (tbl.state === 'empty' && g) {
      if (tbl.seats >= g.size) {
        return seatGroupAtTable(state, g.id, tbl.id, seenTips);
      }
      softDeny(state, tbl.x, tbl.y - 46, `Needs ${g.size} Seats`);
      return false;
    }
    if (g && (tbl.state === 'dirty' || tbl.state === 'browsing' || tbl.state === 'eating' || tbl.state === 'walking_in')) {
      softDeny(state, tbl.x, tbl.y - 46, tbl.state === 'dirty' ? 'Clean First' : 'Occupied');
      return false;
    }
  }

  if (tbl.state === 'ready_order' || tbl.state === 'ready_reorder') {
    const ok = enqueueAction(state, { type: 'take_order', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
    if (ok) addTapRipple(state, tbl.x, tbl.y, '#C41E2A', Math.max(tbl.w, tbl.h) * 0.52);
    return ok;
  }

  if (tbl.state === 'waiting_food') {
    const projected = projectHands(state);
    const hasMatch = projected.some((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
    if (hasMatch) {
      const ok = enqueueAction(state, { type: 'serve_food', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
      if (ok) addTapRipple(state, tbl.x, tbl.y, '#4F8A6E', Math.max(tbl.w, tbl.h) * 0.54);
      return ok;
    }
    const holdsOtherFood = projected.some((h) => h.kind === 'food');
    softDeny(state, tbl.x, tbl.y - 48, holdsOtherFood ? 'Wrong Dish' : 'Wait for Pass');
    return false;
  }

  if (tbl.state === 'ready_check') {
    const ok = enqueueAction(state, { type: 'collect_check', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
    if (ok) addTapRipple(state, tbl.x, tbl.y, '#E3B04B', Math.max(tbl.w, tbl.h) * 0.52);
    return ok;
  }

  if (tbl.state === 'dirty') {
    const projected = projectHands(state);
    if (projected.length >= RULES.handSlots) {
      softDeny(state, tbl.x, tbl.y - 46, 'Tray Full');
      return false;
    }
    const ok = enqueueAction(state, { type: 'bus_table', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
    if (ok) addTapRipple(state, tbl.x, tbl.y, '#7D5438', Math.max(tbl.w, tbl.h) * 0.52);
    return ok;
  }

  return false;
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
  const projected = projectHands(state);
  if (projected.length >= RULES.handSlots) {
    softDeny(state, lw.x, lw.y - 38, 'Tray Full');
    return false;
  }
  const ok = enqueueAction(state, {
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
  const projected = projectHands(state);
  const dd = state.layout.dishDrop;
  const canClear = projected.some((h) => h.kind === 'dirty' || h.orphaned);
  if (!canClear) {
    softDeny(state, dd.x + dd.w / 2, dd.y + dd.h / 2 - 18, 'Nothing to Return');
    return false;
  }
  const ok = enqueueAction(state, {
    type: 'drop_dishes',
    targetId: 'dish_drop',
    x: dd.stand.x,
    y: dd.stand.y,
  });
  if (ok) addTapRipple(state, dd.x + dd.w / 2, dd.y + dd.h / 2, '#E3B04B', 54);
  return ok;
}

export function handleTraySlotTap(state: GameState, slotIdx: number): boolean {
  const item = state.waitress.hands[slotIdx];
  if (!item) return false;
  if (item.orphaned) {
    state.waitress.hands.splice(slotIdx, 1);
    reconcileActionQueue(state, true);
    state.events.push({ type: 'dump' });
    addFloat(state, state.waitress.x, state.waitress.y - 108, 'Discarded', '#7A6F68', 15);
    return true;
  }
  // Convenient shortcut: tapping a held food tray slot auto-queues serving the matching waiting table!
  if (item.kind === 'food') {
    const matchTbl =
      state.tables.find((t) => t.state === 'waiting_food' && t.id === item.tableId && t.orderItemId === item.itemId) ??
      state.tables.find((t) => t.state === 'waiting_food' && t.orderItemId === item.itemId);
    if (matchTbl) return handleTableTap(state, matchTbl);
  }
  return false;
}

export function beginTask(state: GameState, action: ActionItem): void {
  const w = state.waitress;
  const ch = state.character;
  const rushTaskMult = ch.special.id === 'rush' && state.specialTimer > 0 ? 0.72 : 1.0;

  clearHandoff(state);
  w.taskTargetX = action.x;
  w.taskTargetY = action.y;

  if (action.type === 'take_order') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || (tbl.state !== 'ready_order' && tbl.state !== 'ready_reorder')) {
      w.currentAction = null;
      reconcileActionQueue(state, true);
      return;
    }
    w.taskTargetX = tbl.x;
    w.taskTargetY = tbl.y;
    w.taskDuration = RULES.orderTime * ch.stats.orderTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'order_think';
    w.poseTimer = w.taskDuration;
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
      reconcileActionQueue(state, true);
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
      reconcileActionQueue(state, true);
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
      reconcileActionQueue(state, true);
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
      reconcileActionQueue(state, true);
      return;
    }
    w.taskTargetX = tbl.x;
    w.taskTargetY = tbl.y;
    w.taskDuration = RULES.busTime * ch.stats.busTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'wipe';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'drop_dishes') {
    const hasClearable = w.hands.some((h) => h.kind === 'dirty' || h.orphaned);
    if (!hasClearable) {
      w.currentAction = null;
      reconcileActionQueue(state, true);
      return;
    }
    w.taskTargetX = state.layout.dishDrop.x + state.layout.dishDrop.w / 2;
    w.taskTargetY = state.layout.dishDrop.y + state.layout.dishDrop.h / 2;
    w.taskDuration = RULES.dropTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'reach';
    w.poseTimer = w.taskDuration;
  } else {
    finishTask(state, action);
    w.currentAction = null;
  }
}

export function finishTask(state: GameState, action: ActionItem, seenTips?: SeenTips): void {
  const w = state.waitress;
  const ch = state.character;
  const lv = state.level;

  clearHandoff(state);

  if (action.type === 'take_order') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || (tbl.state !== 'ready_order' && tbl.state !== 'ready_reorder') || !tbl.group) return;
    if (seenTips) seenTips.order = true;

    const isReorder = tbl.state === 'ready_reorder';
    let dishId;
    if (isReorder && lv.extras.length) {
      if (tbl.group.spec.prefersSignature) {
        const sigExtras = lv.extras.filter((id) => MENU[id].signature);
        dishId = sigExtras.length ? randChoice(sigExtras) : randChoice(lv.extras);
      } else {
        dishId = randChoice(lv.extras);
      }
    } else if (tbl.group.favoriteId && lv.mains.includes(tbl.group.favoriteId)) {
      dishId = tbl.group.favoriteId;
    } else if (tbl.group.spec.prefersSignature) {
      const sigMains = lv.mains.filter((id) => MENU[id].signature);
      dishId = sigMains.length ? randChoice(sigMains) : randChoice(lv.mains);
    } else {
      dishId = randChoice(lv.mains);
    }

    tbl.orderItemId = dishId;
    tbl.isReorderOrder = isReorder;
    tbl.state = 'waiting_food';
    tbl.squashTimer = 0.22;
    restoreHearts(tbl, 0.9);

    state.flyingTickets.push({
      sx: w.x,
      sy: w.y - 68,
      tx: state.layout.kitchen.x + state.layout.kitchen.w / 2,
      ty: state.layout.kitchen.y + 22,
      t: 0,
      dur: 0.36,
      payload: { tableId: tbl.id, itemId: dishId, isReorder },
    });

    state.events.push({ type: 'order' });
    holdPose(state, 'order_write', 0.32);
    sayLine(state, 'order', 1.1);
    registerComboAction(state, tbl.x, tbl.y - 54);
    grantPoints(state, RULES.score.order * (tbl.group.spec.vip ? 2 : 1), 0, tbl.x, tbl.y - 72);
    addSpecialCharge(state, 'order');
    addFeverCharge(state, RULES.feverCharge.order);
  } else if (action.type === 'pickup_food') {
    const winIdx = typeof action.targetId === 'number' ? action.targetId : -1;
    const win = state.passWindows[winIdx];
    if (!win || win.state !== 'ready' || !win.dish || w.hands.length >= RULES.handSlots) return;
    if (action.dishTicketId !== undefined && win.dish.id !== action.dishTicketId) return;
    if (seenTips) seenTips.pickup = true;

    const dish = win.dish;
    const otherWin = state.passWindows[winIdx === 0 ? 1 : 0];
    const otherReady = otherWin?.state === 'ready' && otherWin.dish !== null;
    const hasOtherPickupQueued = w.actionQueue.some(
      (a) => a.type === 'pickup_food' && a.targetId === (winIdx === 0 ? 1 : 0),
    );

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

    if (w.hands.filter((h) => h.kind === 'food').length >= 2 && seenTips) {
      seenTips.doublePickup = true;
    } else if (otherReady && !hasOtherPickupQueued && w.hands.length === 1) {
      state.shiftMetrics.singleServesWhenPairReady += 1;
    }

    const lw = state.layout.kitchen.windows[winIdx];
    state.events.push({ type: 'pickup' });
    addFeverCharge(state, RULES.feverCharge.pickup);
    spawnParticles(state, lw.x, lw.y, 6, 'sparkle', '#4F8A6E');
    fillPassWindows(state, true);
    reconcileOrphanedHands(state);
    reconcileActionQueue(state, true);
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
    tbl.billAmount += dish.price;
    tbl.state = 'eating';
    tbl.eatDuration = randRange(tbl.group.spec.eat[0], tbl.group.spec.eat[1]) * (isReorder ? 0.68 : 1.0);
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
      if (seenTips) seenTips.doublePickup = true;
    }

    const expressActive = ch.special.id === 'rush' && state.specialTimer > 0;
    if (expressActive && state.serveStreak >= 2) {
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
        expressActive ? 'EXPRESS DOUBLE!' : 'DOUBLE SERVE!',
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
        expressActive ? 'EXPRESS TRIPLE!' : 'TRIPLE SERVE!',
        true,
      );
      state.events.push({ type: 'double_serve', value: 3 });
    }

    // Trigger Western Bistro Tableside Finishing (on-table accent default or classic 6-tap switch)
    if (dish.signature) {
      triggerSignatureFinish(state, tbl, dish.id, dish.signature);
    }

    reconcileOrphanedHands(state);
    reconcileActionQueue(state, true);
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
    tbl.group = null;
    tbl.orderItemId = null;
    tbl.billAmount = 0;
    tbl.colorMatched = false;
    tbl.flairTipMult = 1.0;
    tbl.flairQuality = 'none';
    tbl.reactionTimer = 0;
    tbl.squashTimer = 0.22;
  } else if (action.type === 'bus_table') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || tbl.state !== 'dirty' || w.hands.length >= RULES.handSlots) return;
    if (seenTips) seenTips.clear = true;

    w.hands.push({ kind: 'dirty', itemId: 'dirty', tableId: tbl.id });
    tbl.state = 'empty';
    tbl.pulseTimer = 0.28;
    tbl.squashTimer = 0.22;
    state.events.push({ type: 'bus' });
    holdPose(state, 'wipe', 0.34);
    sayLine(state, 'bus', 1.05);
    registerComboAction(state, tbl.x, tbl.y - 44);
    grantPoints(state, RULES.score.bus, 0, tbl.x, tbl.y - 56);
    addSpecialCharge(state, 'bus');
    addFeverCharge(state, RULES.feverCharge.bus);
    spawnParticles(state, tbl.x, tbl.y - 8, 7, 'sparkle', '#4F8A6E');
  } else if (action.type === 'drop_dishes') {
    const clearCount = w.hands.filter((h) => h.kind === 'dirty' || h.orphaned).length;
    if (clearCount === 0) return;
    const dirtyCount = w.hands.filter((h) => h.kind === 'dirty').length;
    if (seenTips) seenTips.drop = true;

    const isDouble = dirtyCount >= 2;
    if (isDouble && seenTips) {
      seenTips.doubleReturn = true;
    } else if (dirtyCount === 1 && state.tables.some((t) => t.state === 'dirty')) {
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
    reconcileActionQueue(state, true);
  }
}

export function triggerSuper(state: GameState): boolean {
  if (state.phase !== 'playing' && state.phase !== 'closing') return false;
  if (state.specialTimer > 0 || state.specialCharge < 100) return false;

  const ch = state.character;
  state.specialCharge = 0;
  state.specialTimer = ch.special.duration;
  state.shakeTimer = Math.max(state.shakeTimer, 0.28);
  state.shakeMag = Math.max(state.shakeMag, 6);
  state.hitStopTimer = Math.max(state.hitStopTimer, 0.04);
  holdPose(state, 'cheer', 0.85);
  sayLine(state, 'special', 1.7);

  if (ch.special.id === 'sparkle') {
    state.shiftMetrics.irisCharmActivations += 1;
    for (const g of state.queue) g.hearts = Math.min(g.maxHearts, g.hearts + 2);
    for (const t of state.tables) if (t.group) t.hearts = Math.min(t.maxHearts, t.hearts + 2);
  } else if (ch.special.id === 'hospitality') {
    let rescuedCount = 0;
    let totalRestored = 0;

    for (const g of state.queue) {
      const prev = g.hearts;
      const delta = Math.max(0, g.maxHearts - prev);
      if (delta >= 0.15) totalRestored += delta;
      if (prev <= 2.4 && delta >= 0.15) {
        rescuedCount += 1;
        addFloat(state, g.x, g.y - 44, `RESCUED! +${delta.toFixed(1)}♥`, '#4F8A6E', 15, true);
        spawnParticles(state, g.x, g.y - 16, 10, 'heart', '#4F8A6E');
      } else if (delta >= 0.35) {
        addFloat(state, g.x, g.y - 40, `+${delta.toFixed(1)}♥`, '#EA7484', 14);
        spawnParticles(state, g.x, g.y - 14, 5, 'heart', '#EA7484');
      }
      g.hearts = g.maxHearts;
    }

    for (const t of state.tables) {
      if (!t.group) continue;
      const prev = t.hearts;
      const delta = Math.max(0, t.maxHearts - prev);
      if (delta >= 0.15) totalRestored += delta;
      if (prev <= 2.4 && delta >= 0.15) {
        rescuedCount += 1;
        t.reactionTimer = 0.65;
        t.pulseTimer = 0.45;
        addFloat(state, t.x, t.y - 84, `RESCUED! +${delta.toFixed(1)}♥`, '#4F8A6E', 16, true);
        spawnParticles(state, t.x, t.y - 20, 10, 'heart', '#4F8A6E');
      } else if (delta >= 0.35) {
        t.reactionTimer = 0.45;
        addFloat(state, t.x, t.y - 78, `+${delta.toFixed(1)}♥`, '#EA7484', 14);
        spawnParticles(state, t.x, t.y - 16, 5, 'heart', '#EA7484');
      }
      t.hearts = t.maxHearts;
    }

    state.shiftMetrics.waiRescues += rescuedCount;
    state.shiftMetrics.waiHeartsRestored += totalRestored;
    if (rescuedCount > 0) {
      addFloat(state, state.waitress.x, state.waitress.y - 118, `RESCUED ${rescuedCount}!`, '#4F8A6E', 18, true);
      state.events.push({ type: 'wai_rescue', value: rescuedCount, x: state.waitress.x, y: state.waitress.y });
    }
  }

  state.events.push({ type: 'special', text: ch.special.name });
  spawnConfetti(state, state.waitress.x, state.waitress.y - 60, 26);
  return true;
}
