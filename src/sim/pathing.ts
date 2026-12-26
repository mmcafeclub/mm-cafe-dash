import type { TableState, VenueLayout } from '../core/types.ts';

interface Point {
  x: number;
  y: number;
}

interface Rect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const OBSTACLE_PAD = 14;
const EPS = 1e-4;

function pointInRect(p: Point, r: Rect): boolean {
  return p.x >= r.minX + EPS && p.x <= r.maxX - EPS && p.y >= r.minY + EPS && p.y <= r.maxY - EPS;
}

/** Exact Liang-Barsky segment vs axis-aligned rectangle intersection test. */
function segmentIntersectsRect(a: Point, b: Point, r: Rect): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-9) {
      return q >= EPS;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1 - EPS) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0 + EPS) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };

  if (
    clip(-dx, a.x - r.minX) &&
    clip(dx, r.maxX - a.x) &&
    clip(-dy, a.y - r.minY) &&
    clip(dy, r.maxY - a.y)
  ) {
    return t1 - t0 > EPS;
  }
  return false;
}

function segmentClear(a: Point, b: Point, obstacles: Rect[]): boolean {
  for (const r of obstacles) {
    if (segmentIntersectsRect(a, b, r)) return false;
  }
  return true;
}

function uniqueSorted(nums: number[], tolerance = 18): number[] {
  const sorted = [...nums].sort((a, b) => a - b);
  const out: number[] = [];
  for (const n of sorted) {
    if (out.length === 0 || n - out[out.length - 1] > tolerance) {
      out.push(Math.round(n));
    }
  }
  return out;
}

function polylineLength(from: Point, pts: Point[]): number {
  let total = 0;
  let prev = from;
  for (const p of pts) {
    total += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return total;
}

/**
 * Computes a short, deterministic, obstacle-avoiding polyline from `from` to `to`
 * using the dining room's natural aisle lanes.
 * Returns `[to]` immediately whenever the straight line is unobstructed.
 */
export function computeWalkPath(
  layout: VenueLayout,
  tables: TableState[],
  from: Point,
  to: Point,
  ignoreTableIds?: Set<number>,
): Point[] {
  if (Math.hypot(to.x - from.x, to.y - from.y) <= 8) return [{ x: to.x, y: to.y }];

  const obstacles: Rect[] = [];
  for (const t of tables) {
    if (ignoreTableIds?.has(t.id)) continue;
    const rect: Rect = {
      minX: t.x - t.w / 2 - OBSTACLE_PAD,
      minY: t.y - t.h / 2 - OBSTACLE_PAD,
      maxX: t.x + t.w / 2 + OBSTACLE_PAD,
      maxY: t.y + t.h / 2 + OBSTACLE_PAD,
    };
    // Never trap the server if she starts or finishes inside a table's padded footprint.
    if (pointInRect(from, rect) || pointInRect(to, rect)) continue;
    obstacles.push(rect);
  }

  if (obstacles.length === 0 || segmentClear(from, to, obstacles)) {
    return [{ x: to.x, y: to.y }];
  }

  // Derive horizontal and vertical aisle lanes from the actual table layout.
  const colXs = uniqueSorted(tables.map((t) => t.x));
  const rowYs = uniqueSorted(tables.map((t) => t.y));

  const aisleYs: number[] = [layout.kitchen.y + layout.kitchen.h + 34];
  for (let i = 0; i < rowYs.length - 1; i++) {
    aisleYs.push(Math.round((rowYs[i] + rowYs[i + 1]) / 2));
  }
  aisleYs.push(layout.floor.y + layout.floor.h - 24);

  const leftEdge = layout.queueZone.x + layout.queueZone.w + 26;
  const rightEdge = Math.max(leftEdge + 200, layout.stageW - 142);
  const aisleXs: number[] = [leftEdge];
  for (let i = 0; i < colXs.length - 1; i++) {
    aisleXs.push(Math.round((colXs[i] + colXs[i + 1]) / 2));
  }
  aisleXs.push(rightEdge);

  const uniqAisleXs = uniqueSorted(aisleXs);
  const uniqAisleYs = uniqueSorted(aisleYs);

  let bestPath: Point[] | null = null;
  let bestLen = Infinity;

  const tryCandidate = (pts: Point[]): void => {
    let prev = from;
    for (const p of pts) {
      if (!segmentClear(prev, p, obstacles)) return;
      prev = p;
    }
    const len = polylineLength(from, pts);
    if (len < bestLen) {
      bestLen = len;
      bestPath = pts;
    }
  };

  // 1-corner candidates (minimal detours first)
  for (const ax of uniqAisleXs) {
    tryCandidate([{ x: ax, y: from.y }, { x: to.x, y: to.y }]);
    tryCandidate([{ x: ax, y: to.y }, { x: to.x, y: to.y }]);
  }
  for (const ay of uniqAisleYs) {
    tryCandidate([{ x: from.x, y: ay }, { x: to.x, y: to.y }]);
    tryCandidate([{ x: to.x, y: ay }, { x: to.x, y: to.y }]);
  }
  tryCandidate([{ x: to.x, y: from.y }, { x: to.x, y: to.y }]);
  tryCandidate([{ x: from.x, y: to.y }, { x: to.x, y: to.y }]);

  if (bestPath) return bestPath;

  // 2-corner candidates along aisle corridors (max 3 waypoints including `to`)
  for (const ay of uniqAisleYs) {
    tryCandidate([{ x: from.x, y: ay }, { x: to.x, y: ay }, { x: to.x, y: to.y }]);
  }
  for (const ax of uniqAisleXs) {
    tryCandidate([{ x: ax, y: from.y }, { x: ax, y: to.y }, { x: to.x, y: to.y }]);
  }
  for (const ax of uniqAisleXs) {
    for (const ay of uniqAisleYs) {
      tryCandidate([{ x: ax, y: ay }, { x: to.x, y: ay }, { x: to.x, y: to.y }]);
      tryCandidate([{ x: ax, y: ay }, { x: ax, y: to.y }, { x: to.x, y: to.y }]);
    }
  }

  return bestPath ?? [{ x: to.x, y: to.y }];
}
