import { ATLAS_MANIFEST, type AdditiveAtlasSheet } from '../core/atlasManifest.ts';
import { CHARACTERS, CHARACTER_MAP } from '../core/config.ts';
import type { CharacterId } from '../core/types.ts';

export interface CharacterDrawTransform {
  scaleX?: number;
  scaleY?: number;
  leanRad?: number;
  offsetX?: number;
  offsetY?: number;
}

export interface ResolvedAnimation {
  source: 'additive' | 'base' | 'fallback';
  sheetId?: string;
  image: HTMLImageElement | null;
  cols: number;
  cell: { w: number; h: number; footX: number; footY: number };
  frames: number[];
  resolvedAnimName: string;
}

interface LoadedAdditiveEntry {
  sheet: AdditiveAtlasSheet;
  image: HTMLImageElement;
}

const atlases = new Map<string, HTMLImageElement>();
const additiveSheets = new Map<CharacterId, LoadedAdditiveEntry[]>();
const heroes = new Map<string, HTMLImageElement>();
const busts = new Map<string, HTMLImageElement>();

function loadImageWithTimeout(src: string, timeoutMs = 8000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    img.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(img);
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    };
    img.src = src;
  });
}

async function loadWithFallback(primary: string, fallback: string): Promise<HTMLImageElement | null> {
  const first = await loadImageWithTimeout(primary, 6000);
  if (first) return first;
  return loadImageWithTimeout(fallback, 5000);
}

export function registerAdditiveSheet(
  charId: CharacterId,
  sheet: AdditiveAtlasSheet,
  image: HTMLImageElement,
): void {
  const existing = additiveSheets.get(charId) ?? [];
  const next = existing.filter((entry) => entry.sheet.id !== sheet.id);
  next.unshift({ sheet, image });
  additiveSheets.set(charId, next);
}

export function clearAdditiveSheets(charId?: CharacterId): void {
  if (charId) additiveSheets.delete(charId);
  else additiveSheets.clear();
}

export function resolveCharacterAnimation(charId: CharacterId, animName: string): ResolvedAnimation | null {
  const meta = ATLAS_MANIFEST.characters[charId];
  if (!meta) return null;

  // 1. Check loaded additive sheets first (newest overrides older).
  const loadedAdditives = additiveSheets.get(charId) ?? [];
  for (const entry of loadedAdditives) {
    const frames = entry.sheet.anims[animName];
    if (frames && frames.length > 0) {
      return {
        source: 'additive',
        sheetId: entry.sheet.id,
        image: entry.image,
        cols: entry.sheet.cols,
        cell: entry.sheet.cell,
        frames,
        resolvedAnimName: animName,
      };
    }
  }

  // 2. Check base 25-cell manifest directly.
  const baseImg = atlases.get(charId) ?? null;
  if (meta.anims[animName]?.length) {
    return {
      source: 'base',
      image: baseImg,
      cols: meta.cols,
      cell: ATLAS_MANIFEST.cell,
      frames: meta.anims[animName],
      resolvedAnimName: animName,
    };
  }

  // 3. Fall back via semantic alias map -> base frame -> idle_front/walk_s.
  const aliasTarget = meta.fallbackAnims?.[animName];
  if (aliasTarget && meta.anims[aliasTarget]?.length) {
    return {
      source: 'fallback',
      image: baseImg,
      cols: meta.cols,
      cell: ATLAS_MANIFEST.cell,
      frames: meta.anims[aliasTarget],
      resolvedAnimName: aliasTarget,
    };
  }

  const defaultName = meta.anims.idle_front?.length ? 'idle_front' : 'walk_s';
  return {
    source: 'fallback',
    image: baseImg,
    cols: meta.cols,
    cell: ATLAS_MANIFEST.cell,
    frames: meta.anims[defaultName] ?? [0],
    resolvedAnimName: defaultName,
  };
}

/**
 * Preload character atlases, heroes, busts, and any configured additive sheets.
 * Never throws or blocks forever — safe timeouts + vector fallbacks protect gameplay!
 */
export async function preloadAllAssets(onProgress?: (pct: number) => void): Promise<void> {
  const jobs: Array<() => Promise<void>> = [];
  for (const ch of CHARACTERS) {
    const entry = ATLAS_MANIFEST.characters[ch.id];
    if (entry) {
      jobs.push(async () => {
        const img = await loadWithFallback(entry.image, entry.imagePng);
        if (img) atlases.set(ch.id, img);
      });
      for (const sheet of entry.additiveSheets ?? []) {
        jobs.push(async () => {
          const img = sheet.imagePng
            ? await loadWithFallback(sheet.image, sheet.imagePng)
            : await loadImageWithTimeout(sheet.image, 6000);
          if (img) registerAdditiveSheet(ch.id, sheet, img);
        });
      }
    }
    jobs.push(async () => {
      const img = await loadWithFallback(ch.heroArt, ch.heroArtPng);
      if (img) heroes.set(ch.id, img);
    });
    jobs.push(async () => {
      const img = await loadWithFallback(ch.bustArt, ch.bustArtPng);
      if (img) busts.set(ch.id, img);
    });
  }

  let done = 0;
  const total = jobs.length;
  onProgress?.(0);

  await Promise.all(
    jobs.map(async (job) => {
      await job();
      done += 1;
      onProgress?.(Math.round((done / Math.max(1, total)) * 100));
    }),
  );
}

export function getHeroImage(charId: CharacterId): HTMLImageElement | null {
  return heroes.get(charId) ?? null;
}

export function getBustImage(charId: CharacterId): HTMLImageElement | null {
  return busts.get(charId) ?? null;
}

export function drawCharacterFrame(
  ctx: CanvasRenderingContext2D,
  charId: CharacterId,
  animName: string,
  frameOffset: number,
  x: number,
  y: number,
  drawH: number,
  flipX = false,
  transform?: CharacterDrawTransform,
): boolean {
  const resolved = resolveCharacterAnimation(charId, animName);

  if (!resolved || !resolved.image) {
    // Graceful stylized vector fallback if atlas hasn't finished decoding
    const ch = CHARACTER_MAP[charId];
    ctx.save();
    ctx.translate(x + (transform?.offsetX ?? 0), y + (transform?.offsetY ?? 0));
    if (transform?.leanRad) ctx.rotate(transform.leanRad);
    if (transform?.scaleX !== undefined || transform?.scaleY !== undefined) {
      ctx.scale(transform?.scaleX ?? 1, transform?.scaleY ?? 1);
    }
    ctx.fillStyle = ch.accent;
    ctx.strokeStyle = '#1C1719';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, -drawH * 0.36, 20, drawH * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FCE3CF';
    ctx.beginPath();
    ctx.arc(0, -drawH * 0.72, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2B1F1C';
    ctx.beginPath();
    ctx.arc(0, -drawH * 0.75, 19, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return false;
  }

  const { image: img, cols, cell, frames } = resolved;
  const frameIdx = frames[Math.abs(Math.floor(frameOffset)) % frames.length];
  const col = frameIdx % cols;
  const row = Math.floor(frameIdx / cols);

  const scale = drawH / cell.h;
  const drawW = cell.w * scale;
  const footX = cell.footX * scale;
  const footY = cell.footY * scale;

  ctx.save();
  ctx.translate(x + (transform?.offsetX ?? 0), y + (transform?.offsetY ?? 0));
  if (transform?.leanRad) ctx.rotate(transform.leanRad);
  if (transform?.scaleX !== undefined || transform?.scaleY !== undefined) {
    ctx.scale(transform?.scaleX ?? 1, transform?.scaleY ?? 1);
  }
  if (flipX) ctx.scale(-1, 1);
  ctx.drawImage(img, col * cell.w, row * cell.h, cell.w, cell.h, -footX, -footY, drawW, drawH);
  ctx.restore();
  return true;
}
