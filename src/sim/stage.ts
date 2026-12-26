import { RULES } from '../core/config.ts';
import type { GameState, StageActId, StageBeatSlot, StageGrade } from '../core/types.ts';
import { addFloat, awardScore, holdPose, reconcileCurrentAction, spawnConfetti, spawnParticles } from './actions.ts';
import { hasActiveChekiOffer } from './cheki.ts';
import { rand } from './rng.ts';
import { nextUid } from './state.ts';

export interface StageActMeta {
  id: StageActId;
  kicker: string;
  title: string;
  sub: string;
  actionLabel: string;
  pose: string;
}

export const STAGE_ACT_IDS: readonly StageActId[] = ['sing', 'guitar', 'dance_a', 'dance_b'] as const;

export const ACT_META: Record<StageActId, StageActMeta> = {
  sing: {
    id: 'sing',
    kicker: 'VOCAL SOLO',
    title: 'HOLD THE NOTE',
    sub: 'Press & hold, release in the gold zone!',
    actionLabel: 'HOLD NOTE',
    pose: 'cheer',
  },
  guitar: {
    id: 'guitar',
    kicker: 'ACOUSTIC SET',
    title: 'STRUM THE CHORDS',
    sub: 'Tap each chord as the marker hits the line!',
    actionLabel: 'STRUM!',
    pose: 'stage_guitar',
  },
  dance_a: {
    id: 'dance_a',
    kicker: 'POP ENCORE',
    title: 'CROWD CLAP STEP',
    sub: 'Tap rapidly to complete the 10-beat routine!',
    actionLabel: 'STEP!',
    pose: 'stage_dance_a',
  },
  dance_b: {
    id: 'dance_b',
    kicker: 'RHYTHM ECHO',
    title: 'MATCH THE BREAK',
    sub: 'Watch the cue, tap the beats, skip the pause!',
    actionLabel: 'ECHO!',
    pose: 'stage_dance_b',
  },
};

function refillStageActBag(state: GameState): void {
  const bag: StageActId[] = [...STAGE_ACT_IDS];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  if (state.lastStageAct && bag[0] === state.lastStageAct && bag.length > 1) {
    [bag[0], bag[1]] = [bag[1], bag[0]];
  }
  state.stageActBag = bag;
}

export function pickNextStageAct(state: GameState): StageActId {
  if (state.stageActBag.length === 0) {
    refillStageActBag(state);
  }
  const next = state.stageActBag.shift() ?? 'sing';
  state.lastStageAct = next;
  return next;
}

export function updateStageOffer(state: GameState, dt: number): void {
  if (state.stageQuietTimer > 0) {
    state.stageQuietTimer = Math.max(0, state.stageQuietTimer - dt);
  }

  if (state.stageOffer) {
    if (state.phase !== 'playing') {
      state.stageOffer = null;
      reconcileCurrentAction(state, false);
      return;
    }
    state.stageOffer.timeLeft -= dt;
    if (state.stageOffer.timeLeft <= 0) {
      state.stageOffer = null;
      state.stageQuietTimer = RULES.stageQuietCooldown;
      reconcileCurrentAction(state, true);
    }
    return;
  }

  if (
    !state.stageEnabled ||
    state.phase !== 'playing' ||
    state.stagePerf ||
    state.stageQuietTimer > 0 ||
    hasActiveChekiOffer(state)
  ) {
    return;
  }

  const lv = state.level;
  if (lv.stageOffersMax <= 0 || state.stageOffersTriggered >= lv.stageOffersMax) {
    return;
  }

  const prog = state.elapsed / Math.max(1, lv.duration);
  const nextWindow = lv.stageOfferWindows[state.stageOffersTriggered];
  if (nextWindow === undefined || prog < nextWindow) {
    return;
  }
  if (state.timeLeft < Math.max(7, lv.stageOfferDuration * 0.6)) {
    return;
  }

  const act = pickNextStageAct(state);
  state.stageOffer = {
    id: nextUid(),
    act,
    timeLeft: lv.stageOfferDuration,
    duration: lv.stageOfferDuration,
  };
  state.stageOffersTriggered += 1;
  state.shiftMetrics.stageOffersShown += 1;

  const spot = state.layout.stageSpot;
  state.events.push({
    type: 'stage_offer',
    text: ACT_META[act].title,
    x: spot.center.x,
    y: spot.center.y,
  });
  addFloat(state, spot.center.x, spot.y + spot.h + 18, `♪ ${ACT_META[act].kicker}`, '#D49A24', 17, true);
  spawnParticles(state, spot.center.x, spot.center.y - 12, 10, 'star', '#F6C95B');
}

function createActConfig(act: StageActId): {
  activeDuration: number;
  holdSweetStart: number;
  holdSweetEnd: number;
  beats: StageBeatSlot[];
  targetTaps: number;
  echoDemoDuration: number;
} {
  if (act === 'sing') {
    return {
      activeDuration: 3.6,
      holdSweetStart: 0.70,
      holdSweetEnd: 0.92,
      beats: [],
      targetTaps: 0,
      echoDemoDuration: 0,
    };
  }
  if (act === 'guitar') {
    return {
      activeDuration: 3.7,
      holdSweetStart: 0,
      holdSweetEnd: 0,
      beats: [0.75, 1.50, 2.25, 3.00].map((time) => ({ time, isRest: false, state: 'pending' })),
      targetTaps: 4,
      echoDemoDuration: 0,
    };
  }
  if (act === 'dance_a') {
    return {
      activeDuration: 3.6,
      holdSweetStart: 0,
      holdSweetEnd: 0,
      beats: [],
      targetTaps: 10,
      echoDemoDuration: 0,
    };
  }
  return {
    activeDuration: 4.10,
    holdSweetStart: 0,
    holdSweetEnd: 0,
    beats: [
      { time: 0.35, isRest: false, state: 'pending' },
      { time: 0.80, isRest: false, state: 'pending' },
      { time: 1.25, isRest: true, state: 'pending' },
      { time: 1.70, isRest: false, state: 'pending' },
    ],
    targetTaps: 3,
    echoDemoDuration: 1.80,
  };
}

export function startStagePerformance(state: GameState): boolean {
  if (!state.stageOffer || state.waitress.hands.length > 0 || state.stagePerf) {
    return false;
  }

  const offer = state.stageOffer;
  state.stageOffer = null;
  const cfg = createActConfig(offer.act);
  const w = state.waitress;
  const spot = state.layout.stageSpot;

  state.orderDialog = null;
  state.tablesidePrompt = null;
  state.activeHoldTarget = null;
  w.currentAction = null;
  w.cleaning = null;
  w.cheki = null;
  state.chekiHoldTableId = null;
  w.activePath = [];
  w.activePathKey = '';
  w.taskTimer = 0;
  w.taskDuration = 0;
  w.moving = false;
  w.x = spot.center.x;
  w.y = spot.center.y + 38;
  w.dir = 'S';
  w.flipX = false;
  w.poseAnim = ACT_META[offer.act].pose;
  w.poseTimer = 60;

  state.stagePerf = {
    id: offer.id,
    act: offer.act,
    phase: 'count_in',
    phaseElapsed: 0,
    countInDuration: RULES.stageCountInDuration,
    activeDuration: cfg.activeDuration,
    resolveDuration: RULES.stageResolveDuration,
    lastCountNum: 4,
    isHolding: false,
    holdStartTime: null,
    holdEndTime: null,
    holdSweetStart: cfg.holdSweetStart,
    holdSweetEnd: cfg.holdSweetEnd,
    beats: cfg.beats,
    taps: 0,
    targetTaps: cfg.targetTaps,
    echoDemoDuration: cfg.echoDemoDuration,
    echoPlayedMask: cfg.beats.map(() => false),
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

  state.events.push({
    type: 'stage_perf_start',
    text: offer.act,
    x: spot.center.x,
    y: spot.center.y,
  });
  spawnParticles(state, spot.center.x, spot.center.y - 18, 14, 'sparkle', '#F6C95B');
  return true;
}

function gradeFromAccuracy(acc: number): StageGrade {
  if (acc >= 0.88) return 'perfect';
  if (acc >= 0.65) return 'great';
  if (acc >= 0.30) return 'good';
  return 'miss';
}

function finishActivePhase(state: GameState): void {
  const p = state.stagePerf;
  if (!p || p.phase !== 'active') return;

  let accuracy = 0;
  if (p.act === 'sing') {
    if (p.holdStartTime !== null) {
      const end = p.holdEndTime ?? p.activeDuration;
      const heldFrac = Math.max(0, (end - p.holdStartTime) / Math.max(0.1, p.activeDuration));
      const endFrac = end / Math.max(0.1, p.activeDuration);
      if (endFrac >= p.holdSweetStart && endFrac <= p.holdSweetEnd && heldFrac >= 0.42) {
        accuracy = 1.0;
      } else if (endFrac >= 0.55 && endFrac <= 0.97 && heldFrac >= 0.28) {
        accuracy = 0.72;
      } else if (endFrac >= 0.30 && endFrac <= 1.0 && heldFrac >= 0.18) {
        accuracy = 0.42;
      } else {
        accuracy = 0;
      }
    }
    p.isHolding = false;
  } else if (p.act === 'guitar') {
    for (const b of p.beats) {
      if (b.state === 'pending') b.state = 'miss';
    }
    const sum = p.beats.reduce((acc, b) => acc + (b.state === 'perfect' ? 1 : b.state === 'good' ? 0.68 : 0), 0);
    accuracy = p.beats.length ? sum / p.beats.length : 0;
  } else if (p.act === 'dance_a') {
    accuracy = Math.min(1, p.taps / Math.max(1, p.targetTaps));
  } else {
    const activeSlots = p.beats.filter((b) => !b.isRest);
    for (const b of activeSlots) {
      if (b.state === 'pending') b.state = 'miss';
    }
    const sum = activeSlots.reduce((acc, b) => acc + (b.state === 'perfect' ? 1 : b.state === 'good' ? 0.68 : 0), 0);
    const raw = activeSlots.length ? sum / activeSlots.length : 0;
    accuracy = Math.max(0, Math.min(1, raw - p.echoErrors * 0.25));
  }

  const grade = gradeFromAccuracy(accuracy);
  p.accuracy = accuracy;
  p.grade = grade;
  p.phase = 'resolve';
  p.phaseElapsed = 0;

  if (p.act === 'sing') {
    state.events.push({ type: 'stage_hold_release', text: grade });
  }

  const spot = state.layout.stageSpot;
  const flatPts = RULES.stageScore[grade];
  const labelMap: Record<StageGrade, string> = {
    perfect: 'ENCORE PERFECT!',
    great: 'GREAT SHOW!',
    good: 'NICE SET!',
    miss: 'SHY SET',
  };

  let awarded = 0;
  if (flatPts > 0) {
    awarded = awardScore(state, {
      base: flatPts,
      x: spot.center.x,
      y: spot.y + spot.h + 24,
      multMode: 'flat',
      customLabel: `${labelMap[grade]} +${Math.round(flatPts * state.character.stats.scoreMult)}`,
      color: grade === 'perfect' ? '#D49A24' : grade === 'great' ? '#3C7A5C' : '#7A1F4B',
      size: grade === 'perfect' ? 23 : 19,
      isStamp: grade === 'perfect' || grade === 'great',
      life: 1.5,
    });
  } else {
    addFloat(state, spot.center.x, spot.y + spot.h + 24, labelMap[grade], '#7A6F68', 17, true);
  }

  const restore = RULES.stageHeartRestore[grade];
  if (restore > 0) {
    for (const g of state.queue) {
      g.hearts = Math.min(g.maxHearts, g.hearts + restore);
    }
    for (const tbl of state.tables) {
      if (tbl.group) {
        tbl.hearts = Math.min(tbl.maxHearts, tbl.hearts + restore);
      }
    }
  }

  p.pointsAwarded = awarded;
  p.heartsRestored = restore;
  p.feedbackText = labelMap[grade];
  p.feedbackTimer = p.resolveDuration;

  state.shiftMetrics.stageShowsCompleted += 1;
  if (grade === 'perfect') state.shiftMetrics.stagePerfects += 1;
  state.shiftMetrics.stagePointsEarned += awarded;

  state.waitress.poseAnim = grade === 'miss' ? 'stage_oops' : 'cheer';
  state.waitress.poseTimer = p.resolveDuration;

  if (grade === 'perfect') {
    spawnConfetti(state, spot.center.x, spot.center.y - 18, 30);
    spawnParticles(state, spot.center.x, spot.center.y - 12, 18, 'heart', '#EA7484');
  } else if (grade === 'great') {
    spawnConfetti(state, spot.center.x, spot.center.y - 18, 16);
    spawnParticles(state, spot.center.x, spot.center.y - 12, 10, 'star', '#F6C95B');
  }

  state.events.push({ type: 'stage_resolve', text: grade, value: awarded });
}

export function stageInputDown(state: GameState): boolean {
  const p = state.stagePerf;
  if (!p || p.phase !== 'active') return false;

  if (p.act === 'sing') {
    if (p.isHolding || p.holdEndTime !== null) return false;
    p.isHolding = true;
    p.holdStartTime = p.phaseElapsed;
    p.visualPulse = 1.0;
    p.feedbackText = 'HOLD…';
    p.feedbackTimer = 0.6;
    state.waitress.poseAnim = 'cheer';
    state.events.push({ type: 'stage_hold_start' });
    return true;
  }

  if (p.act === 'guitar') {
    let bestIdx = -1;
    let bestDiff = Infinity;
    p.beats.forEach((b, idx) => {
      if (b.state !== 'pending') return;
      const diff = Math.abs(p.phaseElapsed - b.time);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = idx;
      }
    });
    if (bestIdx !== -1 && bestDiff <= 0.28) {
      const quality = bestDiff <= 0.13 ? 'perfect' : 'good';
      p.beats[bestIdx].state = quality;
      p.visualPulse = quality === 'perfect' ? 1.0 : 0.72;
      p.poseStep += 1;
      p.feedbackText = quality === 'perfect' ? 'PERFECT!' : 'GOOD!';
      p.feedbackTimer = 0.45;
      state.events.push({ type: 'stage_hit', text: 'guitar', value: quality === 'perfect' ? 2 : 1, level: bestIdx });
      return true;
    }
    p.feedbackText = 'OFF BEAT';
    p.feedbackTimer = 0.35;
    state.events.push({ type: 'stage_hit', text: 'guitar', value: 0, level: 0 });
    return true;
  }

  if (p.act === 'dance_a') {
    p.taps += 1;
    p.poseStep = (p.poseStep + 1) % 4;
    p.visualPulse = 1.0;
    p.feedbackText = p.taps >= p.targetTaps ? 'ENCORE!' : `${p.taps}/${p.targetTaps}`;
    p.feedbackTimer = 0.35;
    if (p.taps === p.targetTaps) {
      p.activeDuration = Math.min(p.activeDuration, p.phaseElapsed + 0.35);
    }
    state.events.push({ type: 'stage_hit', text: 'dance_a', value: p.taps });
    return true;
  }

  // dance_b echo
  if (p.phaseElapsed < p.echoDemoDuration - 0.18) {
    return false;
  }
  const echoTime = p.phaseElapsed - p.echoDemoDuration;
  let bestIdx = -1;
  let bestDiff = Infinity;
  p.beats.forEach((b, idx) => {
    if (b.state !== 'pending') return;
    const diff = Math.abs(echoTime - b.time);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = idx;
    }
  });

  if (bestIdx !== -1 && bestDiff <= 0.28) {
    const slot = p.beats[bestIdx];
    if (slot.isRest) {
      slot.state = 'miss';
      p.echoErrors += 1;
      p.feedbackText = 'PAUSE!';
      p.feedbackTimer = 0.45;
      state.waitress.poseAnim = 'stage_oops';
      state.events.push({ type: 'stage_hit', text: 'dance_b', value: -1, level: bestIdx });
      return true;
    }
    const quality = bestDiff <= 0.14 ? 'perfect' : 'good';
    slot.state = quality;
    p.echoHits += 1;
    p.poseStep += 1;
    p.visualPulse = 1.0;
    p.feedbackText = quality === 'perfect' ? 'SYNC!' : 'NICE!';
    p.feedbackTimer = 0.45;
    state.waitress.poseAnim = 'stage_dance_b';
    state.events.push({ type: 'stage_hit', text: 'dance_b', value: quality === 'perfect' ? 2 : 1, level: bestIdx });
    return true;
  }

  p.echoErrors += 1;
  p.feedbackText = 'OFF BEAT';
  p.feedbackTimer = 0.38;
  state.waitress.poseAnim = 'stage_oops';
  state.events.push({ type: 'stage_hit', text: 'dance_b', value: -1, level: 0 });
  return true;
}

export function stageInputUp(state: GameState): boolean {
  const p = state.stagePerf;
  if (!p || p.phase !== 'active' || p.act !== 'sing' || !p.isHolding) return false;
  p.isHolding = false;
  p.holdEndTime = p.phaseElapsed;
  finishActivePhase(state);
  return true;
}

export function updateStagePerformance(state: GameState, rawDt: number): void {
  const p = state.stagePerf;
  if (!p) return;

  p.phaseElapsed += rawDt;
  if (p.visualPulse > 0) p.visualPulse = Math.max(0, p.visualPulse - rawDt * 3.8);
  if (p.feedbackTimer > 0) p.feedbackTimer = Math.max(0, p.feedbackTimer - rawDt);

  if (p.phase === 'count_in') {
    const rem = Math.max(0, p.countInDuration - p.phaseElapsed);
    const num = Math.ceil((rem / Math.max(0.01, p.countInDuration)) * 3);
    if (num !== p.lastCountNum && num >= 1 && num <= 3) {
      p.lastCountNum = num;
      state.events.push({ type: 'stage_count_in', flag: false, value: num });
    }
    if (p.phaseElapsed >= p.countInDuration) {
      p.phase = 'active';
      p.phaseElapsed = 0;
      p.feedbackText = p.act === 'dance_b' ? 'WATCH!' : 'GO!';
      p.feedbackTimer = 0.55;
      state.events.push({ type: 'stage_count_in', flag: true });
    }
    return;
  }

  if (p.phase === 'active') {
    if (p.act === 'guitar') {
      for (const b of p.beats) {
        if (b.state === 'pending' && p.phaseElapsed > b.time + 0.30) {
          b.state = 'miss';
        }
      }
    } else if (p.act === 'dance_b') {
      p.beats.forEach((b, idx) => {
        if (!p.echoPlayedMask[idx] && p.phaseElapsed >= b.time) {
          p.echoPlayedMask[idx] = true;
          p.visualPulse = b.isRest ? 0.25 : 0.85;
          state.events.push({ type: 'stage_hit', text: 'echo_cue', flag: b.isRest, level: idx });
        }
        if (!b.isRest && b.state === 'pending' && p.phaseElapsed > p.echoDemoDuration + b.time + 0.30) {
          b.state = 'miss';
        }
      });
      if (p.phaseElapsed >= p.echoDemoDuration && p.phaseElapsed - rawDt < p.echoDemoDuration) {
        p.feedbackText = 'YOUR TURN!';
        p.feedbackTimer = 0.5;
      }
    }

    if (p.phaseElapsed >= p.activeDuration) {
      if (p.act === 'sing' && p.isHolding) {
        p.isHolding = false;
        p.holdEndTime = p.activeDuration;
      }
      finishActivePhase(state);
    }
    return;
  }

  // resolve
  if (p.phaseElapsed >= p.resolveDuration) {
    const spot = state.layout.stageSpot;
    state.stagePerf = null;
    state.stageQuietTimer = RULES.stageQuietCooldown;
    state.chekiQuietTimer = Math.max(state.chekiQuietTimer, 4.0);
    state.waitress.x = spot.stand.x;
    state.waitress.y = spot.stand.y;
    holdPose(state, 'bow', 0.28);
    state.events.push({ type: 'stage_perf_end' });
  }
}
