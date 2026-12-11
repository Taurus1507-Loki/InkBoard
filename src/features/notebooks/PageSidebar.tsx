import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Copy,
  FileUp,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import type { PageOrientation, PageSizePreset, PaperTemplate } from '@/core/model';
import { useCanvasStore } from '@/features/canvas/canvasStore';
import { PageThumbnailPreview } from './PageThumbnailPreview';

export function PageSidebar() {
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);

  const pages = useCanvasStore((s) => s.pages);
  const activePageId = useCanvasStore((s) => s.activePageId);
  const elements = useCanvasStore((s) => s.elements);
  const pageLayoutMode = useCanvasStore((s) => s.pageLayoutMode);

  const setActivePage = useCanvasStore((s) => s.setActivePage);
  const setPageLayoutMode = useCanvasStore((s) => s.setPageLayoutMode);
  const addPage = useCanvasStore((s) => s.addPage);
  const duplicatePage = useCanvasStore((s) => s.duplicatePage);
  const deletePage = useCanvasStore((s) => s.deletePage);
  const reorderPages = useCanvasStore((s) => s.reorderPages);
  const updatePageProps = useCanvasStore((s) => s.updatePageProps);
  const importPdfFile = useCanvasStore((s) => s.importPdfFile);

  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0] ?? null;

  const [customWidth, setCustomWidth] = useState(String(activePage?.width ?? 794));
  const [customHeight, setCustomHeight] = useState(String(activePage?.height ?? 1123));

  useEffect(() => {
    if (!activePage) return;
    setCustomWidth(String(activePage.width));
    setCustomHeight(String(activePage.height));
  }, [activePage?.id, activePage?.width, activePage?.height, activePage]);

  const applyCustomDimensions = () => {
    if (!activePage) return;
    const w = Math.max(200, Math.min(6000, Number(customWidth) || activePage.width));
    const h = Math.max(200, Math.min(6000, Number(customHeight) || activePage.height));
    setCustomWidth(String(Math.round(w)));
    setCustomHeight(String(Math.round(h)));
    void updatePageProps(activePage.id, {
      kind: 'fixed',
      sizePreset: 'custom',
      width: Math.round(w),
      height: Math.round(h),
    });
  };

  const displayedPages = onlyBookmarked ? pages.filter((p) => p.bookmarked) : pages;

  return (
    <aside
      aria-label="Pages and paper settings"
      className="flex w-60 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2.5">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          Pages ({pages.length})
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setOnlyBookmarked((v) => !v)}
            aria-pressed={onlyBookmarked}
            title="Filter bookmarked pages"
            className={`rounded p-1 ${onlyBookmarked ? 'bg-[var(--accent-soft)] text-amber-400' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'}`}
          >
            <Bookmark className="h-3.5 w-3.5" />
          </button>
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf"
            data-testid="pdf-upload-input"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) await importPdfFile(f);
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => pdfInputRef.current?.click()}
            aria-label="Import PDF pages"
            title="Import PDF into notebook"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <FileUp className="h-3.5 w-3.5 text-[var(--ink-amber)]" />
          </button>
          <button
            type="button"
            onClick={() => void addPage()}
            aria-label="Add page"
            title="Add new page"
            className="rounded bg-[var(--accent-primary)] p-1 text-white hover:bg-[var(--accent-primary-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Page Thumbnail List (Drag to reorder) */}
      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {displayedPages.map((page) => {
          const index = pages.findIndex((p) => p.id === page.id);
          const pageEls = elements.filter((e) => e.pageId === page.id);
          const count = pageEls.length;
          const isActive = page.id === activePageId;
          return (
            <div
              key={page.id}
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null && dragIndex !== index) {
                  void reorderPages(dragIndex, index);
                }
                setDragIndex(null);
              }}
              data-testid={`page-thumb-${index + 1}`}
              onClick={() => setActivePage(page.id)}
              className={`group cursor-pointer rounded-lg border p-2 transition-colors ${
                isActive
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-1">
                <div className="flex min-w-0 items-center gap-1">
                  <GripVertical className="h-3 w-3 shrink-0 cursor-grab text-[var(--text-muted)]" />
                  <span className="truncate text-[11px] font-medium text-[var(--text-primary)]">
                    {index + 1}. {page.title || `Page ${index + 1}`}
                  </span>
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={`Bookmark page ${index + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void updatePageProps(page.id, { bookmarked: !page.bookmarked });
                    }}
                    className={`rounded p-0.5 ${page.bookmarked ? 'text-amber-400' : 'text-[var(--text-muted)] opacity-0 group-hover:opacity-100'}`}
                  >
                    <Bookmark className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Duplicate page ${index + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void duplicatePage(page.id);
                    }}
                    className="rounded p-0.5 text-[var(--text-muted)] opacity-0 hover:text-[var(--text-primary)] group-hover:opacity-100"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  {pages.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Delete page ${index + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void deletePage(page.id);
                      }}
                      className="rounded p-0.5 text-red-400 opacity-0 hover:bg-red-500/15 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              <PageThumbnailPreview
                page={page}
                pageElements={pageEls}
                itemCount={count}
              />
            </div>
          );
        })}
      </div>

      {/* Active Page Template & Size Inspector */}
      {activePage && (
        <div className="space-y-2 border-t border-[var(--border-subtle)] p-3 text-xs">
          <div className="font-semibold text-[var(--text-primary)]">Page Settings</div>
          <label className="block space-y-1">
            <span className="text-[11px] text-[var(--text-muted)]">Paper Template</span>
            <select
              aria-label="Paper template"
              value={activePage.template}
              onChange={(e) =>
                void updatePageProps(activePage.id, {
                  template: e.target.value as PaperTemplate,
                })
              }
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs text-[var(--text-primary)]"
            >
              <option value="dark">Dark Charcoal</option>
              <option value="dark-dotted">Dark Dotted</option>
              <option value="dark-ruled">Dark Lined</option>
              <option value="dark-grid">Dark Grid</option>
              <option value="blank">Blank White</option>
              <option value="dotted">White Dotted</option>
              <option value="ruled">White Lined</option>
              <option value="grid">White Grid</option>
              <option value="cornell">Cornell</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label="Page size"
              value={activePage.sizePreset}
              onChange={(e) =>
                void updatePageProps(activePage.id, {
                  sizePreset: e.target.value as PageSizePreset,
                  kind: 'fixed',
                })
              }
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-1.5 py-1 text-[11px] text-[var(--text-primary)]"
            >
              <option value="A4">A4</option>
              <option value="Letter">Letter</option>
              <option value="custom">Custom</option>
            </select>
            <select
              aria-label="Page orientation"
              disabled={activePage.kind === 'infinite'}
              value={activePage.orientation}
              onChange={(e) =>
                void updatePageProps(activePage.id, {
                  orientation: e.target.value as PageOrientation,
                })
              }
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-1.5 py-1 text-[11px] text-[var(--text-primary)] disabled:opacity-40"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </div>
          {activePage.kind === 'fixed' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                <span>Canvas View</span>
                <span className="font-medium text-[var(--text-secondary)]">
                  {pageLayoutMode === 'single'
                    ? 'Single Page'
                    : activePage.orientation === 'landscape'
                      ? 'Horizontal (left → right)'
                      : 'Vertical (top → bottom)'}
                </span>
              </div>
              <div
                role="group"
                aria-label="Page display mode"
                className="grid grid-cols-2 gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-0.5"
              >
                <button
                  type="button"
                  data-testid="page-mode-continuous"
                  aria-pressed={pageLayoutMode === 'continuous'}
                  onClick={() => setPageLayoutMode('continuous')}
                  className={`rounded px-2 py-1 text-[10px] font-medium transition-colors ${
                    pageLayoutMode === 'continuous'
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  Continuous
                </button>
                <button
                  type="button"
                  data-testid="page-mode-single"
                  aria-pressed={pageLayoutMode === 'single'}
                  onClick={() => setPageLayoutMode('single')}
                  className={`rounded px-2 py-1 text-[10px] font-medium transition-colors ${
                    pageLayoutMode === 'single'
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  Single Page
                </button>
              </div>
            </div>
          )}

          {(activePage.sizePreset === 'custom' || activePage.kind === 'infinite') && (
            <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-2">
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[var(--text-muted)]">Width (px)</span>
                  <input
                    type="number"
                    min={200}
                    max={6000}
                    step={10}
                    aria-label="Custom page width"
                    value={customWidth}
                    onChange={(e) => setCustomWidth(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') applyCustomDimensions();
                    }}
                    className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1 font-mono text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[var(--text-muted)]">Height (px)</span>
                  <input
                    type="number"
                    min={200}
                    max={6000}
                    step={10}
                    aria-label="Custom page height"
                    value={customHeight}
                    onChange={(e) => setCustomHeight(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') applyCustomDimensions();
                    }}
                    className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1 font-mono text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={applyCustomDimensions}
                className="w-full rounded bg-[var(--accent-primary)] py-1 text-[11px] font-medium text-white hover:bg-[var(--accent-primary-hover)]"
              >
                Apply Size
              </button>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    void updatePageProps(activePage.id, {
                      kind: 'fixed',
                      sizePreset: 'custom',
                      width: 1280,
                      height: 720,
                    })
                  }
                  className="rounded border border-[var(--border-subtle)] px-1.5 py-1 text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  16:9 Slide
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void updatePageProps(activePage.id, {
                      kind: 'fixed',
                      sizePreset: 'custom',
                      width: 1400,
                      height: 900,
                    })
                  }
                  className="rounded border border-[var(--border-subtle)] px-1.5 py-1 text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  Wide Note
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void updatePageProps(activePage.id, {
                      kind: 'fixed',
                      sizePreset: 'custom',
                      width: 1000,
                      height: 1000,
                    })
                  }
                  className="rounded border border-[var(--border-subtle)] px-1.5 py-1 text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  Square
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void updatePageProps(activePage.id, {
                      kind: activePage.kind === 'infinite' ? 'fixed' : 'infinite',
                      sizePreset: 'custom',
                    })
                  }
                  className={`rounded border px-1.5 py-1 text-[10px] font-medium ${
                    activePage.kind === 'infinite'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {activePage.kind === 'infinite' ? 'Infinite ✓' : 'Infinite'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
