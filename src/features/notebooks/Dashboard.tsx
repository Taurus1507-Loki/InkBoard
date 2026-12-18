import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  BookOpen,
  Box,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FilePlus,
  FileText,
  FileUp,
  Folder as FolderIcon,
  FolderPlus,
  Grid,
  Layers,
  List,
  Menu,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DocumentMode,
  FileRecord,
  Folder,
  PageOrientation,
  PageSizePreset,
  PaperTemplate,
  Workspace,
} from '@/core/model';
import {
  createFile,
  createFolder,
  createWorkspace,
  deleteFolder,
  duplicateFile,
  listAllFiles,
  listFolders,
  listWorkspaces,
  permanentlyDeleteFile,
  searchFileTextIndex,
  seedStarterContentIfEmpty,
  updateFileMetadata,
} from '@/storage/local/workspaceRepository';
import { importPdfToNotebook } from '@/features/notebooks/pdfService';
import {
  exportFullWorkspaceBackupZip,
  restoreFullWorkspaceBackupZip,
} from '@/storage/local/backupService';
import { triggerBrowserDownload } from '@/export/exportService';
import { DEFAULT_WORKSPACE_ID } from '@/storage/local/fileRepository';

type SidebarFilter = 'all' | 'recent' | 'pinned' | 'archived' | 'trash';
type SortKey = 'updatedAt' | 'title' | 'createdAt';

export function Dashboard() {
  const navigate = useNavigate();
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const backupRestoreInputRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(DEFAULT_WORKSPACE_ID);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [files, setFiles] = useState<FileRecord[]>([]);
  const [filter, setFilter] = useState<SidebarFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatchIds, setSearchMatchIds] = useState<Set<string> | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('updatedAt');
  const [viewLayout, setViewLayout] = useState<'grid' | 'list'>('grid');
  const [loading, setLoading] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Modals
  const [showNewFileModal, setShowNewFileModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newMode, setNewMode] = useState<DocumentMode>('notebook');
  const [newTemplate, setNewTemplate] = useState<PaperTemplate>('dark');
  const [newSizePreset, setNewSizePreset] = useState<PageSizePreset>('A4');
  const [newOrientation, setNewOrientation] = useState<PageOrientation>('portrait');

  const [confirmDeleteFile, setConfirmDeleteFile] = useState<{
    file: FileRecord;
    permanent: boolean;
  } | null>(null);

  const refreshData = useCallback(async (wsId: string) => {
    setLoading(true);
    await seedStarterContentIfEmpty();
    const [wsList, folderList, fileList] = await Promise.all([
      listWorkspaces(),
      listFolders(wsId),
      listAllFiles(wsId),
    ]);
    setWorkspaces(wsList);
    setFolders(folderList);
    setFiles(fileList);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refreshData(activeWorkspaceId);
  }, [activeWorkspaceId, refreshData]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchMatchIds(null);
      return;
    }
    let cancelled = false;
    void searchFileTextIndex(activeWorkspaceId, q).then((matches) => {
      if (!cancelled) setSearchMatchIds(matches);
    });
    return () => {
      cancelled = true;
    };
  }, [activeWorkspaceId, searchQuery]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const f of files) {
      if (!f.deletedAt) f.tags.forEach((t) => set.add(t));
    }
    return Array.from(set).sort();
  }, [files]);

  const visibleFiles = useMemo(() => {
    let list = files.filter((f) => {
      if (filter === 'trash') return Boolean(f.deletedAt);
      if (f.deletedAt) return false;
      if (filter === 'archived') return f.archived;
      if (f.archived) return false;
      if (filter === 'pinned') return f.pinned;
      if (activeFolderId && filter === 'all') return f.folderId === activeFolderId;
      return true;
    });

    if (selectedTag) {
      list = list.filter((f) => f.tags.includes(selectedTag));
    }
    if (searchMatchIds) {
      list = list.filter((f) => searchMatchIds.has(f.id));
    }

    list.sort((a, b) => {
      if (a.pinned !== b.pinned && filter !== 'trash') return a.pinned ? -1 : 1;
      if (sortKey === 'title') return a.title.localeCompare(b.title);
      if (sortKey === 'createdAt') return b.createdAt - a.createdAt;
      return b.updatedAt - a.updatedAt;
    });

    if (filter === 'recent') {
      return list.slice(0, 12);
    }
    return list;
  }, [activeFolderId, files, filter, searchMatchIds, selectedTag, sortKey]);

  const activeFolder = folders.find((f) => f.id === activeFolderId) ?? null;

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    const { file } = await createFile({
      workspaceId: activeWorkspaceId,
      folderId: activeFolderId,
      title: newTitle.trim() || `New ${newMode === 'notebook' ? 'Notebook' : newMode === 'whiteboard' ? 'Whiteboard' : 'Document'}`,
      mode: newMode,
      template: newTemplate,
      sizePreset: newSizePreset,
      orientation: newOrientation,
    });
    setShowNewFileModal(false);
    setNewTitle('');
    navigate(`/editor/${file.id}`);
  };

  const handleImportPdfDashboard = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    e.target.value = '';
    if (!selected) return;
    const baseName = selected.name.replace(/\.pdf$/i, '') || 'Annotated PDF';
    const { file } = await createFile({
      workspaceId: activeWorkspaceId,
      folderId: activeFolderId,
      title: baseName,
      mode: 'notebook',
      template: 'blank',
    });
    const imported = await importPdfToNotebook(activeWorkspaceId, file.id, selected, 1);
    if (imported.pages[0]) {
      await updateFileMetadata(file.id, { activePageId: imported.pages[0].id });
    }
    navigate(`/editor/${file.id}`);
  };

  const handleCreateFolder = async () => {
    const name = window.prompt('Folder name:');
    if (!name?.trim()) return;
    await createFolder(activeWorkspaceId, name.trim(), activeFolderId);
    await refreshData(activeWorkspaceId);
  };

  const handleCreateWorkspace = async () => {
    const name = window.prompt('New workspace name:');
    if (!name?.trim()) return;
    const ws = await createWorkspace(name.trim());
    setActiveWorkspaceId(ws.id);
  };

  const handleRenameFile = async (file: FileRecord) => {
    const next = window.prompt('Rename file:', file.title);
    if (!next?.trim() || next.trim() === file.title) return;
    await updateFileMetadata(file.id, { title: next.trim() });
    await refreshData(activeWorkspaceId);
  };

  const handleEditTags = async (file: FileRecord) => {
    const next = window.prompt('Comma-separated tags:', file.tags.join(', '));
    if (next === null) return;
    const tags = next
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    await updateFileMetadata(file.id, { tags });
    await refreshData(activeWorkspaceId);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteFile) return;
    if (confirmDeleteFile.permanent) {
      await permanentlyDeleteFile(confirmDeleteFile.file.id);
    } else {
      await updateFileMetadata(confirmDeleteFile.file.id, { deletedAt: Date.now() });
    }
    setConfirmDeleteFile(null);
    await refreshData(activeWorkspaceId);
  };

  return (
    <div className="relative flex flex-1 overflow-hidden">
      {/* Mobile/Tablet Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 top-12 z-30 bg-black/50 md:hidden"
        />
      )}

      {/* Left Organization Rail (slide-over drawer on phones, docked on tablet/desktop) */}
      <aside
        className={`${
          mobileSidebarOpen ? 'fixed inset-y-0 left-0 top-12 z-40 flex shadow-2xl' : 'hidden'
        } w-60 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 md:static md:inset-auto md:z-auto md:flex md:shadow-none`}
      >
        <div className="mb-3 flex items-center gap-1.5">
          <select
            aria-label="Select workspace"
            value={activeWorkspaceId}
            onChange={(e) => {
              setActiveWorkspaceId(e.target.value);
              setActiveFolderId(null);
            }}
            className="flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleCreateWorkspace}
            aria-label="Create workspace"
            title="New workspace"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <nav aria-label="Workspace views" className="space-y-0.5 text-xs">
          {(
            [
              { id: 'all', label: 'All Files', icon: Layers },
              { id: 'recent', label: 'Recent', icon: Clock },
              { id: 'pinned', label: 'Pinned', icon: Pin },
              { id: 'archived', label: 'Archived', icon: Archive },
              { id: 'trash', label: 'Trash', icon: Trash2 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = filter === item.id && !activeFolderId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setFilter(item.id);
                  setActiveFolderId(null);
                  setMobileSidebarOpen(false);
                }}
                className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left font-medium ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="mt-4 flex items-center justify-between px-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Folders
          </span>
          <button
            type="button"
            onClick={handleCreateFolder}
            aria-label="Create folder"
            title="New folder"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="mt-1 space-y-0.5 text-xs">
          {folders.length === 0 && (
            <p className="px-2 py-1 text-[11px] text-[var(--text-muted)]">No folders yet</p>
          )}
          {folders.map((folder) => (
            <div
              key={folder.id}
              className={`group flex items-center justify-between rounded-md px-2 py-1.5 ${
                activeFolderId === folder.id
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setActiveFolderId(folder.id);
                }}
                className="flex flex-1 items-center gap-2 truncate text-left"
              >
                <FolderIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{folder.name}</span>
              </button>
              <button
                type="button"
                aria-label={`Delete folder ${folder.name}`}
                onClick={async () => {
                  if (window.confirm(`Delete folder "${folder.name}"? Files inside will move to root.`)) {
                    await deleteFolder(folder.id);
                    if (activeFolderId === folder.id) setActiveFolderId(null);
                    await refreshData(activeWorkspaceId);
                  }
                }}
                className="hidden rounded p-0.5 text-red-400 hover:bg-red-500/15 group-hover:inline-flex"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>

        {allTags.length > 0 && (
          <div className="mt-4 space-y-1.5">
            <span className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Tags
            </span>
            <div className="flex flex-wrap gap-1">
              {allTags.map((tag) => {
                const active = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(active ? null : tag)}
                    className={`rounded-full px-2 py-0.5 text-[11px] ${
                      active
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <main className="flex flex-1 flex-col overflow-y-auto p-4 md:p-6">
        {/* Top Action & Search Header */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 md:mb-5 md:gap-3">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((v) => !v)}
              aria-label="Toggle workspace folders menu"
              className="mr-1 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveFolderId(null)}
              className="hover:underline"
            >
              {filter === 'all'
                ? 'All Files'
                : filter.charAt(0).toUpperCase() + filter.slice(1)}
            </button>
            {activeFolder && (
              <>
                <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
                <span>{activeFolder.name}</span>
              </>
            )}
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                type="search"
                aria-label="Search files and content"
                placeholder="Search titles, tags & text..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] sm:w-56"
              />
            </div>

            <select
              aria-label="Sort files"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            >
              <option value="updatedAt">Recently Updated</option>
              <option value="createdAt">Date Created</option>
              <option value="title">Title A–Z</option>
            </select>

            <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={viewLayout === 'grid'}
                onClick={() => setViewLayout('grid')}
                className={`rounded p-1.5 ${viewLayout === 'grid' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)]'}`}
              >
                <Grid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={viewLayout === 'list'}
                onClick={() => setViewLayout('list')}
                className={`rounded p-1.5 ${viewLayout === 'list' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)]'}`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>

            <input
              ref={backupRestoreInputRef}
              type="file"
              accept=".zip,application/zip"
              data-testid="backup-restore-input"
              onChange={async (e) => {
                const selected = e.target.files?.[0];
                e.target.value = '';
                if (!selected) return;
                try {
                  const summary = await restoreFullWorkspaceBackupZip(selected);
                  setBackupNotice(
                    `Restored ${summary.files} files, ${summary.pages} pages, ${summary.elements} elements, ${summary.assets} assets.`,
                  );
                  await refreshData(activeWorkspaceId);
                } catch (err) {
                  setBackupNotice(
                    `Restore failed: ${err instanceof Error ? err.message : 'Invalid backup archive'}`,
                  );
                }
              }}
              className="hidden"
            />
            <button
              type="button"
              data-testid="backup-export-btn"
              onClick={async () => {
                const blob = await exportFullWorkspaceBackupZip();
                triggerBrowserDownload(blob, `inkboard-backup-${Date.now()}.zip`);
                setBackupNotice('Full workspace backup (.zip) downloaded.');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              Backup
            </button>
            <button
              type="button"
              data-testid="backup-restore-btn"
              onClick={() => backupRestoreInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-sky-400" />
              Restore
            </button>

            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf"
              onChange={handleImportPdfDashboard}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <FileUp className="h-3.5 w-3.5 text-[var(--ink-amber)]" />
              Import PDF
            </button>

            <button
              type="button"
              data-testid="dashboard-open-3d-btn"
              onClick={async () => {
                const { file } = await createFile({
                  workspaceId: activeWorkspaceId,
                  folderId: activeFolderId,
                  title: '3D Film Storyboard',
                  mode: 'notebook',
                  template: 'dark',
                  sizePreset: 'A4',
                  orientation: 'landscape',
                });
                navigate(`/editor/${file.id}?view=stage3d`);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/60 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-amber-500/25"
            >
              <Box className="h-3.5 w-3.5 text-[var(--ink-amber)]" />
              3D Stage
            </button>

            <button
              type="button"
              onClick={() => setShowNewFileModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)]"
            >
              <FilePlus className="h-3.5 w-3.5" />
              New File
            </button>
          </div>
        </div>

        {/* Backup / Restore feedback */}
        {backupNotice && (
          <div
            role="status"
            data-testid="backup-notice"
            className="mb-4 flex items-center justify-between rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs text-[var(--text-primary)]"
          >
            <span>{backupNotice}</span>
            <button
              type="button"
              onClick={() => setBackupNotice(null)}
              aria-label="Dismiss notice"
              className="rounded p-0.5 hover:bg-[var(--bg-surface-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* File Grid / List */}
        {loading ? (
          <div className="py-16 text-center text-sm text-[var(--text-secondary)]">
            Loading local workspace...
          </div>
        ) : visibleFiles.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] p-12 text-center">
            <BookOpen className="mb-3 h-8 w-8 text-[var(--text-muted)]" />
            <p className="text-sm font-medium text-[var(--text-primary)]">No files in this view</p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Create a new notebook, whiteboard, or import a PDF to start annotating locally.
            </p>
          </div>
        ) : (
          <div
            className={
              viewLayout === 'grid'
                ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3'
                : 'flex flex-col gap-2'
            }
          >
            {visibleFiles.map((file) => (
              <article
                key={file.id}
                data-testid={`file-card-${file.id}`}
                className={`group flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-colors hover:border-[var(--accent-primary)] ${
                  viewLayout === 'grid' ? 'flex-col justify-between p-4' : 'items-center justify-between px-4 py-3'
                }`}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => !file.deletedAt && navigate(`/editor/${file.id}`)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !file.deletedAt) navigate(`/editor/${file.id}`);
                  }}
                  className="min-w-0 flex-1 cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                      {file.mode === 'notebook' ? (
                        <BookOpen className="h-3.5 w-3.5" />
                      ) : file.mode === 'whiteboard' ? (
                        <Layers className="h-3.5 w-3.5" />
                      ) : (
                        <FileText className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {file.title}
                      </h2>
                      <p className="text-[11px] capitalize text-[var(--text-muted)]">
                        {file.mode} · Updated {new Date(file.updatedAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  {file.tags.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {file.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded-full bg-[var(--bg-surface-elevated)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Card Actions */}
                <div className="mt-3 flex items-center justify-end gap-1 border-t border-[var(--border-subtle)] pt-2 text-[var(--text-secondary)]">
                  {file.deletedAt ? (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          await updateFileMetadata(file.id, { deletedAt: null });
                          await refreshData(activeWorkspaceId);
                        }}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-emerald-400 hover:bg-emerald-500/15"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFile({ file, permanent: true })}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-red-400 hover:bg-red-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete Forever
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        aria-label={`Pin ${file.title}`}
                        title={file.pinned ? 'Unpin' : 'Pin'}
                        onClick={async () => {
                          await updateFileMetadata(file.id, { pinned: !file.pinned });
                          await refreshData(activeWorkspaceId);
                        }}
                        className={`rounded p-1 hover:bg-[var(--bg-surface-hover)] ${file.pinned ? 'text-amber-400' : ''}`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit tags for ${file.title}`}
                        title="Edit tags"
                        onClick={() => void handleEditTags(file)}
                        className="rounded p-1 hover:bg-[var(--bg-surface-hover)]"
                      >
                        <Tag className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Rename ${file.title}`}
                        title="Rename"
                        onClick={() => void handleRenameFile(file)}
                        className="rounded px-1.5 py-0.5 text-[11px] hover:bg-[var(--bg-surface-hover)]"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicate ${file.title}`}
                        title="Duplicate"
                        onClick={async () => {
                          await duplicateFile(file.id);
                          await refreshData(activeWorkspaceId);
                        }}
                        className="rounded p-1 hover:bg-[var(--bg-surface-hover)]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={file.archived ? `Unarchive ${file.title}` : `Archive ${file.title}`}
                        title={file.archived ? 'Restore from archive' : 'Archive'}
                        onClick={async () => {
                          await updateFileMetadata(file.id, { archived: !file.archived });
                          await refreshData(activeWorkspaceId);
                        }}
                        className="rounded p-1 hover:bg-[var(--bg-surface-hover)]"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${file.title} to trash`}
                        title="Move to trash"
                        onClick={() => setConfirmDeleteFile({ file, permanent: false })}
                        className="rounded p-1 text-red-400 hover:bg-red-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      {/* New File Template Modal */}
      {showNewFileModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create new file"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <form
            onSubmit={handleCreateFile}
            className="w-full max-w-md space-y-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Create New File</h2>
              <button
                type="button"
                onClick={() => setShowNewFileModal(false)}
                aria-label="Close modal"
                className="rounded p-1 hover:bg-[var(--bg-surface-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-[var(--text-secondary)]">Title</span>
              <input
                autoFocus
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Lecture 04 — Concurrency"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Document Mode</span>
                <select
                  value={newMode}
                  onChange={(e) => setNewMode(e.target.value as DocumentMode)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-2 text-[var(--text-primary)]"
                >
                  <option value="notebook">Notebook (Fixed Pages)</option>
                  <option value="whiteboard">Whiteboard (Infinite)</option>
                  <option value="hybrid">Hybrid (Doc + Canvas)</option>
                  <option value="document">Technical Document</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Paper Template</span>
                <select
                  value={newTemplate}
                  onChange={(e) => setNewTemplate(e.target.value as PaperTemplate)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-2 text-[var(--text-primary)]"
                >
                  <option value="dark">Dark Charcoal</option>
                  <option value="dark-dotted">Dark Dotted</option>
                  <option value="dark-ruled">Dark Lined</option>
                  <option value="dark-grid">Dark Grid</option>
                  <option value="blank">Blank White</option>
                  <option value="dotted">White Dotted</option>
                  <option value="ruled">White Lined</option>
                  <option value="grid">White Grid</option>
                  <option value="cornell">Cornell Notes</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Page Size</span>
                <select
                  value={newSizePreset}
                  onChange={(e) => setNewSizePreset(e.target.value as PageSizePreset)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-2 text-[var(--text-primary)]"
                >
                  <option value="A4">A4</option>
                  <option value="Letter">US Letter</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Orientation</span>
                <select
                  value={newOrientation}
                  onChange={(e) => setNewOrientation(e.target.value as PageOrientation)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-2 text-[var(--text-primary)]"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewFileModal(false)}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs hover:bg-[var(--bg-surface-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)]"
              >
                Create &amp; Open
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Destructive Operation Confirmation Dialog */}
      {confirmDeleteFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-sm space-y-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {confirmDeleteFile.permanent ? 'Permanently delete file?' : 'Move file to Trash?'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {confirmDeleteFile.permanent
                ? `"${confirmDeleteFile.file.title}" and all its pages and ink strokes will be permanently removed.`
                : `"${confirmDeleteFile.file.title}" will be moved to Trash. You can restore it anytime.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteFile(null)}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs hover:bg-[var(--bg-surface-hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
              >
                {confirmDeleteFile.permanent ? 'Delete Permanently' : 'Move to Trash'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
