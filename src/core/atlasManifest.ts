export interface AdditiveAtlasSheet {
  id: string;
  image: string;
  imagePng?: string;
  cols: number;
  cell: { w: number; h: number; footX: number; footY: number };
  anims: Record<string, number[]>;
}

export interface AtlasCharacterMeta {
  image: string;
  imagePng: string;
  cols: number;
  count: number;
  anims: Record<string, number[]>;
  /** Optional future additive sheets (e.g. multi-frame handoff, Stage acts, Cheki poses). */
  additiveSheets?: AdditiveAtlasSheet[];
  /** Maps semantic animation aliases to shipped 25-cell frames when additive sheets are absent. */
  fallbackAnims?: Record<string, string>;
}

export interface AtlasManifest {
  cell: { w: number; h: number; footX: number; footY: number };
  characters: Record<string, AtlasCharacterMeta>;
}

const SHARED_ANIMS: Record<string, number[]> = {
  walk_s: [0, 1, 2],
  walk_se: [3, 4, 5],
  walk_e: [6, 7, 8],
  walk_ne: [9, 10, 11],
  walk_n: [12, 13, 14],
  order_write: [15],
  bow: [16],
  serve: [17],
  cheer: [18],
  order_think: [19],
  reach: [20],
  wipe: [21],
  worried: [22],
  idle_front: [23],
  present: [24],
};

const SHARED_FALLBACK_ANIMS: Record<string, string> = {
  serve_anticipate: 'serve',
  serve_contact: 'reach',
  serve_recover: 'present',
  order_anticipate: 'order_think',
  order_contact: 'order_write',
  check_anticipate: 'present',
  check_contact: 'bow',
  bus_contact: 'wipe',
  stage_sing: 'cheer',
  stage_guitar: 'idle_front',
  stage_dance_a: 'cheer',
  stage_dance_b: 'bow',
  stage_oops: 'worried',
  cheki_anticipate: 'idle_front',
  cheki_pose: 'cheer',
  cheki_snap: 'cheer',
};

function makeChekiSheet(id: 'hanna' | 'iris' | 'wai'): AdditiveAtlasSheet {
  return {
    id: 'cheki',
    image: `assets/atlas/${id}_cheki.webp`,
    imagePng: `assets/atlas/${id}_cheki.png`,
    cols: 3,
    cell: { w: 208, h: 240, footX: 104, footY: 236 },
    anims: { cheki_anticipate: [0], cheki_pose: [1], cheki_snap: [2] },
  };
}

export const ATLAS_MANIFEST: AtlasManifest = {
  cell: { w: 208, h: 240, footX: 104, footY: 236 },
  characters: {
    hanna: {
      image: 'assets/atlas/hanna.webp',
      imagePng: 'assets/atlas/hanna.png',
      cols: 8,
      count: 25,
      anims: SHARED_ANIMS,
      additiveSheets: [makeChekiSheet('hanna')],
      fallbackAnims: SHARED_FALLBACK_ANIMS,
    },
    iris: {
      image: 'assets/atlas/iris.webp',
      imagePng: 'assets/atlas/iris.png',
      cols: 8,
      count: 25,
      anims: SHARED_ANIMS,
      additiveSheets: [makeChekiSheet('iris')],
      fallbackAnims: SHARED_FALLBACK_ANIMS,
    },
    wai: {
      image: 'assets/atlas/wai.webp',
      imagePng: 'assets/atlas/wai.png',
      cols: 8,
      count: 25,
      anims: SHARED_ANIMS,
      additiveSheets: [makeChekiSheet('wai')],
      fallbackAnims: SHARED_FALLBACK_ANIMS,
    },
  },
};
