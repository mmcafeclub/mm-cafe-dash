import { COMBO_TIERS, RULES } from '../core/config.ts';
import type { GameState } from '../core/types.ts';
import { cosmeticRange } from './rng.ts';

export function isSignatureBonusActive(state: GameState): boolean {
  return state.feverTimer > 0 || state.peakHourTimer > 0;
}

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

function pushLocalFloat(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
  size: number,
  isStamp = false,
): void {
  state.floatingTexts.push({ x, y, text, color, size, life: 1.1, maxLife: 1.1, vy: -40, isStamp });
}

function pushHeartParticles(state: GameState, x: number, y: number, count: number, color: string): void {
  const cap = 300;
  for (let i = 0; i < count; i++) {
    if (state.particles.length >= cap) break;
    const a = cosmeticRange(0, Math.PI * 2);
    const spd = cosmeticRange(42, 118);
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 30,
      size: cosmeticRange(6, 9),
      color,
      kind: 'heart',
      life: cosmeticRange(0.42, 0.8),
      maxLife: 0.85,
    });
  }
}

function activateSignatureEventBurst(state: GameState, source: 'fever' | 'peak'): void {
  const fb = state.character.feverBonus;
  const wx = state.waitress.x;
  const wy = state.waitress.y;

  if (fb.id === 'express_clean') {
    if (source === 'fever') {
      for (const g of state.queue) g.hearts = Math.min(g.maxHearts, g.hearts + 1);
      for (const t of state.tables) if (t.group) t.hearts = Math.min(t.maxHearts, t.hearts + 1);
    }
    pushLocalFloat(state, wx, wy - 116, '✨ 2× CLEAN!', '#D49A24', 18, true);
  } else if (fb.id === 'sparkle') {
    state.shiftMetrics.irisCharmActivations += 1;
    for (const g of state.queue) g.hearts = Math.min(g.maxHearts, g.hearts + 2);
    for (const t of state.tables) if (t.group) t.hearts = Math.min(t.maxHearts, t.hearts + 2);
    pushLocalFloat(state, wx, wy - 116, '✦ 2× TIPS!', '#D49A24', 18, true);
  } else if (fb.id === 'hospitality') {
    let rescuedCount = 0;
    let totalRestored = 0;

    for (const g of state.queue) {
      const prev = g.hearts;
      const delta = Math.max(0, g.maxHearts - prev);
      if (delta >= 0.15) totalRestored += delta;
      if (prev <= 2.4 && delta >= 0.15) {
        rescuedCount += 1;
        pushLocalFloat(state, g.x, g.y - 44, `RESCUED! +${delta.toFixed(1)}♥`, '#4F8A6E', 15, true);
        pushHeartParticles(state, g.x, g.y - 16, 10, '#4F8A6E');
      } else if (delta >= 0.35) {
        pushLocalFloat(state, g.x, g.y - 40, `+${delta.toFixed(1)}♥`, '#EA7484', 14, false);
        pushHeartParticles(state, g.x, g.y - 14, 5, '#EA7484');
      }
      g.hearts = g.maxHearts;
    }

    for (const t of state.tables) {
      if (!t.group) continue;
      const prev = t.hearts;
      const delta = Math.max(0, t.maxHearts - prev);
      if (delta >= 0.15) totalRestored += delta;
      if (prev <= 2.4 && delta >= 0.15) {
        rescuedCount += 1;
        t.reactionTimer = 0.65;
        t.pulseTimer = 0.45;
        pushLocalFloat(state, t.x, t.y - 84, `RESCUED! +${delta.toFixed(1)}♥`, '#4F8A6E', 16, true);
        pushHeartParticles(state, t.x, t.y - 20, 10, '#4F8A6E');
      } else if (delta >= 0.35) {
        t.reactionTimer = 0.45;
        pushLocalFloat(state, t.x, t.y - 78, `+${delta.toFixed(1)}♥`, '#EA7484', 14, false);
        pushHeartParticles(state, t.x, t.y - 16, 5, '#EA7484');
      }
      t.hearts = t.maxHearts;
    }

    state.shiftMetrics.waiRescues += rescuedCount;
    state.shiftMetrics.waiHeartsRestored += totalRestored;
    pushLocalFloat(
      state,
      wx,
      wy - 118,
      rescuedCount > 0 ? `RESCUED ${rescuedCount}!` : '♥ WARM HOSPITALITY!',
      '#4F8A6E',
      18,
      true,
    );
    if (rescuedCount > 0) {
      state.events.push({ type: 'wai_rescue', value: rescuedCount, x: wx, y: wy });
    }
  }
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

  activateSignatureEventBurst(state, 'fever');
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
      activateSignatureEventBurst(state, 'peak');
    }
  }
}
