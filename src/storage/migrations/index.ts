import { CURRENT_SCHEMA_VERSION } from '@/core/model';

export function migrateBackupPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const candidate = raw as Record<string, unknown>;
  const version = typeof candidate.schemaVersion === 'number' ? candidate.schemaVersion : 1;
  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported backup schemaVersion ${version} (current max supported is ${CURRENT_SCHEMA_VERSION}).`,
    );
  }
  return {
    ...candidate,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}
