import { describe, expect, it } from 'vitest';
import { CHARACTERS, LEVELS, MENU, RULES } from '../src/core/config.ts';
import { runPolicyShift } from './bot.ts';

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

  it('completes all 10 levels cleanly across all 3 staff characters and clears 3★ unlock gate', () => {
    const report: string[] = [];
    for (const lv of LEVELS) {
      const charSummaries: string[] = [];
      for (const ch of CHARACTERS) {
        const policy = ch.id === 'hanna' ? 'hanna_route' : ch.id === 'iris' ? 'iris_checks' : 'wai_recovery';
        const res = runPolicyShift({
          levelId: lv.id,
          charId: ch.id,
          seed: 1000 + lv.id * 31 + ch.id.length,
          policy,
          chefsTouchMode: 'accent',
          playChefTouch: true,
          assertSeatsFit: true,
        });
        expect(res.phase).toBe('ended');
        charSummaries.push(`${ch.id}=${res.score}(${res.stars}★ wo=${res.walkouts} sp=${res.tableSpillsCleaned}/${res.tableSpillsMissed} fl=${res.floorSpillsCleaned}/${res.floorSpillsMissed})`);
        expect(
          res.stars,
          `L${lv.id} with ${ch.id} below 3★ (${res.score} vs 3★ ${lv.stars[2]}, walkouts=${res.walkouts})`,
        ).toBeGreaterThanOrEqual(RULES.unlockMinStars);
      }
      report.push(`L${lv.id} [${lv.stars.join('/')}]: ${charSummaries.join(' | ')}`);
    }
    console.log('\n--- 10-LEVEL BUILD D BALANCE REPORT ---\n' + report.join('\n') + '\n');
  }, 15000);
});
