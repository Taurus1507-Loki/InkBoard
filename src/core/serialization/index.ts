import {
  CURRENT_SCHEMA_VERSION,
  nativeBackupSchema,
  type CanvasElement,
  type DocumentBlock,
  type FileRecord,
  type Folder,
  type Page,
  type Workspace,
} from '@/core/model';
import { migrateBackupPayload } from '@/storage/migrations';

export interface NativeBackupPayload {
  format: 'inkboard-studio-backup';
  schemaVersion: number;
  exportedAt: number;
  workspaces: Workspace[];
  folders: Folder[];
  files: FileRecord[];
  pages: Page[];
  elements: CanvasElement[];
  documentBlocks: DocumentBlock[];
}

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
  return nativeBackupSchema.parse(migrated) as NativeBackupPayload;
}
