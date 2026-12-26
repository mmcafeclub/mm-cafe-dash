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

function makeTable2(id: number, x: number, y: number, color: TableColor): TableConfig {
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
    stand: { x, y: y + 70 },
  };
}

function makeTable4(id: number, x: number, y: number, color: TableColor): TableConfig {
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
    stand: { x: x + 106, y: y + 8 },
  };
}

function makeBooth6(id: number, x: number, y: number, color: TableColor): TableConfig {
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
    stand: { x: x - 116, y: y + 10 },
  };
}

export function computeVenueLayout(
  stageW = 1280,
  safeInsets: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 },
  hasBooth = false,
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

  const slotSpacing = (queueH - 84) / 3;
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

  // Realistic 2-Window Kitchen Pass + Dish Return station centered over dining room
  const winW = 144;
  const winH = 74;
  const passW = 356;
  const passH = 114;
  const dropW = 176;
  const dropH = 114;
  const stationGap = 24;
  const totalTopW = passW + stationGap + dropW;
  const passX = Math.round(diningCenterX - totalTopW / 2);
  const passY = floorY + 14;
  const dropX = passX + passW + stationGap;
  const dropY = passY;

  const w0x = passX + 94;
  const w1x = passX + passW - 94;
  const wy = passY + 64;

  // 3×2 dining floor grid with generous walk aisles and 4 brand runner colors
  const colOffset = Math.round(Math.min(286, diningSpan * 0.34));
  const row1Y = floorY + 266;
  const row2Y = floorY + 476;

  const t1 = makeTable2(1, diningCenterX - colOffset, row1Y, 'crimson');
  const t2 = makeTable4(2, diningCenterX, row1Y, 'gold');
  const t3 = makeTable2(3, diningCenterX + colOffset, row1Y, 'sage');
  const t4 = makeTable4(4, diningCenterX - colOffset, row2Y, 'plum');
  const t5 = makeTable2(5, diningCenterX, row2Y, 'crimson');
  const t6 = hasBooth
    ? makeBooth6(6, diningCenterX + colOffset, row2Y, 'gold')
    : makeTable4(6, diningCenterX + colOffset, row2Y, 'sage');

  const midY = Math.round((row1Y + row2Y) / 2) + 8;
  const upperY = passY + passH + 54;
  const makeSpillAnchor = (ax: number, ay: number) => {
    const cx = Math.max(diningLeft + 34, Math.min(diningRight - 34, ax));
    const sx = Math.max(diningLeft + 34, Math.min(diningRight - 34, cx + 28));
    return { x: cx, y: ay, stand: { x: sx, y: ay + 18 } };
  };
  const floorSpillAnchors = [
    makeSpillAnchor(diningCenterX - Math.round(colOffset * 0.52), midY),
    makeSpillAnchor(diningCenterX + Math.round(colOffset * 0.52), midY),
    makeSpillAnchor(diningCenterX - Math.round(colOffset * 0.55), upperY),
    makeSpillAnchor(diningCenterX + Math.round(colOffset * 0.55), upperY),
  ];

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
    floorSpillAnchors,
    spawn: { x: diningCenterX - Math.round(colOffset * 0.48), y: Math.round((row1Y + row2Y) / 2) + 8 },
    tables: [t1, t2, t3, t4, t5, t6],
    hasBooth,
    backdropImage: undefined,
  };
}
