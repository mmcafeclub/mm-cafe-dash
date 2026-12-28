import { describe, expect, it } from 'vitest';
import { CHARACTERS, LEVELS } from '../src/core/config.ts';
import { runPolicyShift, type PolicyShiftResult } from './bot.ts';

function avg(rows: PolicyShiftResult[], fn: (r: PolicyShiftResult) => number): number {
  if (!rows.length) return 0;
  return rows.reduce((s, r) => s + fn(r), 0) / rows.length;
}

describe("Build B — Chef's Touch A/B Comparison & 3-Character Strategies", () => {
  it("compares classic 6-tap overlay vs on-table accent across identical seeds", () => {
    const levels = [1, 5, 9, 10];
    const seeds = Array.from({ length: 10 }, (_, i) => 10001 + i);
    const lines: string[] = [];

    let totalClassicInterruptions = 0;
    let totalAccentInterruptions = 0;
    let totalPairAccents = 0;

    for (const lv of levels) {
      const classicRows: PolicyShiftResult[] = [];
      const accentRows: PolicyShiftResult[] = [];

      for (const seed of seeds) {
        classicRows.push(
          runPolicyShift({
            levelId: lv,
            charId: 'hanna',
            seed,
            policy: 'hanna_route',
            chefsTouchMode: 'classic',
            playChefTouch: true,
            gateInputsOnClassicOverlay: true,
          }),
        );
        accentRows.push(
          runPolicyShift({
            levelId: lv,
            charId: 'hanna',
            seed,
            policy: 'hanna_route',
            chefsTouchMode: 'accent',
            playChefTouch: true,
          }),
        );
      }

      const cInt = avg(classicRows, (r) => r.controlInterruptions);
      const aInt = avg(accentRows, (r) => r.controlInterruptions);
      const aPairs = avg(accentRows, (r) => r.pairAccentsOffered);
      totalClassicInterruptions += cInt;
      totalAccentInterruptions += aInt;
      totalPairAccents += accentRows.reduce((s, r) => s + r.pairAccentsOffered, 0);

      expect(classicRows.every((r) => r.stars >= 1)).toBe(true);
      expect(accentRows.every((r) => r.stars >= 1)).toBe(true);

      lines.push(
        `L${lv} CLASSIC: score=${Math.round(avg(classicRows, (r) => r.score))} tips=${Math.round(avg(classicRows, (r) => r.tipScore))} fever=${avg(classicRows, (r) => r.fevers).toFixed(1)} interrupts=${cInt.toFixed(1)} clear=${classicRows.filter((r) => r.stars >= 1).length}/10`,
      );
      lines.push(
        `L${lv} ACCENT : score=${Math.round(avg(accentRows, (r) => r.score))} tips=${Math.round(avg(accentRows, (r) => r.tipScore))} fever=${avg(accentRows, (r) => r.fevers).toFixed(1)} interrupts=${aInt.toFixed(1)} pairs=${aPairs.toFixed(1)} clear=${accentRows.filter((r) => r.stars >= 1).length}/10`,
      );
    }

    console.log("\n--- CHEF'S TOUCH A/B BENCHMARK (Hanna, 10 seeds/level) ---\n" + lines.join('\n') + '\n');
    expect(totalClassicInterruptions).toBeGreaterThan(0);
    expect(totalAccentInterruptions).toBe(0);
    expect(totalPairAccents).toBeGreaterThan(0);
  }, 20000);

  it('demonstrates distinct strengths across Hanna, Iris, and Wai strategies', () => {
    const levels = [1, 3, 5, 7, 9, 10];
    const seeds = Array.from({ length: 10 }, (_, i) => 20001 + i);

    const hannaRows: PolicyShiftResult[] = [];
    const irisCommonRows: PolicyShiftResult[] = [];
    const irisStratRows: PolicyShiftResult[] = [];
    const waiCommonRows: PolicyShiftResult[] = [];
    const waiStratRows: PolicyShiftResult[] = [];
    const lines: string[] = [];

    for (const lv of levels) {
      const hLv: PolicyShiftResult[] = [];
      const iLv: PolicyShiftResult[] = [];
      const icLv: PolicyShiftResult[] = [];
      const wLv: PolicyShiftResult[] = [];
      const wcLv: PolicyShiftResult[] = [];

      for (const seed of seeds) {
        hLv.push(runPolicyShift({ levelId: lv, charId: 'hanna', seed, policy: 'hanna_route', chefsTouchMode: 'accent' }));
        icLv.push(runPolicyShift({ levelId: lv, charId: 'iris', seed, policy: 'common', chefsTouchMode: 'accent' }));
        iLv.push(runPolicyShift({ levelId: lv, charId: 'iris', seed, policy: 'iris_checks', chefsTouchMode: 'accent' }));
        wcLv.push(runPolicyShift({ levelId: lv, charId: 'wai', seed, policy: 'common', chefsTouchMode: 'accent' }));
        wLv.push(runPolicyShift({ levelId: lv, charId: 'wai', seed, policy: 'wai_recovery', chefsTouchMode: 'accent' }));
      }

      hannaRows.push(...hLv);
      irisCommonRows.push(...icLv);
      irisStratRows.push(...iLv);
      waiCommonRows.push(...wcLv);
      waiStratRows.push(...wLv);

      lines.push(
        `L${lv} Hanna(route) : score=${Math.round(avg(hLv, (r) => r.score))} tip%=${avg(hLv, (r) => r.tipSharePct).toFixed(1)} tbl=${avg(hLv, (r) => r.tablesCompleted).toFixed(1)} dbl=${avg(hLv, (r) => r.doubleServes).toFixed(1)} wo=${avg(hLv, (r) => r.walkouts).toFixed(2)} 5★=${hLv.filter((r) => r.stars === 5).length}/10`,
      );
      lines.push(
        `L${lv} Iris(checks) : score=${Math.round(avg(iLv, (r) => r.score))} tip%=${avg(iLv, (r) => r.tipSharePct).toFixed(1)} tbl=${avg(iLv, (r) => r.tablesCompleted).toFixed(1)} charmTip=${Math.round(avg(iLv, (r) => r.irisCharmBonusTips))} (common=${Math.round(avg(icLv, (r) => r.irisCharmBonusTips))}) wo=${avg(iLv, (r) => r.walkouts).toFixed(2)} 5★=${iLv.filter((r) => r.stars === 5).length}/10`,
      );
      lines.push(
        `L${lv} Wai(recovery): score=${Math.round(avg(wLv, (r) => r.score))} tip%=${avg(wLv, (r) => r.tipSharePct).toFixed(1)} tbl=${avg(wLv, (r) => r.tablesCompleted).toFixed(1)} care=${Math.round(avg(wLv, (r) => r.waiPerfectCareBonus))} rescues=${avg(wLv, (r) => r.waiRescues).toFixed(1)} wo=${avg(wLv, (r) => r.walkouts).toFixed(2)} 5★=${wLv.filter((r) => r.stars === 5).length}/10`,
      );
    }

    console.log('\n--- 3-CHARACTER STRATEGY BENCHMARK (10 seeds/level, accent mode) ---\n' + lines.join('\n') + '\n');

    // All 3 characters clear 100% of sampled shifts on common star thresholds
    expect(hannaRows.every((r) => r.stars >= 1)).toBe(true);
    expect(irisStratRows.every((r) => r.stars >= 1)).toBe(true);
    expect(waiStratRows.every((r) => r.stars >= 1)).toBe(true);

    // Iris: check-banking strategy beats common on Starlight Charm bonus tips and tip share exceeds Hanna
    expect(avg(irisStratRows, (r) => r.irisCharmBonusTips)).toBeGreaterThan(
      avg(irisCommonRows, (r) => r.irisCharmBonusTips),
    );
    expect(avg(irisStratRows, (r) => r.tipSharePct)).toBeGreaterThan(
      avg(hannaRows, (r) => r.tipSharePct),
    );

    // Wai: earns positive 5-heart care bonus & keeps walkouts <= Hanna
    expect(avg(waiStratRows, (r) => r.waiPerfectCareBonus)).toBeGreaterThan(0);
    expect(avg(waiStratRows, (r) => r.walkouts)).toBeLessThanOrEqual(avg(hannaRows, (r) => r.walkouts));

    // Hanna: highest table throughput and double-serve count
    expect(avg(hannaRows, (r) => r.tablesCompleted)).toBeGreaterThan(avg(irisStratRows, (r) => r.tablesCompleted));
    expect(avg(hannaRows, (r) => r.doubleServes)).toBeGreaterThan(avg(waiStratRows, (r) => r.doubleServes));
  }, 20000);

  it("keeps all 10 shifts beatable across all 3 staff without tapping Chef's Touch", () => {
    for (const lv of LEVELS) {
      for (const ch of CHARACTERS) {
        const res = runPolicyShift({
          levelId: lv.id,
          charId: ch.id,
          seed: 3000 + lv.id * 17 + ch.id.length,
          policy: 'common',
          chefsTouchMode: 'accent',
          playChefTouch: false,
        });
        expect(res.phase).toBe('ended');
        expect(
          res.stars,
          `L${lv.id} ${ch.id} service-only failed (${res.score} vs 1★ ${lv.stars[0]})`,
        ).toBeGreaterThanOrEqual(1);
      }
    }
  });
});
