import Dexie, { type EntityTable, type Table } from 'dexie';
import type {
  AppSettings,
  AssetRecord,
  CameraState,
  CanvasElement,
  DocumentBlock,
  FileRecord,
  Folder,
  Page,
  RevisionRecord,
  Scene3DRecord,
  Workspace,
} from '@/core/model';

export interface Scene3DSettingsRow {
  key: string;
  value: Scene3DRecord;
  updatedAt: number;
}

export type SettingsTableRow = AppSettings | Scene3DSettingsRow;

export interface PendingOperation {
  seq?: number;
  fileId: string;
  opType: 'upsert' | 'delete';
  status: 'pending' | 'failed';
  createdAt: number;
}

export class InkBoardDatabase extends Dexie {
  workspaces!: EntityTable<Workspace, 'id'>;
  folders!: EntityTable<Folder, 'id'>;
  files!: EntityTable<FileRecord, 'id'>;
  pages!: EntityTable<Page, 'id'>;
  elements!: EntityTable<CanvasElement, 'id'>;
  documentBlocks!: EntityTable<DocumentBlock, 'id'>;
  assets!: EntityTable<AssetRecord, 'id'>;
  revisions!: EntityTable<RevisionRecord, 'id'>;
  cameraStates!: EntityTable<CameraState, 'fileId'>;
  settings!: Table<SettingsTableRow, string>;
  pendingOps!: EntityTable<PendingOperation, 'seq'>;

  constructor(name = 'InkBoardStudioDB') {
    super(name);
    this.version(1).stores({
      workspaces: '&id, updatedAt, deletedAt',
      folders: '&id, workspaceId, parentFolderId, deletedAt',
      files: '&id, workspaceId, folderId, mode, updatedAt, pinned, archived, deletedAt',
      pages: '&id, fileId, [fileId+order]',
      elements: '&id, fileId, pageId, type, parentId, [pageId+zIndex]',
      documentBlocks: '&id, fileId, [fileId+order]',
      assets: '&id, workspaceId, sha256Hash, deletedAt',
      revisions: '&id, fileId, createdAt',
      cameraStates: '&fileId',
      settings: '&key',
      pendingOps: '++seq, fileId, status, createdAt',
    });
  }
}

export const db = new InkBoardDatabase();
