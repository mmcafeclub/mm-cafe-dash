import { describe, expect, it } from 'vitest';
import { CHARACTERS, LEVELS, MENU } from '../src/core/config.ts';
import {
  handleDishDropTap,
  handlePassWindowTap,
  handleTableTap,
  projectHands,
  seatGroupAtTable,
  triggerSuper,
} from '../src/sim/actions.ts';
import { createSeededRng, setRng } from '../src/sim/rng.ts';
import { updateSimulation } from '../src/sim/simulation.ts';
import { createGameState } from '../src/sim/state.ts';
import { tapTablesidePrompt } from '../src/sim/tableside.ts';

function runHeadlessBot(levelId: number, charId: 'hanna' | 'iris' | 'wai', seed: number, tapTableside: boolean) {
  setRng(createSeededRng(seed));
  const state = createGameState(levelId, charId, 1280);
  const maxSeats = Math.max(...state.tables.map((t) => t.seats));
  let maxSpawnedSize = 0;
  let thinkCooldown = 0;

  for (let step = 0; step < 6000 && state.phase !== 'ended'; step++) {
    const dt = 0.05;
    // Verify every spawned group fits at least one table!
    for (const g of state.queue) {
      if (g.size > maxSpawnedSize) maxSpawnedSize = g.size;
      expect(g.size).toBeLessThanOrEqual(maxSeats);
    }

    // Complete tableside finishing if bot taps
    if (state.tablesidePrompt && tapTableside && step % 2 === 0) {
      tapTablesidePrompt(state);
    }

    thinkCooldown -= dt;
    if (state.phase === 'playing' || state.phase === 'closing') {
      if (state.specialCharge >= 100 && state.specialTimer <= 0) {
        triggerSuper(state);
      }

      if (thinkCooldown <= 0) {
        thinkCooldown = 0.25;
        // 1. Seat waiting guests (prioritize lowest hearts, prefer color match!)
        if (state.queue.length > 0) {
          const sortedQ = [...state.queue].sort((a, b) => a.hearts - b.hearts);
          for (const g of sortedQ) {
            const matchTbl = state.tables.find((t) => t.state === 'empty' && t.seats >= g.size && t.color === g.colorTag);
            const fitTbl = matchTbl ?? state.tables.find((t) => t.state === 'empty' && t.seats >= g.size);
            if (fitTbl) {
              seatGroupAtTable(state, g.id, fitTbl.id);
            }
          }
        }

        // 2. Keep server queue fed intelligently
        if (state.waitress.actionQueue.length < 3) {
          const proj = projectHands(state);

          // Deliver held food first
          for (const h of proj) {
            if (h.kind === 'food' && !h.orphaned) {
              const targetTbl = state.tables.find((t) => t.state === 'waiting_food' && t.orderItemId === h.itemId);
              if (targetTbl) handleTableTap(state, targetTbl);
            }
          }

          // Clear dirty/orphaned if tray full
          if (proj.length >= 2 && proj.some((h) => h.kind === 'dirty' || h.orphaned)) {
            handleDishDropTap(state);
          }

          // Pick up ready food from 2-window pass
          if (proj.length < 2) {
            const readyWin = state.passWindows.find((w) => w.state === 'ready');
            if (readyWin) handlePassWindowTap(state, readyWin.idx);
          }

          // Collect ready checks
          const checkTbl = state.tables.find((t) => t.state === 'ready_check');
          if (checkTbl) handleTableTap(state, checkTbl);

          // Take orders (prioritize lowest hearts)
          const orderTbl = state.tables
            .filter((t) => t.state === 'ready_order' || t.state === 'ready_reorder')
            .sort((a, b) => a.hearts - b.hearts)[0];
          if (orderTbl) handleTableTap(state, orderTbl);

          // Bus dirty tables
          if (proj.length < 2) {
            const dirtyTbl = state.tables.find((t) => t.state === 'dirty');
            if (dirtyTbl) handleTableTap(state, dirtyTbl);
          }

          // Drop dirty dishes if free
          if (proj.some((h) => h.kind === 'dirty' || h.orphaned)) {
            handleDishDropTap(state);
          }
        }
      }
    }

    updateSimulation(state, dt);
  }

  return {
    phase: state.phase,
    score: state.score,
    stars: state.finalStars,
    served: state.servedGuests,
    walkouts: state.walkouts,
    maxCombo: state.maxCombo,
    fevers: state.feverCount,
    perfects: state.tablesidePerfects,
    maxSpawnedSize,
  };
}

describe('All 10 Levels Integrity & Balance Sweep', () => {
  it('references valid dishes, positive star curves, and no prohibited Japanese subculture terms', () => {
    const banned = /ojousama|idol fan|oishiku nare|moe moe kyun/i;
    for (const ch of CHARACTERS) {
      expect(JSON.stringify(ch)).not.toMatch(banned);
    }
    for (const lv of LEVELS) {
      expect(lv.stars).toHaveLength(5);
      for (let i = 1; i < 5; i++) {
        expect(lv.stars[i]).toBeGreaterThan(lv.stars[i - 1]);
      }
      for (const id of [...lv.mains, ...lv.extras]) {
        expect(MENU[id]).toBeDefined();
      }
      expect(JSON.stringify(lv)).not.toMatch(banned);
    }
  });

  it('completes all 10 levels cleanly across all 3 staff characters with zero errors', () => {
    const report: string[] = [];
    for (const lv of LEVELS) {
      for (const ch of CHARACTERS) {
        const res = runHeadlessBot(lv.id, ch.id, 1000 + lv.id * 31 + ch.id.length, true);
        expect(res.phase).toBe('ended');
        if (ch.id === 'hanna') {
          report.push(
            `L${lv.id} (${lv.title}): score=${res.score} stars=${res.stars}★ served=${res.served} walkouts=${res.walkouts} maxCombo=${res.maxCombo} fevers=${res.fevers} touch=${res.perfects} (targets: ${lv.stars.join('/')})`,
          );
        }
        // Assert competent bot survives & clears every level >= 1★
        expect(res.stars, `L${lv.id} with ${ch.id} failed (${res.score} vs 1★ ${lv.stars[0]}, walkouts=${res.walkouts})`).toBeGreaterThanOrEqual(1);
      }
    }
    console.log('\n--- 10-LEVEL BALANCE BOT REPORT (Hanna) ---\n' + report.join('\n') + '\n');
  });
});
