import JSZip from 'jszip';
import {
  CURRENT_SCHEMA_VERSION,
  scene3DRecordSchema,
  type AssetRecord,
  type Scene3DRecord,
} from '@/core/model';
import { parseNativeBackup, serializeNativeBackup } from '@/core/serialization';
import { db, type InkBoardDatabase } from './db';
import { ALLOWED_ASSET_MIME_TYPES, readBlobAsArrayBuffer } from './assetRepository';
import { listAllScenes3D, scene3DSettingKey } from './scene3dRepository';

const MAX_BACKUP_ZIP_BYTES = 100 * 1024 * 1024; // 100 MB compressed cap
const MAX_BACKUP_ENTRIES = 500;
const MAX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024; // 200 MB zip-bomb cap
const FORBIDDEN_EXTENSIONS = /\.(exe|dll|bat|cmd|ps1|sh|msi|vbs|js|mjs|cjs|html|htm|php)$/i;

interface BackupAssetManifestEntry {
  id: string;
  workspaceId: string;
  sha256Hash: string;
  mimeType: string;
  byteLength: number;
  storageKey: string;
  width?: number;
  height?: number;
  createdAt: number;
  updatedAt: number;
  fileName: string;
}

export function validateArchiveEntryPath(entryPath: string): void {
  const normalized = entryPath.replace(/\\/g, '/');
  if (
    normalized.startsWith('/') ||
    normalized.includes('..') ||
    /^[a-zA-Z]:/.test(normalized)
  ) {
    throw new Error(`Security error: rejected unsafe archive path "${entryPath}".`);
  }
  if (FORBIDDEN_EXTENSIONS.test(normalized)) {
    throw new Error(`Security error: rejected forbidden executable/script entry "${entryPath}".`);
  }
}

export async function exportFullWorkspaceBackupZip(
  database: InkBoardDatabase = db,
): Promise<Blob> {
  const [workspaces, folders, files, pages, elements, documentBlocks, assets] = await Promise.all([
    database.workspaces.toArray(),
    database.folders.toArray(),
    database.files.toArray(),
    database.pages.toArray(),
    database.elements.toArray(),
    database.documentBlocks.toArray(),
    database.assets.toArray(),
  ]);

  const zip = new JSZip();
  const dataJson = serializeNativeBackup({
    workspaces,
    folders,
    files,
    pages,
    elements,
    documentBlocks,
  });
  zip.file('workspace-data.json', dataJson);

  const assetEntries: BackupAssetManifestEntry[] = [];
  const assetsDir = zip.folder('assets');

  for (const asset of assets) {
    if (asset.deletedAt) continue;
    const rawSource = asset.bytes ?? asset.blob;
    if (!rawSource) continue;
    const fileName = `${asset.id}.bin`;
    const buf = await readBlobAsArrayBuffer(rawSource);
    assetsDir?.file(fileName, new Uint8Array(buf));
    assetEntries.push({
      id: asset.id,
      workspaceId: asset.workspaceId,
      sha256Hash: asset.sha256Hash,
      mimeType: asset.mimeType,
      byteLength: asset.byteLength,
      storageKey: asset.storageKey,
      width: asset.width,
      height: asset.height,
      createdAt: asset.createdAt,
      updatedAt: asset.updatedAt,
      fileName,
    });
  }

  zip.file(
    'assets-manifest.json',
    JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, assets: assetEntries }, null, 2),
  );

  const scenes3d = await listAllScenes3D(database);
  if (scenes3d.length > 0) {
    zip.file(
      'scenes3d.json',
      JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, scenes: scenes3d }, null, 2),
    );
  }

  return zip.generateAsync({ type: 'blob' });
}

export interface RestoreSummary {
  workspaces: number;
  files: number;
  pages: number;
  elements: number;
  documentBlocks: number;
  assets: number;
}

export async function restoreFullWorkspaceBackupZip(
  zipBlob: Blob,
  database: InkBoardDatabase = db,
): Promise<RestoreSummary> {
  if (zipBlob.size > MAX_BACKUP_ZIP_BYTES) {
    throw new Error('Backup archive exceeds maximum allowed size (100 MB).');
  }

  const rawBuf = await readBlobAsArrayBuffer(zipBlob);
  const zip = await JSZip.loadAsync(rawBuf);
  const entryNames = Object.keys(zip.files);

  if (entryNames.length > MAX_BACKUP_ENTRIES) {
    throw new Error(`Backup archive exceeds maximum entry count (${MAX_BACKUP_ENTRIES}).`);
  }

  let totalUncompressed = 0;
  for (const name of entryNames) {
    const entry = zip.files[name]!;
    if (entry.dir) continue;
    validateArchiveEntryPath(name);
    const bytes = await entry.async('uint8array');
    totalUncompressed += bytes.byteLength;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Backup archive exceeded safe uncompressed size limit (zip-bomb protection).');
    }
  }

  const dataEntry = zip.file('workspace-data.json');
  if (!dataEntry) {
    throw new Error('Invalid backup archive: missing workspace-data.json.');
  }

  const jsonText = await dataEntry.async('string');
  const parsed = parseNativeBackup(jsonText);

  const restoredAssets: AssetRecord[] = [];
  const manifestEntry = zip.file('assets-manifest.json');
  if (manifestEntry) {
    const manifestRaw = JSON.parse(await manifestEntry.async('string')) as {
      assets?: BackupAssetManifestEntry[];
    };
    for (const meta of manifestRaw.assets ?? []) {
      if (!ALLOWED_ASSET_MIME_TYPES.has(meta.mimeType.toLowerCase())) continue;
      validateArchiveEntryPath(`assets/${meta.fileName}`);
      const binEntry = zip.file(`assets/${meta.fileName}`);
      if (!binEntry) continue;
      const bytes = await binEntry.async('uint8array');
      const copyBuf = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(copyBuf).set(bytes);
      restoredAssets.push({
        id: meta.id,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        workspaceId: meta.workspaceId,
        sha256Hash: meta.sha256Hash,
        mimeType: meta.mimeType,
        byteLength: bytes.byteLength,
        storageKey: meta.storageKey,
        width: meta.width,
        height: meta.height,
        blob: new Blob([copyBuf], { type: meta.mimeType }),
        createdAt: meta.createdAt,
        updatedAt: meta.updatedAt,
        deletedAt: null,
      });
    }
  }

  const restoredScenes3D: Scene3DRecord[] = [];
  const scenesEntry = zip.file('scenes3d.json');
  if (scenesEntry) {
    try {
      const rawScenes = JSON.parse(await scenesEntry.async('string')) as { scenes?: unknown[] };
      for (const item of rawScenes.scenes ?? []) {
        const valid = scene3DRecordSchema.safeParse(item);
        if (valid.success) restoredScenes3D.push(valid.data);
      }
    } catch {
      // Ignore malformed optional 3D scenes payload without breaking core restore
    }
  }

  await database.transaction(
    'rw',
    [
      database.workspaces,
      database.folders,
      database.files,
      database.pages,
      database.elements,
      database.documentBlocks,
      database.assets,
      database.settings,
    ],
    async () => {
      if (parsed.workspaces.length) await database.workspaces.bulkPut(parsed.workspaces);
      if (parsed.folders.length) await database.folders.bulkPut(parsed.folders);
      if (parsed.files.length) await database.files.bulkPut(parsed.files);
      if (parsed.pages.length) await database.pages.bulkPut(parsed.pages);
      if (parsed.elements.length) await database.elements.bulkPut(parsed.elements);
      if (parsed.documentBlocks.length) await database.documentBlocks.bulkPut(parsed.documentBlocks);
      if (restoredAssets.length) await database.assets.bulkPut(restoredAssets);
      if (restoredScenes3D.length) {
        await database.settings.bulkPut(
          restoredScenes3D.map((s) => ({
            key: scene3DSettingKey(s.fileId),
            value: s,
            updatedAt: s.updatedAt,
          })),
        );
      }
    },
  );

  return {
    workspaces: parsed.workspaces.length,
    files: parsed.files.length,
    pages: parsed.pages.length,
    elements: parsed.elements.length,
    documentBlocks: parsed.documentBlocks.length,
    assets: restoredAssets.length,
  };
}

/**
 * Soft-deletes unreferenced assets and only permanently purges assets whose soft-delete
 * timestamp is older than retentionMs (default 7 days), protecting undo/restore safety.
 */
export async function garbageCollectUnreferencedAssets(
  retentionMs = 7 * 24 * 60 * 60 * 1000,
  now = Date.now(),
  database: InkBoardDatabase = db,
): Promise<{ softDeleted: number; purged: number }> {
  const [pages, elements, assets, scenes3d] = await Promise.all([
    database.pages.toArray(),
    database.elements.toArray(),
    database.assets.toArray(),
    listAllScenes3D(database),
  ]);

  const referencedIds = new Set<string>();
  for (const p of pages) {
    if (p.pdfAssetId) referencedIds.add(p.pdfAssetId);
  }
  for (const el of elements) {
    if (el.type === 'image') referencedIds.add(el.assetId);
  }
  for (const scene of scenes3d) {
    for (const obj of scene.objects) {
      if (obj.kind === 'glb') referencedIds.add(obj.assetId);
    }
  }

  let softDeleted = 0;
  let purged = 0;

  for (const asset of assets) {
    if (referencedIds.has(asset.id)) {
      if (asset.deletedAt) {
        await database.assets.put({ ...asset, deletedAt: null, updatedAt: now });
      }
      continue;
    }

    if (!asset.deletedAt) {
      await database.assets.put({ ...asset, deletedAt: now, updatedAt: now });
      softDeleted++;
    } else if (now - asset.deletedAt >= retentionMs) {
      await database.assets.delete(asset.id);
      purged++;
    }
  }

  return { softDeleted, purged };
}
