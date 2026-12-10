import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type CameraState,
  type CanvasElement,
  type FileRecord,
  type Page,
  type Workspace,
} from '@/core/model';
import { db, type InkBoardDatabase } from './db';

export const DEFAULT_WORKSPACE_ID = 'ws-local-default';
export const DEFAULT_SCRATCHPAD_FILE_ID = 'scratchpad';

export interface LoadedFileScene {
  workspace: Workspace;
  file: FileRecord;
  pages: Page[];
  elements: CanvasElement[];
  camera: CameraState | null;
}

export async function ensureDefaultWorkspace(database: InkBoardDatabase = db): Promise<Workspace> {
  const existing = await database.workspaces.get(DEFAULT_WORKSPACE_ID);
  if (existing) return existing;
  const now = Date.now();
  const ws: Workspace = {
    id: DEFAULT_WORKSPACE_ID,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    name: 'Personal Studio',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  await database.workspaces.put(ws);
  return ws;
}

export async function ensureFileScene(
  fileId: string,
  database: InkBoardDatabase = db,
): Promise<LoadedFileScene> {
  const workspace = await ensureDefaultWorkspace(database);
  const now = Date.now();
  let file = await database.files.get(fileId);
  let pages = await database.pages.where('fileId').equals(fileId).sortBy('order');

  if (!file) {
    const pageId = createId();
    file = {
      id: fileId,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      workspaceId: workspace.id,
      folderId: null,
      title: fileId === DEFAULT_SCRATCHPAD_FILE_ID ? 'Quick Scratchpad' : 'Untitled Notebook',
      mode: 'notebook',
      tags: [],
      pinned: false,
      archived: false,
      activePageId: pageId,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    const isQuickScratchpad = fileId === DEFAULT_SCRATCHPAD_FILE_ID;
    const initialPage: Page = {
      id: pageId,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId,
      order: 0,
      title: 'Page 1',
      bookmarked: false,
      kind: isQuickScratchpad ? 'fixed' : 'infinite',
      sizePreset: 'A4',
      width: isQuickScratchpad ? 794 : 1120,
      height: isQuickScratchpad ? 1123 : 1584,
      orientation: 'portrait',
      template: 'dark',
      backgroundColor: '#1b1c1e',
      createdAt: now,
      updatedAt: now,
    };
    await database.transaction('rw', [database.files, database.pages], async () => {
      await database.files.put(file!);
      await database.pages.put(initialPage);
    });
    pages = [initialPage];
  } else if (pages.length === 0) {
    const pageId = createId();
    const isQuickScratchpad = fileId === DEFAULT_SCRATCHPAD_FILE_ID;
    const initialPage: Page = {
      id: pageId,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId,
      order: 0,
      title: 'Page 1',
      bookmarked: false,
      kind: isQuickScratchpad ? 'fixed' : 'infinite',
      sizePreset: 'A4',
      width: isQuickScratchpad ? 794 : 1120,
      height: isQuickScratchpad ? 1123 : 1584,
      orientation: 'portrait',
      template: 'dark',
      backgroundColor: '#1b1c1e',
      createdAt: now,
      updatedAt: now,
    };
    await database.pages.put(initialPage);
    pages = [initialPage];
  } else if (
    fileId === DEFAULT_SCRATCHPAD_FILE_ID &&
    pages.length === 1 &&
    pages[0]!.kind === 'infinite'
  ) {
    const upgraded: Page = {
      ...pages[0]!,
      kind: 'fixed',
      sizePreset: 'A4',
      width: 794,
      height: 1123,
      orientation: 'portrait',
      updatedAt: now,
    };
    await database.pages.put(upgraded);
    pages = [upgraded];
  }

  const elements = await database.elements.where('fileId').equals(fileId).toArray();
  elements.sort((a, b) => a.zIndex - b.zIndex);
  const camera = (await database.cameraStates.get(fileId)) ?? null;

  return { workspace, file, pages, elements, camera };
}

export async function persistFileElements(
  fileId: string,
  elements: CanvasElement[],
  fileTitle?: string,
  database: InkBoardDatabase = db,
): Promise<void> {
  const now = Date.now();
  await database.transaction('rw', [database.elements, database.files], async () => {
    const existingIds = await database.elements
      .where('fileId')
      .equals(fileId)
      .primaryKeys();
    const nextIds = new Set(elements.map((e) => e.id));
    const toDelete = existingIds.filter((id) => !nextIds.has(id));
    if (toDelete.length > 0) {
      await database.elements.bulkDelete(toDelete);
    }
    if (elements.length > 0) {
      await database.elements.bulkPut(elements);
    }
    const existingFile = await database.files.get(fileId);
    if (existingFile) {
      await database.files.put({
        ...existingFile,
        title: fileTitle ?? existingFile.title,
        updatedAt: now,
      });
    }
  });
}

export async function persistCameraState(
  camera: CameraState,
  database: InkBoardDatabase = db,
): Promise<void> {
  await database.cameraStates.put(camera);
}

export async function requestPersistentStorage(): Promise<{
  supported: boolean;
  persisted: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { supported: false, persisted: false };
  }
  try {
    const already = (await navigator.storage.persisted?.()) ?? false;
    if (already) return { supported: true, persisted: true };
    const granted = await navigator.storage.persist();
    return { supported: true, persisted: granted };
  } catch {
    return { supported: true, persisted: false };
  }
}

export class AutosaveCoordinator {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pendingWork: (() => Promise<void>) | null = null;
  private inFlight: Promise<void> | null = null;
  private readonly delayMs: number;
  private readonly onStateChange: (
    state: 'idle' | 'saving' | 'saved' | 'error',
    error?: string,
  ) => void;

  constructor(
    onStateChange: (state: 'idle' | 'saving' | 'saved' | 'error', error?: string) => void,
    delayMs = 450,
  ) {
    this.onStateChange = onStateChange;
    this.delayMs = delayMs;
  }

  schedule(saveFn: () => Promise<void>): void {
    this.pendingWork = saveFn;
    this.onStateChange('saving');
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      void this.flush();
    }, this.delayMs);
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inFlight) {
      await this.inFlight;
    }
    const work = this.pendingWork;
    if (!work) return;
    this.pendingWork = null;
    this.onStateChange('saving');
    this.inFlight = (async () => {
      try {
        await work();
        this.onStateChange('saved');
      } catch (err) {
        const message =
          err instanceof Error
            ? err.name === 'QuotaExceededError'
              ? 'Browser storage quota exceeded. Export a backup immediately.'
              : err.message
            : 'Failed to save changes locally.';
        this.onStateChange('error', message);
      } finally {
        this.inFlight = null;
      }
    })();
    await this.inFlight;
  }

  dispose(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
