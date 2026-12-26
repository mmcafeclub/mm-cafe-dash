import type { LevelConfig } from '../core/types.ts';

export function computeStars(score: number, level: LevelConfig, survived: boolean): number {
  if (!survived) return 0;
  let earned = 0;
  for (let i = 0; i < 5; i++) {
    if (score >= level.stars[i]) earned = i + 1;
  }
  return earned;
}
