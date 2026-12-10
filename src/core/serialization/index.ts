import { CURRENT_SCHEMA_VERSION, nativeBackupSchema } from '@/core/model';
import { migrateBackupPayload } from '@/storage/migrations';
import type { z } from 'zod';

export type NativeBackupPayload = z.infer<typeof nativeBackupSchema>;

export function serializeNativeBackup(
  data: Omit<NativeBackupPayload, 'format' | 'schemaVersion' | 'exportedAt'>,
): string {
  const payload: NativeBackupPayload = {
    format: 'inkboard-studio-backup',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: Date.now(),
    ...data,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseNativeBackup(jsonText: string): NativeBackupPayload {
  const raw: unknown = JSON.parse(jsonText);
  const migrated = migrateBackupPayload(raw);
  return nativeBackupSchema.parse(migrated);
}
