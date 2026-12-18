import {
  createDefaultScene3D,
  scene3DRecordSchema,
  type Scene3DRecord,
} from '@/core/model';
import { db, type InkBoardDatabase } from './db';

export const SCENE3D_KEY_PREFIX = 'scene3d:';

export function scene3DSettingKey(fileId: string): string {
  return `${SCENE3D_KEY_PREFIX}${fileId}`;
}

export async function loadOrCreateScene3D(
  fileId: string,
  database: InkBoardDatabase = db,
): Promise<Scene3DRecord> {
  const row = await database.settings.get(scene3DSettingKey(fileId));
  if (row && 'value' in row) {
    const parsed = scene3DRecordSchema.safeParse(row.value);
    if (parsed.success) {
      return parsed.data;
    }
  }
  const fresh = createDefaultScene3D(fileId);
  await database.settings.put({
    key: scene3DSettingKey(fileId),
    value: fresh,
    updatedAt: fresh.updatedAt,
  });
  return fresh;
}

export async function persistScene3D(
  scene: Scene3DRecord,
  database: InkBoardDatabase = db,
): Promise<void> {
  const stamped: Scene3DRecord = { ...scene, updatedAt: Date.now() };
  await database.settings.put({
    key: scene3DSettingKey(scene.fileId),
    value: stamped,
    updatedAt: stamped.updatedAt,
  });
}

export async function listAllScenes3D(
  database: InkBoardDatabase = db,
): Promise<Scene3DRecord[]> {
  const rows = await database.settings.toArray();
  const out: Scene3DRecord[] = [];
  for (const row of rows) {
    if (!row.key.startsWith(SCENE3D_KEY_PREFIX) || !('value' in row)) continue;
    const parsed = scene3DRecordSchema.safeParse(row.value);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}
