import type { GameState } from '../core/types.ts';

/**
 * Generates ONE specific, factual coaching tip based on what actually happened
 * during the shift. Never shows generic tips or false opportunities.
 */
export function buildContextualCoachingTip(state: GameState): string {
  const m = state.shiftMetrics;

  if (state.walkouts > 0) {
    return 'Tip: Watch flashing 1-heart tables first — avoiding walkouts protects your CHAIN and reputation.';
  }
  if (m.singleDirtyDropsWhenPairAvailable > 0) {
    return 'Tip: Try returning two dirty plates together for the +55 ×2 Clear bonus.';
  }
  if (m.singleServesWhenPairReady > 0) {
    return 'Tip: Tap both pass windows when two dishes are ready to chain a Double Serve.';
  }
  if (m.colorMissesWhenMatchAvailable > 0) {
    return 'Tip: Match guests to tables with the same color & symbol for +50 and bonus patience.';
  }
  if (m.specialReadyUnusedSeconds >= 6) {
    return `Tip: Trigger ${state.character.special.name} sooner once the orb hits 100%.`;
  }
  if (m.missedTablesidePrompts > 0) {
    return 'Tip: Tap Chef’s Touch on Signature ★ dishes to earn extra tips and refill hearts.';
  }
  if (state.finalStars === 5 && state.walkouts === 0) {
    return 'Spotless shift! Every table served smoothly with zero walkouts.';
  }
  return 'Clean routing! Chain quick actions to keep your × multiplier climbing.';
}
