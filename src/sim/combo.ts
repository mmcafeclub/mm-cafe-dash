import { COMBO_TIERS, RULES } from '../core/config.ts';
import type { GameState } from '../core/types.ts';

export function getComboTierInfo(comboCount: number): { tier: number; mult: number; label: string } {
  let tier = 0;
  for (let i = COMBO_TIERS.length - 1; i >= 0; i--) {
    if (comboCount >= COMBO_TIERS[i].min) {
      tier = i;
      break;
    }
  }
  return {
    tier,
    mult: COMBO_TIERS[tier].mult,
    label: COMBO_TIERS[tier].label,
  };
}

export function getScoreMultiplier(state: GameState): number {
  const comboMult = getComboTierInfo(state.comboCount).mult;
  const feverMult = state.feverTimer > 0 ? RULES.feverScoreMult : 1.0;
  return comboMult * feverMult;
}

export function registerComboAction(state: GameState, x: number, y: number): void {
  state.comboCount += 1;
  state.comboTimer = state.comboDuration;
  if (state.comboCount > state.maxCombo) {
    state.maxCombo = state.comboCount;
  }
  const info = getComboTierInfo(state.comboCount);
  if (info.tier > state.comboTier) {
    state.comboTier = info.tier;
    state.events.push({ type: 'combo_step', value: info.mult, text: info.label, x, y });
    state.floatingTexts.push({
      x,
      y: y - 42,
      text: `${info.label} ×${info.mult}`,
      color: '#C41E2A',
      size: 22,
      life: 1.15,
      maxLife: 1.15,
      vy: -38,
      isStamp: true,
    });
    if (info.tier >= 2) {
      state.shakeTimer = Math.max(state.shakeTimer, 0.16);
      state.shakeMag = Math.max(state.shakeMag, 4);
    }
  }
}

export function breakCombo(state: GameState): void {
  state.comboCount = 0;
  state.comboTimer = 0;
  state.comboTier = 0;
  state.serveStreak = 0;
  state.colorMatchStreak = 0;
}

export function addFeverCharge(state: GameState, amount: number): void {
  if (state.feverTimer > 0) return;
  const peakBoost = state.peakHourTimer > 0 ? RULES.peakHourFeverMult : 1.0;
  state.feverCharge = Math.min(100, state.feverCharge + amount * peakBoost);
  if (state.feverCharge >= 100) {
    triggerFever(state);
  }
}

export function triggerFever(state: GameState): void {
  state.feverCharge = 0;
  state.feverTimer = state.feverDuration;
  state.feverCount += 1;
  state.hitStopTimer = Math.max(state.hitStopTimer, 0.045);
  state.shakeTimer = Math.max(state.shakeTimer, 0.3);
  state.shakeMag = Math.max(state.shakeMag, 7);
  state.events.push({ type: 'fever_start' });
  state.events.push({ type: 'banner', text: 'FEVER TIME!' });

  // Grant +1 heart of cheer across dining room & queue!
  for (const g of state.queue) g.hearts = Math.min(g.maxHearts, g.hearts + 1);
  for (const t of state.tables) {
    if (t.group) t.hearts = Math.min(t.maxHearts, t.hearts + 1);
  }
}

export function updateComboAndFever(state: GameState, dt: number): void {
  // Pause combo decay while tableside prompt, order dialog, or active hold-to-clean is running
  const pausedByInteraction = Boolean(
    state.tablesidePrompt || state.orderDialog || state.waitress.cleaning?.active,
  );
  if (!pausedByInteraction && state.comboCount > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) {
      state.comboCount = 0;
      state.comboTimer = 0;
      state.comboTier = 0;
    }
  }

  if (state.feverTimer > 0) {
    state.feverTimer = Math.max(0, state.feverTimer - dt);
  }

  if (state.peakHourTimer > 0) {
    state.peakHourTimer = Math.max(0, state.peakHourTimer - dt);
  }

  // Trigger scripted Peak Hours based on level progress
  if (state.phase === 'playing' && state.peakHoursTriggered < state.level.peakHours.length) {
    const progress = state.elapsed / Math.max(1, state.level.duration);
    const nextAt = state.level.peakHours[state.peakHoursTriggered];
    if (progress >= nextAt) {
      state.peakHoursTriggered += 1;
      state.peakHourTimer = RULES.peakHourDuration;
      state.events.push({ type: 'peak_hour' });
      state.events.push({ type: 'banner', text: 'PEAK HOUR!' });
      state.shakeTimer = Math.max(state.shakeTimer, 0.22);
      state.shakeMag = Math.max(state.shakeMag, 5);
    }
  }
}
