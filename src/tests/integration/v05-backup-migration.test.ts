import { afterEach, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { InkBoardDatabase } from '@/storage/local/db';
import {
  exportFullWorkspaceBackupZip,
  garbageCollectUnreferencedAssets,
  restoreFullWorkspaceBackupZip,
  validateArchiveEntryPath,
} from '@/storage/local/backupService';
import {
  createFileRevision,
  listFileRevisions,
  restoreFileRevisionAsNew,
} from '@/storage/local/revisionRepository';
import { storeAssetBlob } from '@/storage/local/assetRepository';
import { seedStarterContentIfEmpty } from '@/storage/local/workspaceRepository';
import { AutosaveCoordinator, DEFAULT_WORKSPACE_ID } from '@/storage/local/fileRepository';
import { parseNativeBackup } from '@/core/serialization';

describe('V0.5 Full Backup/Restore, Migrations, Security, Revisions & Asset GC', () => {
  const dbA = new InkBoardDatabase(`InkBoardV05_A_${Date.now()}`);
  const dbB = new InkBoardDatabase(`InkBoardV05_B_${Date.now()}`);

  afterEach(async () => {
    await dbA.delete();
    await dbB.delete();
  });

  it('exports full workspace backup zip with binary assets and restores cleanly into a fresh DB', async () => {
    await dbA.open();
    await dbB.open();
    await seedStarterContentIfEmpty(dbA);

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9, 8, 7]);
    const asset = await storeAssetBlob(
      DEFAULT_WORKSPACE_ID,
      new Blob([pngBytes], { type: 'image/png' }),
      'image/png',
      { width: 64, height: 64 },
      dbA,
    );

    const backupZip = await exportFullWorkspaceBackupZip(dbA);
    const summary = await restoreFullWorkspaceBackupZip(backupZip, dbB);

    expect(summary.files).toBe(3);
    expect(summary.assets).toBe(1);

    const restoredFile = await dbB.files.get('starter-handwritten-notes');
    const restoredAsset = await dbB.assets.get(asset.id);
    expect(restoredFile?.title).toBe('Handwritten Study Notes');
    expect(restoredAsset?.sha256Hash).toBe(asset.sha256Hash);
  });

  it('rejects path traversal, executable archive entries, and future schema versions', async () => {
    expect(() => validateArchiveEntryPath('../../evil.json')).toThrow(/unsafe archive path/i);
    expect(() => validateArchiveEntryPath('/etc/passwd')).toThrow(/unsafe archive path/i);
    expect(() => validateArchiveEntryPath('payload.exe')).toThrow(/forbidden/i);
    expect(() => validateArchiveEntryPath('assets/script.js')).toThrow(/forbidden/i);

    // Malicious zip archive containing forbidden executable entry rejected before touching DB
    await dbB.open();
    const badZip = new JSZip();
    badZip.file('assets/malware.exe', 'MZ');
    const badBlob = await badZip.generateAsync({ type: 'blob' });
    await expect(restoreFullWorkspaceBackupZip(badBlob, dbB)).rejects.toThrow(/forbidden/i);

    // Schema migration from legacy v0 -> v1 succeeds; future v99 rejected
    const migrated = parseNativeBackup(JSON.stringify({ schemaVersion: 0, workspaces: [] }));
    expect(migrated.schemaVersion).toBe(1);
    expect(() =>
      parseNativeBackup(JSON.stringify({ format: 'inkboard-studio-backup', schemaVersion: 99 })),
    ).toThrow(/Unsupported backup schemaVersion 99/i);
  });

  it('records named snapshots and restores older revisions non-destructively as new revisions', async () => {
    await dbA.open();
    await seedStarterContentIfEmpty(dbA);

    const snap1 = await createFileRevision('starter-handwritten-notes', 'Baseline v1', 'named', dbA);
    const initialCount = await dbA.elements.where('fileId').equals('starter-handwritten-notes').count();
    expect(initialCount).toBeGreaterThan(0);

    // Wipe elements to simulate later edits
    await dbA.elements.where('fileId').equals('starter-handwritten-notes').delete();
    expect(await dbA.elements.where('fileId').equals('starter-handwritten-notes').count()).toBe(0);

    // Restore snap1 as a new revision
    const restoredRev = await restoreFileRevisionAsNew(snap1.id, dbA);
    expect(restoredRev).not.toBeNull();
    expect(await dbA.elements.where('fileId').equals('starter-handwritten-notes').count()).toBe(
      initialCount,
    );

    const history = await listFileRevisions('starter-handwritten-notes', dbA);
    expect(history.length).toBe(2);
  });

  it('soft-deletes unreferenced assets first and only purges after retention period', async () => {
    await dbA.open();
    const now = 1_700_000_000_000;
    const retention = 7 * 24 * 60 * 60 * 1000;
    const asset = await storeAssetBlob(
      DEFAULT_WORKSPACE_ID,
      new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
      'image/png',
      undefined,
      dbA,
    );

    // Pass 1: marks soft-deleted, does NOT purge yet
    const gc1 = await garbageCollectUnreferencedAssets(retention, now, dbA);
    expect(gc1).toEqual({ softDeleted: 1, purged: 0 });
    expect((await dbA.assets.get(asset.id))?.deletedAt).toBe(now);

    // Pass 2 (1 day later): still retained
    const gc2 = await garbageCollectUnreferencedAssets(retention, now + 86_400_000, dbA);
    expect(gc2).toEqual({ softDeleted: 0, purged: 0 });

    // Pass 3 (8 days later): safely purged
    const gc3 = await garbageCollectUnreferencedAssets(retention, now + retention + 1000, dbA);
    expect(gc3).toEqual({ softDeleted: 0, purged: 1 });
    expect(await dbA.assets.get(asset.id)).toBeUndefined();
  });

  it('surfaces actionable error state on QuotaExceededError without crashing', async () => {
    const events: Array<{ state: string; err?: string }> = [];
    const coord = new AutosaveCoordinator((state, err) => events.push({ state, err }), 10);
    coord.schedule(async () => {
      const e = new Error('Quota full');
      e.name = 'QuotaExceededError';
      throw e;
    });
    await coord.flush();
    const last = events[events.length - 1];
    expect(last?.state).toBe('error');
    expect(last?.err).toContain('quota exceeded');
  });
});
