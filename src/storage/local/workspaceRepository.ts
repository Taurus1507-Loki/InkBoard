import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type CanvasElement,
  type DocumentMode,
  type FileRecord,
  type Folder,
  type Page,
  type PageOrientation,
  type PageSizePreset,
  type PaperTemplate,
  type StrokeElement,
  type Workspace,
} from '@/core/model';
import { computePointsBBox } from '@/core/geometry';
import { db, type InkBoardDatabase } from './db';
import { DEFAULT_WORKSPACE_ID, ensureDefaultWorkspace } from './fileRepository';

export const PAGE_DIMENSIONS: Record<Exclude<PageSizePreset, 'custom'>, { width: number; height: number }> = {
  A4: { width: 794, height: 1123 },
  Letter: { width: 816, height: 1056 },
};

export function resolvePageDimensions(
  preset: PageSizePreset,
  orientation: PageOrientation,
  custom?: { width: number; height: number },
): { width: number; height: number } {
  const base = preset === 'custom' && custom ? custom : PAGE_DIMENSIONS[preset === 'custom' ? 'A4' : preset];
  return orientation === 'landscape'
    ? { width: Math.max(base.width, base.height), height: Math.min(base.width, base.height) }
    : { width: Math.min(base.width, base.height), height: Math.max(base.width, base.height) };
}

export function defaultBgForTemplate(template: PaperTemplate): string {
  return template === 'dark' || template.startsWith('dark-') ? '#1b1c1e' : '#ffffff';
}

export interface CreateFileOptions {
  workspaceId?: string;
  folderId?: string | null;
  title: string;
  mode: DocumentMode;
  template?: PaperTemplate;
  sizePreset?: PageSizePreset;
  orientation?: PageOrientation;
  tags?: string[];
}

export async function seedStarterContentIfEmpty(database: InkBoardDatabase = db): Promise<void> {
  const ws = await ensureDefaultWorkspace(database);
  const existingCount = await database.files.count();
  if (existingCount > 0) return;

  const now = Date.now();

  // 1. Starter Handwritten Study Notes (with real editable vector strokes!)
  const notesFileId = 'starter-handwritten-notes';
  const notesPageId = createId();
  const notesFile: FileRecord = {
    id: notesFileId,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    workspaceId: ws.id,
    folderId: null,
    title: 'Handwritten Study Notes',
    mode: 'notebook',
    tags: ['starter', 'notes'],
    pinned: true,
    archived: false,
    activePageId: notesPageId,
    createdAt: now - 3000,
    updatedAt: now - 1000,
    deletedAt: null,
  };
  const notesPage: Page = {
    id: notesPageId,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    fileId: notesFileId,
    order: 0,
    title: 'Welcome Notes',
    bookmarked: true,
    kind: 'fixed',
    sizePreset: 'A4',
    width: 794,
    height: 1123,
    orientation: 'portrait',
    template: 'dark',
    backgroundColor: '#1b1c1e',
    createdAt: now - 3000,
    updatedAt: now - 1000,
  };

  const makeDemoStroke = (
    points: Array<[number, number, number]>,
    color: string,
    size: number,
    zIndex: number,
  ): StrokeElement => {
    const bbox = computePointsBBox(points, size / 2);
    return {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: notesFileId,
      pageId: notesPageId,
      parentId: null,
      type: 'stroke',
      tool: 'fountain',
      zIndex,
      locked: false,
      visible: true,
      points,
      strokeOptions: { size, thinning: 0.45, smoothing: 0.6, streamline: 0.5, simulatePressure: true },
      bbox,
      transform: {
        x: bbox[0],
        y: bbox[1],
        width: Math.max(1, bbox[2] - bbox[0]),
        height: Math.max(1, bbox[3] - bbox[1]),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: { strokeColor: color, fillColor: 'transparent', strokeWidth: size, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };
  };

  const starterElements: CanvasElement[] = [
    {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: notesFileId,
      pageId: notesPageId,
      parentId: null,
      type: 'text',
      zIndex: 1,
      locked: false,
      visible: true,
      content: '# Distributed Systems — Local-First Notes',
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: 24,
      fontWeight: 700,
      align: 'left',
      lineHeight: 1.3,
      transform: { x: 56, y: 54, width: 640, height: 40, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: '#f59e0b', fillColor: 'transparent', strokeWidth: 0, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    },
    makeDemoStroke(
      [
        [56, 102, 0.5],
        [240, 104, 0.7],
        [490, 101, 0.6],
      ],
      '#f59e0b',
      5,
      2,
    ),
    {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: notesFileId,
      pageId: notesPageId,
      parentId: null,
      type: 'text',
      zIndex: 3,
      locked: false,
      visible: true,
      content:
        'Ink strokes are stored as editable vector samples in IndexedDB.\nTry erasing part of the amber underline, selecting text, or importing a multi-page PDF.',
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: 16,
      fontWeight: 400,
      align: 'left',
      lineHeight: 1.5,
      transform: { x: 56, y: 128, width: 660, height: 64, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: '#fef08a', fillColor: 'transparent', strokeWidth: 0, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    },
    makeDemoStroke(
      [
        [60, 224, 0.4],
        [120, 214, 0.65],
        [210, 228, 0.8],
        [310, 216, 0.6],
      ],
      '#c6f043',
      6,
      4,
    ),
  ];

  // 2. Starter System Architecture Whiteboard
  const archFileId = 'starter-system-architecture';
  const archPageId = createId();
  const archFile: FileRecord = {
    id: archFileId,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    workspaceId: ws.id,
    folderId: null,
    title: 'System Architecture Whiteboard',
    mode: 'whiteboard',
    tags: ['starter', 'architecture'],
    pinned: false,
    archived: false,
    activePageId: archPageId,
    createdAt: now - 2000,
    updatedAt: now - 2000,
    deletedAt: null,
  };
  const archPage: Page = {
    id: archPageId,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    fileId: archFileId,
    order: 0,
    title: 'Infinite Canvas',
    bookmarked: false,
    kind: 'infinite',
    sizePreset: 'A4',
    width: 1400,
    height: 900,
    orientation: 'landscape',
    template: 'grid',
    backgroundColor: '#1b1c1e',
    createdAt: now - 2000,
    updatedAt: now - 2000,
  };

  // 3. Starter Technical Design Document
  const docFileId = 'starter-design-doc';
  const docPageId = createId();
  const docFile: FileRecord = {
    id: docFileId,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    workspaceId: ws.id,
    folderId: null,
    title: 'Technical Design Document',
    mode: 'hybrid',
    tags: ['starter', 'design-doc'],
    pinned: false,
    archived: false,
    activePageId: docPageId,
    createdAt: now - 1000,
    updatedAt: now - 3000,
    deletedAt: null,
  };
  const docPage: Page = {
    id: docPageId,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    fileId: docFileId,
    order: 0,
    title: 'Design Canvas',
    bookmarked: false,
    kind: 'infinite',
    sizePreset: 'A4',
    width: 1200,
    height: 850,
    orientation: 'landscape',
    template: 'dark',
    backgroundColor: '#1b1c1e',
    createdAt: now - 1000,
    updatedAt: now - 3000,
  };

  await database.transaction(
    'rw',
    [database.files, database.pages, database.elements],
    async () => {
      await database.files.bulkPut([notesFile, archFile, docFile]);
      await database.pages.bulkPut([notesPage, archPage, docPage]);
      await database.elements.bulkPut(starterElements);
    },
  );
}

export async function listWorkspaces(database: InkBoardDatabase = db): Promise<Workspace[]> {
  await ensureDefaultWorkspace(database);
  const all = await database.workspaces.toArray();
  return all.filter((w) => !w.deletedAt).sort((a, b) => a.createdAt - b.createdAt);
}

export async function createWorkspace(
  name: string,
  database: InkBoardDatabase = db,
): Promise<Workspace> {
  const now = Date.now();
  const ws: Workspace = {
    id: createId(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    name: name.trim() || 'Untitled Workspace',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  await database.workspaces.put(ws);
  return ws;
}

export async function renameWorkspace(
  workspaceId: string,
  name: string,
  database: InkBoardDatabase = db,
): Promise<void> {
  const ws = await database.workspaces.get(workspaceId);
  if (!ws) return;
  await database.workspaces.put({ ...ws, name: name.trim() || ws.name, updatedAt: Date.now() });
}

export async function listFolders(
  workspaceId: string = DEFAULT_WORKSPACE_ID,
  database: InkBoardDatabase = db,
): Promise<Folder[]> {
  const all = await database.folders.where('workspaceId').equals(workspaceId).toArray();
  return all.filter((f) => !f.deletedAt).sort((a, b) => a.order - b.order);
}

export async function createFolder(
  workspaceId: string,
  name: string,
  parentFolderId: string | null = null,
  database: InkBoardDatabase = db,
): Promise<Folder> {
  const existing = await listFolders(workspaceId, database);
  const now = Date.now();
  const folder: Folder = {
    id: createId(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    workspaceId,
    parentFolderId,
    name: name.trim() || 'New Folder',
    order: existing.length,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  await database.folders.put(folder);
  return folder;
}

export async function renameFolder(
  folderId: string,
  name: string,
  database: InkBoardDatabase = db,
): Promise<void> {
  const folder = await database.folders.get(folderId);
  if (!folder) return;
  await database.folders.put({ ...folder, name: name.trim() || folder.name, updatedAt: Date.now() });
}

export async function deleteFolder(
  folderId: string,
  database: InkBoardDatabase = db,
): Promise<void> {
  const now = Date.now();
  await database.transaction('rw', [database.folders, database.files], async () => {
    const folder = await database.folders.get(folderId);
    if (folder) {
      await database.folders.put({ ...folder, deletedAt: now, updatedAt: now });
    }
    const filesInFolder = await database.files.where('folderId').equals(folderId).toArray();
    for (const f of filesInFolder) {
      await database.files.put({ ...f, folderId: null, updatedAt: now });
    }
  });
}

export async function listAllFiles(
  workspaceId: string = DEFAULT_WORKSPACE_ID,
  database: InkBoardDatabase = db,
): Promise<FileRecord[]> {
  return database.files.where('workspaceId').equals(workspaceId).toArray();
}

export async function searchFileTextIndex(
  workspaceId: string,
  query: string,
  database: InkBoardDatabase = db,
): Promise<Set<string>> {
  const q = query.trim().toLowerCase();
  if (!q) return new Set();
  const files = await database.files.where('workspaceId').equals(workspaceId).toArray();
  const fileIds = new Set(files.map((f) => f.id));
  const matched = new Set<string>();

  for (const f of files) {
    if (f.title.toLowerCase().includes(q) || f.tags.some((t) => t.toLowerCase().includes(q))) {
      matched.add(f.id);
    }
  }

  const elements = await database.elements.toArray();
  for (const el of elements) {
    if (!fileIds.has(el.fileId)) continue;
    if (el.type === 'text' && el.content.toLowerCase().includes(q)) {
      matched.add(el.fileId);
    } else if (el.type === 'shape' && el.label.toLowerCase().includes(q)) {
      matched.add(el.fileId);
    } else if (el.type === 'code-diagram' && el.source.toLowerCase().includes(q)) {
      matched.add(el.fileId);
    }
  }

  const docBlocks = await database.documentBlocks.toArray();
  for (const block of docBlocks) {
    if (fileIds.has(block.fileId) && block.plainTextIndex.toLowerCase().includes(q)) {
      matched.add(block.fileId);
    }
  }

  return matched;
}

export async function createFile(
  options: CreateFileOptions,
  database: InkBoardDatabase = db,
): Promise<{ file: FileRecord; page: Page }> {
  const workspaceId = options.workspaceId ?? DEFAULT_WORKSPACE_ID;
  await ensureDefaultWorkspace(database);
  const now = Date.now();
  const fileId = createId();
  const pageId = createId();
  const sizePreset = options.sizePreset ?? 'A4';
  const orientation = options.orientation ?? 'portrait';
  const template = options.template ?? 'dark';
  const dims = resolvePageDimensions(sizePreset, orientation);

  const file: FileRecord = {
    id: fileId,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    workspaceId,
    folderId: options.folderId ?? null,
    title: options.title.trim() || 'Untitled Notebook',
    mode: options.mode,
    tags: options.tags ?? [],
    pinned: false,
    archived: false,
    activePageId: pageId,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  const page: Page = {
    id: pageId,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    fileId,
    order: 0,
    title: 'Page 1',
    bookmarked: false,
    kind: options.mode === 'notebook' ? 'fixed' : 'infinite',
    sizePreset,
    width: dims.width,
    height: dims.height,
    orientation,
    template,
    backgroundColor: defaultBgForTemplate(template),
    createdAt: now,
    updatedAt: now,
  };

  await database.transaction('rw', [database.files, database.pages], async () => {
    await database.files.put(file);
    await database.pages.put(page);
  });

  return { file, page };
}

export async function duplicateFile(
  sourceFileId: string,
  database: InkBoardDatabase = db,
): Promise<FileRecord | null> {
  const srcFile = await database.files.get(sourceFileId);
  if (!srcFile) return null;
  const srcPages = await database.pages.where('fileId').equals(sourceFileId).sortBy('order');
  const srcElements = await database.elements.where('fileId').equals(sourceFileId).toArray();
  const srcBlocks = await database.documentBlocks.where('fileId').equals(sourceFileId).toArray();

  const now = Date.now();
  const newFileId = createId();
  const pageIdMap = new Map<string, string>();

  const newPages: Page[] = srcPages.map((p) => {
    const nextId = createId();
    pageIdMap.set(p.id, nextId);
    return { ...p, id: nextId, fileId: newFileId, createdAt: now, updatedAt: now };
  });

  const newElements: CanvasElement[] = srcElements.map((el) => ({
    ...el,
    id: createId(),
    fileId: newFileId,
    pageId: pageIdMap.get(el.pageId) ?? newPages[0]?.id ?? el.pageId,
    createdAt: now,
    updatedAt: now,
  }));

  const newBlocks = srcBlocks.map((b) => ({
    ...b,
    id: createId(),
    fileId: newFileId,
    createdAt: now,
    updatedAt: now,
  }));

  const newFile: FileRecord = {
    ...srcFile,
    id: newFileId,
    title: `${srcFile.title} (Copy)`,
    pinned: false,
    archived: false,
    activePageId: (srcFile.activePageId && pageIdMap.get(srcFile.activePageId)) || newPages[0]?.id || null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  await database.transaction(
    'rw',
    [database.files, database.pages, database.elements, database.documentBlocks],
    async () => {
      await database.files.put(newFile);
      if (newPages.length) await database.pages.bulkPut(newPages);
      if (newElements.length) await database.elements.bulkPut(newElements);
      if (newBlocks.length) await database.documentBlocks.bulkPut(newBlocks);
    },
  );

  return newFile;
}

export async function updateFileMetadata(
  fileId: string,
  patch: Partial<Pick<FileRecord, 'title' | 'pinned' | 'archived' | 'tags' | 'folderId' | 'deletedAt' | 'activePageId'>>,
  database: InkBoardDatabase = db,
): Promise<void> {
  const existing = await database.files.get(fileId);
  if (!existing) return;
  await database.files.put({
    ...existing,
    ...patch,
    updatedAt: Date.now(),
  });
}

export async function permanentlyDeleteFile(
  fileId: string,
  database: InkBoardDatabase = db,
): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.files,
      database.pages,
      database.elements,
      database.documentBlocks,
      database.cameraStates,
      database.revisions,
    ],
    async () => {
      await database.elements.where('fileId').equals(fileId).delete();
      await database.pages.where('fileId').equals(fileId).delete();
      await database.documentBlocks.where('fileId').equals(fileId).delete();
      await database.revisions.where('fileId').equals(fileId).delete();
      await database.cameraStates.delete(fileId);
      await database.files.delete(fileId);
    },
  );
}

export async function persistPagesOrder(
  fileId: string,
  pages: Page[],
  database: InkBoardDatabase = db,
): Promise<void> {
  const now = Date.now();
  await database.transaction('rw', [database.pages, database.files], async () => {
    const existingIds = await database.pages.where('fileId').equals(fileId).primaryKeys();
    const keepIds = new Set(pages.map((p) => p.id));
    const toDelete = existingIds.filter((id) => !keepIds.has(id));
    if (toDelete.length > 0) {
      await database.pages.bulkDelete(toDelete);
    }
    const normalized = pages.map((p, index) => ({ ...p, order: index, updatedAt: now }));
    if (normalized.length > 0) {
      await database.pages.bulkPut(normalized);
    }
    const file = await database.files.get(fileId);
    if (file) {
      await database.files.put({ ...file, updatedAt: now });
    }
  });
}
