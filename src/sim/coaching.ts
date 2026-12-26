import type { GameState } from '../core/types.ts';

/**
 * Generates ONE specific, factual coaching tip based on what actually happened
 * during the shift. Never shows generic tips or false opportunities.
 */
export function buildContextualCoachingTip(state: GameState): string {
  const m = state.shiftMetrics;

  if (state.character.id === 'wai' && state.walkouts > 0 && m.specialReadyUnusedSeconds >= 3) {
    return 'Tip: Trigger Warm Hospitality when hearts drop low — it rescues every guest and freezes patience.';
  }
  if (state.walkouts > 0) {
    return 'Tip: Watch flashing 1-heart tables first — avoiding walkouts protects your CHAIN and reputation.';
  }
  if (m.tableSpillsMissed + m.floorSpillsMissed > 0) {
    return 'Tip: Free a hand and hold on spills to wipe them before meals end for bonus points & happy guests.';
  }
  if (m.floorSlips > 0) {
    return 'Tip: Route around wet floor puddles — or hold on them with a free hand to clear them for +120.';
  }
  if (state.character.id === 'iris' && m.irisCharmActivations > 0 && m.irisCharmChecks === 0) {
    return 'Tip: Wait until 1–2 tables want their bill before activating Starlight Charm to double their tips.';
  }
  if (m.colorMissesWhenMatchAvailable > 0) {
    return 'Tip: Match guests to tables with the same color & symbol for +50 and bonus patience.';
  }
  if (m.midWalkRedirects >= 10) {
    return 'Tip: Commit to each walk instead of redirecting mid-aisle — crisp routes keep your CHAIN growing.';
  }
  if (m.specialReadyUnusedSeconds >= 8) {
    return `Tip: Trigger ${state.character.special.name} sooner once the orb hits 100%.`;
  }
  if (state.finalStars > 0 && state.finalStars < 3) {
    return 'Tip: Reach 3★ to unlock the next shift — match colors, hold cleans cleanly, and protect your CHAIN.';
  }
  if (state.chefsTouchMode === 'accent') {
    if (m.accentPromptsOffered >= 3 && m.accentHits === 0) {
      return 'Tip: Tap the glowing gold ring on Signature ★ dishes for a quick bonus tip and heart boost.';
    }
  } else if (m.missedTablesidePrompts > 0) {
    return 'Tip: Tap Chef’s Touch on Signature ★ dishes to earn extra tips and refill hearts.';
  }
  if (state.finalStars === 5 && state.walkouts === 0) {
    return 'Spotless shift! Every table served smoothly with zero walkouts.';
  }
  return 'Crisp floor control! Hold cleans cleanly and chain actions to push your × multiplier higher.';
}
