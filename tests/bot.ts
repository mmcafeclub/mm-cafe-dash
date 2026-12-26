import { expect } from 'vitest';
import type { CharacterId, ChefsTouchMode } from '../src/core/types.ts';
import {
  handleDishDropTap,
  handlePassWindowTap,
  handleTableTap,
  projectHands,
  seatGroupAtTable,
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
    thinkInterval = 0.35,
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
  let tablesCompleted = 0;

  for (let step = 0; step < 6500 && state.phase !== 'ended'; step++) {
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

    if ((state.phase === 'playing' || state.phase === 'closing') && !classicBlocksFloor) {
      // Policy-specific Special timing
      if (policy !== 'service_only' && state.specialCharge >= 100 && state.specialTimer <= 0) {
        const ch = state.character;
        if (policy === 'common') {
          triggerSuper(state);
        } else if (policy === 'hanna_route' && ch.special.id === 'rush') {
          const carryingFood = state.waitress.hands.some((h) => h.kind === 'food' && !h.orphaned);
          const readyCount = state.passWindows.filter((w) => w.state === 'ready').length;
          const busyQueue = state.waitress.actionQueue.length >= 2;
          if (carryingFood || readyCount >= 2 || busyQueue || state.serveStreak >= 1 || state.phase === 'closing') {
            triggerSuper(state);
          }
        } else if (policy === 'iris_checks' && ch.special.id === 'sparkle') {
          const readyChecks = state.tables.filter((t) => t.state === 'ready_check');
          const eatingSoon = state.tables.filter((t) => t.state === 'eating' && t.eatTimer <= 4.5);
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
          const lowTable = state.tables.some((t) => t.group && t.hearts <= 2.6);
          const lowQueue = state.queue.some((g) => g.hearts <= 2.6);
          const peakBusy =
            state.peakHourTimer > 0 && state.tables.filter((t) => t.group !== null).length >= 3;
          const closingLow =
            state.phase === 'closing' && state.tables.some((t) => t.group && t.hearts <= 3.4);
          if (lowTable || lowQueue || peakBusy || closingLow) {
            triggerSuper(state);
          }
        } else {
          triggerSuper(state);
        }
      }

      if (thinkCooldown <= 0) {
        thinkCooldown = thinkInterval;

        // 1. Seat waiting guests (prioritize lowest hearts, prefer color match!)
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

        // 2. Keep server queue fed according to policy
        const queueCap = policy === 'hanna_route' ? 4 : 3;
        if (state.waitress.actionQueue.length < queueCap) {
          const proj = projectHands(state);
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

          // Iris sweeps ALL ready checks immediately while Starlight Charm is active!
          if (irisCharmActive) {
            const readyChecks = state.tables
              .filter((t) => t.state === 'ready_check')
              .sort((a, b) => b.billAmount - a.billAmount);
            for (const cTbl of readyChecks) {
              if (state.waitress.actionQueue.length < queueCap + 1) handleTableTap(state, cTbl);
            }
          }

          // Deliver held food first (urgent tables first for Wai)
          const foodInProj = proj.filter((h) => h.kind === 'food' && !h.orphaned);
          for (const h of foodInProj) {
            const targetTbl = state.tables
              .filter((t) => t.state === 'waiting_food' && t.orderItemId === h.itemId)
              .sort((a, b) => a.hearts - b.hearts)[0];
            if (targetTbl) handleTableTap(state, targetTbl);
          }

          // Clear dirty/orphaned if tray full
          if (proj.length >= 2 && proj.some((h) => h.kind === 'dirty' || h.orphaned)) {
            handleDishDropTap(state);
          }

          // Hanna aggressively picks up BOTH ready pass dishes before delivering to chain Double Serves
          if (policy === 'hanna_route') {
            const readyWins = state.passWindows.filter((w) => w.state === 'ready' && w.dish !== null);
            for (const rw of readyWins) {
              if (projectHands(state).length < 2) handlePassWindowTap(state, rw.idx);
            }
          } else if (proj.length < 2) {
            const readyWin = state.passWindows.find((w) => w.state === 'ready');
            if (readyWin) handlePassWindowTap(state, readyWin.idx);
          }

          // Collect ready checks (Iris banks safe checks right before Starlight Charm!)
          const checkCandidates = state.tables
            .filter((t) => t.state === 'ready_check')
            .sort((a, b) => {
              if (policy === 'wai_recovery') return b.hearts - a.hearts;
              if (policy === 'iris_checks') return b.billAmount - a.billAmount;
              return a.hearts - b.hearts;
            });
          for (const checkTbl of checkCandidates) {
            const safeToHold = irisHoldingChecks && checkTbl.hearts > 2.2;
            if (!safeToHold) {
              handleTableTap(state, checkTbl);
              break;
            }
          }

          // Take orders (lowest hearts first)
          const orderTbl = state.tables
            .filter((t) => t.state === 'ready_order' || t.state === 'ready_reorder')
            .sort((a, b) => a.hearts - b.hearts)[0];
          if (orderTbl) handleTableTap(state, orderTbl);

          // Bus dirty tables (Hanna pairs 2 dirty plates when possible)
          if (projectHands(state).length < 2) {
            const dirtyTbls = state.tables.filter((t) => t.state === 'dirty');
            if (policy === 'hanna_route' && dirtyTbls.length >= 2) {
              for (const dtbl of dirtyTbls.slice(0, 2)) {
                if (projectHands(state).length < 2) handleTableTap(state, dtbl);
              }
            } else if (dirtyTbls[0]) {
              handleTableTap(state, dirtyTbls[0]);
            }
          }

          // Drop dirty dishes if free
          if (projectHands(state).some((h) => h.kind === 'dirty' || h.orphaned)) {
            handleDishDropTap(state);
          }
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
    maxSpawnedSize,
  };
}
