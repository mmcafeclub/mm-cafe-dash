export type CharacterId = 'hanna' | 'iris' | 'wai';

export type ChefsTouchMode = 'accent' | 'classic';

export type TableColor = 'crimson' | 'plum' | 'gold' | 'sage';

export type DishCourse = 'main' | 'extra';
export type SignatureFlair = 'pepper' | 'glaze' | 'garnish';

export type BgmTrackId = 'bistro_morning' | 'parisian_waltz' | 'twilight_lounge' | 'grand_encore';
export type StageActId = 'sing' | 'guitar' | 'dance_a' | 'dance_b';
export type StageGrade = 'miss' | 'good' | 'great' | 'perfect';

export type DishId =
  | 'omurice'
  | 'pancakes'
  | 'sando'
  | 'curry'
  | 'napolitan'
  | 'burger'
  | 'fries'
  | 'hamburg'
  | 'steak'
  | 'parfait'
  | 'shortcake'
  | 'pudding'
  | 'matcha'
  | 'soda'
  | 'bubbletea'
  | 'latte'
  | 'lemon_tea';

export type GuestTypeId =
  | 'casual'
  | 'student'
  | 'regular'
  | 'office'
  | 'couple'
  | 'family'
  | 'commuter'
  | 'party'
  | 'critic';

export type OutfitStyle =
  | 'suit_tie'
  | 'office_blouse'
  | 'summer_dress'
  | 'evening_chic'
  | 'school_uniform'
  | 'casual_hoodie'
  | 'smart_casual'
  | 'kid_outfit';

export type HairStyle =
  | 'short_textured'
  | 'side_part'
  | 'long_wavy'
  | 'sleek_bob'
  | 'high_ponytail'
  | 'half_up'
  | 'top_bun'
  | 'curly_crop'
  | 'braid_side'
  | 'spiky_fade';

export interface CharacterConfig {
  id: CharacterId;
  name: string;
  displayName: string;
  roleTag: string;
  tacticHint: string;
  accent: string;
  accentLight: string;
  accentDark: string;
  heroArt: string;
  heroArtPng: string;
  bustArt: string;
  bustArtPng: string;
  pips: { speed: number; tips: number; service: number };
  stats: {
    speed: number;
    orderTime: number;
    busTime: number;
    patience: number;
    tip: number;
    serveHearts: number;
    scoreMult: number;
  };
  special: {
    id: 'rush';
    icon: string;
    name: string;
    duration: number;
  };
  feverBonus: {
    id: 'express_clean' | 'sparkle' | 'hospitality';
    icon: string;
    name: string;
    shortLabel: string;
    desc: string;
  };
  lines: {
    select: string[];
    welcome: string[];
    order: string[];
    serve: string[];
    check: string[];
    bus: string[];
    special: string[];
    walkout: string[];
  };
}

export interface DishConfig {
  id: DishId;
  name: string;
  cook: number;
  price: number;
  course: DishCourse;
  signature?: SignatureFlair;
  hot?: boolean;
}

export interface GuestTypeConfig {
  id: GuestTypeId;
  name: string;
  size: [number, number];
  patience: number;
  menu: [number, number];
  eat: [number, number];
  tip: number;
  reorder: number;
  maxReorders: number;
  hearts: number;
  hasFavorite?: boolean;
  prefersSignature?: boolean;
  vip?: boolean;
  wantsColorMatch?: boolean;
  impatient?: boolean;
}

export interface GuestMember {
  skinColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  outfit: OutfitStyle;
  outfitPrimary: string;
  outfitSecondary: string;
  glasses: boolean;
  accessory: 'none' | 'watch' | 'pin' | 'scarf' | 'bowtie' | 'earrings';
  blinkOffset: number;
}

export interface GuestGroup {
  id: number;
  typeKey: GuestTypeId;
  spec: GuestTypeConfig;
  size: number;
  members: GuestMember[];
  colorTag: TableColor;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  hearts: number;
  maxHearts: number;
  bobSeed: number;
  favoriteId: DishId | null;
}

export interface LevelConfig {
  id: number;
  code: string;
  title: string;
  subtitle: string;
  duration: number;
  stars: [number, number, number, number, number];
  activeTables: number[];
  boothTableId?: number;
  cooks: number;
  allowReorders: boolean;
  bgmTrack: BgmTrackId;
  stageOffersMax: number;
  stageOfferWindows: number[];
  stageOfferDuration: number;
  chekiOffersMax: number;
  chekiSoloChance: number;
  chekiPairChance: number;
  chekiGroupChance: number;
  peakHours: number[];
  pacing: Array<[number, number]>;
  firstArrival: number;
  maxQueue: number;
  drainScale: number;
  tableSpillChance: number;
  maxActiveTableSpills: number;
  floorSpillMaxPerShift: number;
  floorSpillChancePerMin: number;
  weights: Partial<Record<GuestTypeId, number>>;
  mains: DishId[];
  extras: DishId[];
  featureIcon: DishId;
  badge: string;
  newHighlight: string;
}

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ChairPos {
  x: number;
  y: number;
  facing: 'left' | 'right' | 'front' | 'back';
}

export interface TableConfig {
  id: number;
  seats: number;
  x: number;
  y: number;
  w: number;
  h: number;
  color: TableColor;
  isBooth?: boolean;
  chairs: ChairPos[];
  stand: { x: number; y: number };
  standPoints: Array<{ x: number; y: number }>;
}

export interface PassWindowLayout {
  idx: number;
  x: number;
  y: number;
  w: number;
  h: number;
  stand: { x: number; y: number };
}

export interface StageSpotLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  center: { x: number; y: number };
  stand: { x: number; y: number };
}

export interface StageOfferState {
  id: number;
  act: StageActId;
  timeLeft: number;
  duration: number;
}

export interface StageBeatSlot {
  time: number;
  isRest: boolean;
  state: 'pending' | 'perfect' | 'good' | 'miss';
}

export interface StagePerformanceState {
  id: number;
  act: StageActId;
  phase: 'count_in' | 'active' | 'resolve';
  phaseElapsed: number;
  countInDuration: number;
  activeDuration: number;
  resolveDuration: number;
  lastCountNum: number;
  isHolding: boolean;
  holdStartTime: number | null;
  holdEndTime: number | null;
  holdSweetStart: number;
  holdSweetEnd: number;
  beats: StageBeatSlot[];
  taps: number;
  targetTaps: number;
  echoDemoDuration: number;
  echoPlayedMask: boolean[];
  echoHits: number;
  echoErrors: number;
  visualPulse: number;
  poseStep: number;
  feedbackText: string;
  feedbackTimer: number;
  accuracy: number;
  grade: StageGrade | null;
  pointsAwarded: number;
  heartsRestored: number;
}

export interface VenueLayout {
  stageW: number;
  stageH: number;
  floor: { x: number; y: number; w: number; h: number };
  door: { x: number; y: number };
  queueZone: { x: number; y: number; w: number; h: number };
  queueSlots: Array<{ x: number; y: number }>;
  kitchen: {
    x: number;
    y: number;
    w: number;
    h: number;
    railY: number;
    windows: [PassWindowLayout, PassWindowLayout];
  };
  dishDrop: {
    x: number;
    y: number;
    w: number;
    h: number;
    stand: { x: number; y: number };
  };
  stageSpot: StageSpotLayout;
  floorSpillAnchors: Array<{ x: number; y: number; stand: { x: number; y: number } }>;
  spawn: { x: number; y: number };
  tables: TableConfig[];
  hasBooth: boolean;
  backdropImage?: string;
}

export type TableStateKind =
  | 'empty'
  | 'walking_in'
  | 'browsing'
  | 'ready_order'
  | 'waiting_food'
  | 'eating'
  | 'ready_reorder'
  | 'ready_cheki'
  | 'ready_check'
  | 'dirty';

export interface ChekiPoseState {
  tableId: number;
  holding: boolean;
  focusProgress: number;
  wobbleTimer: number;
  snapTimer: number;
  animElapsed: number;
}

export interface ChekiPrintCard {
  id: number;
  tableId: number;
  charId: CharacterId;
  guestType: GuestTypeId;
  members: GuestMember[];
  tableColor: TableColor;
  isVip: boolean;
  size: number;
  startX: number;
  startY: number;
  life: number;
  maxLife: number;
  tiltRad: number;
}

export interface TableSpillState {
  progress: number;
  timer: number;
  maxTimer: number;
  kind: 'coffee' | 'sauce' | 'drink';
}

export interface FloorSpill {
  id: number;
  anchorIndex: number;
  x: number;
  y: number;
  stand: { x: number; y: number };
  cleanProgress: number;
  lifeLeft: number;
  maxLife: number;
  kind: 'coffee' | 'syrup' | 'tea';
}

export type CleanTargetKind = 'table_dirty' | 'table_spill' | 'floor_spill';

export interface ActiveHoldTarget {
  kind: CleanTargetKind;
  targetId: number;
}

export interface CleaningState {
  kind: CleanTargetKind;
  targetId: number;
  active: boolean;
  animPhase: number;
  scrubSfxTimer: number;
}

export interface OrderDialogSeat {
  seatIdx: number;
  required: boolean;
  tapped: boolean;
  previewDishId: DishId;
}

export interface OrderDialogState {
  tableId: number;
  isReorder: boolean;
  seats: OrderDialogSeat[];
}

export interface TableState extends TableConfig {
  state: TableStateKind;
  group: GuestGroup | null;
  orderItemId: DishId | null;
  isReorderOrder: boolean;
  reordersDone: number;
  menuTimer: number;
  eatTimer: number;
  eatDuration: number;
  hearts: number;
  maxHearts: number;
  pulseTimer: number;
  squashTimer: number;
  billAmount: number;
  colorMatched: boolean;
  flairTipMult: number;
  flairQuality: 'none' | 'good' | 'great' | 'perfect';
  reactionTimer: number;
  cleanProgress: number;
  dirtyGuestCount: number;
  spill: TableSpillState | null;
  hadSpillThisVisit: boolean;
  spillPenaltyApplied: boolean;
  orderedSeatIndices: number[];
  reorderSeatIndices: number[];
  chekiOfferTimer: number;
  chekiOfferDuration: number;
  chekiFocus: number;
  chekiFlashTimer: number;
}

export interface HandItem {
  kind: 'food' | 'dirty';
  itemId: DishId | 'dirty';
  tableId: number;
  isReorder?: boolean;
  orphaned?: boolean;
}

export interface TapRipple {
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
  radius: number;
}

export interface SkippedMarker {
  x: number;
  y: number;
  label: string;
  life: number;
  maxLife: number;
}

export interface ShiftMetrics {
  singleDirtyDropsWhenPairAvailable: number;
  singleServesWhenPairReady: number;
  colorMissesWhenMatchAvailable: number;
  specialReadyUnusedSeconds: number;
  missedTablesidePrompts: number;
  signatureServesTotal: number;
  accentPromptsOffered: number;
  accentHits: number;
  accentPerfects: number;
  pairAccentsOffered: number;
  controlInterruptions: number;
  doubleServesCount: number;
  hannaExpressStreakSaves: number;
  irisCharmActivations: number;
  irisCharmChecks: number;
  irisCharmBonusTips: number;
  waiRescues: number;
  waiHeartsRestored: number;
  waiPerfectCareChecks: number;
  waiPerfectCareBonus: number;
  tableSpillsCleaned: number;
  tableSpillsMissed: number;
  floorSpillsCleaned: number;
  floorSpillsMissed: number;
  floorSlips: number;
  multiGuestOrdersCompleted: number;
  midWalkRedirects: number;
  stageOffersShown: number;
  stageShowsCompleted: number;
  stagePerfects: number;
  stageHandsFullMisses: number;
  stagePointsEarned: number;
  chekiOffersShown: number;
  chekiOffersExpired: number;
  chekiCompleted: number;
  chekiSoloCompleted: number;
  chekiPairCompleted: number;
  chekiGroupCompleted: number;
  chekiPointsEarned: number;
  chekiDriftResets: number;
}

export interface TableFlourish {
  id: number;
  tableId: number;
  dishId: DishId;
  flairType: SignatureFlair;
  x: number;
  y: number;
  elapsed: number;
  duration: number;
  accented: boolean;
}

export interface TableAccentState {
  id: number;
  tableId: number;
  linkedTableIds: number[];
  dishId: DishId;
  flairType: SignatureFlair;
  x: number;
  y: number;
  elapsed: number;
  duration: number;
  sweetStart: number;
  sweetEnd: number;
}

export type ActionType =
  | 'take_order'
  | 'pickup_food'
  | 'serve_food'
  | 'collect_check'
  | 'bus_table'
  | 'clean_table_spill'
  | 'clean_floor_spill'
  | 'drop_dishes'
  | 'perform_stage'
  | 'take_cheki';

export interface ActionItem {
  uid: number;
  type: ActionType;
  targetId: number | string;
  /** For pickup_food: binds pickup to the specific ReadyDish ticket ID, not only window index. */
  dishTicketId?: number;
  dishItemId?: DishId;
  dishTableId?: number;
  x: number;
  y: number;
}

export interface CookingOrder {
  id: number;
  itemId: DishId;
  tableId: number;
  isReorder: boolean;
  cookTimer: number;
  cookDuration: number;
}

export interface ReadyDish {
  id: number;
  itemId: DishId;
  tableId: number;
  isReorder: boolean;
}

export interface PassWindowState {
  idx: number;
  state: 'empty' | 'ready';
  dish: ReadyDish | null;
  pulse: number;
  slideIn: number;
}

export interface FlyingTicket {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  t: number;
  dur: number;
  payload: { tableId: number; itemId: DishId; isReorder: boolean };
}

export interface FlyingCoin {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  t: number;
  dur: number;
}

export interface WalkingGuest {
  kind: 'to_seat' | 'to_exit';
  tableId?: number;
  group: GuestGroup;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  phase: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  vy: number;
  isStamp?: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  kind: 'sparkle' | 'heart' | 'star' | 'dust' | 'pepper' | 'glaze' | 'steam';
  life: number;
  maxLife: number;
}

export interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  w: number;
  h: number;
  color: string;
  life: number;
}

export interface TablesidePromptState {
  tableId: number;
  dishId: DishId;
  flairType: SignatureFlair;
  taps: number;
  targetTaps: number;
  timeLeft: number;
  duration: number;
  x: number;
  y: number;
  tapFlash: number;
}

export type GamePhase = 'countdown' | 'playing' | 'closing' | 'paused' | 'ended';

export interface SimEvent {
  type:
    | 'click'
    | 'arrival'
    | 'seat'
    | 'color_match'
    | 'perfect_host'
    | 'order'
    | 'order_seat_tap'
    | 'ready'
    | 'pickup'
    | 'serve'
    | 'double_serve'
    | 'reorder'
    | 'coin'
    | 'bus'
    | 'dump'
    | 'scrub_tick'
    | 'clean_done'
    | 'spill_spawn'
    | 'slip'
    | 'angry'
    | 'urgent_table'
    | 'star_pop'
    | 'special'
    | 'fever_start'
    | 'peak_hour'
    | 'combo_step'
    | 'tableside_open'
    | 'tableside_tap'
    | 'tableside_done'
    | 'accent_open'
    | 'accent_hit'
    | 'wai_rescue'
    | 'iris_charm_tip'
    | 'closing'
    | 'countdown'
    | 'banner'
    | 'stage_end'
    | 'stage_offer'
    | 'stage_hands_full'
    | 'stage_perf_start'
    | 'stage_count_in'
    | 'stage_hit'
    | 'stage_hold_start'
    | 'stage_hold_release'
    | 'stage_resolve'
    | 'stage_perf_end'
    | 'cheki_offer'
    | 'cheki_focus_tick'
    | 'cheki_wobble'
    | 'cheki_snap'
    | 'cheki_expire'
    | 'shake'
    | 'hitstop'
    | 'soft_deny'
    | 'undo';
  value?: number;
  text?: string;
  flag?: boolean;
  level?: number;
  x?: number;
  y?: number;
}

export interface SeenTips {
  seat: boolean;
  order: boolean;
  pickup: boolean;
  serve: boolean;
  check: boolean;
  clear: boolean;
  drop: boolean;
  holdClean: boolean;
  multiOrder: boolean;
  skipped: boolean;
}

export interface GameState {
  phase: GamePhase;
  prevPhase?: GamePhase;
  countdown: number;
  lastCountNum: number;
  elapsed: number;
  /** Runs continuously through 'playing' AND 'closing' (not countdown/paused/ended). */
  serviceElapsed: number;
  timeLeft: number;
  closingLeft: number;
  score: number;
  displayScore: number;
  tipScore: number;
  starsReached: number;
  highestStarPopped: number;
  servedGuests: number;
  reordersServed: number;
  walkouts: number;
  reputation: number;

  // Arcade Combo & Streaks
  comboCount: number;
  maxCombo: number;
  comboTimer: number;
  comboDuration: number;
  comboTier: number;
  lastServeTime: number;
  serveStreak: number;
  cleanServeStreak: number;
  colorMatchStreak: number;
  colorMatches: number;

  // Fever & Peak Hour
  feverCharge: number;
  feverTimer: number;
  feverDuration: number;
  feverCount: number;
  peakHoursTriggered: number;
  peakHourTimer: number;

  // Tableside Finishing (On-table accent default + classic 6-tap switch)
  chefsTouchMode: ChefsTouchMode;
  tablesidePrompt: TablesidePromptState | null;
  tableAccent: TableAccentState | null;
  tableFlourishes: TableFlourish[];
  pendingPairAccentTableIds: number[];
  pendingPairAccentAt: number;
  lastAccentPlayedAt: number;
  tablesidePerfects: number;
  tablesideCount: number;

  // Build B.5: Hold-to-clean, Order Dialog & Spills
  activeHoldTarget: ActiveHoldTarget | null;
  orderDialog: OrderDialogState | null;
  floorSpills: FloorSpill[];
  floorSpillsSpawnedCount: number;
  floorSpillCooldown: number;
  lastUrgentSfxAt: number;

  // Build C: Live Performance Stage
  stageEnabled: boolean;
  stageOffer: StageOfferState | null;
  stagePerf: StagePerformanceState | null;
  stageOffersTriggered: number;
  stageActBag: StageActId[];
  lastStageAct: StageActId | null;
  stageQuietTimer: number;

  // Build D: Instant Cheki Photo at the Table
  chekiEnabled: boolean;
  forceCheki: boolean;
  chekiOffersTriggered: number;
  chekiQuietTimer: number;
  chekiHoldTableId: number | null;
  chekiTapMode: boolean;
  chekiPrints: ChekiPrintCard[];

  // Character Super
  specialCharge: number;
  specialTimer: number;

  // Juice timers
  shakeTimer: number;
  shakeMag: number;
  hitFlashTimer: number;
  hitStopTimer: number;

  // Flow state
  spawnTimer: number;
  selectedQueueId: number | null;
  scoreSubmitted: boolean;
  finalStars: number;
  character: CharacterConfig;
  level: LevelConfig;
  layout: VenueLayout;
  qaMode: boolean;

  waitress: {
    x: number;
    y: number;
    anim: string;
    flipX: boolean;
    dir: string;
    moving: boolean;
    walkPhase: number;
    poseTimer: number;
    poseAnim: string | null;
    speech: { text: string; timer: number } | null;
    hands: HandItem[];
    currentAction: ActionItem | null;
    activePath: Array<{ x: number; y: number }>;
    activePathKey: string;
    taskTimer: number;
    taskDuration: number;
    taskTargetX: number;
    taskTargetY: number;
    handoffDishId: DishId | null;
    handoffHandIndex: number;
    cleaning: CleaningState | null;
    cheki: ChekiPoseState | null;
    slipTimer: number;
    slipImmunityTimer: number;
    dustTimer: number;
  };

  queue: GuestGroup[];
  walkingGuests: WalkingGuest[];
  flyingTickets: FlyingTicket[];
  flyingCoins: FlyingCoin[];

  // Realistic 2-Window Kitchen Pass
  kitchenQueue: Array<{ tableId: number; itemId: DishId; isReorder: boolean }>;
  cookingOrders: CookingOrder[];
  passWindows: [PassWindowState, PassWindowState];
  readyOverflow: ReadyDish[];

  tables: TableState[];
  floatingTexts: FloatingText[];
  tapRipples: TapRipple[];
  skippedMarkers: SkippedMarker[];
  shiftMetrics: ShiftMetrics;
  particles: Particle[];
  confetti: ConfettiPiece[];
  events: SimEvent[];
}

export interface ProgressData {
  version: number;
  stars: Record<string, number>;
  bestScores: Record<string, number>;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  levelId: number;
  characterId: CharacterId;
  score: number;
  stars: number;
  served: number;
  maxCombo: number;
  createdAt: string;
  checksum?: string;
}

export interface GameSettings {
  masterMuted: boolean;
  sfxMuted: boolean;
  bgmMuted: boolean;
  reducedShake: boolean;
  tutorialCompleted?: boolean;
  chefsTouchMode?: ChefsTouchMode;
  chekiTapMode?: boolean;
}
