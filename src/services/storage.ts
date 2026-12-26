import { RULES } from '../core/config.ts';
import type { GameSettings, ProgressData } from '../core/types.ts';

const PROG_KEY_V4 = 'mm_cafe_dash_progress_v4';
const PROG_KEY_V3 = 'mm_cafe_dash_progress_v3';
const SETTINGS_KEY = 'mm_cafe_dash_settings_v1';

export function loadProgress(): ProgressData {
  try {
    const raw4 = localStorage.getItem(PROG_KEY_V4);
    if (raw4) {
      const p = JSON.parse(raw4) as Partial<ProgressData>;
      return {
        version: 4,
        stars: p.stars && typeof p.stars === 'object' ? p.stars : {},
        bestScores: p.bestScores && typeof p.bestScores === 'object' ? p.bestScores : {},
      };
    }

    // Cleanly migrate old 3-star v3 saves -> 5-star v4 scale
    const raw3 = localStorage.getItem(PROG_KEY_V3);
    if (raw3) {
      const old = JSON.parse(raw3) as { stars?: Record<string, number>; bestScores?: Record<string, number> };
      const migratedStars: Record<string, number> = {};
      for (const [k, v] of Object.entries(old.stars ?? {})) {
        const s = Number(v) || 0;
        migratedStars[k] = s >= 3 ? 5 : s === 2 ? 3 : s >= 1 ? 2 : 0;
      }
      const migrated: ProgressData = {
        version: 4,
        stars: migratedStars,
        bestScores: old.bestScores && typeof old.bestScores === 'object' ? old.bestScores : {},
      };
      localStorage.setItem(PROG_KEY_V4, JSON.stringify(migrated));
      return migrated;
    }
  } catch {
    // Ignore storage access errors
  }
  return { version: 4, stars: {}, bestScores: {} };
}

export function saveLevelResult(
  levelId: number,
  stars: number,
  score: number,
): { prog: ProgressData; isNewRecord: boolean } {
  const prog = loadProgress();
  const key = String(levelId);
  const prevStars = prog.stars[key] ?? 0;
  const prevScore = prog.bestScores[key] ?? 0;
  const isNewRecord = score > prevScore && score > 0;
  prog.stars[key] = Math.max(prevStars, stars);
  prog.bestScores[key] = Math.max(prevScore, score);
  try {
    localStorage.setItem(PROG_KEY_V4, JSON.stringify(prog));
  } catch {
    // Ignore quota errors
  }
  return { prog, isNewRecord };
}

export function isLevelUnlocked(levelId: number, prog: ProgressData, unlockAll = false): boolean {
  if (unlockAll || levelId <= 1) return true;
  return (prog.stars[String(levelId - 1)] ?? 0) >= RULES.unlockMinStars;
}

export function loadSettings(): GameSettings {
  const prefersReduced =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const defaults: GameSettings = {
    masterMuted: false,
    sfxMuted: false,
    bgmMuted: false,
    reducedShake: Boolean(prefersReduced),
    tutorialCompleted: false,
    chefsTouchMode: 'accent',
    chekiTapMode: false,
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const p = JSON.parse(raw) as Partial<GameSettings>;
    return {
      masterMuted: Boolean(p.masterMuted),
      sfxMuted: Boolean(p.sfxMuted),
      bgmMuted: Boolean(p.bgmMuted),
      reducedShake: p.reducedShake !== undefined ? Boolean(p.reducedShake) : defaults.reducedShake,
      tutorialCompleted: Boolean(p.tutorialCompleted),
      chefsTouchMode: p.chefsTouchMode === 'classic' ? 'classic' : 'accent',
      chekiTapMode: Boolean(p.chekiTapMode),
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage access errors
  }
}
