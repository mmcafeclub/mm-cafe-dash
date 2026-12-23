import { STAGE_H } from '../core/config.ts';
import type { SafeInsets } from '../core/types.ts';

export interface ViewportMetrics {
  stageW: number;
  stageH: number;
  scale: number;
  dpr: number;
  isPortrait: boolean;
  safeInsets: SafeInsets;
}

/**
 * Measures CSS env(safe-area-inset-*) in physical CSS pixels using a hidden probe div.
 */
function readCssSafeInsets(): SafeInsets {
  let probe = document.getElementById('safe-area-probe');
  if (!probe) {
    probe = document.createElement('div');
    probe.id = 'safe-area-probe';
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;top:env(safe-area-inset-top,0px);right:env(safe-area-inset-right,0px);bottom:env(safe-area-inset-bottom,0px);left:env(safe-area-inset-left,0px);';
    document.body.appendChild(probe);
  }
  const cs = window.getComputedStyle(probe);
  return {
    top: parseFloat(cs.top) || 0,
    right: parseFloat(cs.right) || 0,
    bottom: parseFloat(cs.bottom) || 0,
    left: parseFloat(cs.left) || 0,
  };
}

/**
 * Adaptive landscape viewport calculator:
 *   - 16:10 tablet (1280x800)  -> stageW = 1152 (EDGE-TO-EDGE, zero bars!)
 *   - 16:9 desktop (1280x720)  -> stageW = 1280 (EDGE-TO-EDGE)
 *   - 19.5:9 phone (844x390)   -> stageW = 1558 (EDGE-TO-EDGE, zero side bars!)
 *   - 4:3 tablet               -> stageW = 1120 (tiny letterbox)
 */
export function computeViewportMetrics(): ViewportMetrics {
  const vw = Math.max(320, window.innerWidth);
  const vh = Math.max(240, window.innerHeight);
  const isPortrait = vh > vw;

  const aspect = isPortrait ? 16 / 9 : vw / vh;
  const stageW = Math.max(1120, Math.min(1560, Math.round(STAGE_H * aspect)));
  const scale = Math.min(vw / stageW, vh / STAGE_H);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const rawSafe = readCssSafeInsets();
  const invScale = 1 / Math.max(0.25, scale);
  const safeInsets: SafeInsets = {
    top: Math.round(rawSafe.top * invScale),
    right: Math.round(rawSafe.right * invScale),
    bottom: Math.round(rawSafe.bottom * invScale),
    left: Math.round(rawSafe.left * invScale),
  };

  return { stageW, stageH: STAGE_H, scale, dpr, isPortrait, safeInsets };
}

export function applyViewportToDOM(stageRoot: HTMLElement, metrics: ViewportMetrics): void {
  stageRoot.style.width = `${metrics.stageW}px`;
  stageRoot.style.height = `${metrics.stageH}px`;
  stageRoot.style.transform = `translate(-50%, -50%) scale(${metrics.scale})`;
  document.documentElement.style.setProperty('--stage-w', `${metrics.stageW}px`);
  document.documentElement.style.setProperty('--stage-h', `${metrics.stageH}px`);
  document.documentElement.style.setProperty('--safe-left', `${metrics.safeInsets.left}px`);
  document.documentElement.style.setProperty('--safe-right', `${metrics.safeInsets.right}px`);
  document.documentElement.style.setProperty('--safe-top', `${metrics.safeInsets.top}px`);
  document.documentElement.style.setProperty('--safe-bottom', `${metrics.safeInsets.bottom}px`);
}

export function tryLockLandscape(): void {
  try {
    const docEl = document.documentElement as HTMLElement & {
      requestFullscreen?: () => Promise<void>;
    };
    const orientation = window.screen?.orientation as ScreenOrientation & {
      lock?: (mode: string) => Promise<void>;
    };
    if (docEl.requestFullscreen && window.matchMedia('(pointer: coarse)').matches && !document.fullscreenElement) {
      docEl.requestFullscreen().catch(() => {});
    }
    if (orientation?.lock && window.matchMedia('(pointer: coarse)').matches) {
      orientation.lock('landscape').catch(() => {});
    }
  } catch {
    // Graceful no-op on iOS Safari / desktop browsers
  }
}
