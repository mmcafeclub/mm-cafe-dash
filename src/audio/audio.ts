/**
 * M.M. Café Dash — Synthesized Web Audio SFX & Dynamic Bistro-Pop BGM
 * Pure Web Audio API (zero external audio files, royalty-free, offline ready).
 */

import type { GameSettings } from '../core/types.ts';

class ArcadeAudio {
  private ctx: AudioContext | null = null;
  private masterMuted = false;
  private sfxMuted = false;
  private bgmMuted = false;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmTempo = 122;
  private bgmFever = false;
  private bgmPlaying = false;

  applySettings(settings: GameSettings): void {
    this.masterMuted = settings.masterMuted;
    this.sfxMuted = settings.sfxMuted;
    this.bgmMuted = settings.bgmMuted;
    if (this.masterMuted || this.bgmMuted) this.stopBgmLoop();
    else if (this.bgmPlaying) this.scheduleBgmLoop();
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMasterMuted(flag: boolean): void {
    this.masterMuted = flag;
    if (this.masterMuted) this.stopBgmLoop();
    else if (this.bgmPlaying && !this.bgmMuted) this.scheduleBgmLoop();
  }

  setSfxMuted(flag: boolean): void {
    this.sfxMuted = flag;
  }

  setBgmMuted(flag: boolean): void {
    this.bgmMuted = flag;
    if (this.bgmMuted) this.stopBgmLoop();
    else if (this.bgmPlaying && !this.masterMuted) this.scheduleBgmLoop();
  }

  isEffectivelySfxMuted(): boolean {
    return this.masterMuted || this.sfxMuted;
  }

  isMasterMuted(): boolean {
    return this.masterMuted;
  }

  isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  isBgmMuted(): boolean {
    return this.bgmMuted;
  }

  startBgm(tempo = 122): void {
    this.bgmTempo = tempo;
    this.bgmFever = false;
    this.bgmPlaying = true;
    if (this.masterMuted || this.bgmMuted) return;
    this.scheduleBgmLoop();
  }

  setBgmEnergy(tempo: number, fever: boolean): void {
    this.bgmTempo = tempo;
    this.bgmFever = fever;
  }

  stopBgm(): void {
    this.bgmPlaying = false;
    this.stopBgmLoop();
  }

  private stopBgmLoop(): void {
    if (this.bgmTimer !== null) {
      window.clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private scheduleBgmLoop(): void {
    this.stopBgmLoop();
    if (!this.bgmPlaying || this.bgmMuted || this.masterMuted) return;

    // Warm upscale Western-bistro swing-pop progression (Fmaj7 -> Em7 -> Dm7 -> G7)
    const bassNotes = [174.61, 174.61, 164.81, 164.81, 146.83, 146.83, 196.0, 130.81];
    const leadNotes = [
      523.25, 0, 659.25, 587.33, 523.25, 0, 440.0, 523.25,
      659.25, 0, 783.99, 659.25, 587.33, 523.25, 440.0, 0,
      587.33, 0, 698.46, 659.25, 587.33, 0, 523.25, 440.0,
      523.25, 587.33, 659.25, 0, 783.99, 0, 659.25, 0,
    ];

    const tick = (): void => {
      if (!this.bgmPlaying || this.bgmMuted || this.masterMuted) return;
      if (this.ctx && this.ctx.state === 'running') {
        const s = this.bgmStep;
        const mult = this.bgmFever ? 1.12246 : 1.0; // +2 semitones during Fever!
        const lead = leadNotes[s % leadNotes.length];
        if (lead > 0) {
          this.bgmTone(lead * mult, 0.14, 'triangle', this.bgmFever ? 0.032 : 0.022);
          if (this.bgmFever && s % 2 === 0) {
            this.bgmTone(lead * mult * 1.5, 0.08, 'sine', 0.012);
          }
        }
        if (s % 4 === 0) {
          const bass = bassNotes[Math.floor(s / 4) % bassNotes.length] * mult;
          this.bgmTone(bass, 0.24, 'sine', 0.034);
        } else if (s % 4 === 2) {
          const bass = bassNotes[Math.floor(s / 4) % bassNotes.length] * mult;
          this.bgmTone(bass * 2.5, 0.09, 'sine', 0.014);
        }
        this.bgmStep = (s + 1) % 32;
      }
      const bpm = this.bgmFever ? Math.max(142, this.bgmTempo + 16) : this.bgmTempo;
      const stepMs = (60 / Math.max(90, bpm) / 2) * 1000;
      this.bgmTimer = window.setTimeout(tick, stepMs);
    };

    tick();
  }

  private bgmTone(freq: number, duration: number, type: OscillatorType, gain: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const vol = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    vol.gain.setValueAtTime(0.0001, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.014);
    vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(vol);
    vol.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private tone(freq: number, duration: number, type: OscillatorType = 'sine', gain = 0.08, delay = 0, slideTo?: number): void {
    if (this.isEffectivelySfxMuted()) return;
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const vol = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
    }
    vol.gain.setValueAtTime(0.0001, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.01);
    vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(vol);
    vol.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  introSting(): void {
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
      this.tone(n, i === 4 ? 0.42 : 0.14, 'triangle', 0.075, i * 0.055);
    });
  }

  select(): void {
    this.tone(520, 0.06, 'triangle', 0.07, 0, 780);
    this.tone(780, 0.08, 'sine', 0.055, 0.045, 1040);
  }

  confirm(): void {
    this.tone(587.33, 0.08, 'triangle', 0.08, 0);
    this.tone(880, 0.14, 'triangle', 0.085, 0.065);
  }

  click(): void {
    this.tone(600, 0.045, 'triangle', 0.045, 0, 740);
  }

  softDeny(): void {
    // Gentle muted wood knock — non-alarming cue for invalid taps (full tray, wrong dish, etc.)
    this.tone(185, 0.06, 'triangle', 0.04, 0, 145);
  }

  undo(): void {
    this.tone(520, 0.045, 'triangle', 0.045, 0, 410);
    this.tone(410, 0.045, 'sine', 0.03, 0.04, 340);
  }

  countdown(go = false): void {
    if (go) {
      this.tone(523.25, 0.08, 'triangle', 0.09, 0);
      this.tone(783.99, 0.08, 'triangle', 0.09, 0.05);
      this.tone(1046.5, 0.28, 'triangle', 0.1, 0.1);
    } else {
      this.tone(523.25, 0.11, 'triangle', 0.08, 0);
    }
  }

  arrival(): void {
    this.tone(659.25, 0.1, 'sine', 0.06, 0);
    this.tone(880, 0.16, 'sine', 0.06, 0.075);
  }

  seat(): void {
    this.tone(380, 0.08, 'triangle', 0.075, 0, 560);
  }

  colorMatch(): void {
    this.tone(783.99, 0.09, 'triangle', 0.08, 0);
    this.tone(1046.5, 0.16, 'sine', 0.085, 0.06);
  }

  perfectHost(): void {
    [783.99, 987.77, 1174.66, 1567.98].forEach((n, i) => {
      this.tone(n, 0.22, 'triangle', 0.08, i * 0.05);
    });
  }

  order(): void {
    this.tone(523.25, 0.07, 'triangle', 0.065, 0);
    this.tone(783.99, 0.1, 'sine', 0.065, 0.055, 987.77);
  }

  ready(): void {
    // Classic brass kitchen service bell!
    this.tone(1318.5, 0.22, 'sine', 0.08, 0);
    this.tone(2637.0, 0.14, 'sine', 0.035, 0);
  }

  pickup(): void {
    this.tone(480, 0.075, 'triangle', 0.065, 0, 680);
  }

  serve(combo = 1): void {
    // Subtle ceramic plate-contact click at the instant food lands on the table
    this.tone(2200, 0.025, 'triangle', 0.045, 0, 1400);
    const base = 523.25 * Math.pow(1.045, Math.min(Math.max(combo - 1, 0), 10));
    this.tone(base, 0.1, 'triangle', 0.075, 0);
    this.tone(base * 1.25, 0.12, 'triangle', 0.075, 0.05);
    this.tone(base * 1.5, 0.2, 'sine', 0.085, 0.1);
  }

  doubleServe(streak = 2): void {
    const f = streak >= 3 ? 1174.66 : 987.77;
    this.tone(f, 0.12, 'triangle', 0.08, 0);
    this.tone(f * 1.25, 0.18, 'sine', 0.085, 0.06);
  }

  comboStep(mult = 1.5): void {
    const f = 523.25 * Math.min(2.0, mult * 0.9);
    this.tone(f, 0.09, 'triangle', 0.075, 0);
    this.tone(f * 1.25, 0.13, 'triangle', 0.075, 0.05);
  }

  tablesideTap(count: number): void {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const n = scale[Math.min(scale.length - 1, Math.max(0, count - 1))];
    this.tone(n, 0.085, 'triangle', 0.09, 0, n * 1.06);
  }

  tablesideComplete(quality: number): void {
    if (quality >= 3) {
      [783.99, 1046.5, 1318.5, 1567.98].forEach((n, i) => {
        this.tone(n, 0.26, 'triangle', 0.09, i * 0.045);
      });
    } else {
      this.tone(659.25, 0.12, 'triangle', 0.075, 0);
      this.tone(880, 0.18, 'sine', 0.075, 0.06);
    }
  }

  accentOpen(): void {
    this.tone(1046.5, 0.08, 'sine', 0.055, 0, 1174.66);
    this.tone(1567.98, 0.14, 'triangle', 0.045, 0.05);
  }

  waiRescue(): void {
    [349.23, 440.0, 523.25, 659.25, 880.0].forEach((n, i) => {
      this.tone(n, 0.34, 'sine', 0.068, i * 0.045);
    });
  }

  irisCharmTip(): void {
    [987.77, 1174.66, 1567.98, 1975.53].forEach((n, i) => {
      this.tone(n, 0.18, 'triangle', 0.062, i * 0.04);
    });
  }

  reorder(): void {
    this.tone(784, 0.08, 'sine', 0.06, 0);
    this.tone(1046.5, 0.14, 'triangle', 0.06, 0.07);
  }

  coin(): void {
    this.tone(1318.5, 0.07, 'sine', 0.055, 0);
    this.tone(1760, 0.13, 'sine', 0.055, 0.055);
  }

  bus(): void {
    this.tone(340, 0.06, 'triangle', 0.055, 0, 540);
  }

  dump(isDouble = false): void {
    this.tone(420, 0.08, 'triangle', 0.065, 0, 290);
    this.tone(659, 0.11, 'sine', 0.065, 0.055);
    if (isDouble) this.tone(988, 0.18, 'triangle', 0.08, 0.11);
  }

  starPop(starNum = 1): void {
    const pitches = [659.25, 783.99, 987.77, 1174.66, 1318.5];
    const pitch = pitches[Math.min(4, Math.max(0, starNum - 1))];
    this.tone(pitch, 0.14, 'triangle', 0.09, 0);
    this.tone(pitch * 1.25, 0.24, 'sine', 0.085, 0.07);
  }

  special(): void {
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((n, i) => {
      this.tone(n, 0.24, i < 4 ? 'triangle' : 'sine', 0.08, i * 0.045);
    });
  }

  feverStart(): void {
    [587.33, 783.99, 987.77, 1174.66, 1567.98].forEach((n, i) => {
      this.tone(n, 0.28, 'triangle', 0.09, i * 0.04);
    });
  }

  peakHour(): void {
    this.tone(1174.66, 0.16, 'sine', 0.085, 0);
    this.tone(1174.66, 0.16, 'sine', 0.085, 0.16);
    this.tone(1567.98, 0.3, 'triangle', 0.09, 0.32);
  }

  angry(): void {
    this.tone(210, 0.14, 'sawtooth', 0.048, 0, 150);
    this.tone(165, 0.2, 'sawtooth', 0.048, 0.11, 115);
  }

  closing(): void {
    this.tone(880, 0.14, 'triangle', 0.075, 0);
    this.tone(659.25, 0.16, 'triangle', 0.075, 0.15);
    this.tone(523.25, 0.28, 'sine', 0.075, 0.31);
  }

  victory(): void {
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((n, i) => {
      this.tone(n, i === 5 ? 0.5 : 0.14, 'triangle', 0.085, i * 0.075);
    });
  }

  fail(): void {
    [392.0, 349.23, 311.13, 261.63].forEach((n, i) => {
      this.tone(n, 0.22, 'triangle', 0.065, i * 0.14);
    });
  }

  scrubTick(): void {
    // Soft cloth swoosh tick while holding to clean
    this.tone(680, 0.055, 'triangle', 0.028, 0, 980);
    this.tone(1120, 0.04, 'sine', 0.016, 0.03, 860);
  }

  cleanDone(): void {
    this.tone(783.99, 0.08, 'triangle', 0.075, 0);
    this.tone(1046.5, 0.11, 'sine', 0.075, 0.05);
    this.tone(1567.98, 0.2, 'triangle', 0.068, 0.1);
  }

  spillSpawn(): void {
    this.tone(360, 0.09, 'sine', 0.06, 0, 210);
    this.tone(240, 0.12, 'triangle', 0.045, 0.06, 170);
  }

  slip(): void {
    this.tone(520, 0.1, 'triangle', 0.07, 0, 240);
    this.tone(260, 0.14, 'sawtooth', 0.036, 0.07, 420);
  }

  orderSeatTap(idx = 0): void {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const n = scale[Math.min(scale.length - 1, Math.max(0, idx))];
    this.tone(n, 0.08, 'triangle', 0.075, 0, n * 1.08);
  }
}

export const sound = new ArcadeAudio();
