import { MENU, RULES, TABLE_COLOR_META } from '../core/config.ts';
import type { ActionItem, GameState, HandItem, SeenTips, TableState } from '../core/types.ts';
import { addFeverCharge, getScoreMultiplier, registerComboAction } from './combo.ts';
import { fillPassWindows } from './kitchen.ts';
import { randChoice, randRange } from './rng.ts';
import { openTablesidePrompt } from './tableside.ts';

const CONFETTI_COLORS = ['#C41E2A', '#E3B04B', '#EA7484', '#4F8A6E', '#7A1F4B', '#FBF4EA'] as const;

export function sayLine(state: GameState, cat: keyof GameState['character']['lines'], duration = 1.3): void {
  const list = state.character.lines[cat];
  if (!list || !list.length) return;
  state.waitress.speech = { text: randChoice(list), timer: duration };
}

export function holdPose(state: GameState, animName: string, duration = 0.48): void {
  state.waitress.poseAnim = animName;
  state.waitress.poseTimer = duration;
}

export function addFloat(state: GameState, x: number, y: number, text: string, color = '#1C1719', size = 18, isStamp = false): void {
  state.floatingTexts.push({ x, y, text, color, size, life: 1.05, maxLife: 1.05, vy: -42, isStamp });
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
    const a = randRange(0, Math.PI * 2);
    const spd = kind === 'dust' ? randRange(12, 30) : kind === 'steam' ? randRange(6, 16) : randRange(42, 125);
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: kind === 'steam' ? -randRange(24, 48) : Math.sin(a) * spd - (kind === 'heart' ? 32 : 14),
      size: kind === 'heart' ? randRange(6, 9) : kind === 'steam' ? randRange(5, 9) : randRange(4.5, 8),
      color,
      kind,
      life: randRange(0.42, 0.85),
      maxLife: 0.85,
    });
  }
}

export function spawnConfetti(state: GameState, cx: number, cy: number, count = 26): void {
  for (let i = 0; i < count; i++) {
    if (state.confetti.length >= 220) break;
    const a = randRange(-Math.PI * 0.92, -Math.PI * 0.08);
    const spd = randRange(120, 310);
    state.confetti.push({
      x: cx + randRange(-22, 22),
      y: cy,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      rot: randRange(0, Math.PI * 2),
      vrot: randRange(-9, 9),
      w: randRange(7, 12),
      h: randRange(4, 7),
      color: randChoice(CONFETTI_COLORS),
      life: randRange(0.9, 1.5),
    });
  }
}

export function launchFlyingCoins(state: GameState, x: number, y: number, count = 5): void {
  for (let i = 0; i < count; i++) {
    state.flyingCoins.push({
      sx: x + randRange(-18, 18),
      sy: y + randRange(-12, 12),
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

export function grantPoints(
  state: GameState,
  base: number,
  tip: number,
  x: number,
  y: number,
  prefix = '',
  applyMult = true,
): void {
  const mult = applyMult && base > 0 ? getScoreMultiplier(state) : 1.0;
  const b = Math.round(base * mult);
  const t = Math.round(tip * (applyMult && state.feverTimer > 0 ? 1.5 : 1.0));
  state.tipScore += Math.max(0, t);
  state.score = Math.max(0, state.score + b + t);

  const total = b + t;
  const label = prefix ? `${prefix} ${total >= 0 ? '+' : ''}${total}` : `${total >= 0 ? '+' : ''}${total}`;
  const color = total < 0 ? '#C41E2A' : t > 25 ? '#B87A14' : '#3C7A5C';
  addFloat(state, x, y, label, color, total >= 140 ? 22 : 17);

  // Check 1★..5★ milestones live!
  const thresholds = state.level.stars;
  for (let s = state.starsReached; s < 5; s++) {
    if (state.score >= thresholds[s]) {
      state.starsReached = s + 1;
      const pinX = 95 + (thresholds[s] / Math.max(1, thresholds[4])) * 230;
      spawnConfetti(state, pinX, 56, 20 + s * 4);
      state.events.push({ type: 'star_pop', level: s + 1 });
      if (s >= 2) {
        state.shakeTimer = Math.max(state.shakeTimer, 0.22);
        state.shakeMag = Math.max(state.shakeMag, 5);
      }
    }
  }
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

/**
 * Simulates waitress hands forward through `currentAction` + `actionQueue`.
 * Enables seamless rapid touch chaining (e.g., Pass Window -> Table -> Dirty Table -> Dish Return).
 */
export function projectHands(state: GameState): HandItem[] {
  const simHands: HandItem[] = state.waitress.hands.map((h) => ({ ...h }));
  const actions: ActionItem[] = [];
  if (state.waitress.currentAction) actions.push(state.waitress.currentAction);
  for (const a of state.waitress.actionQueue) actions.push(a);

  for (const act of actions) {
    if (act.type === 'pickup_food' && typeof act.targetId === 'number') {
      const win = state.passWindows[act.targetId];
      if (win && win.state === 'ready' && win.dish && simHands.length < RULES.handSlots) {
        simHands.push({ kind: 'food', itemId: win.dish.itemId, tableId: win.dish.tableId, isReorder: win.dish.isReorder });
      }
    } else if (act.type === 'serve_food' && typeof act.targetId === 'number') {
      const tbl = state.tables.find((t) => t.id === act.targetId);
      if (tbl && tbl.orderItemId) {
        const idx = simHands.findIndex((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
        if (idx !== -1) simHands.splice(idx, 1);
      }
    } else if (act.type === 'bus_table' && typeof act.targetId === 'number') {
      if (simHands.length < RULES.handSlots) {
        simHands.push({ kind: 'dirty', itemId: 'dirty', tableId: act.targetId });
      }
    } else if (act.type === 'drop_dishes') {
      for (let i = simHands.length - 1; i >= 0; i--) {
        if (simHands[i].kind === 'dirty' || simHands[i].orphaned) {
          simHands.splice(i, 1);
        }
      }
    }
  }
  return simHands;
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
  if (qIdx === -1 || !tbl || tbl.state !== 'empty' || tbl.seats < state.queue[qIdx].size) return false;

  const [group] = state.queue.splice(qIdx, 1);
  shiftQueueTargets(state);
  if (state.selectedQueueId === groupId) state.selectedQueueId = null;
  if (seenTips) seenTips.seat = true;

  const matched = group.colorTag === tbl.color;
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
    grantPoints(state, RULES.score.colorMatch + vipBonus, 0, tbl.x, tbl.y - 96, group.spec.wantsColorMatch ? 'VIP MATCH!' : 'COLOR MATCH!');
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

export function enqueueAction(state: GameState, action: ActionItem): boolean {
  const w = state.waitress;
  if (w.actionQueue.length >= RULES.maxQueuedActions) return false;
  const last = w.actionQueue[w.actionQueue.length - 1] ?? w.currentAction;
  if (last && last.type === action.type && last.targetId === action.targetId) return false;
  w.actionQueue.push(action);
  state.events.push({ type: 'click' });
  return true;
}

export function cancelQueuedAction(state: GameState, queueIndex: number): boolean {
  if (queueIndex < 0 || queueIndex >= state.waitress.actionQueue.length) return false;
  state.waitress.actionQueue.splice(queueIndex, 1);
  state.events.push({ type: 'click' });
  return true;
}

export function handleTableTap(state: GameState, tbl: TableState, seenTips?: SeenTips): boolean {
  if (state.selectedQueueId !== null && tbl.state === 'empty') {
    const g = state.queue.find((q) => q.id === state.selectedQueueId);
    if (g && tbl.seats >= g.size) {
      return seatGroupAtTable(state, g.id, tbl.id, seenTips);
    }
    if (g && g.size > tbl.seats) {
      state.events.push({ type: 'angry' });
      addFloat(state, tbl.x, tbl.y - 46, `Needs ${g.size} Seats!`, '#C41E2A', 17);
      return false;
    }
  }

  if (tbl.state === 'ready_order' || tbl.state === 'ready_reorder') {
    return enqueueAction(state, { type: 'take_order', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
  }

  if (tbl.state === 'waiting_food') {
    const projected = projectHands(state);
    const hasMatch = projected.some((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
    if (hasMatch) {
      return enqueueAction(state, { type: 'serve_food', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
    }
    return false;
  }

  if (tbl.state === 'ready_check') {
    return enqueueAction(state, { type: 'collect_check', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
  }

  if (tbl.state === 'dirty') {
    const projected = projectHands(state);
    if (projected.length >= RULES.handSlots) {
      state.events.push({ type: 'angry' });
      addFloat(state, tbl.x, tbl.y - 46, 'Tray Full!', '#C41E2A', 16);
      return false;
    }
    return enqueueAction(state, { type: 'bus_table', targetId: tbl.id, x: tbl.stand.x, y: tbl.stand.y });
  }

  return false;
}

export function handlePassWindowTap(state: GameState, windowIdx: number): boolean {
  const win = state.passWindows[windowIdx];
  if (!win || win.state !== 'ready' || !win.dish) return false;
  const projected = projectHands(state);
  if (projected.length >= RULES.handSlots) {
    state.events.push({ type: 'angry' });
    const lw = state.layout.kitchen.windows[windowIdx];
    addFloat(state, lw.x, lw.y - 38, 'Tray Full!', '#C41E2A', 16);
    return false;
  }
  const lw = state.layout.kitchen.windows[windowIdx];
  return enqueueAction(state, { type: 'pickup_food', targetId: windowIdx, x: lw.stand.x, y: lw.stand.y });
}

export function handleDishDropTap(state: GameState): boolean {
  const projected = projectHands(state);
  const canClear = projected.some((h) => h.kind === 'dirty' || h.orphaned);
  if (!canClear) return false;
  return enqueueAction(state, {
    type: 'drop_dishes',
    targetId: 'dish_drop',
    x: state.layout.dishDrop.stand.x,
    y: state.layout.dishDrop.stand.y,
  });
}

export function handleTraySlotTap(state: GameState, slotIdx: number): boolean {
  const item = state.waitress.hands[slotIdx];
  if (!item) return false;
  if (item.orphaned) {
    state.waitress.hands.splice(slotIdx, 1);
    state.events.push({ type: 'dump' });
    addFloat(state, state.waitress.x, state.waitress.y - 108, 'Discarded', '#7A6F68', 15);
    return true;
  }
  // Convenient shortcut: tapping a held food tray slot auto-queues serving the matching waiting table!
  if (item.kind === 'food') {
    const matchTbl = state.tables.find((t) => t.state === 'waiting_food' && t.orderItemId === item.itemId);
    if (matchTbl) return handleTableTap(state, matchTbl);
  }
  return false;
}

export function beginTask(state: GameState, action: ActionItem): void {
  const w = state.waitress;
  const ch = state.character;
  const rushTaskMult = ch.special.id === 'rush' && state.specialTimer > 0 ? 0.72 : 1.0;

  if (action.type === 'take_order') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || (tbl.state !== 'ready_order' && tbl.state !== 'ready_reorder')) {
      w.currentAction = null;
      return;
    }
    w.taskDuration = RULES.orderTime * ch.stats.orderTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'order_think';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'pickup_food') {
    w.taskDuration = RULES.pickupTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'reach';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'serve_food') {
    w.taskDuration = RULES.serveTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'serve';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'collect_check') {
    w.taskDuration = RULES.checkTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'bow';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'bus_table') {
    w.taskDuration = RULES.busTime * ch.stats.busTime * rushTaskMult;
    w.taskTimer = w.taskDuration;
    w.poseAnim = 'wipe';
    w.poseTimer = w.taskDuration;
  } else if (action.type === 'drop_dishes') {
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
    holdPose(state, 'order_write', 0.4);
    sayLine(state, 'order', 1.1);
    registerComboAction(state, tbl.x, tbl.y - 54);
    grantPoints(state, RULES.score.order * (tbl.group.spec.vip ? 2 : 1), 0, tbl.x, tbl.y - 72);
    addSpecialCharge(state, 'order');
    addFeverCharge(state, RULES.feverCharge.order);
  } else if (action.type === 'pickup_food') {
    const winIdx = typeof action.targetId === 'number' ? action.targetId : -1;
    const win = state.passWindows[winIdx];
    if (!win || win.state !== 'ready' || !win.dish || w.hands.length >= RULES.handSlots) return;
    if (seenTips) seenTips.pickup = true;

    const dish = win.dish;
    w.hands.push({ kind: 'food', itemId: dish.itemId, tableId: dish.tableId, isReorder: dish.isReorder, orphaned: false });
    win.state = 'empty';
    win.dish = null;
    win.pulse = 0;

    const lw = state.layout.kitchen.windows[winIdx];
    state.events.push({ type: 'pickup' });
    addFeverCharge(state, RULES.feverCharge.pickup);
    spawnParticles(state, lw.x, lw.y, 6, 'sparkle', '#4F8A6E');
    fillPassWindows(state, true);
    reconcileOrphanedHands(state);
  } else if (action.type === 'serve_food') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || tbl.state !== 'waiting_food' || !tbl.orderItemId || !tbl.group) return;
    const hIdx = w.hands.findIndex((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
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

    restoreHearts(tbl, 1.0 + ch.stats.serveHearts);
    if (isReorder) state.reordersServed += 1;

    // Back-to-back delivery streak!
    if (state.elapsed - state.lastServeTime <= RULES.doubleServeWindow) {
      state.serveStreak += 1;
    } else {
      state.serveStreak = 1;
    }
    state.lastServeTime = state.elapsed;

    holdPose(state, 'serve', 0.48);
    sayLine(state, 'serve', 1.25);
    registerComboAction(state, tbl.x, tbl.y - 54);
    state.events.push({ type: 'serve', value: state.comboCount });
    addSpecialCharge(state, 'serve');
    addFeverCharge(state, RULES.feverCharge.serve);
    grantPoints(state, Math.round(dish.price * 0.45), isFav ? 55 : 0, tbl.x, tbl.y - 74, isFav ? 'FAVORITE!' : '');
    spawnParticles(state, tbl.x, tbl.y - 18, isFav ? 12 : 8, 'heart', tbl.group.spec.vip ? '#E3B04B' : '#EA7484');

    if (state.serveStreak === 2) {
      grantPoints(state, RULES.score.doubleServe, 0, tbl.x, tbl.y - 102, 'DOUBLE SERVE!', true);
      state.events.push({ type: 'double_serve', value: 2 });
    } else if (state.serveStreak >= 3) {
      grantPoints(state, RULES.score.tripleServe, 0, tbl.x, tbl.y - 102, 'TRIPLE SERVE!', true);
      state.events.push({ type: 'double_serve', value: 3 });
    }

    // Trigger Western Bistro Tableside Finishing on Signature ★ dishes!
    if (dish.signature) {
      openTablesidePrompt(state, tbl, dish.id, dish.signature);
    }

    reconcileOrphanedHands(state);
  } else if (action.type === 'collect_check') {
    const tbl = state.tables.find((t) => t.id === action.targetId);
    if (!tbl || tbl.state !== 'ready_check' || !tbl.group) return;
    if (seenTips) seenTips.check = true;

    const ratio = Math.max(0.2, Math.min(1, tbl.hearts / tbl.maxHearts));
    const sparkleBonus = ch.special.id === 'sparkle' && state.specialTimer > 0 ? 1.35 : 1.0;
    const matchTipMult = tbl.colorMatched ? 1.15 : 1.0;
    const tipMult =
      tbl.group.spec.tip *
      ch.stats.tip *
      sparkleBonus *
      matchTipMult *
      tbl.flairTipMult *
      (tbl.group.favoriteId ? RULES.favoriteTipMult : 1.0);
    const tip = Math.round(tbl.billAmount * RULES.tipRate * ratio * tipMult);

    state.servedGuests += tbl.group.size;
    state.events.push({ type: 'coin' });
    holdPose(state, 'bow', 0.48);
    sayLine(state, 'check', 1.2);
    registerComboAction(state, tbl.x, tbl.y - 54);
    launchFlyingCoins(state, tbl.x, tbl.y - 18, tbl.group.spec.vip ? 8 : 5);
    grantPoints(state, tbl.billAmount, tip, tbl.x, tbl.y - 74, tbl.group.spec.vip ? 'VIP' : '');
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

    w.hands = w.hands.filter((h) => h.kind === 'food' && !h.orphaned);
    const isDouble = dirtyCount >= 2;
    state.events.push({ type: 'dump', flag: isDouble });
    if (dirtyCount > 0) {
      const pts = dirtyCount * RULES.score.drop + (isDouble ? RULES.score.doubleDrop : 0);
      grantPoints(state, pts, 0, state.layout.dishDrop.x + state.layout.dishDrop.w / 2, state.layout.dishDrop.y + 120, isDouble ? '×2 CLEAR!' : '');
      addSpecialCharge(state, 'drop');
      addFeverCharge(state, RULES.feverCharge.drop);
    } else {
      addFloat(state, state.layout.dishDrop.x + state.layout.dishDrop.w / 2, state.layout.dishDrop.y + 110, 'Cleared', '#7A6F68', 16);
    }
    spawnParticles(state, state.layout.dishDrop.x + state.layout.dishDrop.w / 2, state.layout.dishDrop.y + 52, isDouble ? 14 : 6, 'star', '#4F8A6E');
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
    for (const g of state.queue) g.hearts = Math.min(g.maxHearts, g.hearts + 2);
    for (const t of state.tables) if (t.group) t.hearts = Math.min(t.maxHearts, t.hearts + 2);
  } else if (ch.special.id === 'hospitality') {
    for (const g of state.queue) g.hearts = g.maxHearts;
    for (const t of state.tables) if (t.group) t.hearts = t.maxHearts;
  }

  state.events.push({ type: 'special', text: ch.special.name });
  spawnConfetti(state, state.waitress.x, state.waitress.y - 60, 26);
  return true;
}
