import { GUEST_TYPES, HEART_DRAIN, MENU, RULES } from '../core/config.ts';
import type { GameState, GuestTypeId, SeenTips, TableColor } from '../core/types.ts';
import {
  awardScore,
  addFloat,
  beginTask,
  closeOrderDialog,
  completeCleaningTask,
  finishTask,
  grantPoints,
  holdPose,
  reconcileCurrentAction,
  reconcileOrphanedHands,
  restoreHearts,
  sayLine,
  shiftQueueTargets,
  spawnParticles,
} from './actions.ts';
import { breakCombo, isSignatureBonusActive, updateComboAndFever } from './combo.ts';
import { expireChekiOffer, rollChekiOffer, updateChekiState } from './cheki.ts';
import { createGuestMember } from './guestAppearance.ts';
import { enqueueKitchenTicket, purgeTableFromKitchen, updateKitchen } from './kitchen.ts';
import { computeWalkPath } from './pathing.ts';
import {
  cosmeticRand,
  cosmeticRange,
  pickWeighted,
  rand,
  randChoice,
  randInt,
  randRange,
  samplePacing,
} from './rng.ts';
import { computeStars } from './scoring.ts';
import { nextUid } from './state.ts';
import { updateStageOffer, updateStagePerformance } from './stage.ts';
import { updateTableFlourishesAndAccent, updateTablesidePrompt } from './tableside.ts';

export { computeStars };

function pickWalkDirection(vx: number, vy: number): { dir: string; anim: string; flipX: boolean } {
  const angle = Math.atan2(vy, vx);
  const octant = Math.round(angle / (Math.PI / 4));
  const key = ((octant % 8) + 8) % 8;
  switch (key) {
    case 0: return { dir: 'E', anim: 'walk_e', flipX: false };
    case 1: return { dir: 'SE', anim: 'walk_se', flipX: false };
    case 2: return { dir: 'S', anim: 'walk_s', flipX: false };
    case 3: return { dir: 'SW', anim: 'walk_se', flipX: true };
    case 4: return { dir: 'W', anim: 'walk_e', flipX: true };
    case 5: return { dir: 'NW', anim: 'walk_ne', flipX: true };
    case 6: return { dir: 'N', anim: 'walk_n', flipX: false };
    case 7: return { dir: 'NE', anim: 'walk_ne', flipX: false };
    default: return { dir: 'S', anim: 'walk_s', flipX: false };
  }
}

function pickReorderSeatIndices(size: number): number[] {
  if (size <= 1) return [0];
  if (size <= 3) return [randInt(0, size - 1)];
  const first = randInt(0, size - 1);
  let second = randInt(0, size - 1);
  let guard = 0;
  while (second === first && guard++ < 12) {
    second = randInt(0, size - 1);
  }
  return first === second ? [first] : [first, second].sort((a, b) => a - b);
}

export function spawnGroup(state: GameState): boolean {
  const lv = state.level;
  if (state.queue.length >= lv.maxQueue) return false;

  const maxSeat = Math.max(2, ...state.tables.map((t) => t.seats));
  const eligibleWeights: Partial<Record<GuestTypeId, number>> = {};
  for (const [k, w] of Object.entries(lv.weights) as Array<[GuestTypeId, number]>) {
    const spec = GUEST_TYPES[k];
    if (spec && w > 0 && spec.size[0] <= maxSeat) {
      eligibleWeights[k] = w;
    }
  }
  if (Object.keys(eligibleWeights).length === 0) return false;

  const typeKey = pickWeighted(eligibleWeights);
  const spec = GUEST_TYPES[typeKey];
  const minS = Math.min(spec.size[0], maxSeat);
  const maxS = Math.min(spec.size[1], maxSeat);
  const size = randInt(minS, Math.max(minS, maxS));
  const members = Array.from({ length: size }, (_, idx) => createGuestMember(typeKey, idx, size));

  const fitColors: TableColor[] = [];
  for (const t of state.tables) {
    if (t.seats >= size && !fitColors.includes(t.color)) {
      fitColors.push(t.color);
    }
  }
  const colorTag: TableColor = fitColors.length ? randChoice(fitColors) : 'crimson';
  const slot = state.layout.queueSlots[state.queue.length];

  state.queue.push({
    id: nextUid(),
    typeKey,
    spec,
    size,
    members,
    colorTag,
    x: state.layout.door.x,
    y: state.layout.door.y,
    targetX: slot.x,
    targetY: slot.y,
    hearts: spec.hearts,
    maxHearts: spec.hearts,
    bobSeed: rand() * Math.PI * 2,
    favoriteId: spec.hasFavorite ? randChoice(lv.mains) : null,
  });

  state.events.push({ type: 'arrival' });
  return true;
}

export function handleWalkout(state: GameState, x: number, y: number): boolean {
  state.walkouts += 1;
  state.cleanServeStreak = 0;
  state.reputation = Math.max(0, state.reputation - 1);
  breakCombo(state);
  state.hitFlashTimer = 0.42;
  state.shakeTimer = Math.max(state.shakeTimer, 0.22);
  state.shakeMag = Math.max(state.shakeMag, 6);
  grantPoints(state, RULES.score.walkout, 0, x, y, '-1♥', false);
  holdPose(state, 'worried', 0.8);
  sayLine(state, 'walkout', 1.3);
  state.events.push({ type: 'angry' });

  if (state.reputation <= 0) {
    state.phase = 'ended';
    state.finalStars = 0;
    state.tablesidePrompt = null;
    state.tableAccent = null;
    state.tableFlourishes = [];
    state.orderDialog = null;
    state.activeHoldTarget = null;
    state.stageOffer = null;
    state.stagePerf = null;
    state.waitress.cleaning = null;
    state.waitress.cheki = null;
    state.chekiHoldTableId = null;
    state.chekiPrints = [];
    state.events.push({ type: 'stage_end', flag: false, value: 0 });
    return true;
  }
  return false;
}

export function updateParticlesAndEffects(state: GameState, dt: number): void {
  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i];
    ft.y += ft.vy * dt;
    ft.vy *= Math.max(0, 1 - dt * 1.4);
    ft.life -= dt;
    if (ft.life <= 0) state.floatingTexts.splice(i, 1);
  }
  for (let i = state.tapRipples.length - 1; i >= 0; i--) {
    const rp = state.tapRipples[i];
    rp.life -= dt;
    if (rp.life <= 0) state.tapRipples.splice(i, 1);
  }
  for (let i = state.skippedMarkers.length - 1; i >= 0; i--) {
    const sm = state.skippedMarkers[i];
    sm.y -= 18 * dt;
    sm.life -= dt;
    if (sm.life <= 0) state.skippedMarkers.splice(i, 1);
  }
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'pepper' || p.kind === 'glaze') {
      p.vy += 240 * dt;
    }
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
  for (let i = state.confetti.length - 1; i >= 0; i--) {
    const cf = state.confetti[i];
    cf.x += cf.vx * dt;
    cf.y += cf.vy * dt;
    cf.vy += 420 * dt;
    cf.rot += cf.vrot * dt;
    cf.life -= dt;
    if (cf.life <= 0) state.confetti.splice(i, 1);
  }
}

export function spawnFloorSpill(state: GameState, anchorIdx?: number): boolean {
  const anchors = state.layout.floorSpillAnchors;
  if (!anchors.length) return false;

  const used = new Set(state.floorSpills.map((s) => s.anchorIndex));
  let chosenIdx = anchorIdx;
  if (chosenIdx === undefined || !anchors[chosenIdx] || used.has(chosenIdx)) {
    const candidates = anchors
      .map((a, idx) => ({ a, idx }))
      .filter(({ a, idx }) => !used.has(idx) && Math.hypot(state.waitress.x - a.x, state.waitress.y - a.y) >= 90);
    if (!candidates.length) return false;
    chosenIdx = randChoice(candidates).idx;
  }
  const anchor = anchors[chosenIdx];
  const sp = {
    id: nextUid(),
    anchorIndex: chosenIdx,
    x: anchor.x,
    y: anchor.y,
    stand: anchor.stand,
    cleanProgress: 0,
    lifeLeft: RULES.floorSpillLifetime,
    maxLife: RULES.floorSpillLifetime,
    kind: randChoice(['coffee', 'syrup', 'tea'] as const),
  };
  state.floorSpills.push(sp);
  state.floorSpillsSpawnedCount += 1;
  state.floorSpillCooldown = 48;
  state.waitress.activePath = [];
  state.waitress.activePathKey = '';
  addFloat(state, sp.x, sp.y - 26, 'FLOOR SPILL!', '#B87A14', 16, true);
  state.events.push({ type: 'spill_spawn', x: sp.x, y: sp.y });
  return true;
}

export function updateSimulation(state: GameState, rawDt: number, seenTips?: SeenTips): void {
  // Smooth rolling score odometer
  if (state.displayScore !== state.score) {
    const diff = state.score - state.displayScore;
    const step = Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * Math.min(1, rawDt * 12)));
    state.displayScore += step;
    if (Math.sign(state.score - state.displayScore) !== Math.sign(diff)) {
      state.displayScore = state.score;
    }
  }

  if (state.phase === 'paused' || state.phase === 'ended') {
    updateParticlesAndEffects(state, rawDt);
    return;
  }

  if (state.hitStopTimer > 0) {
    state.hitStopTimer = Math.max(0, state.hitStopTimer - rawDt);
    updateParticlesAndEffects(state, rawDt * 0.2);
    return;
  }

  if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - rawDt);
  if (state.hitFlashTimer > 0) state.hitFlashTimer = Math.max(0, state.hitFlashTimer - rawDt);

  // Countdown: 3.. 2.. 1.. OPEN!
  if (state.phase === 'countdown') {
    state.countdown -= rawDt;
    const num = Math.ceil(state.countdown);
    if (num !== state.lastCountNum && num >= 1 && num <= 3) {
      state.lastCountNum = num;
      state.events.push({ type: 'countdown', flag: false });
      state.events.push({ type: 'banner', text: String(num) });
    }
    if (state.countdown <= 0) {
      state.phase = 'playing';
      state.events.push({ type: 'countdown', flag: true });
      state.events.push({ type: 'banner', text: 'OPEN!' });
      spawnGroup(state);
    }
    return;
  }

  // Full room freeze while a valid Stage performance is underway!
  if (state.stagePerf) {
    updateStagePerformance(state, rawDt);
    updateParticlesAndEffects(state, rawDt);
    return;
  }

  // Classic 6-tap prompt uses 0.25x bullet-time; Multi-Guest Order Dialog uses 0.7x gentle slow-mo!
  updateTablesidePrompt(state, rawDt);
  const speedScale = state.qaMode ? 1.5 : 1.0;
  const dt =
    rawDt *
    (state.tablesidePrompt
      ? RULES.tablesideSlowMo
      : speedScale * (state.orderDialog ? RULES.orderDialogSlowMo : 1.0));

  // Continuous service clock runs through BOTH 'playing' and 'closing' (never pause/countdown/ended).
  state.serviceElapsed += dt;
  updateTableFlourishesAndAccent(state, dt);

  const ch = state.character;
  const lv = state.level;
  const w = state.waitress;
  const heartsFrozen = state.feverTimer > 0 || (ch.feverBonus.id === 'hospitality' && state.peakHourTimer > 0);

  if (state.specialCharge >= 100 && state.specialTimer <= 0) {
    state.shiftMetrics.specialReadyUnusedSeconds += dt;
  }

  if (w.slipTimer > 0) w.slipTimer = Math.max(0, w.slipTimer - dt);
  if (w.slipImmunityTimer > 0) w.slipImmunityTimer = Math.max(0, w.slipImmunityTimer - dt);

  // Close stale order dialog if its table vanished or changed state
  if (state.orderDialog) {
    const dtbl = state.tables.find((t) => t.id === state.orderDialog!.tableId);
    if (!dtbl || (dtbl.state !== 'ready_order' && dtbl.state !== 'ready_reorder')) {
      closeOrderDialog(state);
    }
  }

  // Phase clock & arrivals
  if (state.phase === 'playing') {
    state.elapsed += dt;
    state.timeLeft = Math.max(0, lv.duration - state.elapsed);
    const prog = state.elapsed / Math.max(1, lv.duration);

    updateStageOffer(state, dt);

    state.spawnTimer -= dt * (state.peakHourTimer > 0 ? RULES.peakHourSpawnMult : 1.0);
    if (state.spawnTimer <= 0 && state.queue.length < lv.maxQueue) {
      spawnGroup(state);
      state.spawnTimer = samplePacing(lv.pacing, prog) * randRange(0.86, 1.12);
    }
    if (state.timeLeft <= 0) {
      state.phase = 'closing';
      state.stageOffer = null;
      reconcileCurrentAction(state, false);
      state.closingLeft = state.qaMode ? 14 : RULES.closingGrace;
      state.events.push({ type: 'closing' });
      state.events.push({ type: 'banner', text: 'LAST ORDERS!' });
    }
  } else if (state.phase === 'closing') {
    state.closingLeft -= dt;
    const anyLeft =
      state.queue.length > 0 ||
      state.tables.some((t) => t.group !== null) ||
      state.walkingGuests.some((wg) => wg.kind === 'to_seat');
    if (!anyLeft || state.closingLeft <= 0) {
      state.phase = 'ended';
      state.tablesidePrompt = null;
      state.tableAccent = null;
      state.tableFlourishes = [];
      state.orderDialog = null;
      state.activeHoldTarget = null;
      state.stageOffer = null;
      state.stagePerf = null;
      w.cleaning = null;
      w.cheki = null;
      state.chekiHoldTableId = null;
      state.chekiPrints = [];
      state.finalStars = computeStars(state.score, lv, true);
      state.starsReached = state.finalStars;
      state.events.push({
        type: 'stage_end',
        flag: state.finalStars >= RULES.unlockMinStars,
        value: state.finalStars,
      });
      return;
    }
  }

  if (state.specialTimer > 0) {
    state.specialTimer = Math.max(0, state.specialTimer - dt);
  } else {
    state.specialCharge = Math.min(100, state.specialCharge + (dt / RULES.rushCooldown) * 100);
  }
  updateComboAndFever(state, dt);

  // Queue guests
  for (let i = state.queue.length - 1; i >= 0; i--) {
    const g = state.queue[i];
    const dx = g.targetX - g.x;
    const dy = g.targetY - g.y;
    const d = Math.hypot(dx, dy);
    if (d > 2) {
      const step = Math.min(d, RULES.guestSpeed * dt);
      g.x += (dx / d) * step;
      g.y += (dy / d) * step;
    }
    if (!heartsFrozen) {
      const secPerHeart = HEART_DRAIN.queue * g.spec.patience * ch.stats.patience * lv.drainScale;
      g.hearts -= dt / secPerHeart;
    }
    if (g.hearts <= 0) {
      if (state.selectedQueueId === g.id) state.selectedQueueId = null;
      state.queue.splice(i, 1);
      shiftQueueTargets(state);
      if (handleWalkout(state, state.layout.queueZone.x + state.layout.queueZone.w / 2, g.y - 24)) return;
    }
  }

  // Walking guests
  for (let i = state.walkingGuests.length - 1; i >= 0; i--) {
    const wg = state.walkingGuests[i];
    const dx = wg.targetX - wg.x;
    const dy = wg.targetY - wg.y;
    const dist = Math.hypot(dx, dy);
    wg.phase += dt * 10;
    if (dist <= 6) {
      if (wg.kind === 'to_seat') {
        const tbl = state.tables.find((t) => t.id === wg.tableId);
        if (tbl && tbl.state === 'walking_in') {
          tbl.state = 'browsing';
          tbl.menuTimer = randRange(wg.group.spec.menu[0], wg.group.spec.menu[1]) * RULES.menuBrowseScale;
        }
      }
      state.walkingGuests.splice(i, 1);
    } else {
      const step = Math.min(dist, RULES.guestSpeed * 1.18 * dt);
      wg.x += (dx / dist) * step;
      wg.y += (dy / dist) * step;
    }
  }

  // Flying tickets arriving at Kitchen Pass
  for (let i = state.flyingTickets.length - 1; i >= 0; i--) {
    const tk = state.flyingTickets[i];
    tk.t += dt;
    if (tk.t >= tk.dur) {
      enqueueKitchenTicket(state, tk.payload);
      spawnParticles(state, tk.tx, tk.ty, 4, 'sparkle', '#E3B04B');
      state.flyingTickets.splice(i, 1);
    }
  }

  // Flying gold coins
  for (let i = state.flyingCoins.length - 1; i >= 0; i--) {
    const fc = state.flyingCoins[i];
    fc.t += dt;
    if (fc.t >= fc.dur) {
      state.flyingCoins.splice(i, 1);
    }
  }

  // Realistic 2-Window Kitchen Pass
  updateKitchen(state, dt);

  // Table lifecycle & Table Spills (Stages 4–10)
  for (const tbl of state.tables) {
    if (tbl.pulseTimer > 0) tbl.pulseTimer = Math.max(0, tbl.pulseTimer - dt);
    if (tbl.squashTimer > 0) tbl.squashTimer = Math.max(0, tbl.squashTimer - dt);
    if (tbl.reactionTimer > 0) tbl.reactionTimer = Math.max(0, tbl.reactionTimer - dt);
    if (tbl.chekiFlashTimer > 0) tbl.chekiFlashTimer = Math.max(0, tbl.chekiFlashTimer - dt);

    if (tbl.state === 'browsing') {
      tbl.menuTimer -= dt;
      if (tbl.menuTimer <= 0) {
        tbl.state = 'ready_order';
        tbl.pulseTimer = 0.35;
        tbl.squashTimer = 0.18;
      }
    } else if (
      tbl.state === 'ready_order' ||
      tbl.state === 'ready_reorder' ||
      tbl.state === 'ready_cheki' ||
      tbl.state === 'waiting_food' ||
      tbl.state === 'ready_check'
    ) {
      const orderingThisTable = state.orderDialog?.tableId === tbl.id;
      const holdingChekiThisTable = Boolean(w.cheki?.tableId === tbl.id && w.cheki.holding);
      if (!heartsFrozen && !orderingThisTable && !holdingChekiThisTable && tbl.group) {
        const baseSec =
          tbl.state === 'waiting_food'
            ? HEART_DRAIN.waiting
            : tbl.state === 'ready_check'
              ? HEART_DRAIN.check
              : HEART_DRAIN.ready;
        const secPerHeart = baseSec * tbl.group.spec.patience * ch.stats.patience * lv.drainScale;
        const prevHearts = tbl.hearts;
        tbl.hearts -= dt / secPerHeart;
        if (
          prevHearts >= 1.5 &&
          tbl.hearts < 1.5 &&
          tbl.hearts > 0 &&
          state.serviceElapsed - state.lastUrgentSfxAt >= 5.0
        ) {
          state.lastUrgentSfxAt = state.serviceElapsed;
          state.events.push({ type: 'urgent_table', x: tbl.x, y: tbl.y });
        }
      }
      if (tbl.state === 'ready_cheki' && !holdingChekiThisTable) {
        tbl.chekiOfferTimer -= dt;
        if (tbl.chekiOfferTimer <= 0) {
          expireChekiOffer(state, tbl);
          continue;
        }
      }
      if (tbl.hearts <= 0) {
        purgeTableFromKitchen(state, tbl.id);
        if (state.orderDialog?.tableId === tbl.id) closeOrderDialog(state);
        if (w.cheki?.tableId === tbl.id) {
          w.cheki = null;
          state.chekiHoldTableId = null;
        }
        const tx = tbl.x;
        const ty = tbl.y;
        tbl.state = 'empty';
        tbl.group = null;
        tbl.orderItemId = null;
        tbl.billAmount = 0;
        tbl.colorMatched = false;
        tbl.flairTipMult = 1.0;
        tbl.flairQuality = 'none';
        tbl.reactionTimer = 0;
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
        reconcileOrphanedHands(state);
        reconcileCurrentAction(state, true);
        if (handleWalkout(state, tx, ty - 56)) return;
      }
    } else if (tbl.state === 'eating' && tbl.group) {
      if (tbl.orderItemId && MENU[tbl.orderItemId].hot && cosmeticRand() < dt * 2.2) {
        spawnParticles(state, tbl.x + cosmeticRange(-8, 8), tbl.y - 12, 1, 'steam', 'rgba(255,250,240,0.7)');
      }

      // Optional Table Spill roll during mid-meal (Stages 4–10, never during closing!)
      const eatProg = 1 - tbl.eatTimer / Math.max(0.1, tbl.eatDuration);
      if (
        state.phase === 'playing' &&
        !tbl.hadSpillThisVisit &&
        !tbl.spill &&
        lv.tableSpillChance > 0 &&
        eatProg >= 0.22 &&
        eatProg <= 0.55 &&
        tbl.eatTimer >= 4.2
      ) {
        const activeSpills = state.tables.filter((t) => t.spill !== null).length;
        if (activeSpills < lv.maxActiveTableSpills && rand() < dt * lv.tableSpillChance * 0.45) {
          const left = Math.max(4, tbl.eatTimer);
          tbl.spill = {
            progress: 0,
            timer: left,
            maxTimer: left,
            kind: randChoice(['coffee', 'sauce', 'drink']),
          };
          tbl.hadSpillThisVisit = true;
          addFloat(state, tbl.x, tbl.y - 68, 'SPILL!', '#B87A14', 17, true);
          state.events.push({ type: 'spill_spawn', x: tbl.x, y: tbl.y });
        }
      }

      // Uncleaned table spill slowly drains extra patience; pause meal timer while actively scrubbing
      const activelyCleaningThis = Boolean(
        tbl.spill &&
          w.cleaning?.kind === 'table_spill' &&
          w.cleaning.targetId === tbl.id &&
          w.cleaning.active,
      );
      if (tbl.spill && !activelyCleaningThis) {
        if (!heartsFrozen) tbl.hearts = Math.max(0.25, tbl.hearts - dt * 0.14);
        tbl.spill.timer = Math.max(0, tbl.spill.timer - dt);
      }

      if (!activelyCleaningThis) {
        tbl.eatTimer -= dt;
      }
      if (tbl.eatTimer <= 0) {
        if (tbl.spill) {
          tbl.spill = null;
          tbl.spillPenaltyApplied = true;
          tbl.hearts = Math.max(0.5, tbl.hearts - 1.0);
          state.shiftMetrics.tableSpillsMissed += 1;
          awardScore(state, {
            base: RULES.score.tableSpillPenalty,
            x: tbl.x,
            y: tbl.y - 72,
            multMode: 'flat',
            customLabel: `MESSY TABLE ${RULES.score.tableSpillPenalty}`,
            color: '#C41E2A',
            size: 16,
            isStamp: true,
          });
          if (w.cleaning?.kind === 'table_spill' && w.cleaning.targetId === tbl.id) {
            w.cleaning = null;
            w.currentAction = null;
            state.activeHoldTarget = null;
          }
          reconcileCurrentAction(state, false);
        }

        const canReorder = lv.allowReorders && tbl.reordersDone < tbl.group.spec.maxReorders;
        const forceChekiNow =
          state.forceCheki && lv.chekiOffersMax > 0 && state.chekiOffersTriggered < lv.chekiOffersMax;
        if (canReorder && (rand() < tbl.group.spec.reorder || forceChekiNow)) {
          if (!rollChekiOffer(state, tbl)) {
            tbl.state = 'ready_reorder';
            tbl.reordersDone += 1;
            tbl.orderedSeatIndices = [];
            tbl.reorderSeatIndices = pickReorderSeatIndices(tbl.group.size);
            restoreHearts(tbl, 1.6);
            tbl.pulseTimer = 0.4;
            state.events.push({ type: 'reorder' });
            spawnParticles(state, tbl.x, tbl.y - 44, 6, 'star', '#E3B04B');
          }
        } else {
          tbl.state = 'ready_check';
          tbl.pulseTimer = 0.35;
        }
      }
    }
  }

  // Rare Floor Spills (Stages 7–10, never during closing)
  if (
    state.phase === 'playing' &&
    lv.floorSpillMaxPerShift > 0 &&
    state.floorSpillsSpawnedCount < lv.floorSpillMaxPerShift &&
    state.floorSpills.length < 1
  ) {
    state.floorSpillCooldown -= dt;
    if (state.floorSpillCooldown <= 0 && rand() < (lv.floorSpillChancePerMin / 60) * dt) {
      spawnFloorSpill(state);
    }
  }

  for (let i = state.floorSpills.length - 1; i >= 0; i--) {
    const sp = state.floorSpills[i];
    const activelyCleaningThis =
      w.cleaning?.kind === 'floor_spill' && w.cleaning.targetId === sp.id && w.cleaning.active;
    if (!activelyCleaningThis) {
      sp.lifeLeft -= dt;
    }

    // Center-overlap safety fallback (normal movement routes around spill obstacles via pathing.ts)
    if (
      w.moving &&
      w.slipTimer <= 0 &&
      w.slipImmunityTimer <= 0 &&
      !(w.currentAction?.type === 'clean_floor_spill' && w.currentAction.targetId === sp.id) &&
      Math.hypot(w.x - sp.x, w.y - sp.y) <= 20
    ) {
      w.slipTimer = RULES.slipDuration;
      w.slipImmunityTimer = RULES.slipImmunityDuration;
      state.shiftMetrics.floorSlips += 1;
      addFloat(state, w.x, w.y - 94, 'WHOA! SLIP!', '#C41E2A', 17, true);
      state.shakeTimer = Math.max(state.shakeTimer, 0.14);
      state.shakeMag = Math.max(state.shakeMag, 3.5);
      state.events.push({ type: 'slip', x: w.x, y: w.y });
    }

    if (sp.lifeLeft <= 0) {
      state.floorSpills.splice(i, 1);
      w.activePath = [];
      w.activePathKey = '';
      state.shiftMetrics.floorSpillsMissed += 1;
      awardScore(state, {
        base: RULES.score.floorSpillPenalty,
        x: sp.x,
        y: sp.y - 24,
        multMode: 'flat',
        customLabel: `SLIP HAZARD ${RULES.score.floorSpillPenalty}`,
        color: '#C41E2A',
        size: 16,
        isStamp: true,
      });
      if (w.cleaning?.kind === 'floor_spill' && w.cleaning.targetId === sp.id) {
        w.cleaning = null;
        w.currentAction = null;
        state.activeHoldTarget = null;
      }
      reconcileCurrentAction(state, false);
    }
  }

  // Waitress speech & linger pose timers
  if (w.speech) {
    w.speech.timer -= dt;
    if (w.speech.timer <= 0) w.speech = null;
  }
  if (!w.cleaning && !w.cheki && !state.orderDialog && w.poseTimer > 0) {
    w.poseTimer -= dt;
    if (w.poseTimer <= 0) w.poseAnim = null;
  }

  // Active Hold-to-Clean tick (zero decay when released; animation freezes cleanly!)
  if (w.cleaning) {
    const c = w.cleaning;
    let valid = w.hands.length < RULES.handSlots;
    let curProgress = 0;
    let baseDuration: number = RULES.busCleanDuration;
    let fxX = w.x;
    let fxY = w.y - 24;

    if (c.kind === 'table_dirty') {
      const tbl = state.tables.find((t) => t.id === c.targetId);
      if (!tbl || tbl.state !== 'dirty') valid = false;
      else {
        curProgress = tbl.cleanProgress;
        const guestCount = tbl.dirtyGuestCount > 0 ? tbl.dirtyGuestCount : tbl.seats;
        const reduction =
          guestCount >= 3 ? RULES.cleanLargePartyReduction : RULES.cleanSmallPartyReduction;
        baseDuration = Math.max(RULES.minTableCleanDuration, RULES.busCleanDuration - reduction);
        fxX = tbl.x;
        fxY = tbl.y;
      }
    } else if (c.kind === 'table_spill') {
      const tbl = state.tables.find((t) => t.id === c.targetId);
      if (!tbl || !tbl.spill) valid = false;
      else {
        curProgress = tbl.spill.progress;
        const guestCount = tbl.group?.size ?? tbl.seats;
        const reduction =
          guestCount >= 3 ? RULES.cleanLargePartyReduction : RULES.cleanSmallPartyReduction;
        baseDuration = Math.max(RULES.minTableCleanDuration, RULES.tableSpillCleanDuration - reduction);
        fxX = tbl.x;
        fxY = tbl.y;
      }
    } else {
      const sp = state.floorSpills.find((s) => s.id === c.targetId);
      if (!sp) valid = false;
      else {
        curProgress = sp.cleanProgress;
        baseDuration = RULES.floorSpillCleanDuration;
        fxX = sp.x;
        fxY = sp.y;
      }
    }

    if (!valid) {
      w.cleaning = null;
      w.currentAction = null;
      state.activeHoldTarget = null;
    } else {
      c.active = Boolean(
        state.activeHoldTarget &&
          state.activeHoldTarget.kind === c.kind &&
          state.activeHoldTarget.targetId === c.targetId,
      );
      w.moving = false;

      if (c.active) {
        const hannaCleanMult = ch.feverBonus.id === 'express_clean' && isSignatureBonusActive(state) ? 0.5 : 1.0;
        const effectiveDur = Math.max(0.15, baseDuration * ch.stats.busTime * hannaCleanMult);
        const nextProgress = Math.min(1.0, curProgress + dt / effectiveDur);
        c.animPhase += dt;
        c.scrubSfxTimer -= dt;
        if (c.scrubSfxTimer <= 0) {
          c.scrubSfxTimer = 0.26;
          state.events.push({ type: 'scrub_tick', x: fxX, y: fxY });
          const color = ch.id === 'hanna' ? '#F6C95B' : ch.id === 'iris' ? '#EA7484' : '#4F8A6E';
          const kind = ch.id === 'wai' ? 'heart' : ch.id === 'iris' ? 'star' : 'sparkle';
          spawnParticles(state, fxX + cosmeticRange(-16, 16), fxY + cosmeticRange(-8, 6), 2, kind, color);
        }

        if (c.kind === 'table_dirty') {
          const tbl = state.tables.find((t) => t.id === c.targetId)!;
          tbl.cleanProgress = nextProgress;
        } else if (c.kind === 'table_spill') {
          const tbl = state.tables.find((t) => t.id === c.targetId)!;
          if (tbl.spill) tbl.spill.progress = nextProgress;
        } else {
          const sp = state.floorSpills.find((s) => s.id === c.targetId)!;
          sp.cleanProgress = nextProgress;
        }

        if (nextProgress >= 1.0) {
          completeCleaningTask(state, c.kind, c.targetId, seenTips);
        }
      }
    }
  } else if (w.cheki) {
    w.moving = false;
  } else if (w.currentAction && !state.orderDialog) {
    // Direct single-target steering & 8-dir walk animation
    if (w.taskTimer > 0) {
      w.moving = false;
      w.taskTimer -= dt;
      if (w.taskTimer <= 0) {
        w.taskTimer = 0;
        const done = w.currentAction;
        w.currentAction = null;
        w.activePath = [];
        w.activePathKey = '';
        finishTask(state, done, seenTips);
      }
    } else {
      const target = w.currentAction;
      const key = String(target.uid);
      if (w.activePathKey !== key || w.activePath.length === 0) {
        const ignore = new Set<number>();
        if (
          (target.type === 'take_order' ||
            target.type === 'take_cheki' ||
            target.type === 'serve_food' ||
            target.type === 'collect_check' ||
            target.type === 'bus_table' ||
            target.type === 'clean_table_spill') &&
          typeof target.targetId === 'number'
        ) {
          ignore.add(target.targetId);
        }
        const ignoreSpills =
          target.type === 'clean_floor_spill' && typeof target.targetId === 'number'
            ? new Set<number>([target.targetId])
            : undefined;
        w.activePath = computeWalkPath(
          state.layout,
          state.tables,
          { x: w.x, y: w.y },
          { x: target.x, y: target.y },
          ignore,
          state.floorSpills,
          ignoreSpills,
        );
        w.activePathKey = key;
      }

      const finalDist = Math.hypot(target.x - w.x, target.y - w.y);
      if (finalDist <= 8) {
        w.x = target.x;
        w.y = target.y;
        w.moving = false;
        w.activePath = [];
        w.activePathKey = '';
        beginTask(state, target);
      } else {
        const rushMult = state.specialTimer > 0 ? RULES.rushSpeedMult : 1.0;
        const slipMult = w.slipTimer > 0 ? RULES.slipSpeedMult : 1.0;
        const speedMult = ch.stats.speed * rushMult * slipMult;
        const speed = RULES.baseSpeed * speedMult;
        let budget = speed * dt;

        w.poseAnim = null;
        w.poseTimer = 0;
        w.moving = true;

        let lastDx = 0;
        let lastDy = 0;
        while (budget > 0 && w.activePath.length > 0) {
          const wp = w.activePath[0];
          const dx = wp.x - w.x;
          const dy = wp.y - w.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= 0.001) {
            w.activePath.shift();
            continue;
          }
          lastDx = dx;
          lastDy = dy;
          if (dist <= budget) {
            w.x = wp.x;
            w.y = wp.y;
            budget -= dist;
            w.activePath.shift();
          } else {
            w.x += (dx / dist) * budget;
            w.y += (dy / dist) * budget;
            budget = 0;
          }
        }

        if (Math.hypot(target.x - w.x, target.y - w.y) <= 8) {
          w.x = target.x;
          w.y = target.y;
          w.moving = false;
          w.activePath = [];
          w.activePathKey = '';
          beginTask(state, target);
        } else if (Math.hypot(lastDx, lastDy) > 0.001) {
          const wd = pickWalkDirection(lastDx, lastDy);
          w.dir = wd.dir;
          w.anim = wd.anim;
          w.flipX = wd.flipX;
          w.walkPhase += dt * (speedMult > 1.3 ? 11.5 : 8.2);
        }

        w.dustTimer -= dt;
        if (w.moving && w.dustTimer <= 0) {
          w.dustTimer = speedMult > 1.3 ? 0.08 : 0.2;
          spawnParticles(
            state,
            w.x,
            w.y - 4,
            1,
            speedMult > 1.3 ? 'star' : 'dust',
            state.feverTimer > 0 ? '#EA7484' : speedMult > 1.3 ? '#E3B04B' : '#C9BCA9',
          );
        }
      }
    }
  } else {
    w.moving = false;
    w.activePath = [];
    w.activePathKey = '';
    w.walkPhase += dt * 2.2;
  }

  updateChekiState(state, dt);
  updateParticlesAndEffects(state, dt);
}
