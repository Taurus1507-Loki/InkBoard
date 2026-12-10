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
