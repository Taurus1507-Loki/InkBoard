import { CURRENT_SCHEMA_VERSION } from '@/core/model';

/**
 * Forward migrator for InkBoard Studio backup and native project payloads.
 * Upgrades legacy v0 payloads cleanly into schemaVersion 1 and rejects unknown future versions.
 */
export function migrateBackupPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Backup payload must be a JSON object.');
  }
  const candidate = { ...(raw as Record<string, unknown>) };
  const version = typeof candidate.schemaVersion === 'number' ? candidate.schemaVersion : 0;

  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported backup schemaVersion ${version} (current max supported is ${CURRENT_SCHEMA_VERSION}).`,
    );
  }

  if (version < 1) {
    // Migrate v0 legacy payloads missing folders/documentBlocks/schemaVersion fields
    candidate.format = candidate.format ?? 'inkboard-studio-backup';
    candidate.exportedAt =
      typeof candidate.exportedAt === 'number' ? candidate.exportedAt : Date.now();
    candidate.workspaces = Array.isArray(candidate.workspaces) ? candidate.workspaces : [];
    candidate.folders = Array.isArray(candidate.folders) ? candidate.folders : [];
    candidate.files = Array.isArray(candidate.files) ? candidate.files : [];
    candidate.pages = Array.isArray(candidate.pages) ? candidate.pages : [];
    candidate.elements = Array.isArray(candidate.elements) ? candidate.elements : [];
    candidate.documentBlocks = Array.isArray(candidate.documentBlocks)
      ? candidate.documentBlocks
      : [];
    candidate.schemaVersion = 1;
  }

  return candidate;
}
