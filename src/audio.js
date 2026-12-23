/**
 * MM Cafe Dash — Arcade Sound Effects + Upbeat Cafe-Pop Synth BGM
 * Pure Web Audio API (zero external audio files, works completely offline).
 */

class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.sfxMuted = false;
    this.bgmMuted = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmTempo = 122; // BPM, boosts during rush!
    this.bgmPlaying = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setSfxMuted(flag) {
    this.sfxMuted = Boolean(flag);
  }

  setBgmMuted(flag) {
    this.bgmMuted = Boolean(flag);
    if (this.bgmMuted) this.stopBgm();
    else if (this.bgmPlaying) this._scheduleBgmLoop();
  }

  startBgm(tempo = 122) {
    this.bgmTempo = tempo;
    this.bgmPlaying = true;
    if (this.bgmMuted) return;
    this._scheduleBgmLoop();
  }

  setBgmTempo(tempo) {
    this.bgmTempo = tempo;
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  _scheduleBgmLoop() {
    this.stopBgm();
    if (!this.bgmPlaying || this.bgmMuted) return;

    // Cheerful bouncy major-7th Japanese cafe-pop progression (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
    const bassNotes = [174.61, 174.61, 164.81, 164.81, 146.83, 146.83, 130.81, 196.0];
    const leadNotes = [
      523.25, 0, 659.25, 587.33, 523.25, 0, 440.0, 523.25,
      659.25, 0, 783.99, 659.25, 587.33, 523.25, 440.0, 0,
      587.33, 0, 698.46, 659.25, 587.33, 0, 523.25, 440.0,
      523.25, 587.33, 659.25, 0, 783.99, 0, 659.25, 0,
    ];

    const tick = () => {
      if (!this.bgmPlaying || this.bgmMuted) return;
      if (this.ctx && this.ctx.state === 'running') {
        const s = this.bgmStep;
        const lead = leadNotes[s % leadNotes.length];
        if (lead > 0) {
          this._bgmTone(lead, 0.14, 'triangle', 0.024);
        }
        if (s % 4 === 0) {
          const bass = bassNotes[Math.floor(s / 4) % bassNotes.length];
          this._bgmTone(bass, 0.24, 'sine', 0.036);
        } else if (s % 4 === 2) {
          // Soft off-beat chord blip
          const bass = bassNotes[Math.floor(s / 4) % bassNotes.length];
          this._bgmTone(bass * 2.5, 0.09, 'sine', 0.015);
        }
        this.bgmStep = (s + 1) % 32;
      }
      const stepMs = (60 / Math.max(90, this.bgmTempo) / 2) * 1000;
      this.bgmTimer = setTimeout(tick, stepMs);
    };

    tick();
  }

  _bgmTone(freq, duration, type, gain) {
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

  _tone(freq, duration, type = 'sine', gain = 0.08, delay = 0, slideTo = null) {
    if (this.sfxMuted) return;
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const vol = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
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

  select() {
    this._tone(520, 0.06, 'triangle', 0.075, 0, 780);
    this._tone(780, 0.08, 'sine', 0.06, 0.045, 1040);
  }

  confirm() {
    this._tone(587.33, 0.08, 'triangle', 0.08, 0);
    this._tone(880, 0.14, 'triangle', 0.085, 0.065);
  }

  click() {
    this._tone(600, 0.045, 'triangle', 0.045, 0, 740);
  }

  countdown(go = false) {
    if (go) {
      this._tone(523.25, 0.08, 'triangle', 0.09, 0);
      this._tone(783.99, 0.08, 'triangle', 0.09, 0.05);
      this._tone(1046.5, 0.28, 'triangle', 0.1, 0.1);
    } else {
      this._tone(523.25, 0.11, 'triangle', 0.08, 0);
    }
  }

  arrival() {
    this._tone(659.25, 0.1, 'sine', 0.06, 0);
    this._tone(880, 0.16, 'sine', 0.06, 0.075);
  }

  seat() {
    this._tone(380, 0.08, 'triangle', 0.075, 0, 560);
  }

  order() {
    this._tone(523.25, 0.07, 'triangle', 0.065, 0);
    this._tone(783.99, 0.1, 'sine', 0.065, 0.055, 987.77);
  }

  ready() {
    this._tone(1046.5, 0.12, 'triangle', 0.075, 0);
    this._tone(1318.5, 0.2, 'sine', 0.065, 0.08);
  }

  pickup() {
    this._tone(480, 0.075, 'triangle', 0.065, 0, 680);
  }

  serve(chain = 1) {
    const base = 523.25 * Math.pow(1.07, Math.min(Math.max(chain - 1, 0), 6));
    this._tone(base, 0.1, 'triangle', 0.075, 0);
    this._tone(base * 1.25, 0.12, 'triangle', 0.075, 0.05);
    this._tone(base * 1.5, 0.2, 'sine', 0.085, 0.1);
  }

  reorder() {
    this._tone(784, 0.08, 'sine', 0.06, 0);
    this._tone(1046.5, 0.14, 'triangle', 0.06, 0.07);
  }

  coin() {
    this._tone(1318.5, 0.07, 'sine', 0.055, 0);
    this._tone(1760, 0.13, 'sine', 0.055, 0.055);
  }

  bus() {
    this._tone(340, 0.06, 'triangle', 0.055, 0, 540);
  }

  dump(isDouble = false) {
    this._tone(420, 0.08, 'triangle', 0.065, 0, 290);
    this._tone(659, 0.11, 'sine', 0.065, 0.055);
    if (isDouble) {
      this._tone(988, 0.18, 'triangle', 0.08, 0.11);
    }
  }

  starPop(starNum = 1) {
    const pitch = [783.99, 987.77, 1318.5][Math.min(2, Math.max(0, starNum - 1))];
    this._tone(pitch, 0.14, 'triangle', 0.09, 0);
    this._tone(pitch * 1.25, 0.24, 'sine', 0.085, 0.07);
  }

  special() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((n, i) => {
      this._tone(n, 0.24, i < 4 ? 'triangle' : 'sine', 0.08, i * 0.045);
    });
  }

  angry() {
    this._tone(210, 0.14, 'sawtooth', 0.05, 0, 150);
    this._tone(165, 0.2, 'sawtooth', 0.05, 0.11, 115);
  }

  closing() {
    this._tone(880, 0.14, 'triangle', 0.075, 0);
    this._tone(659.25, 0.16, 'triangle', 0.075, 0.15);
    this._tone(523.25, 0.28, 'sine', 0.075, 0.31);
  }

  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => {
      this._tone(n, i === 4 ? 0.5 : 0.15, 'triangle', 0.085, i * 0.085);
    });
  }

  fail() {
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((n, i) => {
      this._tone(n, 0.22, 'triangle', 0.065, i * 0.14);
    });
  }
}

export const sound = new ArcadeAudio();
