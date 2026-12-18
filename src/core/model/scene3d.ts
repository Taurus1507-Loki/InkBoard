import { z } from 'zod';
import { createId } from './id';
import { CURRENT_SCHEMA_VERSION } from './types';

export type Vec3 = [number, number, number];

export type CharacterBodyType = 'man' | 'woman';
export type CharacterOutfit = 'casual' | 'dress' | 'suit' | 'jacket';
export type CharacterHairStyle = 'short' | 'long' | 'bun' | 'bald';
export type CharacterPosePreset =
  | 'idle'
  | 'walk'
  | 'sit'
  | 'run'
  | 'talk'
  | 'point'
  | 'action';

export interface CharacterJointAngles {
  headYaw: number;
  headPitch: number;
  torsoBend: number;
  leftArmPitch: number;
  leftArmRoll: number;
  leftForearm: number;
  rightArmPitch: number;
  rightArmRoll: number;
  rightForearm: number;
  leftLegPitch: number;
  leftKnee: number;
  rightLegPitch: number;
  rightKnee: number;
}

export interface CharacterColors {
  skin: string;
  hair: string;
  top: string;
  bottom: string;
  dress: string;
  jacket: string;
  shoes: string;
}

export type Prop3DType =
  | 'chair'
  | 'table'
  | 'sofa'
  | 'desk'
  | 'bed'
  | 'lamp'
  | 'wall'
  | 'doorway'
  | 'window-wall'
  | 'stairs'
  | 'pillar'
  | 'car'
  | 'tree'
  | 'streetlamp'
  | 'crate'
  | 'barrel'
  | 'cinema-camera'
  | 'studio-light'
  | 'clapperboard'
  | 'laptop'
  | 'briefcase';

export interface Base3DObject {
  id: string;
  name: string;
  position: Vec3;
  rotation: Vec3; // radians [x, y, z]
  scale: Vec3;
  visible: boolean;
  locked: boolean;
}

export interface Character3DObject extends Base3DObject {
  kind: 'character';
  bodyType: CharacterBodyType;
  outfit: CharacterOutfit;
  hairStyle: CharacterHairStyle;
  posePreset: CharacterPosePreset;
  joints: CharacterJointAngles;
  colors: CharacterColors;
}

export interface Prop3DObject extends Base3DObject {
  kind: 'prop';
  propType: Prop3DType;
  primaryColor: string;
  secondaryColor: string;
}

export interface GlbModel3DObject extends Base3DObject {
  kind: 'glb';
  assetId: string;
  filename: string;
  tintColor: string | null;
}

export type Scene3DObject = Character3DObject | Prop3DObject | GlbModel3DObject;

export type LightingPreset = 'day' | 'golden' | 'night' | 'studio';
export type FilmAspectRatio = '16:9' | '2.39:1' | '4:3' | '9:16';
export type FocalLengthMm = 24 | 35 | 50 | 85 | 135;

export interface Scene3DEnvironment {
  lightingPreset: LightingPreset;
  sunAzimuth: number; // degrees 0..360
  sunElevation: number; // degrees 5..85
  keyIntensity: number; // 0..3
  ambientIntensity: number; // 0..2
  skyColor: string;
  floorColor: string;
  showGrid: boolean;
  showRoomBackdrop: boolean;
}

export interface Scene3DCamera {
  position: Vec3;
  target: Vec3;
  focalLengthMm: FocalLengthMm;
  aspectRatio: FilmAspectRatio;
  showRuleOfThirds: boolean;
}

export interface Scene3DRecord {
  fileId: string;
  schemaVersion: number;
  environment: Scene3DEnvironment;
  camera: Scene3DCamera;
  objects: Scene3DObject[];
  updatedAt: number;
}

// --- Pure Deterministic Math & Presets ---

/**
 * Converts a 35mm full-frame cinema lens focal length (mm) to vertical FOV (degrees).
 * Standard 35mm sensor height = 24mm -> vFOV = 2 * atan(24 / (2 * f)).
 */
export function focalLengthToVerticalFov(focalLengthMm: number): number {
  const f = Math.max(12, Math.min(300, focalLengthMm));
  return Math.round(((2 * Math.atan(24 / (2 * f)) * 180) / Math.PI) * 10) / 10;
}

export function getAspectRatioNumber(aspect: FilmAspectRatio): number {
  switch (aspect) {
    case '2.39:1':
      return 2.39;
    case '4:3':
      return 4 / 3;
    case '9:16':
      return 9 / 16;
    case '16:9':
    default:
      return 16 / 9;
  }
}

export const CHARACTER_POSE_PRESETS: Record<CharacterPosePreset, CharacterJointAngles> = {
  idle: {
    headYaw: 0,
    headPitch: 0,
    torsoBend: 0,
    leftArmPitch: 6,
    leftArmRoll: 8,
    leftForearm: -12,
    rightArmPitch: 6,
    rightArmRoll: -8,
    rightForearm: -12,
    leftLegPitch: 0,
    leftKnee: 4,
    rightLegPitch: 0,
    rightKnee: 4,
  },
  walk: {
    headYaw: 0,
    headPitch: -3,
    torsoBend: 6,
    leftArmPitch: -26,
    leftArmRoll: 6,
    leftForearm: -22,
    rightArmPitch: 24,
    rightArmRoll: -6,
    rightForearm: -28,
    leftLegPitch: 26,
    leftKnee: 16,
    rightLegPitch: -24,
    rightKnee: 22,
  },
  sit: {
    headYaw: 4,
    headPitch: 2,
    torsoBend: 4,
    leftArmPitch: -38,
    leftArmRoll: 10,
    leftForearm: -52,
    rightArmPitch: -36,
    rightArmRoll: -10,
    rightForearm: -48,
    leftLegPitch: -88,
    leftKnee: 88,
    rightLegPitch: -88,
    rightKnee: 88,
  },
  run: {
    headYaw: 0,
    headPitch: -6,
    torsoBend: 18,
    leftArmPitch: -55,
    leftArmRoll: 10,
    leftForearm: -82,
    rightArmPitch: 45,
    rightArmRoll: -10,
    rightForearm: -72,
    leftLegPitch: -48,
    leftKnee: 56,
    rightLegPitch: 42,
    rightKnee: 75,
  },
  talk: {
    headYaw: -10,
    headPitch: -4,
    torsoBend: 3,
    leftArmPitch: -42,
    leftArmRoll: 18,
    leftForearm: -68,
    rightArmPitch: -52,
    rightArmRoll: -22,
    rightForearm: -78,
    leftLegPitch: -4,
    leftKnee: 6,
    rightLegPitch: 6,
    rightKnee: 8,
  },
  point: {
    headYaw: 14,
    headPitch: -4,
    torsoBend: 5,
    leftArmPitch: 10,
    leftArmRoll: 12,
    leftForearm: -18,
    rightArmPitch: -88,
    rightArmRoll: -8,
    rightForearm: -6,
    leftLegPitch: 8,
    leftKnee: 8,
    rightLegPitch: -10,
    rightKnee: 10,
  },
  action: {
    headYaw: -16,
    headPitch: 4,
    torsoBend: 14,
    leftArmPitch: -75,
    leftArmRoll: 28,
    leftForearm: -85,
    rightArmPitch: -45,
    rightArmRoll: -32,
    rightForearm: -95,
    leftLegPitch: -32,
    leftKnee: 36,
    rightLegPitch: 28,
    rightKnee: 24,
  },
};

export const LIGHTING_PRESET_CONFIGS: Record<
  LightingPreset,
  Pick<
    Scene3DEnvironment,
    'sunAzimuth' | 'sunElevation' | 'keyIntensity' | 'ambientIntensity' | 'skyColor' | 'floorColor'
  >
> = {
  day: {
    sunAzimuth: 42,
    sunElevation: 56,
    keyIntensity: 1.65,
    ambientIntensity: 0.75,
    skyColor: '#87b5e6',
    floorColor: '#4b5563',
  },
  golden: {
    sunAzimuth: 74,
    sunElevation: 16,
    keyIntensity: 1.85,
    ambientIntensity: 0.52,
    skyColor: '#c97b52',
    floorColor: '#3f3b3a',
  },
  night: {
    sunAzimuth: 220,
    sunElevation: 38,
    keyIntensity: 0.72,
    ambientIntensity: 0.28,
    skyColor: '#0e1526',
    floorColor: '#1e2430',
  },
  studio: {
    sunAzimuth: 35,
    sunElevation: 48,
    keyIntensity: 1.45,
    ambientIntensity: 0.62,
    skyColor: '#1b1d24',
    floorColor: '#2a2e38',
  },
};

export interface PropCatalogItem {
  propType: Prop3DType;
  label: string;
  category: 'Indoor' | 'Set Walls' | 'Outdoor' | 'Film Gear';
  defaultPrimary: string;
  defaultSecondary: string;
}

export const PROP_CATALOG: PropCatalogItem[] = [
  // Indoor
  { propType: 'chair', label: 'Chair', category: 'Indoor', defaultPrimary: '#92400e', defaultSecondary: '#451a03' },
  { propType: 'table', label: 'Table', category: 'Indoor', defaultPrimary: '#78350f', defaultSecondary: '#334155' },
  { propType: 'sofa', label: 'Sofa', category: 'Indoor', defaultPrimary: '#334155', defaultSecondary: '#1e293b' },
  { propType: 'desk', label: 'Office Desk', category: 'Indoor', defaultPrimary: '#64748b', defaultSecondary: '#1e293b' },
  { propType: 'bed', label: 'Bed', category: 'Indoor', defaultPrimary: '#3b82f6', defaultSecondary: '#e2e8f0' },
  { propType: 'lamp', label: 'Floor Lamp', category: 'Indoor', defaultPrimary: '#f59e0b', defaultSecondary: '#334155' },
  // Set Walls
  { propType: 'wall', label: 'Set Wall', category: 'Set Walls', defaultPrimary: '#64748b', defaultSecondary: '#475569' },
  { propType: 'doorway', label: 'Doorway', category: 'Set Walls', defaultPrimary: '#64748b', defaultSecondary: '#78350f' },
  { propType: 'window-wall', label: 'Window Wall', category: 'Set Walls', defaultPrimary: '#64748b', defaultSecondary: '#38bdf8' },
  { propType: 'stairs', label: 'Stairs', category: 'Set Walls', defaultPrimary: '#52525b', defaultSecondary: '#3f3f46' },
  { propType: 'pillar', label: 'Pillar', category: 'Set Walls', defaultPrimary: '#94a3b8', defaultSecondary: '#64748b' },
  // Outdoor
  { propType: 'car', label: 'Sedan Car', category: 'Outdoor', defaultPrimary: '#dc2626', defaultSecondary: '#1e293b' },
  { propType: 'tree', label: 'Tree', category: 'Outdoor', defaultPrimary: '#15803d', defaultSecondary: '#713f12' },
  { propType: 'streetlamp', label: 'Street Lamp', category: 'Outdoor', defaultPrimary: '#334155', defaultSecondary: '#fde047' },
  { propType: 'crate', label: 'Wood Crate', category: 'Outdoor', defaultPrimary: '#a16207', defaultSecondary: '#713f12' },
  { propType: 'barrel', label: 'Metal Barrel', category: 'Outdoor', defaultPrimary: '#1d4ed8', defaultSecondary: '#cbd5e1' },
  // Film Gear
  { propType: 'cinema-camera', label: 'Cinema Cam', category: 'Film Gear', defaultPrimary: '#18181b', defaultSecondary: '#f59e0b' },
  { propType: 'studio-light', label: 'Studio Light', category: 'Film Gear', defaultPrimary: '#27272a', defaultSecondary: '#fef08a' },
  { propType: 'clapperboard', label: 'Clapperboard', category: 'Film Gear', defaultPrimary: '#18181b', defaultSecondary: '#f8fafc' },
  { propType: 'laptop', label: 'Laptop', category: 'Film Gear', defaultPrimary: '#94a3b8', defaultSecondary: '#38bdf8' },
  { propType: 'briefcase', label: 'Briefcase', category: 'Film Gear', defaultPrimary: '#451a03', defaultSecondary: '#f59e0b' },
];

export function createCharacterObject(
  bodyType: CharacterBodyType,
  position: Vec3 = [0, 0, 0],
  overrides?: Partial<Character3DObject>,
): Character3DObject {
  const isWoman = bodyType === 'woman';
  const posePreset: CharacterPosePreset = overrides?.posePreset ?? 'idle';
  return {
    id: createId(),
    kind: 'character',
    name: overrides?.name ?? (isWoman ? 'Woman' : 'Man'),
    position,
    rotation: overrides?.rotation ?? [0, 0, 0],
    scale: overrides?.scale ?? [1, 1, 1],
    visible: true,
    locked: false,
    bodyType,
    outfit: overrides?.outfit ?? (isWoman ? 'dress' : 'casual'),
    hairStyle: overrides?.hairStyle ?? (isWoman ? 'long' : 'short'),
    posePreset,
    joints: { ...CHARACTER_POSE_PRESETS[posePreset], ...(overrides?.joints ?? {}) },
    colors: {
      skin: '#e2b08a',
      hair: isWoman ? '#2c1e16' : '#1f2937',
      top: isWoman ? '#ec4899' : '#2563eb',
      bottom: '#1e293b',
      dress: '#e11d48',
      jacket: '#334155',
      shoes: '#111827',
      ...(overrides?.colors ?? {}),
    },
  };
}

export function createPropObject(
  propType: Prop3DType,
  position: Vec3 = [0, 0, 0],
  overrides?: Partial<Prop3DObject>,
): Prop3DObject {
  const meta = PROP_CATALOG.find((p) => p.propType === propType) ?? PROP_CATALOG[0]!;
  return {
    id: createId(),
    kind: 'prop',
    name: overrides?.name ?? meta.label,
    propType,
    position,
    rotation: overrides?.rotation ?? [0, 0, 0],
    scale: overrides?.scale ?? [1, 1, 1],
    visible: true,
    locked: false,
    primaryColor: overrides?.primaryColor ?? meta.defaultPrimary,
    secondaryColor: overrides?.secondaryColor ?? meta.defaultSecondary,
  };
}

export function createDefaultScene3D(fileId: string): Scene3DRecord {
  const studio = LIGHTING_PRESET_CONFIGS.studio;
  return {
    fileId,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    environment: {
      lightingPreset: 'studio',
      ...studio,
      showGrid: true,
      showRoomBackdrop: false,
    },
    camera: {
      position: [0, 1.8, 5.8],
      target: [0, 1.0, 0],
      focalLengthMm: 35,
      aspectRatio: '16:9',
      showRuleOfThirds: true,
    },
    objects: [
      createCharacterObject('man', [-1.0, 0, 0], {
        name: 'Lead Actor',
        rotation: [0, 0.35, 0],
        outfit: 'jacket',
        posePreset: 'talk',
      }),
      createCharacterObject('woman', [1.0, 0, 0], {
        name: 'Lead Actress',
        rotation: [0, -0.35, 0],
        outfit: 'dress',
        posePreset: 'idle',
      }),
    ],
    updatedAt: Date.now(),
  };
}

export interface StarterFilmScene {
  id: string;
  name: string;
  description: string;
  build: (fileId: string) => Scene3DRecord;
}

export const STARTER_FILM_SCENES: StarterFilmScene[] = [
  {
    id: 'cafe-dialogue',
    name: 'Café Dialogue',
    description: 'Two-shot over table with warm golden-hour key light',
    build: (fileId) => ({
      fileId,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      environment: {
        lightingPreset: 'golden',
        ...LIGHTING_PRESET_CONFIGS.golden,
        showGrid: true,
        showRoomBackdrop: true,
      },
      camera: {
        position: [2.6, 1.55, 3.6],
        target: [0, 0.95, 0],
        focalLengthMm: 50,
        aspectRatio: '2.39:1',
        showRuleOfThirds: true,
      },
      objects: [
        createPropObject('table', [0, 0, 0]),
        createPropObject('chair', [-1.15, 0, 0], { rotation: [0, Math.PI / 2, 0] }),
        createPropObject('chair', [1.15, 0, 0], { rotation: [0, -Math.PI / 2, 0] }),
        createPropObject('lamp', [-2.2, 0, -1.6]),
        createCharacterObject('man', [-1.05, 0, 0], {
          name: 'Alex',
          rotation: [0, Math.PI / 2, 0],
          outfit: 'suit',
          posePreset: 'sit',
        }),
        createCharacterObject('woman', [1.05, 0, 0], {
          name: 'Maya',
          rotation: [0, -Math.PI / 2, 0],
          outfit: 'dress',
          posePreset: 'sit',
          colors: {
            skin: '#d9a077',
            hair: '#1c1917',
            top: '#e11d48',
            bottom: '#1e293b',
            dress: '#0ea5e9',
            jacket: '#334155',
            shoes: '#111827',
          },
        }),
      ],
      updatedAt: Date.now(),
    }),
  },
  {
    id: 'night-street',
    name: 'Night Street Confrontation',
    description: '24mm wide dramatic night scene with car and streetlamp',
    build: (fileId) => ({
      fileId,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      environment: {
        lightingPreset: 'night',
        ...LIGHTING_PRESET_CONFIGS.night,
        showGrid: true,
        showRoomBackdrop: false,
      },
      camera: {
        position: [-3.4, 1.25, 5.2],
        target: [0.2, 1.0, -0.4],
        focalLengthMm: 24,
        aspectRatio: '2.39:1',
        showRuleOfThirds: true,
      },
      objects: [
        createPropObject('car', [2.2, 0, -2.2], { rotation: [0, -0.4, 0], primaryColor: '#1d4ed8' }),
        createPropObject('streetlamp', [-2.6, 0, -1.5]),
        createPropObject('tree', [4.5, 0, -3.5]),
        createPropObject('crate', [-1.6, 0, -2.6]),
        createCharacterObject('man', [-0.9, 0, 0.4], {
          name: 'Detective',
          rotation: [0, 0.9, 0],
          outfit: 'jacket',
          posePreset: 'point',
          colors: {
            skin: '#e2b08a',
            hair: '#1f2937',
            top: '#e2e8f0',
            bottom: '#0f172a',
            dress: '#e11d48',
            jacket: '#3f3f46',
            shoes: '#09090b',
          },
        }),
        createCharacterObject('woman', [1.2, 0, -0.6], {
          name: 'Courier',
          rotation: [0, -2.1, 0],
          outfit: 'casual',
          hairStyle: 'bun',
          posePreset: 'run',
          colors: {
            skin: '#c68c65',
            hair: '#18181b',
            top: '#f59e0b',
            bottom: '#1e293b',
            dress: '#e11d48',
            jacket: '#334155',
            shoes: '#111827',
          },
        }),
      ],
      updatedAt: Date.now(),
    }),
  },
  {
    id: 'interview-studio',
    name: 'Studio Set & Gear',
    description: 'Film set with cinema camera, softbox lights, and talent',
    build: (fileId) => ({
      fileId,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      environment: {
        lightingPreset: 'studio',
        ...LIGHTING_PRESET_CONFIGS.studio,
        showGrid: true,
        showRoomBackdrop: true,
      },
      camera: {
        position: [3.6, 2.1, 4.8],
        target: [0, 1.0, 0],
        focalLengthMm: 35,
        aspectRatio: '16:9',
        showRuleOfThirds: true,
      },
      objects: [
        createPropObject('sofa', [0, 0, -1.0]),
        createPropObject('cinema-camera', [0, 0, 2.4], { rotation: [0, Math.PI, 0] }),
        createPropObject('studio-light', [-2.2, 0, 1.4], { rotation: [0, 0.7, 0] }),
        createPropObject('studio-light', [2.2, 0, 1.4], { rotation: [0, -0.7, 0] }),
        createPropObject('clapperboard', [1.1, 0, 1.6]),
        createCharacterObject('woman', [0, 0, -0.85], {
          name: 'Subject',
          outfit: 'dress',
          posePreset: 'sit',
          colors: {
            skin: '#e2b08a',
            hair: '#3f2314',
            top: '#ec4899',
            bottom: '#1e293b',
            dress: '#8b5cf6',
            jacket: '#334155',
            shoes: '#111827',
          },
        }),
      ],
      updatedAt: Date.now(),
    }),
  },
];

// --- Runtime Zod Schema for Safe Storage & Backup Restore ---

const vec3Schema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);

const jointAnglesSchema = z.object({
  headYaw: z.number().finite(),
  headPitch: z.number().finite(),
  torsoBend: z.number().finite(),
  leftArmPitch: z.number().finite(),
  leftArmRoll: z.number().finite(),
  leftForearm: z.number().finite(),
  rightArmPitch: z.number().finite(),
  rightArmRoll: z.number().finite(),
  rightForearm: z.number().finite(),
  leftLegPitch: z.number().finite(),
  leftKnee: z.number().finite(),
  rightLegPitch: z.number().finite(),
  rightKnee: z.number().finite(),
});

const base3DSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(120),
  position: vec3Schema,
  rotation: vec3Schema,
  scale: vec3Schema,
  visible: z.boolean(),
  locked: z.boolean(),
});

const character3DSchema = base3DSchema.extend({
  kind: z.literal('character'),
  bodyType: z.enum(['man', 'woman']),
  outfit: z.enum(['casual', 'dress', 'suit', 'jacket']),
  hairStyle: z.enum(['short', 'long', 'bun', 'bald']),
  posePreset: z.enum(['idle', 'walk', 'sit', 'run', 'talk', 'point', 'action']),
  joints: jointAnglesSchema,
  colors: z.object({
    skin: z.string(),
    hair: z.string(),
    top: z.string(),
    bottom: z.string(),
    dress: z.string(),
    jacket: z.string(),
    shoes: z.string(),
  }),
});

const prop3DSchema = base3DSchema.extend({
  kind: z.literal('prop'),
  propType: z.enum([
    'chair',
    'table',
    'sofa',
    'desk',
    'bed',
    'lamp',
    'wall',
    'doorway',
    'window-wall',
    'stairs',
    'pillar',
    'car',
    'tree',
    'streetlamp',
    'crate',
    'barrel',
    'cinema-camera',
    'studio-light',
    'clapperboard',
    'laptop',
    'briefcase',
  ]),
  primaryColor: z.string(),
  secondaryColor: z.string(),
});

const glb3DSchema = base3DSchema.extend({
  kind: z.literal('glb'),
  assetId: z.string().min(1),
  filename: z.string().max(240),
  tintColor: z.string().nullable(),
});

export const scene3DRecordSchema = z.object({
  fileId: z.string().min(1),
  schemaVersion: z.number().int().min(1).default(CURRENT_SCHEMA_VERSION),
  environment: z.object({
    lightingPreset: z.enum(['day', 'golden', 'night', 'studio']),
    sunAzimuth: z.number().finite(),
    sunElevation: z.number().finite(),
    keyIntensity: z.number().finite(),
    ambientIntensity: z.number().finite(),
    skyColor: z.string(),
    floorColor: z.string(),
    showGrid: z.boolean(),
    showRoomBackdrop: z.boolean(),
  }),
  camera: z.object({
    position: vec3Schema,
    target: vec3Schema,
    focalLengthMm: z.union([
      z.literal(24),
      z.literal(35),
      z.literal(50),
      z.literal(85),
      z.literal(135),
    ]),
    aspectRatio: z.enum(['16:9', '2.39:1', '4:3', '9:16']),
    showRuleOfThirds: z.boolean(),
  }),
  objects: z.array(z.discriminatedUnion('kind', [character3DSchema, prop3DSchema, glb3DSchema])),
  updatedAt: z.number().finite(),
});
