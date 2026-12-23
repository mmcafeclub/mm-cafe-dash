export interface AtlasCharacterMeta {
  image: string;
  imagePng: string;
  cols: number;
  count: number;
  anims: Record<string, number[]>;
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

export const ATLAS_MANIFEST: AtlasManifest = {
  cell: { w: 208, h: 240, footX: 104, footY: 236 },
  characters: {
    hanna: {
      image: 'assets/atlas/hanna.webp',
      imagePng: 'assets/atlas/hanna.png',
      cols: 8,
      count: 25,
      anims: SHARED_ANIMS,
    },
    iris: {
      image: 'assets/atlas/iris.webp',
      imagePng: 'assets/atlas/iris.png',
      cols: 8,
      count: 25,
      anims: SHARED_ANIMS,
    },
    wai: {
      image: 'assets/atlas/wai.webp',
      imagePng: 'assets/atlas/wai.png',
      cols: 8,
      count: 25,
      anims: SHARED_ANIMS,
    },
  },
};
