import { describe, expect, it } from 'vitest';
import {
  CHARACTER_POSE_PRESETS,
  PROP_CATALOG,
  STARTER_FILM_SCENES,
  createCharacterObject,
  createDefaultScene3D,
  createId,
  createPropObject,
  focalLengthToVerticalFov,
  getAspectRatioNumber,
  scene3DRecordSchema,
} from '@/core/model';
import { buildCharacter3DMesh, disposeObject3D } from '@/features/stage3d/characterBuilder';
import { buildProp3DMesh } from '@/features/stage3d/propBuilder';
import { InkBoardDatabase } from '@/storage/local/db';
import {
  listAllScenes3D,
  loadOrCreateScene3D,
  persistScene3D,
} from '@/storage/local/scene3dRepository';
import {
  exportFullWorkspaceBackupZip,
  restoreFullWorkspaceBackupZip,
} from '@/storage/local/backupService';

describe('3D Film Storyboard Stage (Phase 1, 2 & 3)', () => {
  it('computes accurate 35mm full-frame vertical FOV and cinema aspect ratios', () => {
    // 24mm wide > 35mm > 50mm > 85mm close-up
    const fov24 = focalLengthToVerticalFov(24);
    const fov35 = focalLengthToVerticalFov(35);
    const fov50 = focalLengthToVerticalFov(50);
    const fov85 = focalLengthToVerticalFov(85);
    expect(fov24).toBeGreaterThan(fov35);
    expect(fov35).toBeGreaterThan(fov50);
    expect(fov50).toBeGreaterThan(fov85);
    expect(fov50).toBeCloseTo(27, 0);

    expect(getAspectRatioNumber('16:9')).toBeCloseTo(1.778, 2);
    expect(getAspectRatioNumber('2.39:1')).toBeCloseTo(2.39, 2);
    expect(getAspectRatioNumber('4:3')).toBeCloseTo(1.333, 2);
    expect(getAspectRatioNumber('9:16')).toBeCloseTo(0.5625, 3);
  });

  it('builds articulated 3D Men and Women across outfits, dress colors, hair styles, and all 7 poses', () => {
    expect(Object.keys(CHARACTER_POSE_PRESETS)).toHaveLength(7);

    const outfits = ['casual', 'dress', 'suit', 'jacket'] as const;
    const hairs = ['short', 'long', 'bun', 'bald'] as const;
    for (const bodyType of ['man', 'woman'] as const) {
      for (const outfit of outfits) {
        const ch = createCharacterObject(bodyType, [0, 0, 0], {
          outfit,
          hairStyle: hairs[outfits.indexOf(outfit)]!,
          posePreset: outfit === 'dress' ? 'sit' : 'walk',
          colors: {
            skin: '#d9a077',
            hair: '#1f2937',
            top: '#2563eb',
            bottom: '#0f172a',
            dress: '#ec4899',
            jacket: '#16a34a',
            shoes: '#111827',
          },
        });
        const mesh = buildCharacter3DMesh(ch);
        expect(mesh.children.length).toBeGreaterThan(0);
        expect(mesh.userData.objectId).toBe(ch.id);
        disposeObject3D(mesh);
      }
    }
  });

  it('builds all 21 procedural film props and validates all 3 starter film scenes', () => {
    expect(PROP_CATALOG).toHaveLength(21);
    for (const item of PROP_CATALOG) {
      const prop = createPropObject(item.propType, [1, 0, -1], {
        primaryColor: '#f59e0b',
        secondaryColor: '#334155',
      });
      const mesh = buildProp3DMesh(prop);
      expect(mesh.children.length).toBeGreaterThan(0);
      expect(mesh.userData.propType).toBe(item.propType);
      disposeObject3D(mesh);
    }

    expect(STARTER_FILM_SCENES).toHaveLength(3);
    for (const starter of STARTER_FILM_SCENES) {
      const built = starter.build('file-test');
      const parsed = scene3DRecordSchema.safeParse(built);
      expect(parsed.success).toBe(true);
      expect(built.objects.length).toBeGreaterThanOrEqual(5);
    }
  });

  it('persists 3D film scenes in Dexie and round-trips them cleanly via full workspace .zip backup/restore', async () => {
    const dbA = new InkBoardDatabase(`test-3d-a-${createId()}`);
    const dbB = new InkBoardDatabase(`test-3d-b-${createId()}`);

    const loaded = await loadOrCreateScene3D('film-01', dbA);
    expect(loaded.objects.length).toBe(2);

    const updated = {
      ...createDefaultScene3D('film-01'),
      objects: [
        createCharacterObject('woman', [0, 0, 0], {
          name: 'Heroine in Red Dress',
          outfit: 'dress',
          colors: {
            skin: '#e2b08a',
            hair: '#1c1917',
            top: '#dc2626',
            bottom: '#1e293b',
            dress: '#dc2626',
            jacket: '#334155',
            shoes: '#111827',
          },
        }),
        createPropObject('car', [2, 0, -2], { primaryColor: '#facc15' }),
      ],
    };
    await persistScene3D(updated, dbA);

    const zipBlob = await exportFullWorkspaceBackupZip(dbA);
    await restoreFullWorkspaceBackupZip(zipBlob, dbB);

    const restoredScenes = await listAllScenes3D(dbB);
    expect(restoredScenes).toHaveLength(1);
    expect(restoredScenes[0]?.fileId).toBe('film-01');
    expect(restoredScenes[0]?.objects).toHaveLength(2);
    expect(restoredScenes[0]?.objects[0]?.name).toBe('Heroine in Red Dress');

    await dbA.delete();
    await dbB.delete();
  });
});
