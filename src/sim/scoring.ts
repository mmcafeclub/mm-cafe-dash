import { RULES } from '../core/config.ts';
import type { GameState, LevelConfig, TableState } from '../core/types.ts';
import { isSignatureBonusActive } from './combo.ts';

export function computeStars(score: number, level: LevelConfig, survived: boolean): number {
  if (!survived) return 0;
  let earned = 0;
  for (let i = 0; i < 5; i++) {
    if (score >= level.stars[i]) earned = i + 1;
  }
  return earned;
}

export interface CheckPayoutBreakdown {
  bill: number;
  baseTip: number;
  charmExtraTip: number;
  waiCareBonus: number;
  totalTip: number;
}

export function computeCheckPayout(
  state: GameState,
  tbl: TableState,
  opts?: { assumeCharm?: boolean },
): CheckPayoutBreakdown {
  const ratio = Math.max(0.2, Math.min(1, tbl.hearts / tbl.maxHearts));
  const matchTipMult = tbl.colorMatched ? 1.15 : 1.0;
  const favMult = tbl.group?.favoriteId ? RULES.favoriteTipMult : 1.0;
  const guestTip = tbl.group?.spec.tip ?? 1.0;
  const spillMult = tbl.spillPenaltyApplied ? 0.75 : 1.0;
  const baseTipMult =
    guestTip * state.character.stats.tip * matchTipMult * tbl.flairTipMult * favMult * spillMult;
  const baseTip = Math.round(tbl.billAmount * RULES.tipRate * ratio * baseTipMult);

  const charmActive =
    state.character.feverBonus.id === 'sparkle' && (opts?.assumeCharm ?? isSignatureBonusActive(state));
  const tipWithCharm = charmActive
    ? Math.round(tbl.billAmount * RULES.tipRate * ratio * baseTipMult * RULES.irisCharmTipMult)
    : baseTip;
  const charmExtraTip = Math.max(0, tipWithCharm - baseTip);

  const waiCareBonus =
    state.character.id === 'wai' && tbl.hearts >= RULES.waiCareHeartThreshold
      ? Math.round(
          tbl.billAmount *
            (state.walkouts === 0 ? RULES.waiCareBonusRateClean : RULES.waiCareBonusRateNormal),
        )
      : 0;

  return {
    bill: tbl.billAmount,
    baseTip,
    charmExtraTip,
    waiCareBonus,
    totalTip: baseTip + charmExtraTip + waiCareBonus,
  };
}
