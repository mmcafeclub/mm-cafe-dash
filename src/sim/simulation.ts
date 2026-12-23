import { GUEST_TYPES, HEART_DRAIN, MENU, RULES } from '../core/config.ts';
import type { GameState, GuestTypeId, LevelConfig, SeenTips, TableColor } from '../core/types.ts';
import {
  beginTask,
  finishTask,
  grantPoints,
  holdPose,
  reconcileOrphanedHands,
  restoreHearts,
  sayLine,
  shiftQueueTargets,
  spawnParticles,
} from './actions.ts';
import { breakCombo, updateComboAndFever } from './combo.ts';
import { createGuestMember } from './guestAppearance.ts';
import { enqueueKitchenTicket, purgeTableFromKitchen, updateKitchen } from './kitchen.ts';
import { nextUid } from './state.ts';
import { pickWeighted, rand, randChoice, randInt, randRange, samplePacing } from './rng.ts';
import { updateTablesidePrompt } from './tableside.ts';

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

export function computeStars(score: number, level: LevelConfig, survived: boolean): number {
  if (!survived) return 0;
  let earned = 0;
  for (let i = 0; i < 5; i++) {
    if (score >= level.stars[i]) earned = i + 1;
  }
  return earned;
}

export function spawnGroup(state: GameState): boolean {
  const lv = state.level;
  if (state.queue.length >= lv.maxQueue) return false;

  const maxSeat = Math.max(2, ...state.tables.map((t) => t.seats));
  // CRITICAL INVARIANT: never spawn a guest archetype whose minSize cannot fit any table in this level!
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

  // Pick a colorTag matching one of the tables that can actually seat this party size!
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

  // Update tableside prompt at real-time speed; bullet-time slows shift underneath!
  updateTablesidePrompt(state, rawDt);
  const speedScale = state.qaMode ? 1.5 : 1.0;
  const dt = rawDt * (state.tablesidePrompt ? RULES.tablesideSlowMo : speedScale);

  const ch = state.character;
  const lv = state.level;
  const heartsFrozen = (ch.special.id === 'hospitality' && state.specialTimer > 0) || state.feverTimer > 0;

  // Phase clock & arrivals
  if (state.phase === 'playing') {
    state.elapsed += dt;
    state.timeLeft = Math.max(0, lv.duration - state.elapsed);
    const prog = state.elapsed / Math.max(1, lv.duration);

    state.spawnTimer -= dt * (state.peakHourTimer > 0 ? RULES.peakHourSpawnMult : 1.0);
    if (state.spawnTimer <= 0 && state.queue.length < lv.maxQueue) {
      spawnGroup(state);
      state.spawnTimer = samplePacing(lv.pacing, prog) * randRange(0.86, 1.12);
    }
    if (state.timeLeft <= 0) {
      state.phase = 'closing';
      state.closingLeft = state.qaMode ? 10 : RULES.closingGrace;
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
      state.finalStars = computeStars(state.score, lv, true);
      state.events.push({ type: 'stage_end', flag: state.finalStars >= 1, value: state.finalStars });
      return;
    }
  }

  if (state.specialTimer > 0) state.specialTimer = Math.max(0, state.specialTimer - dt);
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
          tbl.menuTimer = randRange(wg.group.spec.menu[0], wg.group.spec.menu[1]);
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

  // Table lifecycle
  for (const tbl of state.tables) {
    if (tbl.pulseTimer > 0) tbl.pulseTimer = Math.max(0, tbl.pulseTimer - dt);
    if (tbl.squashTimer > 0) tbl.squashTimer = Math.max(0, tbl.squashTimer - dt);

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
      tbl.state === 'waiting_food' ||
      tbl.state === 'ready_check'
    ) {
      if (!heartsFrozen && tbl.group) {
        const baseSec =
          tbl.state === 'waiting_food'
            ? HEART_DRAIN.waiting
            : tbl.state === 'ready_check'
              ? HEART_DRAIN.check
              : HEART_DRAIN.ready;
        const secPerHeart = baseSec * tbl.group.spec.patience * ch.stats.patience * lv.drainScale;
        tbl.hearts -= dt / secPerHeart;
      }
      if (tbl.hearts <= 0) {
        purgeTableFromKitchen(state, tbl.id);
        // Remove queued actions targeting this walked-out table!
        state.waitress.actionQueue = state.waitress.actionQueue.filter(
          (a) => !(a.targetId === tbl.id && (a.type === 'take_order' || a.type === 'serve_food' || a.type === 'collect_check')),
        );
        if (
          state.waitress.currentAction &&
          state.waitress.currentAction.targetId === tbl.id &&
          state.waitress.currentAction.type !== 'bus_table'
        ) {
          state.waitress.currentAction = null;
          state.waitress.taskTimer = 0;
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
        reconcileOrphanedHands(state);
        if (handleWalkout(state, tx, ty - 56)) return;
      }
    } else if (tbl.state === 'eating' && tbl.group) {
      // Gentle rising steam on hot dishes!
      if (tbl.orderItemId && MENU[tbl.orderItemId].hot && rand() < dt * 2.2) {
        spawnParticles(state, tbl.x + randRange(-8, 8), tbl.y - 12, 1, 'steam', 'rgba(255,250,240,0.7)');
      }
      tbl.eatTimer -= dt;
      if (tbl.eatTimer <= 0) {
        const canReorder = lv.allowReorders && tbl.reordersDone < tbl.group.spec.maxReorders;
        if (canReorder && rand() < tbl.group.spec.reorder) {
          tbl.state = 'ready_reorder';
          tbl.reordersDone += 1;
          restoreHearts(tbl, 1.6);
          tbl.pulseTimer = 0.4;
          state.events.push({ type: 'reorder' });
          spawnParticles(state, tbl.x, tbl.y - 44, 6, 'star', '#E3B04B');
        } else {
          tbl.state = 'ready_check';
          tbl.pulseTimer = 0.35;
        }
      }
    }
  }

  // Waitress movement & 8-dir animation
  const w = state.waitress;
  if (w.speech) {
    w.speech.timer -= dt;
    if (w.speech.timer <= 0) w.speech = null;
  }
  if (w.poseTimer > 0) {
    w.poseTimer -= dt;
    if (w.poseTimer <= 0) w.poseAnim = null;
  }

  if (!w.currentAction && w.actionQueue.length > 0) {
    w.currentAction = w.actionQueue.shift()!;
  }

  if (w.currentAction) {
    if (w.taskTimer > 0) {
      w.moving = false;
      w.taskTimer -= dt;
      if (w.taskTimer <= 0) {
        w.taskTimer = 0;
        const done = w.currentAction;
        w.currentAction = null;
        finishTask(state, done, seenTips);
      }
    } else {
      const dx = w.currentAction.x - w.x;
      const dy = w.currentAction.y - w.y;
      const dist = Math.hypot(dx, dy);
      const rushMult = ch.special.id === 'rush' && state.specialTimer > 0 ? 1.55 : 1.0;
      const feverMult = state.feverTimer > 0 ? RULES.feverSpeedMult : 1.0;
      const speedMult = ch.stats.speed * rushMult * feverMult;
      const speed = RULES.baseSpeed * speedMult;

      if (dist <= 8) {
        w.x = w.currentAction.x;
        w.y = w.currentAction.y;
        w.moving = false;
        beginTask(state, w.currentAction);
      } else {
        const step = Math.min(dist, speed * dt);
        w.x += (dx / dist) * step;
        w.y += (dy / dist) * step;
        w.moving = true;

        const wd = pickWalkDirection(dx, dy);
        w.dir = wd.dir;
        w.anim = wd.anim;
        w.flipX = wd.flipX;
        w.walkPhase += dt * (speedMult > 1.3 ? 11.5 : 8.5);

        w.dustTimer -= dt;
        if (w.dustTimer <= 0) {
          w.dustTimer = speedMult > 1.3 ? 0.06 : 0.16;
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
    w.walkPhase += dt * 2.2;
  }

  updateParticlesAndEffects(state, dt);
}
