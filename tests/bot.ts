import { expect } from 'vitest';
import { RULES } from '../src/core/config.ts';
import type { CharacterId, ChefsTouchMode } from '../src/core/types.ts';
import {
  handleDishDropTap,
  handleFloorSpillTap,
  handlePassWindowTap,
  handleStageTap,
  handleTableTap,
  seatGroupAtTable,
  setActiveHoldTarget,
  tapOrderDialogSeat,
  triggerSuper,
} from '../src/sim/actions.ts';
import { isSignatureBonusActive } from '../src/sim/combo.ts';
import { createSeededRng, setCosmeticRng, setRng } from '../src/sim/rng.ts';
import { updateSimulation } from '../src/sim/simulation.ts';
import { stageInputDown, stageInputUp } from '../src/sim/stage.ts';
import { createGameState } from '../src/sim/state.ts';
import { tapTableAccent, tapTablesidePrompt } from '../src/sim/tableside.ts';

export type BotPolicy = 'common' | 'hanna_route' | 'iris_checks' | 'wai_recovery' | 'service_only';

export interface PolicyShiftOptions {
  levelId: number;
  charId: CharacterId;
  seed: number;
  policy?: BotPolicy;
  chefsTouchMode?: ChefsTouchMode;
  playChefTouch?: boolean;
  playStage?: boolean;
  stageEnabled?: boolean;
  playCheki?: boolean;
  chekiEnabled?: boolean;
  forceCheki?: boolean;
  gateInputsOnClassicOverlay?: boolean;
  thinkInterval?: number;
  assertSeatsFit?: boolean;
}

export interface PolicyShiftResult {
  phase: string;
  levelId: number;
  charId: CharacterId;
  policy: BotPolicy;
  chefsTouchMode: ChefsTouchMode;
  score: number;
  tipScore: number;
  tipSharePct: number;
  stars: number;
  servedGuests: number;
  tablesCompleted: number;
  walkouts: number;
  maxCombo: number;
  fevers: number;
  doubleServes: number;
  signatureServes: number;
  accentPromptsOffered: number;
  accentHits: number;
  accentPerfects: number;
  pairAccentsOffered: number;
  controlInterruptions: number;
  hannaExpressStreakSaves: number;
  irisCharmActivations: number;
  irisCharmChecks: number;
  irisCharmBonusTips: number;
  waiRescues: number;
  waiHeartsRestored: number;
  waiPerfectCareChecks: number;
  waiPerfectCareBonus: number;
  tableSpillsCleaned: number;
  tableSpillsMissed: number;
  floorSpillsCleaned: number;
  floorSpillsMissed: number;
  floorSlips: number;
  multiGuestOrdersCompleted: number;
  midWalkRedirects: number;
  stageOffersShown: number;
  stageShowsCompleted: number;
  stagePerfects: number;
  stageHandsFullMisses: number;
  stagePointsEarned: number;
  chekiOffersShown: number;
  chekiOffersExpired: number;
  chekiCompleted: number;
  chekiSoloCompleted: number;
  chekiPairCompleted: number;
  chekiGroupCompleted: number;
  chekiPointsEarned: number;
  maxSpawnedSize: number;
}

export function runPolicyShift(opts: PolicyShiftOptions): PolicyShiftResult {
  const {
    levelId,
    charId,
    seed,
    policy = 'common',
    chefsTouchMode = 'accent',
    playChefTouch = policy !== 'service_only',
    playStage = policy !== 'service_only',
    stageEnabled = true,
    playCheki = policy !== 'service_only',
    chekiEnabled = true,
    forceCheki = false,
    gateInputsOnClassicOverlay = true,
    thinkInterval = 0.25,
    assertSeatsFit = false,
  } = opts;

  setRng(createSeededRng(seed));
  setCosmeticRng(createSeededRng(seed + 99991));

  const state = createGameState(
    levelId,
    charId,
    1280,
    { top: 0, right: 0, bottom: 0, left: 0 },
    false,
    chefsTouchMode,
    stageEnabled,
    chekiEnabled,
    forceCheki,
  );
  const maxSeats = Math.max(...state.tables.map((t) => t.seats));
  let maxSpawnedSize = 0;
  let thinkCooldown = 0;
  let orderTapCooldown = 0;
  let tablesCompleted = 0;

  for (let step = 0; step < 9000 && state.phase !== 'ended'; step++) {
    const dt = 0.05;

    for (const g of state.queue) {
      if (g.size > maxSpawnedSize) maxSpawnedSize = g.size;
      if (assertSeatsFit) expect(g.size).toBeLessThanOrEqual(maxSeats);
    }

    // Play active Stage performance accurately (room is frozen while performing)
    if (state.stagePerf) {
      const p = state.stagePerf;
      if (p.phase === 'active') {
        if (p.act === 'sing') {
          if (!p.isHolding && p.holdEndTime === null && p.phaseElapsed >= 0.30) {
            stageInputDown(state);
          } else if (p.isHolding && p.phaseElapsed >= p.activeDuration * 0.80) {
            stageInputUp(state);
          }
        } else if (p.act === 'guitar') {
          const hit = p.beats.find((b) => b.state === 'pending' && Math.abs(p.phaseElapsed - b.time) <= 0.06);
          if (hit) stageInputDown(state);
        } else if (p.act === 'dance_a') {
          if (step % 3 === 0 && p.taps < p.targetTaps) {
            stageInputDown(state);
          }
        } else {
          const echoTime = p.phaseElapsed - p.echoDemoDuration;
          const hit = p.beats.find(
            (b) => !b.isRest && b.state === 'pending' && echoTime >= 0 && Math.abs(echoTime - b.time) <= 0.06,
          );
          if (hit) stageInputDown(state);
        }
      }
      updateSimulation(state, dt);
      if (state.events.length > 0) {
        for (const ev of state.events) {
          if (ev.type === 'coin') tablesCompleted += 1;
        }
        state.events = [];
      }
      continue;
    }

    // Play active Chef's Touch prompt
    if (playChefTouch) {
      if (state.tablesidePrompt && step % 2 === 0) {
        tapTablesidePrompt(state);
      } else if (
        state.tableAccent &&
        state.tableAccent.elapsed >= state.tableAccent.duration * (state.tableAccent.sweetStart + 0.08)
      ) {
        tapTableAccent(state);
      }
    }

    const classicBlocksFloor = gateInputsOnClassicOverlay && state.tablesidePrompt !== null;
    thinkCooldown -= dt;
    orderTapCooldown -= dt;

    if ((state.phase === 'playing' || state.phase === 'closing') && !classicBlocksFloor) {
      // Multi-guest Order Dialog: human-paced tapping (~0.25s per guest seat)
      if (state.orderDialog) {
        if (orderTapCooldown <= 0) {
          const nextSeat = state.orderDialog.seats.find((s) => s.required && !s.tapped);
          if (nextSeat) {
            tapOrderDialogSeat(state, nextSeat.seatIdx);
            orderTapCooldown = 0.25;
          }
        }
        updateSimulation(state, dt);
        if (state.events.length > 0) {
          for (const ev of state.events) {
            if (ev.type === 'coin') tablesCompleted += 1;
          }
          state.events = [];
        }
        continue;
      }

      // 1. Instant host-side seating (prioritize lowest hearts, prefer color match!)
      if (state.queue.length > 0) {
        const sortedQ = [...state.queue].sort((a, b) => a.hearts - b.hearts);
        for (const g of sortedQ) {
          const matchTbl = state.tables.find(
            (t) => t.state === 'empty' && t.seats >= g.size && t.color === g.colorTag,
          );
          const fitTbl = matchTbl ?? state.tables.find((t) => t.state === 'empty' && t.seats >= g.size);
          if (fitTbl) seatGroupAtTable(state, g.id, fitTbl.id);
        }
      }

      // 2. Universal RUSH trigger whenever active floor work exists (or closing)
      if (policy !== 'service_only' && state.specialCharge >= 100 && state.specialTimer <= 0) {
        const hasActiveWork =
          state.phase === 'closing' ||
          state.tables.some((t) => t.group !== null || t.state === 'dirty' || t.spill !== null) ||
          state.passWindows.some((pw) => pw.state === 'ready') ||
          state.floorSpills.length > 0;
        if (hasActiveWork) {
          triggerSuper(state);
        }
      }

      const w = state.waitress;
      const emergencyTbl = state.tables.find(
        (t) =>
          (t.state === 'ready_order' ||
            t.state === 'ready_reorder' ||
            t.state === 'ready_check' ||
            (t.state === 'waiting_food' &&
              w.hands.some((h) => h.kind === 'food' && h.itemId === t.orderItemId))) &&
          t.hearts <= 1.4,
      );

      // 3. Cheki & Hold-to-clean commitment management
      if (w.cheki) {
        const chekiUrgent = state.tables.find(
          (t) =>
            t.id !== w.cheki!.tableId &&
            (t.state === 'ready_order' ||
              t.state === 'ready_reorder' ||
              t.state === 'ready_check' ||
              (t.state === 'waiting_food' &&
                w.hands.some((h) => h.kind === 'food' && h.itemId === t.orderItemId))) &&
            t.hearts <= 1.2,
        );
        if (chekiUrgent) {
          state.chekiHoldTableId = null;
          w.cheki.holding = false;
          handleTableTap(state, chekiUrgent);
        } else {
          state.chekiHoldTableId = w.cheki.tableId;
        }
      } else if (w.cleaning) {
        if (emergencyTbl) {
          // Emergency release — partial progress is preserved cleanly (zero decay)!
          setActiveHoldTarget(state, null);
          handleTableTap(state, emergencyTbl);
        } else {
          setActiveHoldTarget(state, { kind: w.cleaning.kind, targetId: w.cleaning.targetId });
        }
      } else if (w.taskTimer <= 0 && !w.currentAction && thinkCooldown <= 0) {
        thinkCooldown = thinkInterval;
        const hasFreeHand = w.hands.length < RULES.handSlots;
        const hasDirtyOrOrphan = w.hands.some((h) => h.kind === 'dirty' || h.orphaned);
        const heldFood = w.hands.filter((h) => h.kind === 'food' && !h.orphaned);
        const progress = state.elapsed / Math.max(1, state.level.duration);
        const nextPeak = state.level.peakHours[state.peakHoursTriggered];
        const isPeakImminent = nextPeak !== undefined && nextPeak - progress <= 0.08;
        const irisCharmActive =
          policy === 'iris_checks' &&
          state.character.feverBonus.id === 'sparkle' &&
          isSignatureBonusActive(state);
        const irisHoldingChecks =
          policy === 'iris_checks' &&
          state.character.feverBonus.id === 'sparkle' &&
          !irisCharmActive &&
          state.phase === 'playing' &&
          (state.feverCharge >= 72 || isPeakImminent);

        let acted = false;

        // A. Drop dirty/orphaned if tray is completely full
        if (!acted && !hasFreeHand && hasDirtyOrOrphan) {
          acted = handleDishDropTap(state);
        }

        // B. Iris sweeps ALL ready checks during Starlight Charm
        if (!acted && irisCharmActive) {
          const bestCheck = state.tables
            .filter((t) => t.state === 'ready_check')
            .sort((a, b) => b.billAmount - a.billAmount)[0];
          if (bestCheck) acted = handleTableTap(state, bestCheck);
        }

        // C. Hanna grabs a 2nd ready pass dish before serving to maximize Double Serves
        if (
          !acted &&
          policy === 'hanna_route' &&
          hasFreeHand &&
          heldFood.length === 1 &&
          !emergencyTbl &&
          state.passWindows.some((pw) => pw.state === 'ready' && pw.dish !== null)
        ) {
          const readyWin = state.passWindows.find((pw) => pw.state === 'ready' && pw.dish !== null);
          if (readyWin) acted = handlePassWindowTap(state, readyWin.idx);
        }

        // D. Deliver held food to lowest-heart matching table
        if (!acted && heldFood.length > 0) {
          const deliverable = state.tables
            .filter(
              (t) =>
                t.state === 'waiting_food' &&
                heldFood.some((h) => h.itemId === t.orderItemId),
            )
            .sort((a, b) => a.hearts - b.hearts)[0];
          if (deliverable) acted = handleTableTap(state, deliverable);
        }

        // E. Handle urgent table spill (if meal has time left to finish wiping)
        if (!acted && hasFreeHand) {
          const spillTbl = state.tables
            .filter((t) => t.spill !== null && t.eatTimer >= 2.2)
            .sort((a, b) => a.eatTimer - b.eatTimer)[0];
          if (spillTbl) {
            acted = handleTableTap(state, spillTbl);
            if (acted) setActiveHoldTarget(state, { kind: 'table_spill', targetId: spillTbl.id });
          }
        }

        // F. Handle floor spill if free hand and not ignoring critical guests
        if (!acted && hasFreeHand && !emergencyTbl && state.floorSpills.length > 0) {
          const sp = [...state.floorSpills].sort((a, b) => a.lifeLeft - b.lifeLeft)[0];
          if (sp.lifeLeft >= 3.0) {
            acted = handleFloorSpillTap(state, sp.id);
            if (acted) setActiveHoldTarget(state, { kind: 'floor_spill', targetId: sp.id });
          }
        }

        // F2. Take Live Stage offer when empty-handed and no critical guest emergency
        if (
          !acted &&
          playStage &&
          state.stageOffer &&
          w.hands.length === 0 &&
          !emergencyTbl &&
          state.stageOffer.timeLeft >= 3.0
        ) {
          acted = handleStageTap(state);
        }

        // F3. Take Cheki offer (allowed even with full hands!) when no critical guest emergency
        if (!acted && playCheki && !emergencyTbl) {
          const chekiTbl = state.tables
            .filter((t) => t.state === 'ready_cheki' && t.chekiOfferTimer >= 2.2)
            .sort((a, b) => a.chekiOfferTimer - b.chekiOfferTimer)[0];
          if (chekiTbl) {
            acted = handleTableTap(state, chekiTbl);
            if (acted) state.chekiHoldTableId = chekiTbl.id;
          }
        }

        // G. Pick up ready dish from 2-window pass
        if (!acted && hasFreeHand) {
          const readyWin = state.passWindows.find((pw) => pw.state === 'ready' && pw.dish !== null);
          if (readyWin) acted = handlePassWindowTap(state, readyWin.idx);
        }

        // H. Collect ready checks (Iris holds safe checks near full Starlight Charm)
        if (!acted) {
          const checks = state.tables
            .filter((t) => t.state === 'ready_check')
            .sort((a, b) => {
              if (policy === 'wai_recovery') return b.hearts - a.hearts;
              if (policy === 'iris_checks') return b.billAmount - a.billAmount;
              return a.hearts - b.hearts;
            });
          for (const cTbl of checks) {
            const safeToHold = irisHoldingChecks && cTbl.hearts > 2.2;
            if (!safeToHold) {
              acted = handleTableTap(state, cTbl);
              if (acted) break;
            }
          }
        }

        // I. Take orders (lowest hearts first)
        if (!acted) {
          const orderTbl = state.tables
            .filter((t) => t.state === 'ready_order' || t.state === 'ready_reorder')
            .sort((a, b) => a.hearts - b.hearts)[0];
          if (orderTbl) acted = handleTableTap(state, orderTbl);
        }

        // J. Hold-to-clean dirty tables
        if (!acted && hasFreeHand) {
          const dirtyTbl = state.tables
            .filter((t) => t.state === 'dirty')
            .sort((a, b) => b.cleanProgress - a.cleanProgress)[0];
          if (dirtyTbl) {
            acted = handleTableTap(state, dirtyTbl);
            if (acted) setActiveHoldTarget(state, { kind: 'table_dirty', targetId: dirtyTbl.id });
          }
        }

        // K. Return dirty/orphaned dishes when idle
        if (!acted && hasDirtyOrOrphan) {
          acted = handleDishDropTap(state);
        }
      }
    }

    updateSimulation(state, dt);
    if (state.events.length > 0) {
      for (const ev of state.events) {
        if (ev.type === 'coin') tablesCompleted += 1;
      }
      state.events = [];
    }
  }

  const m = state.shiftMetrics;
  return {
    phase: state.phase,
    levelId,
    charId,
    policy,
    chefsTouchMode,
    score: state.score,
    tipScore: state.tipScore,
    tipSharePct: state.score > 0 ? Math.round((state.tipScore / state.score) * 1000) / 10 : 0,
    stars: state.finalStars,
    servedGuests: state.servedGuests,
    tablesCompleted,
    walkouts: state.walkouts,
    maxCombo: state.maxCombo,
    fevers: state.feverCount,
    doubleServes: m.doubleServesCount,
    signatureServes: m.signatureServesTotal,
    accentPromptsOffered: m.accentPromptsOffered,
    accentHits: m.accentHits,
    accentPerfects: m.accentPerfects,
    pairAccentsOffered: m.pairAccentsOffered,
    controlInterruptions: m.controlInterruptions,
    hannaExpressStreakSaves: m.hannaExpressStreakSaves,
    irisCharmActivations: m.irisCharmActivations,
    irisCharmChecks: m.irisCharmChecks,
    irisCharmBonusTips: m.irisCharmBonusTips,
    waiRescues: m.waiRescues,
    waiHeartsRestored: Math.round(m.waiHeartsRestored * 10) / 10,
    waiPerfectCareChecks: m.waiPerfectCareChecks,
    waiPerfectCareBonus: m.waiPerfectCareBonus,
    tableSpillsCleaned: m.tableSpillsCleaned,
    tableSpillsMissed: m.tableSpillsMissed,
    floorSpillsCleaned: m.floorSpillsCleaned,
    floorSpillsMissed: m.floorSpillsMissed,
    floorSlips: m.floorSlips,
    multiGuestOrdersCompleted: m.multiGuestOrdersCompleted,
    midWalkRedirects: m.midWalkRedirects,
    stageOffersShown: m.stageOffersShown,
    stageShowsCompleted: m.stageShowsCompleted,
    stagePerfects: m.stagePerfects,
    stageHandsFullMisses: m.stageHandsFullMisses,
    stagePointsEarned: m.stagePointsEarned,
    chekiOffersShown: m.chekiOffersShown,
    chekiOffersExpired: m.chekiOffersExpired,
    chekiCompleted: m.chekiCompleted,
    chekiSoloCompleted: m.chekiSoloCompleted,
    chekiPairCompleted: m.chekiPairCompleted,
    chekiGroupCompleted: m.chekiGroupCompleted,
    chekiPointsEarned: m.chekiPointsEarned,
    maxSpawnedSize,
  };
}
