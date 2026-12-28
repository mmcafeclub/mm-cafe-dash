/**
 * M.M. Café Dash — Synthesized Web Audio SFX, 4 Ambient Café BGM Tracks &
 * 4 Cheerful Performance Stage Loops (audio-clock lookahead scheduler).
 * Pure Web Audio API (zero external audio files, royalty-free, offline ready).
 */

import type { BgmTrackId, GameSettings, StageActId, StageGrade } from '../core/types.ts';

interface MusicNoteDef {
  lead?: number;
  lead2?: number;
  bass?: number;
  chord?: number[];
  hat?: boolean;
  kick?: boolean;
  clap?: boolean;
  wave?: OscillatorType;
  dur?: number;
}

const TRACK_LABELS: Record<BgmTrackId, string> = {
  bistro_morning: 'Morning Bistro',
  parisian_waltz: 'Parisian Café Waltz',
  twilight_lounge: 'Twilight Lounge',
  grand_encore: 'Grand Encore',
};

/** 4 distinct ambient cafe tracks across Shifts 1–10 (32 steps = 4 bars). */
const CAFE_TRACKS: Record<BgmTrackId, { stepsPerBeat: number; baseBpmOffset: number; steps: MusicNoteDef[] }> = {
  // Warm F Major Western-bistro swing-pop (Fmaj7 -> Em7 -> Dm7 -> G7)
  bistro_morning: {
    stepsPerBeat: 2,
    baseBpmOffset: 0,
    steps: [
      { bass: 174.61, chord: [349.23, 440, 523.25], lead: 523.25, kick: true },
      { hat: true },
      { lead: 659.25, hat: true },
      { bass: 220, lead: 587.33 },
      { bass: 174.61, lead: 523.25, hat: true },
      { lead: 440 },
      { bass: 261.63, lead: 523.25, hat: true },
      { clap: true },
      // Bar 2: Em7
      { bass: 164.81, chord: [329.63, 392, 493.88], lead: 659.25, kick: true },
      { hat: true },
      { lead: 783.99, hat: true },
      { bass: 246.94, lead: 659.25 },
      { bass: 164.81, lead: 587.33, hat: true },
      { lead: 523.25 },
      { bass: 196, lead: 440, hat: true },
      { hat: true },
      // Bar 3: Dm7
      { bass: 146.83, chord: [293.66, 349.23, 440], lead: 587.33, kick: true },
      { hat: true },
      { lead: 698.46, hat: true },
      { bass: 220, lead: 659.25 },
      { bass: 146.83, lead: 587.33, hat: true },
      { lead: 523.25 },
      { bass: 174.61, lead: 440, hat: true },
      { clap: true },
      // Bar 4: G7 -> C cadence turnaround
      { bass: 196.0, chord: [349.23, 392, 493.88], lead: 523.25, kick: true },
      { lead: 587.33, hat: true },
      { bass: 130.81, lead: 659.25, hat: true },
      { hat: true },
      { bass: 196.0, lead: 783.99, kick: true },
      { hat: true },
      { bass: 130.81, lead: 659.25, hat: true },
      { clap: true },
    ],
  },

  // Lilting G Major 3/4 Parisian café waltz (Gmaj7 -> Bm7 -> Cmaj7 -> D7) — 24 steps = 4 bars of 3 beats
  parisian_waltz: {
    stepsPerBeat: 2,
    baseBpmOffset: -6,
    steps: [
      // Bar 1: Gmaj7 (oom-pah-pah)
      { bass: 196.0, lead: 587.33, kick: true, wave: 'sine' },
      { lead: 739.99 },
      { chord: [392, 493.88, 587.33], lead: 783.99, hat: true },
      {},
      { chord: [392, 493.88, 587.33], lead: 659.25, hat: true },
      { lead: 587.33 },
      // Bar 2: Bm7
      { bass: 123.47, lead: 739.99, kick: true, wave: 'sine' },
      { lead: 783.99 },
      { chord: [369.99, 440, 493.88], lead: 880, hat: true },
      {},
      { chord: [369.99, 440, 493.88], lead: 739.99, hat: true },
      { lead: 587.33 },
      // Bar 3: Cmaj7
      { bass: 130.81, lead: 659.25, kick: true, wave: 'sine' },
      { lead: 783.99 },
      { chord: [329.63, 392, 493.88], lead: 987.77, hat: true },
      {},
      { chord: [329.63, 392, 493.88], lead: 783.99, hat: true },
      { lead: 659.25 },
      // Bar 4: D7 turnaround
      { bass: 146.83, lead: 587.33, kick: true, wave: 'sine' },
      { lead: 659.25 },
      { chord: [369.99, 440, 523.25], lead: 739.99, hat: true },
      {},
      { chord: [369.99, 440, 523.25], lead: 659.25, hat: true },
      { lead: 587.33 },
    ],
  },

  // Smooth evening Eb Major jazz-pop lounge (Cm9 -> Fm9 -> Bb13 -> Ebmaj7)
  twilight_lounge: {
    stepsPerBeat: 2,
    baseBpmOffset: -10,
    steps: [
      { bass: 130.81, chord: [311.13, 392, 466.16], lead: 587.33, kick: true, wave: 'sine' },
      { hat: true },
      {},
      { lead: 622.25, hat: true, wave: 'sine' },
      { bass: 155.56, lead: 783.99, hat: true, wave: 'sine' },
      {},
      { bass: 196.0, chord: [311.13, 392, 466.16], lead: 698.46 },
      { hat: true },
      // Fm9
      { bass: 174.61, chord: [311.13, 415.3, 523.25], lead: 622.25, kick: true, wave: 'sine' },
      { hat: true },
      { lead: 698.46 },
      { hat: true },
      { bass: 130.81, lead: 523.25, wave: 'sine' },
      { lead: 587.33, hat: true },
      { bass: 174.61, chord: [311.13, 415.3, 523.25] },
      { clap: true },
      // Bb13
      { bass: 116.54, chord: [311.13, 415.3, 466.16], lead: 698.46, kick: true, wave: 'sine' },
      { hat: true },
      { lead: 783.99, wave: 'sine' },
      { hat: true },
      { bass: 146.83, lead: 622.25, wave: 'sine' },
      { hat: true },
      { bass: 174.61, lead: 587.33 },
      { hat: true },
      // Ebmaj7
      { bass: 155.56, chord: [311.13, 392, 466.16], lead: 622.25, kick: true, wave: 'sine' },
      { hat: true },
      { lead: 783.99, wave: 'sine' },
      { hat: true },
      { bass: 196.0, lead: 932.33, wave: 'sine' },
      {},
      { bass: 155.56, lead: 783.99, hat: true },
      { clap: true },
    ],
  },

  // Upbeat D Major electro-swing finale (Dmaj7 -> B7 -> Em7 -> A7)
  grand_encore: {
    stepsPerBeat: 2,
    baseBpmOffset: 6,
    steps: [
      { bass: 146.83, chord: [293.66, 369.99, 440], lead: 587.33, kick: true },
      { lead: 659.25, hat: true },
      { bass: 220, lead: 739.99, hat: true },
      { clap: true },
      { bass: 146.83, lead: 880, kick: true },
      { lead: 739.99, hat: true },
      { bass: 185, chord: [293.66, 369.99, 440], lead: 587.33, hat: true },
      { clap: true },
      // B7
      { bass: 123.47, chord: [311.13, 369.99, 440], lead: 739.99, kick: true },
      { lead: 783.99, hat: true },
      { bass: 185, lead: 987.77, hat: true },
      { clap: true },
      { bass: 123.47, lead: 739.99, kick: true },
      { hat: true },
      { bass: 146.83, lead: 659.25, hat: true },
      { clap: true },
      // Em7
      { bass: 164.81, chord: [329.63, 392, 493.88], lead: 659.25, kick: true },
      { lead: 783.99, hat: true },
      { bass: 246.94, lead: 987.77, hat: true },
      { clap: true },
      { bass: 164.81, lead: 880, kick: true },
      { lead: 783.99, hat: true },
      { bass: 196, lead: 659.25, hat: true },
      { clap: true },
      // A7 turnaround
      { bass: 220, chord: [329.63, 392, 554.37], lead: 739.99, kick: true },
      { lead: 880, hat: true },
      { bass: 164.81, lead: 1108.73, hat: true },
      { clap: true },
      { bass: 220, lead: 1174.66, kick: true },
      { lead: 987.77, hat: true },
      { bass: 146.83, lead: 880, hat: true },
      { clap: true },
    ],
  },
};

/** 4 cheerful, energetic Stage performance loops (completely replaces café BGM while on stage!). */
const STAGE_LOOPS: Record<StageActId, { bpm: number; stepsPerBeat: number; steps: MusicNoteDef[] }> = {
  // Bright C Major uplifting vocal-pop ballad backing
  sing: {
    bpm: 118,
    stepsPerBeat: 2,
    steps: [
      { bass: 130.81, chord: [261.63, 329.63, 392, 493.88], lead: 523.25, lead2: 659.25, kick: true, wave: 'sine' },
      { lead: 659.25 },
      { lead: 783.99, hat: true },
      { lead: 1046.5, wave: 'sine' },
      { bass: 164.81, chord: [329.63, 392, 493.88], lead: 987.77, hat: true },
      { lead: 783.99 },
      { bass: 174.61, lead: 698.46, hat: true },
      { clap: true },
      { bass: 174.61, chord: [349.23, 440, 523.25], lead: 880, lead2: 698.46, kick: true, wave: 'sine' },
      { lead: 783.99 },
      { lead: 659.25, hat: true },
      { lead: 587.33 },
      { bass: 196.0, chord: [392, 493.88, 587.33], lead: 783.99, kick: true },
      { lead: 880, hat: true },
      { lead: 987.77, hat: true },
      { lead: 1046.5, clap: true },
    ],
  },
  // Lively A Major acoustic guitar jam
  guitar: {
    bpm: 128,
    stepsPerBeat: 2,
    steps: [
      { bass: 110, chord: [220, 277.18, 329.63], lead: 440, kick: true, wave: 'triangle' },
      { lead: 554.37, hat: true },
      { chord: [220, 277.18, 329.63], lead: 659.25, clap: true },
      { lead: 554.37, hat: true },
      { bass: 164.81, chord: [329.63, 415.3, 493.88], lead: 659.25, kick: true },
      { lead: 830.61, hat: true },
      { chord: [329.63, 415.3, 493.88], lead: 739.99, clap: true },
      { lead: 659.25, hat: true },
      { bass: 185, chord: [369.99, 440, 554.37], lead: 739.99, kick: true },
      { lead: 880, hat: true },
      { chord: [369.99, 440, 554.37], lead: 987.77, clap: true },
      { lead: 880, hat: true },
      { bass: 146.83, chord: [293.66, 369.99, 440], lead: 739.99, kick: true },
      { lead: 880, hat: true },
      { bass: 164.81, chord: [329.63, 415.3, 493.88], lead: 1108.73, kick: true, clap: true },
      { hat: true },
    ],
  },
  // Energetic F Major pop-dance party (four-on-the-floor!)
  dance_a: {
    bpm: 136,
    stepsPerBeat: 2,
    steps: [
      { bass: 174.61, lead: 698.46, lead2: 1046.5, kick: true, wave: 'triangle' },
      { hat: true, lead: 783.99 },
      { bass: 349.23, lead: 880, kick: true, clap: true },
      { hat: true, lead: 1046.5 },
      { bass: 130.81, lead: 1174.66, kick: true },
      { hat: true, lead: 1046.5 },
      { bass: 261.63, lead: 880, kick: true, clap: true },
      { hat: true, lead: 783.99 },
      { bass: 146.83, lead: 880, lead2: 1174.66, kick: true },
      { hat: true, lead: 932.33 },
      { bass: 293.66, lead: 1046.5, kick: true, clap: true },
      { hat: true, lead: 1174.66 },
      { bass: 196.0, lead: 1318.5, kick: true },
      { hat: true, lead: 1174.66 },
      { bass: 233.08, chord: [349.23, 466.16, 587.33], lead: 1046.5, kick: true, clap: true },
      { hat: true, lead: 1396.91 },
    ],
  },
  // Playful G Major marimba-swing echo groove
  dance_b: {
    bpm: 120,
    stepsPerBeat: 2,
    steps: [
      { bass: 196.0, lead: 783.99, kick: true, wave: 'triangle' },
      { hat: true },
      { bass: 246.94, lead: 987.77, clap: true },
      { hat: true },
      { bass: 261.63, lead: 1174.66, kick: true },
      { hat: true, lead: 987.77 },
      { bass: 146.83, lead: 783.99, clap: true },
      { hat: true },
      { bass: 130.81, lead: 659.25, kick: true },
      { lead: 783.99, hat: true },
      { bass: 164.81, lead: 987.77, clap: true },
      { hat: true },
      { bass: 146.83, lead: 1174.66, kick: true },
      { lead: 1046.5, hat: true },
      { bass: 196.0, chord: [392, 493.88, 587.33], lead: 783.99, kick: true, clap: true },
      { hat: true },
    ],
  },
};

class ArcadeAudio {
  private ctx: AudioContext | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterMuted = false;
  private sfxMuted = false;
  private bgmMuted = false;

  // Audio-clock lookahead scheduler state
  private schedulerId: number | null = null;
  private nextNoteTime = 0;
  private stepIdx = 0;

  private bgmPlaying = false;
  private bgmPaused = false;
  private bgmTrack: BgmTrackId = 'bistro_morning';
  private bgmTempo = 122;
  private bgmFever = false;

  private perfPlaying = false;
  private perfAct: StageActId = 'sing';
  private resumeTimer: number | null = null;

  private getMusicBus(): GainNode | null {
    if (!this.ctx) return null;
    if (!this.musicBus) {
      const bus = this.ctx.createGain();
      bus.gain.setValueAtTime(1, this.ctx.currentTime);
      bus.connect(this.ctx.destination);
      this.musicBus = bus;
    }
    return this.musicBus;
  }

  private cutMusicBus(): void {
    if (!this.musicBus || !this.ctx) {
      this.musicBus = null;
      return;
    }
    const oldBus = this.musicBus;
    this.musicBus = null;
    try {
      const now = this.ctx.currentTime;
      oldBus.gain.cancelScheduledValues(now);
      oldBus.gain.setValueAtTime(Math.max(0.0001, oldBus.gain.value), now);
      oldBus.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
    } catch {
      // Ignore already-closed AudioContext errors
    }
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        try { oldBus.disconnect(); } catch {}
      }, 50);
    }
  }

  /** Momentarily dips background music for the instant-photo shutter breath without halting the clock. */
  duckMusicBus(durationSec = 0.28): void {
    if (!this.musicBus || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const g = this.musicBus.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.linearRampToValueAtTime(0.16, now + 0.03);
      g.linearRampToValueAtTime(1.0, now + 0.03 + Math.max(0.12, durationSec));
    } catch {
      // Ignore AudioParam scheduling issues on teardown
    }
  }

  applySettings(settings: GameSettings): void {
    this.masterMuted = settings.masterMuted;
    this.sfxMuted = settings.sfxMuted;
    this.bgmMuted = settings.bgmMuted;
    if (this.masterMuted || this.bgmMuted) {
      this.stopScheduler();
      this.cutMusicBus();
    } else if ((this.bgmPlaying || this.perfPlaying) && !this.bgmPaused) {
      this.ensureScheduler();
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.noiseBuffer) {
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
  }

  setMasterMuted(flag: boolean): void {
    this.masterMuted = flag;
    if (this.masterMuted) {
      this.stopScheduler();
      this.cutMusicBus();
    } else if ((this.bgmPlaying || this.perfPlaying) && !this.bgmMuted && !this.bgmPaused) {
      this.ensureScheduler();
    }
  }

  setSfxMuted(flag: boolean): void {
    this.sfxMuted = flag;
  }

  setBgmMuted(flag: boolean): void {
    this.bgmMuted = flag;
    if (this.bgmMuted) {
      this.stopScheduler();
      this.cutMusicBus();
    } else if ((this.bgmPlaying || this.perfPlaying) && !this.masterMuted && !this.bgmPaused) {
      this.ensureScheduler();
    }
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

  getCurrentBgmTrack(): BgmTrackId {
    return this.bgmTrack;
  }

  getCurrentBgmLabel(): string {
    return TRACK_LABELS[this.bgmTrack];
  }

  isPerformanceMusicPlaying(): boolean {
    return this.perfPlaying;
  }

  startBgm(tempo = 122, track: BgmTrackId = 'bistro_morning'): void {
    this.clearResumeTimer();
    this.perfPlaying = false;
    this.bgmTrack = track;
    this.bgmTempo = tempo;
    this.bgmFever = false;
    this.bgmPlaying = true;
    this.bgmPaused = false;
    this.stepIdx = 0;
    if (this.masterMuted || this.bgmMuted) return;
    this.resetClock();
    this.ensureScheduler();
  }

  setBgmEnergy(tempo: number, fever: boolean): void {
    this.bgmTempo = tempo;
    this.bgmFever = fever;
  }

  stopBgm(): void {
    this.clearResumeTimer();
    this.bgmPlaying = false;
    this.bgmPaused = false;
    this.perfPlaying = false;
    this.stopScheduler();
    this.cutMusicBus();
  }

  pauseMusic(): void {
    this.clearResumeTimer();
    this.bgmPaused = true;
    this.stopScheduler();
    this.cutMusicBus();
  }

  resumeMusic(): void {
    this.bgmPaused = false;
    if (this.masterMuted || this.bgmMuted) return;
    if (this.perfPlaying || this.bgmPlaying) {
      this.resetClock();
      this.ensureScheduler();
    }
  }

  /** Immediately halts café BGM and starts a cheerful, upbeat performance music loop! */
  startPerformanceMusic(act: StageActId): void {
    this.clearResumeTimer();
    this.perfAct = act;
    this.perfPlaying = true;
    this.stepIdx = 0;
    this.stopScheduler();
    this.cutMusicBus();
    if (this.masterMuted || this.bgmMuted || this.bgmPaused) return;
    this.resetClock();
    this.ensureScheduler();
  }

  /** Stops performance music and cleanly resumes the shift's café BGM after a brief breath. */
  stopPerformanceMusic(resumeCafeBgm = true): void {
    this.clearResumeTimer();
    if (!this.perfPlaying) return;
    this.perfPlaying = false;
    this.stopScheduler();
    this.cutMusicBus();
    if (resumeCafeBgm && this.bgmPlaying && !this.bgmPaused && !this.masterMuted && !this.bgmMuted) {
      this.resumeTimer = window.setTimeout(() => {
        this.resumeTimer = null;
        if (!this.perfPlaying && this.bgmPlaying && !this.bgmPaused && !this.masterMuted && !this.bgmMuted) {
          this.stepIdx = 0;
          this.resetClock();
          this.ensureScheduler();
        }
      }, 220);
    }
  }

  private clearResumeTimer(): void {
    if (this.resumeTimer !== null) {
      window.clearTimeout(this.resumeTimer);
      this.resumeTimer = null;
    }
  }

  private resetClock(): void {
    if (this.ctx && this.ctx.state === 'running') {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
    } else {
      this.nextNoteTime = 0;
    }
  }

  private ensureScheduler(): void {
    if (typeof window === 'undefined' || this.schedulerId !== null) return;
    this.schedulerId = window.setInterval(() => this.schedulerTick(), 25);
  }

  private stopScheduler(): void {
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  private schedulerTick(): void {
    if (this.masterMuted || this.bgmMuted || this.bgmPaused) {
      this.stopScheduler();
      return;
    }
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (!this.perfPlaying && !this.bgmPlaying) {
      this.stopScheduler();
      return;
    }

    const lookAhead = 0.12;
    if (this.nextNoteTime < this.ctx.currentTime - 0.08) {
      this.nextNoteTime = this.ctx.currentTime + 0.03;
    }

    while (this.nextNoteTime < this.ctx.currentTime + lookAhead) {
      if (this.perfPlaying) {
        const loop = STAGE_LOOPS[this.perfAct];
        const note = loop.steps[this.stepIdx % loop.steps.length];
        const stepDur = 60 / loop.bpm / loop.stepsPerBeat;
        this.scheduleStepNotes(note, this.nextNoteTime, 1.0, true, stepDur);
        this.nextNoteTime += stepDur;
        this.stepIdx = (this.stepIdx + 1) % loop.steps.length;
      } else {
        const track = CAFE_TRACKS[this.bgmTrack] ?? CAFE_TRACKS.bistro_morning;
        const note = track.steps[this.stepIdx % track.steps.length];
        const bpm = this.bgmFever
          ? Math.max(140, this.bgmTempo + track.baseBpmOffset + 16)
          : Math.max(92, this.bgmTempo + track.baseBpmOffset);
        const mult = this.bgmFever ? 1.12246 : 1.0; // +2 semitones during Fever
        const stepDur = 60 / bpm / track.stepsPerBeat;
        this.scheduleStepNotes(note, this.nextNoteTime, mult, this.bgmFever, stepDur);
        this.nextNoteTime += stepDur;
        this.stepIdx = (this.stepIdx + 1) % track.steps.length;
      }
    }
  }

  private scheduleStepNotes(
    note: MusicNoteDef,
    at: number,
    pitchMult: number,
    energetic: boolean,
    stepDur: number,
  ): void {
    if (note.lead) {
      this.musicTone(note.lead * pitchMult, Math.max(0.11, stepDur * 0.85), note.wave ?? 'triangle', energetic ? 0.038 : 0.024, at);
    }
    if (note.lead2) {
      this.musicTone(note.lead2 * pitchMult, Math.max(0.12, stepDur * 0.9), 'sine', energetic ? 0.022 : 0.014, at);
    }
    if (note.bass) {
      this.musicTone(note.bass * pitchMult, Math.max(0.16, stepDur * 1.1), 'sine', energetic ? 0.052 : 0.036, at);
    }
    if (note.chord) {
      for (const freq of note.chord) {
        this.musicTone(freq * pitchMult, Math.max(0.16, stepDur * 1.4), 'triangle', energetic ? 0.013 : 0.009, at);
      }
    }
    if (note.kick) this.percKick(at, energetic ? 0.068 : 0.036);
    if (note.clap) this.percNoise(at, 0.065, 1600, energetic ? 0.026 : 0.013);
    if (note.hat) this.percNoise(at, 0.028, 6200, energetic ? 0.014 : 0.008);
  }

  private musicTone(freq: number, duration: number, type: OscillatorType, gain: number, at: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const osc = this.ctx.createOscillator();
    const vol = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    vol.gain.setValueAtTime(0.0001, at);
    vol.gain.linearRampToValueAtTime(gain, at + 0.012);
    vol.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(vol);
    vol.connect(this.getMusicBus() ?? this.ctx.destination);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  }

  private percKick(at: number, gain: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const osc = this.ctx.createOscillator();
    const vol = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, at);
    osc.frequency.exponentialRampToValueAtTime(42, at + 0.085);
    vol.gain.setValueAtTime(gain, at);
    vol.gain.exponentialRampToValueAtTime(0.0001, at + 0.095);
    osc.connect(vol);
    vol.connect(this.getMusicBus() ?? this.ctx.destination);
    osc.start(at);
    osc.stop(at + 0.11);
  }

  private percNoise(at: number, duration: number, freq: number, gain: number, toMusicBus = true): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, at);
    filter.Q.setValueAtTime(1.6, at);
    const vol = this.ctx.createGain();
    vol.gain.setValueAtTime(gain, at);
    vol.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    src.connect(filter);
    filter.connect(vol);
    vol.connect(toMusicBus ? (this.getMusicBus() ?? this.ctx.destination) : this.ctx.destination);
    src.start(at);
    src.stop(at + duration + 0.02);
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

  /* ----------------------------------------------------------------------- */
  /* Core Service SFX                                                        */
  /* ----------------------------------------------------------------------- */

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
    this.tone(1318.5, 0.22, 'sine', 0.08, 0);
    this.tone(2637.0, 0.14, 'sine', 0.035, 0);
  }

  pickup(): void {
    this.tone(480, 0.075, 'triangle', 0.065, 0, 680);
  }

  serve(combo = 1): void {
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

  /* ----------------------------------------------------------------------- */
  /* Live Stage Performance SFX                                              */
  /* ----------------------------------------------------------------------- */

  stageOffer(): void {
    // Theatrical ascending chime distinct from brass pass bell & coin ding
    [659.25, 830.61, 987.77, 1318.51].forEach((n, i) => {
      this.tone(n, 0.26, 'sine', 0.07, i * 0.065);
    });
  }

  stageHandsFull(): void {
    this.tone(300, 0.14, 'sawtooth', 0.045, 0, 220);
    this.tone(220, 0.18, 'triangle', 0.055, 0.11, 165);
  }

  stageCountIn(go: boolean): void {
    this.tone(go ? 1180 : 780, go ? 0.14 : 0.07, 'triangle', go ? 0.085 : 0.065, 0);
  }

  stageHoldStart(): void {
    this.tone(523.25, 0.22, 'sine', 0.065, 0, 587.33);
    this.tone(783.99, 0.22, 'triangle', 0.035, 0.02);
  }

  stageHoldRelease(grade: StageGrade): void {
    if (grade === 'perfect') {
      [783.99, 1046.5, 1318.5, 1567.98].forEach((n, i) => this.tone(n, 0.34, 'sine', 0.075, i * 0.04));
    } else if (grade === 'great') {
      this.tone(659.25, 0.2, 'sine', 0.07, 0);
      this.tone(987.77, 0.28, 'sine', 0.07, 0.05);
    } else {
      this.tone(440, 0.18, 'triangle', 0.055, 0, 392);
    }
  }

  stageGuitarStrum(beatIdx: number, quality: 'perfect' | 'good' | 'miss'): void {
    if (quality === 'miss') {
      this.tone(180, 0.08, 'triangle', 0.04, 0, 140);
      return;
    }
    const chords = [
      [220, 277.18, 329.63, 440],     // A
      [164.81, 246.94, 329.63, 415.3],// E
      [185, 220, 277.18, 369.99],     // F#m
      [293.66, 369.99, 440, 587.33],  // D
    ];
    const chord = chords[beatIdx % chords.length];
    const gain = quality === 'perfect' ? 0.068 : 0.048;
    chord.forEach((f, i) => this.tone(f, 0.32, 'triangle', gain, i * 0.018));
  }

  stageDanceStep(step: number, isError = false): void {
    if (isError) {
      this.tone(210, 0.12, 'sawtooth', 0.04, 0, 155);
      return;
    }
    const scale = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77, 1046.5, 1174.66, 1318.5];
    const f = scale[Math.min(scale.length - 1, Math.max(0, step - 1))];
    this.tone(f, 0.11, 'triangle', 0.072, 0, f * 1.04);
  }

  stageEchoCue(step: number, isRest: boolean): void {
    if (isRest) {
      this.tone(260, 0.04, 'sine', 0.018, 0);
      return;
    }
    const notes = [659.25, 783.99, 0, 1046.5];
    const f = notes[step % notes.length] || 783.99;
    this.tone(f, 0.16, 'triangle', 0.08, 0);
  }

  stageApplause(grade: StageGrade): void {
    if (this.isEffectivelySfxMuted()) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const bursts = grade === 'perfect' ? 8 : grade === 'great' ? 6 : grade === 'good' ? 3 : 0;
    for (let i = 0; i < bursts; i++) {
      this.percNoise(now + i * 0.09, 0.16, 1400 + (i % 3) * 350, grade === 'perfect' ? 0.036 : 0.025, false);
    }
    if (grade === 'perfect') {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((n, i) => this.tone(n, 0.36, 'triangle', 0.075, i * 0.06));
    } else if (grade === 'great') {
      [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => this.tone(n, 0.28, 'triangle', 0.065, i * 0.06));
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Instant Cheki Photo SFX (quiet, tactile opposite of Stage)              */
  /* ----------------------------------------------------------------------- */

  chekiOffer(): void {
    this.tone(880, 0.08, 'sine', 0.06, 0);
    this.tone(1174.66, 0.16, 'triangle', 0.055, 0.065);
  }

  chekiFocusTick(progress: number): void {
    const f = 620 + Math.max(0, Math.min(1, progress)) * 340;
    this.tone(f, 0.032, 'triangle', 0.028, 0);
  }

  chekiWobble(): void {
    this.tone(240, 0.09, 'triangle', 0.05, 0, 160);
  }

  chekiShutter(): void {
    this.duckMusicBus(0.28);
    if (!this.isEffectivelySfxMuted() && this.ctx && this.ctx.state === 'running') {
      const now = this.ctx.currentTime;
      // Twin mechanical shutter clicks + crisp filtered burst (independent of musicBus)
      this.percNoise(now, 0.03, 2800, 0.065, false);
      this.percNoise(now + 0.048, 0.045, 1950, 0.058, false);
    }
    this.tone(1520, 0.024, 'square', 0.032, 0, 820);
    this.tone(140, 0.22, 'triangle', 0.038, 0.11, 190); // Polaroid eject motor purr
  }

  /* Subtle double low-warm warning pulse when a table crosses below 1.5 hearts */
  urgentWarning(): void {
    this.tone(330, 0.075, 'triangle', 0.048, 0, 295);
    this.tone(294, 0.095, 'triangle', 0.042, 0.11, 255);
  }
}

export const sound = new ArcadeAudio();
