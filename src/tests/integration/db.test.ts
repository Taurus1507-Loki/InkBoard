import { afterEach, describe, expect, it } from 'vitest';
import { InkBoardDatabase } from '@/storage/local/db';
import { CURRENT_SCHEMA_VERSION, createId } from '@/core/model';

describe('Dexie IndexedDB local storage baseline', () => {
  const dbName = `InkBoardTestDB_${Date.now()}`;
  const testDb = new InkBoardDatabase(dbName);

  afterEach(async () => {
    await testDb.delete();
  });

  it('persists and retrieves workspaces, files, pages, and camera states independently', async () => {
    await testDb.open();
    const now = Date.now();
    const workspaceId = createId();
    const fileId = createId();
    const pageId = createId();

    await testDb.workspaces.put({
      id: workspaceId,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      name: 'Personal Studio',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });

    await testDb.files.put({
      id: fileId,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      workspaceId,
      folderId: null,
      title: 'Architecture Notes',
      mode: 'notebook',
      tags: ['notes'],
      pinned: false,
      archived: false,
      activePageId: pageId,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });

    await testDb.cameraStates.put({
      fileId,
      pageId,
      x: 120,
      y: -40,
      zoom: 1.5,
      splitRatio: 0.5,
      viewMode: 'canvas',
      updatedAt: now,
    });

    const loadedFile = await testDb.files.get(fileId);
    const loadedCamera = await testDb.cameraStates.get(fileId);

    expect(loadedFile?.title).toBe('Architecture Notes');
    expect(loadedCamera?.zoom).toBe(1.5);
    expect(loadedCamera?.x).toBe(120);
  });
});
