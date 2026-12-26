/**
 * Data-driven venue & floorplan geometry.
 *
 * When real MM Cafe interior photos and seat layout arrive, update:
 *   1. `backdropImage` to point to e.g. 'assets/venue/mm_cafe_floor.webp'
 *   2. The table coordinates / sizes / chair arrangements inside `computeVenueLayout`
 *
 * Everything else (hit-testing, queue pinning, 2-window pass, dish drop, rendering)
 * adapts automatically across 16:10 (1152x720), 16:9 (1280x720), and wider phones (up to 1560x720).
 */

import { STAGE_H } from './config.ts';
import type { SafeInsets, TableColor, TableConfig, VenueLayout } from './types.ts';

interface RectBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface TablePreset {
  id: number;
  seats: 2 | 4 | 6;
  u: number;
  v: number;
  color: TableColor;
}

const OBSTACLE_PAD = 14;

/**
 * 10 distinct level-indexed floorplan presets using normalized dining-room
 * coordinates (`u` in [-1, 1] across left-to-right dining span, `v` in [0, 1]
 * across top-to-bottom table rows) so every shift looks & routes freshly while
 * keeping generous walking aisles across 16:10 (1152), 16:9 (1280), and wider.
 */
const LEVEL_LAYOUTS: Record<number, TablePreset[]> = {
  // L1 (active 1,2,4,5): Cozy wide 2x2 Bistro Square
  1: [
    { id: 1, seats: 2, u: -0.62, v: 0.05, color: 'crimson' },
    { id: 2, seats: 4, u: 0.62, v: 0.08, color: 'gold' },
    { id: 3, seats: 2, u: 0.96, v: 0.06, color: 'sage' },
    { id: 4, seats: 4, u: -0.62, v: 0.92, color: 'sage' },
    { id: 5, seats: 2, u: 0.62, v: 0.95, color: 'plum' },
    { id: 6, seats: 4, u: 0.92, v: 0.95, color: 'gold' },
  ],
  // L2 (active 1,2,3,4,5): Tea Salon V-Chevron
  2: [
    { id: 1, seats: 2, u: -0.95, v: 0.0, color: 'sage' },
    { id: 2, seats: 4, u: 0.0, v: 0.16, color: 'plum' },
    { id: 3, seats: 2, u: 0.95, v: 0.0, color: 'gold' },
    { id: 4, seats: 4, u: -0.62, v: 0.96, color: 'crimson' },
    { id: 5, seats: 2, u: 0.62, v: 0.96, color: 'gold' },
    { id: 6, seats: 4, u: 0.92, v: 0.96, color: 'sage' },
  ],
  // L3: Classic Lunch 3x2
  3: [
    { id: 1, seats: 2, u: -0.95, v: 0.04, color: 'gold' },
    { id: 2, seats: 4, u: 0.0, v: 0.04, color: 'crimson' },
    { id: 3, seats: 2, u: 0.95, v: 0.04, color: 'plum' },
    { id: 4, seats: 4, u: -0.9, v: 0.96, color: 'sage' },
    { id: 5, seats: 2, u: 0.0, v: 0.96, color: 'gold' },
    { id: 6, seats: 4, u: 0.9, v: 0.96, color: 'crimson' },
  ],
  // L4: Family Staggered Aisles (three 4-seaters)
  4: [
    { id: 1, seats: 4, u: -0.92, v: 0.04, color: 'plum' },
    { id: 2, seats: 2, u: -0.02, v: 0.04, color: 'sage' },
    { id: 3, seats: 2, u: 0.92, v: 0.14, color: 'crimson' },
    { id: 4, seats: 2, u: -0.92, v: 0.94, color: 'gold' },
    { id: 5, seats: 4, u: -0.02, v: 0.96, color: 'plum' },
    { id: 6, seats: 4, u: 0.92, v: 0.96, color: 'sage' },
  ],
  // L5: Critic's Diamond Gallery
  5: [
    { id: 1, seats: 2, u: -0.96, v: 0.18, color: 'plum' },
    { id: 2, seats: 4, u: 0.0, v: 0.02, color: 'crimson' },
    { id: 3, seats: 2, u: 0.96, v: 0.18, color: 'sage' },
    { id: 4, seats: 4, u: -0.9, v: 0.96, color: 'gold' },
    { id: 5, seats: 2, u: 0.0, v: 0.96, color: 'plum' },
    { id: 6, seats: 4, u: 0.9, v: 0.96, color: 'crimson' },
  ],
  // L6: Bistro Grill Twin-Lanes
  6: [
    { id: 1, seats: 2, u: -0.96, v: 0.02, color: 'sage' },
    { id: 2, seats: 2, u: -0.04, v: 0.14, color: 'gold' },
    { id: 3, seats: 4, u: 0.9, v: 0.04, color: 'crimson' },
    { id: 4, seats: 4, u: -0.9, v: 0.94, color: 'plum' },
    { id: 5, seats: 4, u: 0.06, v: 0.96, color: 'sage' },
    { id: 6, seats: 2, u: 0.96, v: 0.88, color: 'gold' },
  ],
  // L7: Date Night Alcoves
  7: [
    { id: 1, seats: 2, u: -0.96, v: 0.08, color: 'crimson' },
    { id: 2, seats: 2, u: 0.0, v: 0.02, color: 'plum' },
    { id: 3, seats: 2, u: 0.96, v: 0.08, color: 'gold' },
    { id: 4, seats: 4, u: -0.88, v: 0.94, color: 'sage' },
    { id: 5, seats: 2, u: 0.04, v: 0.96, color: 'crimson' },
    { id: 6, seats: 4, u: 0.9, v: 0.94, color: 'plum' },
  ],
  // L8: Grand Booth Right-Wing (6p Booth Gold)
  8: [
    { id: 1, seats: 2, u: -0.96, v: 0.04, color: 'plum' },
    { id: 2, seats: 4, u: -0.04, v: 0.06, color: 'sage' },
    { id: 3, seats: 2, u: 0.94, v: 0.04, color: 'crimson' },
    { id: 4, seats: 4, u: -0.9, v: 0.94, color: 'crimson' },
    { id: 5, seats: 2, u: -0.06, v: 0.94, color: 'sage' },
    { id: 6, seats: 6, u: 0.88, v: 0.96, color: 'gold' },
  ],
  // L9: Prime Steakhouse Center Booth (6p Booth Crimson)
  9: [
    { id: 1, seats: 4, u: -0.9, v: 0.04, color: 'plum' },
    { id: 2, seats: 2, u: 0.0, v: 0.02, color: 'crimson' },
    { id: 3, seats: 4, u: 0.9, v: 0.04, color: 'gold' },
    { id: 4, seats: 2, u: -0.96, v: 0.94, color: 'sage' },
    { id: 5, seats: 2, u: 0.96, v: 0.94, color: 'gold' },
    { id: 6, seats: 6, u: 0.0, v: 0.96, color: 'crimson' },
  ],
  // L10: M.M. Full House Royal Finale (6p Booth Plum left-wing)
  10: [
    { id: 1, seats: 2, u: -0.94, v: 0.04, color: 'gold' },
    { id: 2, seats: 4, u: 0.02, v: 0.06, color: 'crimson' },
    { id: 3, seats: 2, u: 0.96, v: 0.04, color: 'sage' },
    { id: 4, seats: 2, u: 0.06, v: 0.94, color: 'crimson' },
    { id: 5, seats: 4, u: 0.9, v: 0.94, color: 'gold' },
    { id: 6, seats: 6, u: -0.88, v: 0.96, color: 'plum' },
  ],
};

function makeTable2(id: number, x: number, y: number, color: TableColor): TableConfig {
  const standPoints = [
    { x, y: y - 54 },
    { x, y: y + 62 },
  ];
  return {
    id,
    seats: 2,
    x,
    y,
    w: 96,
    h: 72,
    color,
    chairs: [
      { x: x - 72, y: y + 2, facing: 'right' },
      { x: x + 72, y: y + 2, facing: 'left' },
    ],
    standPoints,
    stand: standPoints[1],
  };
}

function makeTable4(id: number, x: number, y: number, color: TableColor): TableConfig {
  const standPoints = [
    { x: x - 92, y: y + 6 },
    { x: x + 92, y: y + 6 },
  ];
  return {
    id,
    seats: 4,
    x,
    y,
    w: 146,
    h: 76,
    color,
    chairs: [
      { x: x - 38, y: y - 54, facing: 'front' },
      { x: x + 38, y: y - 54, facing: 'front' },
      { x: x - 38, y: y + 54, facing: 'back' },
      { x: x + 38, y: y + 54, facing: 'back' },
    ],
    standPoints,
    stand: standPoints[0],
  };
}

function makeBooth6(id: number, x: number, y: number, color: TableColor): TableConfig {
  const standPoints = [
    { x: x - 106, y: y + 8 },
    { x: x + 106, y: y + 8 },
  ];
  return {
    id,
    seats: 6,
    x,
    y,
    w: 174,
    h: 82,
    color,
    isBooth: true,
    chairs: [
      { x: x - 52, y: y - 58, facing: 'front' },
      { x: x, y: y - 58, facing: 'front' },
      { x: x + 52, y: y - 58, facing: 'front' },
      { x: x - 52, y: y + 58, facing: 'back' },
      { x: x, y: y + 58, facing: 'back' },
      { x: x + 52, y: y + 58, facing: 'back' },
    ],
    standPoints,
    stand: standPoints[0],
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function boxClearance(x: number, y: number, tbl: TableConfig): number {
  const dx = Math.max(0, Math.abs(x - tbl.x) - tbl.w / 2);
  const dy = Math.max(0, Math.abs(y - tbl.y) - tbl.h / 2);
  return Math.hypot(dx, dy);
}

function insideRect(x: number, y: number, r: RectBounds): boolean {
  return x > r.minX && x < r.maxX && y > r.minY && y < r.maxY;
}

function pickClearStand(
  ax: number,
  ay: number,
  tables: TableConfig[],
  bounds: RectBounds,
): { x: number; y: number } {
  const offsets = [
    { dx: 28, dy: 8 },
    { dx: -28, dy: 8 },
    { dx: 0, dy: 28 },
    { dx: 0, dy: -26 },
  ];
  for (const off of offsets) {
    const sx = clamp(Math.round(ax + off.dx), bounds.minX, bounds.maxX);
    const sy = clamp(Math.round(ay + off.dy), bounds.minY, bounds.maxY);
    if (tables.every((t) => boxClearance(sx, sy, t) >= 16)) {
      return { x: sx, y: sy };
    }
  }
  return {
    x: clamp(Math.round(ax), bounds.minX, bounds.maxX),
    y: clamp(Math.round(ay), bounds.minY, bounds.maxY),
  };
}

export function computeVenueLayout(
  stageW = 1280,
  safeInsets: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 },
  hasBooth = false,
  levelId = 1,
): VenueLayout {
  const clampedW = Math.max(1120, Math.min(1560, Math.round(stageW)));
  const floorX = 16;
  const floorY = 74 + Math.min(18, Math.round(safeInsets.top * 0.5));
  const floorW = clampedW - 32;
  const floorH = STAGE_H - floorY - 14;

  // Queue lane pinned to the left edge (respecting mobile notch safe inset)
  const queueW = 148;
  const queueX = Math.max(floorX + 12, Math.round(safeInsets.left) + 16);
  const queueY = floorY + 26;
  const queueH = floorH - 42;
  const queueCenterX = queueX + queueW / 2;

  const slotSpacing = (queueH - 104) / 3;
  const queueSlots = [0, 1, 2, 3].map((i) => ({
    x: queueCenterX,
    y: Math.round(queueY + 52 + i * slotSpacing),
  }));

  // Usable dining area sits between the queue lane and the right thumb-deck rail
  const rightRailReserve = Math.max(122, Math.round(safeInsets.right) + 122);
  const diningLeft = queueX + queueW + 24;
  const diningRight = clampedW - rightRailReserve;
  const diningCenterX = Math.round((diningLeft + diningRight) / 2);
  const diningSpan = Math.max(660, diningRight - diningLeft);

  // Realistic 2-Window Kitchen Pass + Dish Return + Live Stage Spot centered over dining room
  const winW = 140;
  const winH = 72;
  const passW = 340;
  const passH = 114;
  const dropW = 158;
  const dropH = 114;
  const stageSpotW = 166;
  const stationGap = 18;
  const totalTopW = passW + stationGap + dropW + stationGap + stageSpotW;
  const passX = Math.round(diningCenterX - totalTopW / 2);
  const passY = floorY + 14;
  const dropX = passX + passW + stationGap;
  const dropY = passY;
  const stageX = dropX + dropW + stationGap;
  const stageY = passY;

  const w0x = passX + 86;
  const w1x = passX + passW - 86;
  const wy = passY + 64;

  // Per-level dining floor presets with rotating runner palettes
  const presets = LEVEL_LAYOUTS[levelId] ?? LEVEL_LAYOUTS[1];
  const halfCol = Math.round(Math.min(282, (diningSpan - 210) / 2));
  const topY = floorY + 258;
  const botY = floorY + 482;

  const tables: TableConfig[] = presets.map((p) => {
    const seats: 2 | 4 | 6 = p.id === 6 ? (hasBooth ? 6 : p.seats === 6 ? 4 : p.seats) : p.seats;
    const rawX = Math.round(diningCenterX + p.u * halfCol);
    const rawY = Math.round(topY + p.v * (botY - topY));
    const halfSpanX = seats === 6 ? 98 : seats === 4 ? 86 : 94;
    const x = clamp(rawX, diningLeft + halfSpanX, diningRight - halfSpanX);
    const y = seats === 2
      ? clamp(rawY, passY + passH + 68, floorY + floorH - 58)
      : clamp(rawY, passY + passH + 86, floorY + floorH - 82);
    if (seats === 6) return makeBooth6(p.id, x, y, p.color);
    if (seats === 4) return makeTable4(p.id, x, y, p.color);
    return makeTable2(p.id, x, y, p.color);
  });

  const walkBounds: RectBounds = {
    minX: diningLeft + 6,
    maxX: diningRight - 6,
    minY: passY + passH + 22,
    maxY: floorY + floorH - 16,
  };

  // Post-filter each table's candidate standPoints to stay in walkable bounds & clear of other tables
  for (const tbl of tables) {
    const otherRects: RectBounds[] = tables
      .filter((o) => o.id !== tbl.id)
      .map((o) => ({
        minX: o.x - o.w / 2 - OBSTACLE_PAD,
        minY: o.y - o.h / 2 - OBSTACLE_PAD,
        maxX: o.x + o.w / 2 + OBSTACLE_PAD,
        maxY: o.y + o.h / 2 + OBSTACLE_PAD,
      }));
    const valid = tbl.standPoints
      .filter((pt) => pt.x >= walkBounds.minX && pt.x <= walkBounds.maxX && pt.y >= walkBounds.minY && pt.y <= walkBounds.maxY)
      .filter((pt) => otherRects.every((r) => !insideRect(pt.x, pt.y, r)));
    if (valid.length > 0) {
      tbl.standPoints = valid;
    } else {
      tbl.standPoints = [
        {
          x: clamp(tbl.standPoints[0].x, walkBounds.minX, walkBounds.maxX),
          y: clamp(tbl.standPoints[0].y, walkBounds.minY, walkBounds.maxY),
        },
      ];
    }
    tbl.stand = tbl.standPoints[0];
  }

  // Dynamic, collision-free floor spill anchors (guaranteed >= 36px clearance from all tables)
  const spillBounds: RectBounds = {
    minX: diningLeft + 34,
    maxX: diningRight - 34,
    minY: passY + passH + 42,
    maxY: floorY + floorH - 36,
  };
  const candidates: Array<{ x: number; y: number }> = [];
  for (let gx = spillBounds.minX; gx <= spillBounds.maxX; gx += 32) {
    for (let gy = spillBounds.minY; gy <= spillBounds.maxY; gy += 28) {
      if (tables.every((t) => boxClearance(gx, gy, t) >= 36)) {
        candidates.push({ x: Math.round(gx), y: Math.round(gy) });
      }
    }
  }
  const chosen: Array<{ x: number; y: number }> = [];
  if (candidates.length > 0) {
    const seedX = diningCenterX - Math.round(halfCol * 0.45);
    const seedY = passY + passH + 54;
    let first = candidates[0];
    let bestD = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.x - seedX, c.y - seedY);
      if (d < bestD) {
        bestD = d;
        first = c;
      }
    }
    chosen.push(first);
    while (chosen.length < 4 && chosen.length < candidates.length) {
      let bestCand = candidates[0];
      let maxMinDist = -1;
      for (const c of candidates) {
        let minDist = Infinity;
        for (const picked of chosen) {
          minDist = Math.min(minDist, Math.hypot(c.x - picked.x, c.y - picked.y));
        }
        if (minDist > maxMinDist) {
          maxMinDist = minDist;
          bestCand = c;
        }
      }
      if (maxMinDist < 48) break;
      chosen.push(bestCand);
    }
  }
  const floorSpillAnchors = chosen.map((c) => ({
    x: c.x,
    y: c.y,
    stand: pickClearStand(c.x, c.y, tables, walkBounds),
  }));

  // Pick a clear spawn spot in the mid-aisle near center-left
  const idealSpawnX = diningCenterX - Math.round(halfCol * 0.48);
  const idealSpawnY = Math.round((topY + botY) / 2) + 8;
  let spawn = { x: idealSpawnX, y: idealSpawnY };
  if (tables.some((t) => boxClearance(spawn.x, spawn.y, t) < 28) && candidates.length > 0) {
    let bestDist = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.x - idealSpawnX, c.y - idealSpawnY);
      if (d < bestDist) {
        bestDist = d;
        spawn = { x: c.x, y: c.y };
      }
    }
  }

  return {
    stageW: clampedW,
    stageH: STAGE_H,
    floor: { x: floorX, y: floorY, w: floorW, h: floorH },
    door: { x: queueCenterX, y: STAGE_H + 18 },
    queueZone: { x: queueX, y: queueY, w: queueW, h: queueH },
    queueSlots,
    kitchen: {
      x: passX,
      y: passY,
      w: passW,
      h: passH,
      railY: passY + 18,
      windows: [
        {
          idx: 0,
          x: w0x,
          y: wy,
          w: winW,
          h: winH,
          stand: { x: w0x, y: passY + passH + 34 },
        },
        {
          idx: 1,
          x: w1x,
          y: wy,
          w: winW,
          h: winH,
          stand: { x: w1x, y: passY + passH + 34 },
        },
      ],
    },
    dishDrop: {
      x: dropX,
      y: dropY,
      w: dropW,
      h: dropH,
      stand: { x: dropX + dropW / 2, y: dropY + dropH + 34 },
    },
    stageSpot: {
      x: stageX,
      y: stageY,
      w: stageSpotW,
      h: passH,
      center: { x: stageX + Math.round(stageSpotW / 2), y: stageY + Math.round(passH / 2) },
      stand: { x: stageX + Math.round(stageSpotW / 2), y: stageY + passH + 34 },
    },
    floorSpillAnchors,
    spawn,
    tables,
    hasBooth,
    backdropImage: undefined,
  };
}
