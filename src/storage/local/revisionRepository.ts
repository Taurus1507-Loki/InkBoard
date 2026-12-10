import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type CanvasElement,
  type DocumentBlock,
  type Page,
  type RevisionRecord,
} from '@/core/model';
import { db, type InkBoardDatabase } from './db';

interface FileSnapshotPayload {
  pages: Page[];
  elements: CanvasElement[];
  documentBlocks: DocumentBlock[];
}

export async function createFileRevision(
  fileId: string,
  name?: string,
  kind: RevisionRecord['kind'] = 'named',
  database: InkBoardDatabase = db,
): Promise<RevisionRecord> {
  const [pages, elements, documentBlocks, prior] = await Promise.all([
    database.pages.where('fileId').equals(fileId).sortBy('order'),
    database.elements.where('fileId').equals(fileId).toArray(),
    database.documentBlocks.where('fileId').equals(fileId).sortBy('order'),
    database.revisions.where('fileId').equals(fileId).sortBy('createdAt'),
  ]);

  const now = Date.now();
  const snapshot: FileSnapshotPayload = { pages, elements, documentBlocks };
  const record: RevisionRecord = {
    id: createId(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    fileId,
    parentRevisionId: prior[prior.length - 1]?.id ?? null,
    name: name?.trim() || (kind === 'named' ? `Snapshot ${new Date(now).toLocaleTimeString()}` : 'Auto Revision'),
    kind,
    snapshotJson: JSON.stringify(snapshot),
    createdAt: now,
    updatedAt: now,
  };

  await database.revisions.put(record);
  return record;
}

export async function listFileRevisions(
  fileId: string,
  database: InkBoardDatabase = db,
): Promise<RevisionRecord[]> {
  const all = await database.revisions.where('fileId').equals(fileId).sortBy('createdAt');
  return all.reverse();
}

/**
 * Restores an older revision non-destructively by overwriting active content AND recording
 * a fresh revision entry so full version history is preserved.
 */
export async function restoreFileRevisionAsNew(
  revisionId: string,
  database: InkBoardDatabase = db,
): Promise<RevisionRecord | null> {
  const rev = await database.revisions.get(revisionId);
  if (!rev) return null;

  const snapshot = JSON.parse(rev.snapshotJson) as FileSnapshotPayload;
  const now = Date.now();

  await database.transaction(
    'rw',
    [database.pages, database.elements, database.documentBlocks, database.files],
    async () => {
      await database.pages.where('fileId').equals(rev.fileId).delete();
      await database.elements.where('fileId').equals(rev.fileId).delete();
      await database.documentBlocks.where('fileId').equals(rev.fileId).delete();

      if (snapshot.pages.length) await database.pages.bulkPut(snapshot.pages);
      if (snapshot.elements.length) await database.elements.bulkPut(snapshot.elements);
      if (snapshot.documentBlocks.length) {
        await database.documentBlocks.bulkPut(snapshot.documentBlocks);
      }
      const f = await database.files.get(rev.fileId);
      if (f) await database.files.put({ ...f, updatedAt: now });
    },
  );

  return createFileRevision(rev.fileId, `Restored from "${rev.name ?? rev.id.slice(0, 8)}"`, 'named', database);
}
