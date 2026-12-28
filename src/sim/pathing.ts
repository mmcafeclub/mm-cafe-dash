import { RULES } from '../core/config.ts';
import type { FloorSpill, TableState, VenueLayout } from '../core/types.ts';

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


function polylineLength(from: Point, pts: Point[]): number {
  let total = 0;
  let prev = from;
  for (const p of pts) {
    total += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return total;
}

export function computePathLength(from: Point, path: Point[]): number {
  return polylineLength(from, path);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function buildObstacles(
  tables: TableState[],
  from: Point,
  to: Point,
  ignoreTableIds?: Set<number>,
  floorSpills: FloorSpill[] = [],
  ignoreSpillIds?: Set<number>,
): Rect[] {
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
  for (const sp of floorSpills) {
    if (ignoreSpillIds?.has(sp.id)) continue;
    const rect: Rect = {
      minX: sp.x - RULES.floorSpillObstacleHalfW,
      minY: sp.y - RULES.floorSpillObstacleHalfH,
      maxX: sp.x + RULES.floorSpillObstacleHalfW,
      maxY: sp.y + RULES.floorSpillObstacleHalfH,
    };
    if (pointInRect(from, rect) || pointInRect(to, rect)) continue;
    obstacles.push(rect);
  }
  return obstacles;
}

function getWalkBounds(layout: VenueLayout): Rect {
  const minX = layout.queueZone.x + layout.queueZone.w + 14;
  const maxX = Math.max(minX + 120, layout.stageW - 128);
  const minY = layout.kitchen.y + layout.kitchen.h + 20;
  const maxY = layout.floor.y + layout.floor.h - 14;
  return { minX, maxX, minY, maxY };
}

/** String-pulls any collinear or redundant intermediate waypoints. */
function simplifyPath(from: Point, raw: Point[], obstacles: Rect[]): Point[] {
  if (raw.length <= 1) return raw;
  const out: Point[] = [];
  let anchor = from;
  let i = 0;
  while (i < raw.length) {
    let farthest = i;
    for (let j = raw.length - 1; j > i; j--) {
      if (segmentClear(anchor, raw[j], obstacles)) {
        farthest = j;
        break;
      }
    }
    out.push(raw[farthest]);
    anchor = raw[farthest];
    i = farthest + 1;
  }
  return out;
}

/**
 * Computes the exact shortest unobstructed Euclidean path from `from` to `to`
 * using a 2D Visibility Graph + Dijkstra over inflated obstacle corners.
 * Returns `[to]` immediately whenever the straight line is unobstructed.
 */
export function computeWalkPath(
  layout: VenueLayout,
  tables: TableState[],
  from: Point,
  to: Point,
  ignoreTableIds?: Set<number>,
  floorSpills: FloorSpill[] = [],
  ignoreSpillIds?: Set<number>,
): Point[] {
  if (Math.hypot(to.x - from.x, to.y - from.y) <= 8) return [{ x: to.x, y: to.y }];

  const obstacles = buildObstacles(tables, from, to, ignoreTableIds, floorSpills, ignoreSpillIds);
  if (obstacles.length === 0 || segmentClear(from, to, obstacles)) {
    return [{ x: to.x, y: to.y }];
  }

  const bounds = getWalkBounds(layout);
  const nodes: Point[] = [{ x: from.x, y: from.y }, { x: to.x, y: to.y }];

  for (const r of obstacles) {
    const corners: Point[] = [
      { x: r.minX - 2, y: r.minY - 2 },
      { x: r.maxX + 2, y: r.minY - 2 },
      { x: r.minX - 2, y: r.maxY + 2 },
      { x: r.maxX + 2, y: r.maxY + 2 },
    ];
    for (const v of corners) {
      if (v.x < bounds.minX || v.x > bounds.maxX || v.y < bounds.minY || v.y > bounds.maxY) continue;
      if (obstacles.some((o) => pointInRect(v, o))) continue;
      nodes.push(v);
    }
  }

  const n = nodes.length;
  const dist = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const visited = new Array<boolean>(n).fill(false);
  dist[0] = 0;

  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === 1) break;
    visited[u] = true;

    for (let v = 0; v < n; v++) {
      if (visited[v] || v === u) continue;
      const w = Math.hypot(nodes[v].x - nodes[u].x, nodes[v].y - nodes[u].y);
      const alt = dist[u] + w;
      if (alt + 1e-6 >= dist[v]) continue;
      if (segmentClear(nodes[u], nodes[v], obstacles)) {
        dist[v] = alt;
        prev[v] = u;
      }
    }
  }

  if (prev[1] !== -1) {
    const rev: Point[] = [];
    let cur = 1;
    while (cur > 0) {
      rev.push(nodes[cur]);
      cur = prev[cur];
    }
    rev.reverse();
    return simplifyPath(from, rev, obstacles);
  }

  // Rare disconnected fallback: test clamped 1-corner aisle detours before straight line
  const laneYs = [bounds.minY + 8, bounds.maxY - 8];
  const laneXs = [bounds.minX + 8, bounds.maxX - 8];
  let bestFallback: Point[] | null = null;
  let bestLen = Infinity;
  const tryCand = (pts: Point[]) => {
    let p0 = from;
    for (const p of pts) {
      if (!segmentClear(p0, p, obstacles)) return;
      p0 = p;
    }
    const len = polylineLength(from, pts);
    if (len < bestLen) {
      bestLen = len;
      bestFallback = pts;
    }
  };
  for (const ay of laneYs) tryCand([{ x: from.x, y: ay }, { x: to.x, y: ay }, { x: to.x, y: to.y }]);
  for (const ax of laneXs) tryCand([{ x: ax, y: from.y }, { x: ax, y: to.y }, { x: to.x, y: to.y }]);
  return bestFallback ?? [{ x: to.x, y: to.y }];
}

/**
 * Evaluates all reachable stand-point candidates and returns the one with the
 * strictly shortest unobstructed path from `from`.
 */
export function pickBestStandPoint(
  layout: VenueLayout,
  tables: TableState[],
  from: Point,
  candidates: Point[],
  ignoreTableIds?: Set<number>,
  floorSpills: FloorSpill[] = [],
  ignoreSpillIds?: Set<number>,
): { point: Point; path: Point[]; length: number } {
  const list = candidates.length > 0 ? candidates : [from];
  let bestPoint = list[0];
  let bestPath = computeWalkPath(layout, tables, from, bestPoint, ignoreTableIds, floorSpills, ignoreSpillIds);
  let bestLen = computePathLength(from, bestPath);

  for (let i = 1; i < list.length; i++) {
    const pt = list[i];
    const path = computeWalkPath(layout, tables, from, pt, ignoreTableIds, floorSpills, ignoreSpillIds);
    const len = computePathLength(from, path);
    if (len < bestLen) {
      bestLen = len;
      bestPoint = pt;
      bestPath = path;
    }
  }
  return { point: bestPoint, path: bestPath, length: bestLen };
}

/**
 * Generates valid walkable, obstacle-clear cardinal stand candidates around a
 * floor spill puddle so the waitress approaches from the nearest open side.
 */
export function getFloorSpillStandCandidates(
  layout: VenueLayout,
  tables: TableState[],
  x: number,
  y: number,
  fallbackStand: Point,
): Point[] {
  const bounds = getWalkBounds(layout);
  const raw: Point[] = [
    { x: x - 42, y: y + 6 },
    { x: x + 42, y: y + 6 },
    { x, y: y - 30 },
    { x, y: y + 32 },
  ];
  const valid = raw
    .map((p) => ({
      x: Math.round(clamp(p.x, bounds.minX, bounds.maxX)),
      y: Math.round(clamp(p.y, bounds.minY, bounds.maxY)),
    }))
    .filter(
      (p) =>
        Math.hypot(p.x - x, p.y - y) >= 28 &&
        tables.every((t) => {
          const dx = Math.max(0, Math.abs(p.x - t.x) - t.w / 2);
          const dy = Math.max(0, Math.abs(p.y - t.y) - t.h / 2);
          return Math.hypot(dx, dy) >= OBSTACLE_PAD;
        }),
    );
  return valid.length > 0 ? valid : [fallbackStand];
}
