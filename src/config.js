/**
 * MM Cafe Dash — Stage 3 Arcade Edition Configuration
 * True 16:9 (1280x720) stage, 5 distinct campaign levels, 3 staff with hero key art,
 * 12 menu items, 6 guest types, and clean blank testing-room layout (no interior art yet).
 */

export const GAME_TITLE = 'MM Cafe Dash';
export const STAGE_W = 1280;
export const STAGE_H = 720;

/* ------------------------------------------------------------------------- */
/* Playable Staff (Hanna, Iris, Wai)                                         */
/* ------------------------------------------------------------------------- */

export const CHARACTERS = [
  {
    id: 'hanna',
    name: 'HANNA',
    displayName: 'Hanna',
    roleTag: 'ASSISTANT',
    accent: '#2b5b8c',
    accentLight: '#4ea8de',
    accentDark: '#173252',
    heroArt: 'assets/keyart/hanna_hero.webp',
    heroArtPng: 'assets/keyart/hanna_hero.png',
    bustArt: 'assets/keyart/hanna_bust.webp',
    bustArtPng: 'assets/keyart/hanna_bust.png',
    // 1..5 visual arcade stat pips (no walls of text)
    pips: { speed: 5, tips: 3, service: 4 },
    stats: { speed: 1.15, orderTime: 0.95, busTime: 0.65, patience: 1.0, tip: 1.05, serveHearts: 0 },
    special: { id: 'rush', icon: '⚡', name: 'RUSH HOUR', duration: 7.5 },
    lines: {
      select: ["Let's go!", 'Ready to roll!'],
      welcome: ['Right this way!', 'Welcome!'],
      order: ['Got it!', 'On it!'],
      serve: ['Enjoy!', 'Order up!'],
      check: ['Thank you!'],
      bus: ['All clean!'],
      special: ['RUSH HOUR!'],
      walkout: ['Sorry!'],
    },
  },
  {
    id: 'iris',
    name: 'IRIS',
    displayName: 'Iris',
    roleTag: 'SCHOOL',
    accent: '#d6334c',
    accentLight: '#ff758f',
    accentDark: '#7a1627',
    heroArt: 'assets/keyart/iris_hero.webp',
    heroArtPng: 'assets/keyart/iris_hero.png',
    bustArt: 'assets/keyart/iris_bust.webp',
    bustArtPng: 'assets/keyart/iris_bust.png',
    pips: { speed: 4, tips: 5, service: 4 },
    stats: { speed: 1.04, orderTime: 0.95, busTime: 0.95, patience: 1.14, tip: 1.22, serveHearts: 0 },
    special: { id: 'sparkle', icon: '✦', name: 'SPARKLE SMILE', duration: 8.0 },
    lines: {
      select: ['Leave it to me~!', 'Yay!'],
      welcome: ['Welcome~!', 'Hiii!'],
      order: ['Okay~!', 'Nice pick!'],
      serve: ['Ta-da~!', 'Enjoy~!'],
      check: ['Thanks~!', 'See ya!'],
      bus: ['Sparkling!'],
      special: ['SPARKLE SMILE!'],
      walkout: ['Wait!'],
    },
  },
  {
    id: 'wai',
    name: 'WAI',
    displayName: 'Wai',
    roleTag: 'MAID',
    accent: '#c98a1c',
    accentLight: '#f6c445',
    accentDark: '#23222b',
    heroArt: 'assets/keyart/wai_hero.webp',
    heroArtPng: 'assets/keyart/wai_hero.png',
    bustArt: 'assets/keyart/wai_bust.webp',
    bustArtPng: 'assets/keyart/wai_bust.png',
    pips: { speed: 3, tips: 4, service: 5 },
    stats: { speed: 1.0, orderTime: 0.65, busTime: 0.95, patience: 1.06, tip: 1.1, serveHearts: 1 },
    special: { id: 'kyun', icon: '♥', name: 'MOE MOE KYUN!', duration: 6.5 },
    lines: {
      select: ['Welcome home!', 'At your service~'],
      welcome: ['Welcome home!', 'This way~'],
      order: ['Right away~', 'Understood!'],
      serve: ['Moe moe kyun~!', 'Enjoy~'],
      check: ['Thank you~'],
      bus: ['Neat & tidy!'],
      special: ['MOE MOE KYUN!'],
      walkout: ['Oh no...'],
    },
  },
];

export const CHARACTER_MAP = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

/* ------------------------------------------------------------------------- */
/* 12-Item Menu (5 Mains + 7 Dessert & Drink Reorders)                       */
/* ------------------------------------------------------------------------- */

export const MENU = {
  omurice: { name: 'Omurice', cook: 3.4, price: 130, course: 'main' },
  pancakes: { name: 'Pancakes', cook: 3.2, price: 120, course: 'main' },
  curry: { name: 'Curry', cook: 3.8, price: 145, course: 'main' },
  napolitan: { name: 'Pasta', cook: 3.6, price: 140, course: 'main' },
  sando: { name: 'Fruit Sando', cook: 2.6, price: 110, course: 'main' },

  parfait: { name: 'Parfait', cook: 2.5, price: 100, course: 'extra' },
  shortcake: { name: 'Shortcake', cook: 2.3, price: 90, course: 'extra' },
  pudding: { name: 'Pudding', cook: 2.1, price: 85, course: 'extra' },
  matcha: { name: 'Matcha', cook: 1.6, price: 70, course: 'extra' },
  soda: { name: 'Cream Soda', cook: 1.6, price: 75, course: 'extra' },
  bubbletea: { name: 'Boba Tea', cook: 1.8, price: 80, course: 'extra' },
  latte: { name: 'Bear Latte', cook: 1.6, price: 70, course: 'extra' },
};

/* ------------------------------------------------------------------------- */
/* 6 Guest Types                                                             */
/* ------------------------------------------------------------------------- */

export const GUEST_TYPES = {
  casual: { name: 'Friends', size: [1, 2], patience: 1.08, menu: [2.0, 3.0], eat: [4.8, 6.2], tip: 1.0, reorder: 0.28, maxReorders: 1, hearts: 5 },
  student: { name: 'Students', size: [1, 2], patience: 0.96, menu: [1.6, 2.5], eat: [4.2, 5.4], tip: 0.85, reorder: 0.42, maxReorders: 1, hearts: 5 },
  office: { name: 'Office', size: [1, 2], patience: 0.78, menu: [1.2, 1.9], eat: [3.8, 4.8], tip: 1.5, reorder: 0.14, maxReorders: 1, hearts: 5 },
  family: { name: 'Family', size: [3, 4], patience: 1.18, menu: [3.0, 4.2], eat: [6.2, 7.8], tip: 1.25, reorder: 0.48, maxReorders: 1, hearts: 5 },
  regular: { name: 'Regular', size: [1, 2], patience: 1.32, menu: [1.3, 2.1], eat: [4.6, 5.8], tip: 1.4, reorder: 0.62, maxReorders: 2, hearts: 5, hasFavorite: true },
  critic: { name: 'Critic', size: [1, 1], patience: 0.8, menu: [2.2, 3.2], eat: [4.4, 5.4], tip: 2.2, reorder: 0.3, maxReorders: 1, hearts: 5, vip: true },
};

export const HEART_DRAIN = {
  queue: 7.4,
  ready: 6.4,
  waiting: 8.8,
  check: 6.2,
};

/* ------------------------------------------------------------------------- */
/* 5 Campaign Levels (progressive tables, dishes, guests, reorders & rush)   */
/* ------------------------------------------------------------------------- */

export const LEVELS = [
  {
    id: 1,
    code: 'STAGE 1',
    title: 'FIRST SHIFT',
    duration: 75,
    stars: [550, 1050, 1550],
    activeTables: [1, 2, 4, 5], // 4 tables: two opposite-side 2-seaters + two 4-seaters
    cooks: 3,
    allowReorders: false,
    pacing: [[0, 6.8], [0.5, 5.8], [1, 5.0]],
    firstArrival: 0.8,
    maxQueue: 3,
    drainScale: 1.18,
    weights: { casual: 6, student: 4 },
    mains: ['omurice', 'pancakes', 'sando'],
    extras: [],
    featureIcon: 'omurice',
    badge: '4 TABLES',
  },
  {
    id: 2,
    code: 'STAGE 2',
    title: 'SWEET TOOTH',
    duration: 85,
    stars: [900, 1650, 2350],
    activeTables: [1, 2, 3, 4, 5], // 5 tables
    cooks: 3,
    allowReorders: true,
    pacing: [[0, 6.2], [0.5, 5.2], [1, 4.4]],
    firstArrival: 0.8,
    maxQueue: 4,
    drainScale: 1.08,
    weights: { casual: 4, student: 4, regular: 3 },
    mains: ['omurice', 'pancakes', 'curry', 'sando'],
    extras: ['parfait', 'matcha', 'soda', 'latte'],
    featureIcon: 'parfait',
    badge: '+REORDERS',
  },
  {
    id: 3,
    code: 'STAGE 3',
    title: 'LUNCH RUSH',
    duration: 95,
    stars: [1350, 2300, 3250],
    activeTables: [1, 2, 3, 4, 5, 6], // ALL 6 tables!
    cooks: 3,
    allowReorders: true,
    pacing: [[0, 5.6], [0.45, 4.5], [0.85, 3.8], [1, 3.8]],
    firstArrival: 0.7,
    maxQueue: 4,
    drainScale: 1.0,
    weights: { casual: 4, student: 3, office: 3, regular: 2 },
    mains: ['omurice', 'pancakes', 'curry', 'napolitan', 'sando'],
    extras: ['parfait', 'shortcake', 'matcha', 'soda', 'bubbletea', 'latte'],
    featureIcon: 'curry',
    badge: '6 TABLES',
  },
  {
    id: 4,
    code: 'STAGE 4',
    title: 'CRITIC VISIT',
    duration: 105,
    stars: [1800, 3000, 4200],
    activeTables: [1, 2, 3, 4, 5, 6],
    cooks: 4,
    allowReorders: true,
    pacing: [[0, 5.1], [0.4, 4.1], [0.85, 3.5], [1, 3.5]],
    firstArrival: 0.7,
    maxQueue: 4,
    drainScale: 0.94,
    weights: { casual: 3, student: 2, office: 3, family: 3, regular: 2, critic: 2 },
    mains: ['omurice', 'pancakes', 'curry', 'napolitan', 'sando'],
    extras: ['parfait', 'shortcake', 'pudding', 'matcha', 'soda', 'bubbletea', 'latte'],
    featureIcon: 'pudding',
    badge: 'VIP CRITIC',
  },
  {
    id: 5,
    code: 'STAGE 5',
    title: 'GRAND FINALE',
    duration: 120,
    stars: [2400, 3900, 5400],
    activeTables: [1, 2, 3, 4, 5, 6],
    cooks: 4,
    allowReorders: true,
    pacing: [[0, 4.6], [0.35, 3.7], [0.75, 3.1], [1, 3.1]],
    firstArrival: 0.6,
    maxQueue: 4,
    drainScale: 0.88,
    weights: { casual: 2, student: 2, office: 3, family: 3, regular: 3, critic: 3 },
    mains: ['omurice', 'pancakes', 'curry', 'napolitan', 'sando'],
    extras: ['parfait', 'shortcake', 'pudding', 'matcha', 'soda', 'bubbletea', 'latte'],
    featureIcon: 'shortcake',
    badge: 'MAX RUSH',
  },
];

export const LEVEL_MAP = Object.fromEntries(LEVELS.map((l) => [l.id, l]));

/* ------------------------------------------------------------------------- */
/* Rules & Scoring                                                           */
/* ------------------------------------------------------------------------- */

export const RULES = {
  baseSpeed: 330,
  guestSpeed: 220,
  handSlots: 2,
  maxQueuedActions: 5,
  reputation: 5,
  closingGrace: 40,
  orderTime: 0.72,
  busTime: 0.7,
  serveTime: 0.34,
  checkTime: 0.36,
  pickupTime: 0.22,
  dropTime: 0.28,
  specialCharge: { seat: 8, order: 10, serve: 14, check: 12, bus: 8, drop: 6 },
  score: { seat: 25, order: 25, bus: 15, drop: 15, doubleDrop: 50, walkout: -40, chainStep: 25 },
  tipRate: 0.32,
  favoriteTipMult: 1.5,
};

/* ------------------------------------------------------------------------- */
/* 16:9 Testing Room Layout (1280x720, zero invented cafe decor)             */
/* ------------------------------------------------------------------------- */

function table2(id, x, y) {
  return {
    id,
    seats: 2,
    x,
    y,
    w: 94,
    h: 72,
    chairs: [
      { x: x - 74, y: y + 2, facing: 'right' },
      { x: x + 74, y: y + 2, facing: 'left' },
    ],
    stand: { x, y: y + 70 },
  };
}

function table4(id, x, y) {
  return {
    id,
    seats: 4,
    x,
    y,
    w: 150,
    h: 76,
    chairs: [
      { x: x - 38, y: y - 54, facing: 'front' },
      { x: x + 38, y: y - 54, facing: 'front' },
      { x: x - 38, y: y + 56, facing: 'back' },
      { x: x + 38, y: y + 56, facing: 'back' },
    ],
    stand: { x: x + 110, y: y + 8 },
  };
}

export const LAYOUT = {
  floor: { x: 20, y: 74, w: 1240, h: 626 },
  door: { x: 112, y: 736 },
  queueZone: { x: 36, y: 128, w: 154, h: 554 },
  queueSlots: [
    { x: 113, y: 212 },
    { x: 113, y: 344 },
    { x: 113, y: 476 },
    { x: 113, y: 604 },
  ],
  kitchen: {
    x: 224,
    y: 90,
    w: 644,
    h: 102,
    slots: [0, 1, 2, 3, 4].map((i) => ({
      x: 292 + i * 126,
      y: 142,
      stand: { x: 292 + i * 126, y: 224 },
    })),
  },
  dishDrop: {
    x: 900,
    y: 90,
    w: 210,
    h: 102,
    stand: { x: 1005, y: 224 },
  },
  spawn: { x: 520, y: 472 },
  tables: [
    table2(1, 356, 356),
    table4(2, 646, 356),
    table2(3, 936, 356),
    table4(4, 356, 566),
    table2(5, 646, 566),
    table4(6, 936, 566),
  ],
};
