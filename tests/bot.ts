import { expect } from 'vitest';
import { RULES } from '../src/core/config.ts';
import type { CharacterId, ChefsTouchMode } from '../src/core/types.ts';
import {
  handleDishDropTap,
  handleFloorSpillTap,
  handlePassWindowTap,
  handleTableTap,
  seatGroupAtTable,
  setActiveHoldTarget,
  tapOrderDialogSeat,
  triggerSuper,
} from '../src/sim/actions.ts';
import { createSeededRng, setCosmeticRng, setRng } from '../src/sim/rng.ts';
import { updateSimulation } from '../src/sim/simulation.ts';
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

      // 2. Policy-specific Special timing
      if (policy !== 'service_only' && state.specialCharge >= 100 && state.specialTimer <= 0) {
        const ch = state.character;
        if (policy === 'common') {
          triggerSuper(state);
        } else if (policy === 'hanna_route' && ch.special.id === 'rush') {
          const carryingFood = state.waitress.hands.some((h) => h.kind === 'food' && !h.orphaned);
          const readyCount = state.passWindows.filter((w) => w.state === 'ready').length;
          if (carryingFood || readyCount >= 2 || state.serveStreak >= 1 || state.phase === 'closing') {
            triggerSuper(state);
          }
        } else if (policy === 'iris_checks' && ch.special.id === 'sparkle') {
          const readyChecks = state.tables.filter((t) => t.state === 'ready_check');
          const eatingSoon = state.tables.filter((t) => t.state === 'eating' && t.eatTimer <= 5.5);
          const hasVipCheck = readyChecks.some((t) => Boolean(t.group?.spec.vip));
          const anyUrgent =
            readyChecks.some((t) => t.hearts <= 2.3) || state.tables.some((t) => t.group && t.hearts <= 1.8);
          if (
            readyChecks.length >= 2 ||
            (readyChecks.length >= 1 && (hasVipCheck || eatingSoon.length >= 1)) ||
            anyUrgent ||
            (state.phase === 'closing' && readyChecks.length >= 1)
          ) {
            triggerSuper(state);
          }
        } else if (policy === 'wai_recovery' && ch.special.id === 'hospitality') {
          const lowTable = state.tables.some((t) => t.group && t.hearts <= 2.7);
          const lowQueue = state.queue.some((g) => g.hearts <= 2.7);
          const peakBusy =
            state.peakHourTimer > 0 && state.tables.filter((t) => t.group !== null).length >= 3;
          const closingLow =
            state.phase === 'closing' && state.tables.some((t) => t.group && t.hearts <= 3.5);
          if (lowTable || lowQueue || peakBusy || closingLow) {
            triggerSuper(state);
          }
        } else {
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

      // 3. Hold-to-clean commitment management
      if (w.cleaning) {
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
        const irisHoldingChecks =
          policy === 'iris_checks' &&
          state.character.special.id === 'sparkle' &&
          state.specialTimer <= 0 &&
          state.specialCharge >= 75 &&
          state.phase === 'playing';
        const irisCharmActive =
          policy === 'iris_checks' &&
          state.character.special.id === 'sparkle' &&
          state.specialTimer > 0;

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
    maxSpawnedSize,
  };
}
