import { CURRENT_SCHEMA_VERSION, createId, type AssetRecord } from '@/core/model';
import { db, type InkBoardDatabase } from './db';

export const ALLOWED_ASSET_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'model/gltf-binary',
  'model/gltf+json',
]);

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_PDF_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_MODEL3D_BYTES = 25 * 1024 * 1024; // 25 MB

export async function readBlobAsArrayBuffer(
  blob: Blob | Uint8Array | ArrayBuffer,
): Promise<ArrayBuffer> {
  if (blob instanceof ArrayBuffer) return blob;
  if (ArrayBuffer.isView(blob)) {
    const out = new ArrayBuffer(blob.byteLength);
    new Uint8Array(out).set(new Uint8Array(blob.buffer, blob.byteOffset, blob.byteLength));
    return out;
  }
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob.'));
    reader.readAsArrayBuffer(blob);
  });
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV-1a hex if SubtleCrypto unavailable in test env
  const bytes = new Uint8Array(buffer);
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]!;
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16).padStart(8, '0')}-${bytes.length}`;
}

export async function storeAssetBlob(
  workspaceId: string,
  blob: Blob,
  mimeType: string,
  dimensions?: { width?: number; height?: number },
  database: InkBoardDatabase = db,
): Promise<AssetRecord> {
  const normalizedMime = mimeType.toLowerCase();
  if (!ALLOWED_ASSET_MIME_TYPES.has(normalizedMime)) {
    throw new Error(`Unsupported file type: ${mimeType}`);
  }
  const maxBytes =
    normalizedMime === 'application/pdf'
      ? MAX_PDF_BYTES
      : normalizedMime.startsWith('model/gltf')
        ? MAX_MODEL3D_BYTES
        : MAX_IMAGE_BYTES;
  if (blob.size > maxBytes) {
    throw new Error(
      `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
    );
  }

  const buffer = await readBlobAsArrayBuffer(blob);
  const sha256Hash = await computeSha256Hex(buffer);

  // Deduplicate by content hash within workspace
  const existing = await database.assets
    .where('sha256Hash')
    .equals(sha256Hash)
    .filter((a) => a.workspaceId === workspaceId && !a.deletedAt)
    .first();

  if (existing) {
    return existing;
  }

  const id = createId();
  const now = Date.now();
  const record: AssetRecord = {
    id,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    workspaceId,
    sha256Hash,
    mimeType: normalizedMime,
    byteLength: blob.size,
    storageKey: `local://assets/${id}`,
    width: dimensions?.width,
    height: dimensions?.height,
    blob,
    bytes: new Uint8Array(buffer),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  await database.assets.put(record);
  return record;
}

export async function getAssetRecord(
  assetId: string,
  database: InkBoardDatabase = db,
): Promise<AssetRecord | undefined> {
  return database.assets.get(assetId);
}

export async function getAssetBlob(
  assetId: string,
  database: InkBoardDatabase = db,
): Promise<Blob | null> {
  const rec = await database.assets.get(assetId);
  return rec?.blob ?? null;
}
