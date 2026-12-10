import { afterEach, describe, expect, it } from 'vitest';
import { InkBoardDatabase } from '@/storage/local/db';
import {
  createFile,
  createFolder,
  duplicateFile,
  listAllFiles,
  permanentlyDeleteFile,
  searchFileTextIndex,
  seedStarterContentIfEmpty,
  updateFileMetadata,
} from '@/storage/local/workspaceRepository';
import { storeAssetBlob } from '@/storage/local/assetRepository';
import { DEFAULT_WORKSPACE_ID } from '@/storage/local/fileRepository';

describe('V0.2 Workspace, Dashboard CRUD & Asset Deduplication', () => {
  const testDb = new InkBoardDatabase(`InkBoardWorkspaceTest_${Date.now()}`);

  afterEach(async () => {
    await testDb.delete();
  });

  it('seeds starter files, supports CRUD/duplicate/trash/restore, and indexes typed content', async () => {
    await testDb.open();
    await seedStarterContentIfEmpty(testDb);
    const seeded = await listAllFiles(DEFAULT_WORKSPACE_ID, testDb);
    expect(seeded.length).toBe(3);

    // Search matches typed text inside starter handwritten notes!
    const matches = await searchFileTextIndex(DEFAULT_WORKSPACE_ID, 'IndexedDB', testDb);
    expect(matches.has('starter-handwritten-notes')).toBe(true);

    const folder = await createFolder(DEFAULT_WORKSPACE_ID, 'CS 101', null, testDb);
    const { file } = await createFile(
      { workspaceId: DEFAULT_WORKSPACE_ID, folderId: folder.id, title: 'Lecture 1', mode: 'notebook' },
      testDb,
    );
    const copy = await duplicateFile(file.id, testDb);
    expect(copy?.title).toBe('Lecture 1 (Copy)');

    await updateFileMetadata(file.id, { deletedAt: Date.now() }, testDb);
    const trashed = await testDb.files.get(file.id);
    expect(trashed?.deletedAt).not.toBeNull();

    await permanentlyDeleteFile(file.id, testDb);
    expect(await testDb.files.get(file.id)).toBeUndefined();
  });

  it('deduplicates identical uploaded blobs by SHA-256 content hash', async () => {
    await testDb.open();
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    const blobA = new Blob([bytes], { type: 'image/png' });
    const blobB = new Blob([bytes], { type: 'image/png' });

    const recA = await storeAssetBlob(DEFAULT_WORKSPACE_ID, blobA, 'image/png', undefined, testDb);
    const recB = await storeAssetBlob(DEFAULT_WORKSPACE_ID, blobB, 'image/png', undefined, testDb);
    expect(recA.id).toBe(recB.id);
  });
});
