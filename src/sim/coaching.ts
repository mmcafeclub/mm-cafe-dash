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
  if (state.character.id === 'iris' && m.irisCharmActivations > 0 && m.irisCharmChecks === 0) {
    return 'Tip: Wait until 1–2 tables want their bill before activating Starlight Charm to double their tips.';
  }
  if (m.singleDirtyDropsWhenPairAvailable > 0) {
    return 'Tip: Try returning two dirty plates together for the +55 ×2 Clear bonus.';
  }
  if (m.singleServesWhenPairReady > 0) {
    if (state.character.id === 'hanna') {
      return 'Tip: Tap both pass windows to chain Double Serves — Express Service pulls long trips inside the streak.';
    }
    return 'Tip: Tap both pass windows when two dishes are ready to chain a Double Serve.';
  }
  if (m.colorMissesWhenMatchAvailable > 0) {
    return 'Tip: Match guests to tables with the same color & symbol for +50 and bonus patience.';
  }
  if (m.specialReadyUnusedSeconds >= 6) {
    return `Tip: Trigger ${state.character.special.name} sooner once the orb hits 100%.`;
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
  return 'Clean routing! Chain quick actions to keep your × multiplier climbing.';
}
