import { useMemo, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowUpToLine,
  BookmarkPlus,
  Boxes,
  GitFork,
  Group,
  Layers,
  Magnet,
  Map as MapIcon,
  Plus,
  Search,
  Ungroup,
  X,
} from 'lucide-react';
import type { ConnectorRouting, FrameElement } from '@/core/model';
import { DEFAULT_STYLE_PRESETS } from './engineeringIcons';
import {
  createCustomStylePreset,
  createSavedComponent,
  loadCustomStylePresets,
  loadSavedComponents,
  persistCustomStylePresets,
  persistSavedComponents,
  type CustomStylePreset,
  type SavedComponent,
} from './customLibrary';
import { useCanvasStore } from './canvasStore';

export function RightInspector() {
  const [tab, setTab] = useState<'properties' | 'layers'>('properties');
  const [searchQuery, setSearchQuery] = useState('');
  const [customPresets, setCustomPresets] = useState<CustomStylePreset[]>(() =>
    loadCustomStylePresets(),
  );
  const [savedComponents, setSavedComponents] = useState<SavedComponent[]>(() =>
    loadSavedComponents(),
  );
  const [savingStyleName, setSavingStyleName] = useState<string | null>(null);
  const [savingCompName, setSavingCompName] = useState<string | null>(null);

  const elements = useCanvasStore((s) => s.elements);
  const activePageId = useCanvasStore((s) => s.activePageId);
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const snapToGrid = useCanvasStore((s) => s.snapToGrid);
  const showMinimap = useCanvasStore((s) => s.showMinimap);
  const elkPreview = useCanvasStore((s) => s.elkPreview);

  const setSnapToGrid = useCanvasStore((s) => s.setSnapToGrid);
  const setShowMinimap = useCanvasStore((s) => s.setShowMinimap);
  const updateSelectedProperties = useCanvasStore((s) => s.updateSelectedProperties);
  const insertReusableComponent = useCanvasStore((s) => s.insertReusableComponent);
  const groupSelected = useCanvasStore((s) => s.groupSelected);
  const ungroupSelected = useCanvasStore((s) => s.ungroupSelected);
  const reorderSelectedZ = useCanvasStore((s) => s.reorderSelectedZ);
  const alignSelected = useCanvasStore((s) => s.alignSelected);
  const distributeSelected = useCanvasStore((s) => s.distributeSelected);
  const previewElkLayout = useCanvasStore((s) => s.previewElkLayout);
  const applyElkLayoutPreview = useCanvasStore((s) => s.applyElkLayoutPreview);
  const cancelElkLayoutPreview = useCanvasStore((s) => s.cancelElkLayoutPreview);
  const jumpToElement = useCanvasStore((s) => s.jumpToElement);

  const pageElements = useMemo(
    () =>
      elements
        .filter((e) => e.pageId === activePageId)
        .sort((a, b) => b.zIndex - a.zIndex),
    [elements, activePageId],
  );

  const selected = useMemo(() => {
    const set = new Set(selectedIds);
    return pageElements.filter((e) => set.has(e.id));
  }, [pageElements, selectedIds]);

  const primary = selected[0] ?? null;

  const frames = useMemo(
    () =>
      pageElements
        .filter((e): e is FrameElement => e.type === 'frame')
        .sort((a, b) => (a.presentationOrder ?? 0) - (b.presentationOrder ?? 0)),
    [pageElements],
  );

  const outlineItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pageElements.filter((el) => {
      if (!q) return true;
      const text =
        el.type === 'shape'
          ? el.label
          : el.type === 'frame'
            ? el.title
            : el.type === 'text'
              ? el.content
              : el.type === 'connector'
                ? el.label ?? 'connector'
                : el.type;
      return text.toLowerCase().includes(q) || el.type.toLowerCase().includes(q);
    });
  }, [pageElements, searchQuery]);

  return (
    <aside
      aria-label="Properties and layers inspector"
      data-testid="right-inspector"
      className="flex w-68 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
      style={{ width: 272 }}
    >
      {/* Tabs */}
      <div className="flex border-b border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => setTab('properties')}
          className={`flex-1 py-2.5 text-center font-semibold ${
            tab === 'properties'
              ? 'border-b-2 border-[var(--accent-primary)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          Properties
        </button>
        <button
          type="button"
          onClick={() => setTab('layers')}
          className={`flex-1 py-2.5 text-center font-semibold ${
            tab === 'layers'
              ? 'border-b-2 border-[var(--accent-primary)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <Layers className="h-3.5 w-3.5" />
            Outline ({pageElements.length})
          </span>
        </button>
      </div>

      {tab === 'properties' ? (
        <div className="flex-1 space-y-4 overflow-y-auto p-3">
          {/* Canvas Aids & Deterministic ELK Auto-Layout */}
          <section className="space-y-2 border-b border-[var(--border-subtle)] pb-3">
            <div className="font-semibold text-[var(--text-primary)]">Canvas &amp; Auto-Layout</div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setSnapToGrid(!snapToGrid)}
                aria-pressed={snapToGrid}
                className={`flex flex-1 items-center justify-center gap-1 rounded-md border px-2 py-1.5 ${
                  snapToGrid
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                <Magnet className="h-3.5 w-3.5" />
                Snap Grid
              </button>
              <button
                type="button"
                onClick={() => setShowMinimap(!showMinimap)}
                aria-pressed={showMinimap}
                className={`flex flex-1 items-center justify-center gap-1 rounded-md border px-2 py-1.5 ${
                  showMinimap
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                Minimap
              </button>
            </div>

            <div className="space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-2">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[var(--text-primary)]">
                <GitFork className="h-3.5 w-3.5 text-[var(--ink-amber)]" />
                ELK Deterministic Auto-Layout
              </div>
              {!elkPreview ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="elk-preview-right"
                    onClick={() => void previewElkLayout('RIGHT')}
                    className="rounded bg-[var(--bg-surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-primary)] hover:text-white"
                  >
                    Preview L → R
                  </button>
                  <button
                    type="button"
                    data-testid="elk-preview-down"
                    onClick={() => void previewElkLayout('DOWN')}
                    className="rounded bg-[var(--bg-surface-hover)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-primary)] hover:text-white"
                  >
                    Preview T → B
                  </button>
                </div>
              ) : (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    data-testid="elk-apply-btn"
                    onClick={applyElkLayoutPreview}
                    className="flex-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    Apply Layout
                  </button>
                  <button
                    type="button"
                    onClick={cancelElkLayoutPreview}
                    className="rounded border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Selected Element Properties */}
          {primary ? (
            <section className="space-y-3">
              <div className="font-semibold text-[var(--text-primary)]">
                Selection ({selected.length} {primary.type})
              </div>

              {(primary.type === 'shape' || primary.type === 'connector') && (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)]">Label</span>
                  <textarea
                    rows={2}
                    aria-label="Element label"
                    value={primary.label ?? ''}
                    onChange={(e) => updateSelectedProperties({ label: e.target.value })}
                    className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] p-1.5 text-xs text-[var(--text-primary)]"
                  />
                </label>
              )}

              {primary.type === 'frame' && (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)]">Frame Title</span>
                  <input
                    aria-label="Frame title"
                    value={primary.title}
                    onChange={(e) => updateSelectedProperties({ title: e.target.value })}
                    className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs text-[var(--text-primary)]"
                  />
                </label>
              )}

              {primary.type === 'connector' && (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)]">Connector Routing</span>
                  <select
                    aria-label="Connector routing"
                    value={primary.routing}
                    onChange={(e) =>
                      updateSelectedProperties({ routing: e.target.value as ConnectorRouting })
                    }
                    className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs text-[var(--text-primary)]"
                  >
                    <option value="straight">Straight</option>
                    <option value="elbow">Elbow (Orthogonal)</option>
                    <option value="curved">Curved</option>
                  </select>
                </label>
              )}

              {/* Saved Style Presets (Built-in + User Custom) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[var(--text-muted)]">Style Presets</span>
                  <button
                    type="button"
                    data-testid="save-style-preset-btn"
                    onClick={() => setSavingStyleName('My Style')}
                    title="Save current element style as a reusable preset"
                    className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
                  >
                    <BookmarkPlus className="h-3 w-3" />
                    Save Style
                  </button>
                </div>
                {savingStyleName !== null && (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      autoFocus
                      aria-label="Custom style preset name"
                      value={savingStyleName}
                      onChange={(e) => setSavingStyleName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && primary) {
                          const created = createCustomStylePreset(savingStyleName, {
                            strokeColor: primary.style.strokeColor,
                            fillColor: primary.style.fillColor,
                            strokeWidth: primary.style.strokeWidth,
                            dash: primary.style.dash,
                            cornerRadius: primary.style.cornerRadius,
                            shadowBlur: primary.style.shadowBlur,
                          });
                          const next = [created, ...customPresets];
                          setCustomPresets(next);
                          persistCustomStylePresets(next);
                          setSavingStyleName(null);
                        } else if (e.key === 'Escape') {
                          setSavingStyleName(null);
                        }
                      }}
                      className="min-w-0 flex-1 rounded border border-[var(--border-strong)] bg-[var(--bg-app)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!primary) return;
                        const created = createCustomStylePreset(savingStyleName, {
                          strokeColor: primary.style.strokeColor,
                          fillColor: primary.style.fillColor,
                          strokeWidth: primary.style.strokeWidth,
                          dash: primary.style.dash,
                          cornerRadius: primary.style.cornerRadius,
                          shadowBlur: primary.style.shadowBlur,
                        });
                        const next = [created, ...customPresets];
                        setCustomPresets(next);
                        persistCustomStylePresets(next);
                        setSavingStyleName(null);
                      }}
                      className="rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[10px] font-medium text-white"
                    >
                      Save
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-1">
                  {customPresets.map((preset) => (
                    <div
                      key={preset.id}
                      className="group flex items-center gap-1 rounded border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)]/30 pr-1"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedProperties({
                            style: {
                              strokeColor: preset.strokeColor,
                              fillColor: preset.fillColor,
                              strokeWidth: preset.strokeWidth,
                              dash: preset.dash,
                              cornerRadius: preset.cornerRadius,
                              shadowBlur: preset.shadowBlur,
                            },
                          })
                        }
                        className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1 text-[11px] text-[var(--text-primary)]"
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-sm border"
                          style={{
                            borderColor: preset.strokeColor,
                            backgroundColor: preset.fillColor,
                          }}
                        />
                        <span className="truncate">{preset.name}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete preset ${preset.name}`}
                        onClick={() => {
                          const next = customPresets.filter((p) => p.id !== preset.id);
                          setCustomPresets(next);
                          persistCustomStylePresets(next);
                        }}
                        className="rounded p-0.5 text-[var(--text-muted)] opacity-0 hover:text-red-400 group-hover:opacity-100"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  ))}
                  {DEFAULT_STYLE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateSelectedProperties({
                          style: {
                            strokeColor: preset.strokeColor,
                            fillColor: preset.fillColor,
                            strokeWidth: preset.strokeWidth,
                            dash: preset.dash,
                            cornerRadius: preset.cornerRadius,
                          },
                        })
                      }
                      className="flex items-center gap-1.5 rounded border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                    >
                      <span
                        className="h-3 w-3 rounded-sm border"
                        style={{
                          borderColor: preset.strokeColor,
                          backgroundColor: preset.fillColor,
                        }}
                      />
                      <span className="truncate">{preset.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Border / Fill / Dashed / Opacity */}
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)]">Border</span>
                  <input
                    type="color"
                    aria-label="Border color"
                    value={primary.style.strokeColor.startsWith('#') ? primary.style.strokeColor : '#3b82f6'}
                    onChange={(e) =>
                      updateSelectedProperties({ style: { strokeColor: e.target.value } })
                    }
                    className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)]">Fill</span>
                  <input
                    type="color"
                    aria-label="Fill color"
                    value={primary.style.fillColor.startsWith('#') ? primary.style.fillColor : '#1e3a8a'}
                    onChange={(e) =>
                      updateSelectedProperties({ style: { fillColor: e.target.value } })
                    }
                    className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
                  />
                </label>
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedProperties({
                      style: { dash: primary.style.dash?.length ? [] : [6, 4] },
                    })
                  }
                  className="flex-1 rounded border border-[var(--border-subtle)] py-1 text-[11px] hover:bg-[var(--bg-surface-hover)]"
                >
                  {primary.style.dash?.length ? 'Solid Line' : 'Dashed Line'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedProperties({
                      style: { shadowBlur: primary.style.shadowBlur ? 0 : 12 },
                    })
                  }
                  className="flex-1 rounded border border-[var(--border-subtle)] py-1 text-[11px] hover:bg-[var(--bg-surface-hover)]"
                >
                  {primary.style.shadowBlur ? 'No Shadow' : 'Shadow'}
                </button>
              </div>

              {/* Group, Z-Order, Align */}
              <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                <span className="text-[11px] text-[var(--text-muted)]">Order &amp; Group</span>
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => reorderSelectedZ('front')}
                    title="Bring to front"
                    className="flex items-center justify-center rounded border border-[var(--border-subtle)] py-1.5 hover:bg-[var(--bg-surface-hover)]"
                  >
                    <ArrowUpToLine className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => reorderSelectedZ('back')}
                    title="Send to back"
                    className="flex items-center justify-center rounded border border-[var(--border-subtle)] py-1.5 hover:bg-[var(--bg-surface-hover)]"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={groupSelected}
                    disabled={selected.length < 2}
                    title="Group selection"
                    className="flex items-center justify-center rounded border border-[var(--border-subtle)] py-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
                  >
                    <Group className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={ungroupSelected}
                    disabled={!selected.some((s) => s.type === 'group')}
                    title="Ungroup selection"
                    className="flex items-center justify-center rounded border border-[var(--border-subtle)] py-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
                  >
                    <Ungroup className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {selected.length >= 2 && (
                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                  <span className="text-[11px] text-[var(--text-muted)]">Align &amp; Distribute</span>
                  <div className="grid grid-cols-6 gap-1">
                    <button type="button" onClick={() => alignSelected('left')} title="Align Left" className="flex justify-center rounded border border-[var(--border-subtle)] py-1 hover:bg-[var(--bg-surface-hover)]"><AlignStartVertical className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => alignSelected('centerX')} title="Align Center X" className="flex justify-center rounded border border-[var(--border-subtle)] py-1 hover:bg-[var(--bg-surface-hover)]"><AlignCenterVertical className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => alignSelected('right')} title="Align Right" className="flex justify-center rounded border border-[var(--border-subtle)] py-1 hover:bg-[var(--bg-surface-hover)]"><AlignEndVertical className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => alignSelected('top')} title="Align Top" className="flex justify-center rounded border border-[var(--border-subtle)] py-1 hover:bg-[var(--bg-surface-hover)]"><AlignStartHorizontal className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => alignSelected('centerY')} title="Align Middle Y" className="flex justify-center rounded border border-[var(--border-subtle)] py-1 hover:bg-[var(--bg-surface-hover)]"><AlignCenterHorizontal className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => alignSelected('bottom')} title="Align Bottom" className="flex justify-center rounded border border-[var(--border-subtle)] py-1 hover:bg-[var(--bg-surface-hover)]"><AlignEndHorizontal className="h-3.5 w-3.5" /></button>
                  </div>
                  {selected.length >= 3 && (
                    <div className="grid grid-cols-2 gap-1">
                      <button type="button" onClick={() => distributeSelected('horizontal')} className="rounded border border-[var(--border-subtle)] py-1 text-[11px] hover:bg-[var(--bg-surface-hover)]">Distribute H</button>
                      <button type="button" onClick={() => distributeSelected('vertical')} className="rounded border border-[var(--border-subtle)] py-1 text-[11px] hover:bg-[var(--bg-surface-hover)]">Distribute V</button>
                    </div>
                  )}
                </div>
              )}
            </section>
          ) : (
            <p className="text-[11px] text-[var(--text-muted)]">
              Select a shape, connector, frame, or stroke to edit properties, alignment, and grouping.
            </p>
          )}

          {/* User-Saved Reusable Components */}
          <section className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <Boxes className="h-3.5 w-3.5 text-[var(--ink-amber)]" />
                My Components ({savedComponents.length})
              </div>
              {selected.length > 0 && (
                <button
                  type="button"
                  data-testid="save-component-btn"
                  onClick={() =>
                    setSavingCompName(
                      primary && primary.type === 'shape' && primary.label
                        ? primary.label
                        : `Component ${savedComponents.length + 1}`,
                    )
                  }
                  className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
                >
                  <Plus className="h-3 w-3" />
                  Save Selection
                </button>
              )}
            </div>

            {savingCompName !== null && selected.length > 0 && (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  autoFocus
                  aria-label="Reusable component name"
                  value={savingCompName}
                  onChange={(e) => setSavingCompName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const created = createSavedComponent(savingCompName, selected);
                      const next = [created, ...savedComponents];
                      setSavedComponents(next);
                      persistSavedComponents(next);
                      setSavingCompName(null);
                    } else if (e.key === 'Escape') {
                      setSavingCompName(null);
                    }
                  }}
                  className="min-w-0 flex-1 rounded border border-[var(--border-strong)] bg-[var(--bg-app)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const created = createSavedComponent(savingCompName, selected);
                    const next = [created, ...savedComponents];
                    setSavedComponents(next);
                    persistSavedComponents(next);
                    setSavingCompName(null);
                  }}
                  className="rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[10px] font-medium text-white"
                >
                  Save
                </button>
              </div>
            )}

            {savedComponents.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)]">
                Select any shape or group and click <strong>+ Save Selection</strong> to reuse it on
                any page in one click.
              </p>
            ) : (
              <div className="space-y-1">
                {savedComponents.map((comp) => (
                  <div
                    key={comp.id}
                    className="group flex items-center justify-between gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 pr-1 hover:border-[var(--accent-primary)]"
                  >
                    <button
                      type="button"
                      onClick={() => insertReusableComponent(comp.elements, comp.name)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1.5 text-left text-[11px] text-[var(--text-primary)]"
                    >
                      <span className="truncate font-medium">{comp.name}</span>
                      <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
                        {comp.elementCount} {comp.elementCount === 1 ? 'obj' : 'objs'}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete component ${comp.name}`}
                      onClick={() => {
                        const next = savedComponents.filter((c) => c.id !== comp.id);
                        setSavedComponents(next);
                        persistSavedComponents(next);
                      }}
                      className="rounded p-1 text-[var(--text-muted)] opacity-0 hover:text-red-400 group-hover:opacity-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Accessible Textual Outline, Frame Navigator & Object Search */
        <div className="flex flex-1 flex-col overflow-hidden p-3">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="search"
              aria-label="Search canvas objects by label"
              placeholder="Search objects by label..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] py-1.5 pl-7 pr-2 text-xs text-[var(--text-primary)]"
            />
          </div>

          {frames.length > 0 && (
            <div className="mb-3 space-y-1 border-b border-[var(--border-subtle)] pb-2">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Frames ({frames.length})
              </div>
              {frames.map((frame, i) => (
                <button
                  key={frame.id}
                  type="button"
                  onClick={() => jumpToElement(frame.id)}
                  className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                >
                  <span className="truncate">
                    {i + 1}. {frame.title}
                  </span>
                  <span className="text-[10px] text-[var(--accent-primary)]">Focus</span>
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 space-y-1 overflow-y-auto" role="listbox" aria-label="Canvas objects outline">
            {outlineItems.map((el) => {
              const isSelected = selectedIds.includes(el.id);
              const label =
                el.type === 'shape'
                  ? el.label || el.shapeKind
                  : el.type === 'frame'
                    ? el.title
                    : el.type === 'text'
                      ? el.content.slice(0, 32)
                      : el.type === 'connector'
                        ? el.label || `Connector (${el.routing})`
                        : el.type === 'group'
                          ? `Group (${el.childIds.length})`
                          : el.type === 'stroke'
                            ? `Stroke (${el.tool})`
                            : el.type;
              return (
                <button
                  key={el.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => jumpToElement(el.id)}
                  className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="truncate">{label}</span>
                  <span className="ml-2 shrink-0 text-[10px] uppercase opacity-70">{el.type}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
