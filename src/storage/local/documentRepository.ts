import { CURRENT_SCHEMA_VERSION, createId, type DiagramReference, type DocumentBlock } from '@/core/model';
import { db, type InkBoardDatabase } from './db';
import { ENGINEERING_DOC_TEMPLATES } from '@/features/documents/docTemplates';

export async function loadOrCreateDocumentBlock(
  fileId: string,
  database: InkBoardDatabase = db,
): Promise<DocumentBlock> {
  const existing = await database.documentBlocks
    .where('fileId')
    .equals(fileId)
    .sortBy('order');
  if (existing[0]) return existing[0];

  const now = Date.now();
  const initialMd =
    fileId === 'starter-design-doc'
      ? ENGINEERING_DOC_TEMPLATES[0]!.markdown
      : '# Technical Notes\n\nStart writing Markdown documentation or embed live canvas and Mermaid diagrams below.\n';

  const block: DocumentBlock = {
    id: createId(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    fileId,
    order: 0,
    tiptapJson: {},
    markdownCache: initialMd,
    plainTextIndex: initialMd,
    diagramRefs: [],
    createdAt: now,
    updatedAt: now,
  };
  await database.documentBlocks.put(block);
  return block;
}

export async function persistDocumentBlock(
  block: DocumentBlock,
  database: InkBoardDatabase = db,
): Promise<void> {
  await database.documentBlocks.put({
    ...block,
    updatedAt: Date.now(),
  });
}

export function addDiagramRefToList(
  refs: DiagramReference[],
  targetType: DiagramReference['targetType'],
  targetId: string,
  caption?: string,
): DiagramReference[] {
  if (refs.some((r) => r.targetId === targetId)) return refs;
  return [...refs, { refId: createId(), targetType, targetId, caption }];
}

export interface BacklinkEntry {
  sourceFileId: string;
  sourceTitle: string;
  snippet: string;
}

/**
 * Extracts unique internal note target IDs referenced via `#file/<fileId>` links
 * inside Markdown or HTML document content.
 */
export function extractInternalFileLinks(content: string): string[] {
  const found = new Set<string>();
  const regex = /#file\/([a-zA-Z0-9_-]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    if (match[1]) found.add(match[1]);
  }
  return Array.from(found);
}

/**
 * Finds all non-trashed documents across the local database that contain
 * internal `#file/<targetFileId>` links pointing to `targetFileId`.
 */
export async function findBacklinksForFile(
  targetFileId: string,
  database: InkBoardDatabase = db,
): Promise<BacklinkEntry[]> {
  const allBlocks = await database.documentBlocks.toArray();
  const matchingBlocks = allBlocks.filter((b) => {
    if (b.fileId === targetFileId) return false;
    const linkedIds = extractInternalFileLinks(b.markdownCache || '');
    return linkedIds.includes(targetFileId);
  });
  if (matchingBlocks.length === 0) return [];

  const fileIds = Array.from(new Set(matchingBlocks.map((b) => b.fileId)));
  const files = await database.files.bulkGet(fileIds);
  const fileMap = new Map(
    files.filter((f): f is NonNullable<typeof f> => Boolean(f && !f.deletedAt)).map((f) => [f.id, f]),
  );

  const out: BacklinkEntry[] = [];
  for (const block of matchingBlocks) {
    const srcFile = fileMap.get(block.fileId);
    if (!srcFile) continue;
    const token = `#file/${targetFileId}`;
    const idx = block.markdownCache.indexOf(token);
    let snippet = '';
    if (idx >= 0) {
      const start = Math.max(0, idx - 48);
      const end = Math.min(block.markdownCache.length, idx + token.length + 48);
      snippet = block.markdownCache.slice(start, end).replace(/\s+/g, ' ').trim();
    } else {
      snippet = (block.plainTextIndex || '').slice(0, 96).trim();
    }
    out.push({
      sourceFileId: srcFile.id,
      sourceTitle: srcFile.title || 'Untitled',
      snippet,
    });
  }
  return out;
}

export async function listLinkableFiles(
  excludeFileId?: string,
  database: InkBoardDatabase = db,
): Promise<Array<{ id: string; title: string; mode: string }>> {
  const allFiles = await database.files.toArray();
  return allFiles
    .filter((f) => !f.deletedAt && !f.archived && f.id !== excludeFileId)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((f) => ({ id: f.id, title: f.title || 'Untitled', mode: f.mode }));
}
