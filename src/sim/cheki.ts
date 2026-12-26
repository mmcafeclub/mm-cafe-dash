import { RULES } from '../core/config.ts';
import type { GameState, TableState } from '../core/types.ts';
import {
  addFloat,
  awardScore,
  holdPose,
  reconcileCurrentAction,
  restoreHearts,
  sayLine,
  spawnParticles,
} from './actions.ts';
import { addFeverCharge, registerComboAction } from './combo.ts';
import { rand } from './rng.ts';
import { nextUid } from './state.ts';

export function hasActiveChekiOffer(state: GameState): boolean {
  return state.tables.some((t) => t.state === 'ready_cheki');
}

export function rollChekiOffer(state: GameState, tbl: TableState): boolean {
  if (!state.chekiEnabled || state.phase !== 'playing' || !tbl.group) return false;
  const lv = state.level;
  if (lv.chekiOffersMax <= 0 || state.chekiOffersTriggered >= lv.chekiOffersMax) return false;
  if (hasActiveChekiOffer(state) || state.stageOffer || state.stagePerf) return false;
  if (state.chekiQuietTimer > 0) return false;
  if (state.forceCheki) {
    if (state.timeLeft < 4) return false;
  } else if (state.timeLeft < 10) {
    return false;
  }

  const chance = state.forceCheki
    ? 1.0
    : tbl.group.size === 1
      ? lv.chekiSoloChance
      : tbl.group.size === 2
        ? lv.chekiPairChance
        : lv.chekiGroupChance;

  if (chance <= 0 || rand() >= chance) return false;

  tbl.state = 'ready_cheki';
  tbl.reordersDone += 1;
  tbl.chekiOfferDuration = RULES.chekiOfferDuration;
  tbl.chekiOfferTimer = RULES.chekiOfferDuration;
  tbl.chekiFocus = 0;
  tbl.chekiFlashTimer = 0;
  tbl.orderedSeatIndices = [];
  tbl.reorderSeatIndices = [];
  tbl.pulseTimer = 0.4;
  restoreHearts(tbl, 1.2);

  state.chekiOffersTriggered += 1;
  state.shiftMetrics.chekiOffersShown += 1;
  state.events.push({ type: 'cheki_offer', x: tbl.x, y: tbl.y });
  addFloat(state, tbl.x, tbl.y - 72, '📷 CHEKI?', '#7A1F4B', 17, true);
  spawnParticles(state, tbl.x, tbl.y - 40, 8, 'sparkle', '#F6C95B');
  return true;
}

export function beginChekiPose(state: GameState, tbl: TableState): boolean {
  if (tbl.state !== 'ready_cheki' || !tbl.group) return false;
  const w = state.waitress;
  w.taskTimer = 0;
  w.taskDuration = 0;
  w.moving = false;
  w.taskTargetX = tbl.x;
  w.taskTargetY = tbl.y;
  w.poseAnim = 'cheki_anticipate';
  w.poseTimer = 60;
  state.tableAccent = null;

  w.cheki = {
    tableId: tbl.id,
    holding: state.chekiTapMode || state.chekiHoldTableId === tbl.id,
    focusProgress: 0,
    wobbleTimer: 0,
    snapTimer: 0,
    animElapsed: 0,
  };
  tbl.chekiFocus = 0;
  return true;
}

export function resetChekiFocus(state: GameState, reason: 'drift' | 'release'): void {
  const w = state.waitress;
  if (!w.cheki) return;
  const tbl = state.tables.find((t) => t.id === w.cheki!.tableId);
  w.cheki.focusProgress = 0;
  if (tbl) tbl.chekiFocus = 0;

  if (reason === 'drift') {
    w.cheki.wobbleTimer = RULES.chekiWobbleCooldown;
    state.shiftMetrics.chekiDriftResets += 1;
    if (tbl) {
      state.events.push({ type: 'cheki_wobble', x: tbl.x, y: tbl.y });
      addFloat(state, tbl.x, tbl.y - 90, 'HOLD STILL!', '#C41E2A', 15, true);
    }
  } else {
    w.cheki.holding = false;
    state.chekiHoldTableId = null;
  }
}

export function expireChekiOffer(state: GameState, tbl: TableState): void {
  if (tbl.state !== 'ready_cheki') return;
  tbl.state = 'ready_check';
  tbl.chekiOfferTimer = 0;
  tbl.chekiFocus = 0;
  tbl.pulseTimer = 0.35;
  state.shiftMetrics.chekiOffersExpired += 1;
  state.chekiQuietTimer = RULES.chekiQuietCooldown;
  state.events.push({ type: 'cheki_expire', x: tbl.x, y: tbl.y });

  const w = state.waitress;
  if (w.cheki?.tableId === tbl.id) {
    w.cheki = null;
    w.currentAction = null;
    state.chekiHoldTableId = null;
    w.poseAnim = null;
    w.poseTimer = 0;
  }
  reconcileCurrentAction(state, false);
}

export function completeChekiPhoto(state: GameState, tbl: TableState): void {
  if (!tbl.group) return;
  const w = state.waitress;

  // Snapshot the exact seated party into a developing instant Polaroid print
  if (state.chekiPrints.length >= 2) {
    state.chekiPrints.shift();
  }
  state.chekiPrints.push({
    id: nextUid(),
    tableId: tbl.id,
    charId: state.character.id,
    guestType: tbl.group.typeKey,
    members: tbl.group.members.map((m) => ({ ...m })),
    tableColor: tbl.color,
    isVip: Boolean(tbl.group.spec.vip),
    size: tbl.group.size,
    startX: tbl.x,
    startY: tbl.y - 44,
    life: RULES.chekiPrintDuration,
    maxLife: RULES.chekiPrintDuration,
    tiltRad: (tbl.id % 2 === 0 ? 1 : -1) * 0.085,
  });

  // Flat photo reward (preserves existing billAmount, flairTipMult, and colorMatched untouched!)
  const awarded = awardScore(state, {
    base: RULES.score.cheki,
    x: tbl.x,
    y: tbl.y - 82,
    multMode: 'flat',
    customLabel: `📷 CHEKI! +${Math.round(RULES.score.cheki * state.character.stats.scoreMult)}`,
    color: '#7A1F4B',
    size: 20,
    isStamp: true,
    life: 1.35,
  });

  restoreHearts(tbl, 1.0);
  tbl.reactionTimer = 0.75;
  tbl.chekiFlashTimer = 0.42;
  tbl.chekiOfferTimer = 0;
  tbl.chekiFocus = 0;
  tbl.state = 'ready_check';
  tbl.pulseTimer = 0.38;

  registerComboAction(state, tbl.x, tbl.y - 54);
  addFeverCharge(state, RULES.feverCharge.cheki);

  state.shiftMetrics.chekiCompleted += 1;
  if (tbl.group.size === 1) state.shiftMetrics.chekiSoloCompleted += 1;
  else if (tbl.group.size === 2) state.shiftMetrics.chekiPairCompleted += 1;
  else state.shiftMetrics.chekiGroupCompleted += 1;
  state.shiftMetrics.chekiPointsEarned += awarded;

  state.chekiQuietTimer = RULES.chekiQuietCooldown;
  w.cheki = null;
  w.currentAction = null;
  state.chekiHoldTableId = null;
  holdPose(state, 'cheki_snap', 0.42);
  sayLine(state, 'serve', 1.1);
  spawnParticles(state, tbl.x, tbl.y - 26, 12, 'heart', '#EA7484');
  spawnParticles(state, tbl.x, tbl.y - 36, 10, 'sparkle', '#F6C95B');
  state.events.push({ type: 'cheki_snap', x: tbl.x, y: tbl.y, value: awarded });
}

export function updateChekiState(state: GameState, dt: number): void {
  if (state.chekiQuietTimer > 0) {
    state.chekiQuietTimer = Math.max(0, state.chekiQuietTimer - dt);
  }

  for (let i = state.chekiPrints.length - 1; i >= 0; i--) {
    state.chekiPrints[i].life -= dt;
    if (state.chekiPrints[i].life <= 0) {
      state.chekiPrints.splice(i, 1);
    }
  }

  const w = state.waitress;
  const c = w.cheki;
  if (!c) return;

  const tbl = state.tables.find((t) => t.id === c.tableId);
  if (!tbl || tbl.state !== 'ready_cheki' || !tbl.group) {
    w.cheki = null;
    w.currentAction = null;
    state.chekiHoldTableId = null;
    return;
  }

  c.holding = state.chekiTapMode || state.chekiHoldTableId === c.tableId;
  c.animElapsed += dt;

  if (c.wobbleTimer > 0) {
    c.wobbleTimer = Math.max(0, c.wobbleTimer - dt);
    c.focusProgress = 0;
    tbl.chekiFocus = 0;
    return;
  }

  if (!c.holding) {
    c.focusProgress = 0;
    tbl.chekiFocus = 0;
    return;
  }

  const prev = c.focusProgress;
  c.focusProgress = Math.min(1, c.focusProgress + dt / RULES.chekiHoldDuration);
  tbl.chekiFocus = c.focusProgress;

  for (const mark of [0.25, 0.5, 0.75]) {
    if (prev < mark && c.focusProgress >= mark) {
      state.events.push({ type: 'cheki_focus_tick', value: mark, x: tbl.x, y: tbl.y });
    }
  }

  if (c.focusProgress >= 1) {
    completeChekiPhoto(state, tbl);
  }
}
