import { useRef, useState } from 'react';
import {
  ArrowUpRight,
  Box,
  Circle,
  Cloud,
  Database,
  Diamond,
  Frame,
  LayoutTemplate,
  Minus,
  MousePointer2,
  PenTool,
  Plus,
  Search,
  Square,
  Star,
  StickyNote,
  Triangle,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { ENGINEERING_ICONS } from './engineeringIcons';
import { MANUAL_DIAGRAM_TEMPLATES } from './diagramTemplates';
import { useCanvasStore, type ActiveCanvasTool } from './canvasStore';

type DockPopover = 'insert' | 'shapes' | 'icons' | null;

/**
 * Eraser-inspired floating vertical left tool rail with crisp keyboard shortcut badges.
 * Strictly non-AI: omits any AI sparkle trigger, replacing quick-insert with deterministic
 * manual templates, vector shapes, and engineering icon libraries.
 */
export function DiagramToolbarRail() {
  const svgUploadRef = useRef<HTMLInputElement | null>(null);
  const [popover, setPopover] = useState<DockPopover>(null);
  const [iconQuery, setIconQuery] = useState('');
  const [templateCategory, setTemplateCategory] = useState<string>('All');

  const activeTool = useCanvasStore((s) => s.activeTool);
  const favoriteIconIds = useCanvasStore((s) => s.favoriteIconIds);

  const setActiveTool = useCanvasStore((s) => s.setActiveTool);
  const insertManualTemplate = useCanvasStore((s) => s.insertManualTemplate);
  const insertEngineeringIcon = useCanvasStore((s) => s.insertEngineeringIcon);
  const insertCustomSanitizedSvg = useCanvasStore((s) => s.insertCustomSanitizedSvg);
  const toggleFavoriteIcon = useCanvasStore((s) => s.toggleFavoriteIcon);

  const filteredIcons = ENGINEERING_ICONS.filter(
    (ic) =>
      ic.label.toLowerCase().includes(iconQuery.toLowerCase()) ||
      ic.category.toLowerCase().includes(iconQuery.toLowerCase()) ||
      ic.badge.toLowerCase().includes(iconQuery.toLowerCase()),
  ).sort((a, b) => {
    const af = favoriteIconIds.includes(a.id) ? 0 : 1;
    const bf = favoriteIconIds.includes(b.id) ? 0 : 1;
    return af - bf;
  });

  const filteredTemplates =
    templateCategory === 'All'
      ? MANUAL_DIAGRAM_TEMPLATES
      : MANUAL_DIAGRAM_TEMPLATES.filter((t) => t.category === templateCategory);

  const selectTool = (tool: ActiveCanvasTool) => {
    setActiveTool(tool);
    setPopover(null);
  };

  const RailButton = ({
    active,
    label,
    shortcut,
    onClick,
    children,
    testId,
  }: {
    active?: boolean;
    label: string;
    shortcut: string;
    onClick: () => void;
    children: React.ReactNode;
    testId?: string;
  }) => (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      aria-pressed={active}
      title={`${label} (${shortcut})`}
      onClick={onClick}
      className={`relative flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
        active
          ? 'bg-[#3a3d45] text-white shadow-inner'
          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
      }`}
    >
      {children}
      <span className="pointer-events-none absolute bottom-0.5 right-1 font-mono text-[9px] leading-none opacity-65">
        {shortcut}
      </span>
    </button>
  );

  return (
    <div
      role="toolbar"
      aria-label="Diagramming tool rail"
      className="pointer-events-auto absolute left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-2"
    >
      {/* Top Quick Insert (+) */}
      <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-float)]">
        <RailButton
          testId="rail-insert-templates"
          active={popover === 'insert'}
          label="Insert Manual Diagram Templates"
          shortcut="/"
          onClick={() => setPopover(popover === 'insert' ? null : 'insert')}
        >
          <Plus className="h-4 w-4" />
        </RailButton>
      </div>

      {/* Core Diagramming Tools (Matches reference-diagram-toolbar.png aesthetic) */}
      <div className="flex flex-col gap-0.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-float)]">
        <RailButton
          active={activeTool === 'select'}
          label="Select & Marquee"
          shortcut="V"
          onClick={() => selectTool('select')}
        >
          <MousePointer2 className="h-4 w-4" />
        </RailButton>

        <RailButton
          testId="rail-tool-rect"
          active={
            activeTool === 'rect' ||
            activeTool === 'diamond' ||
            activeTool === 'triangle' ||
            activeTool === 'cylinder' ||
            activeTool === 'cloud' ||
            activeTool === 'sticky' ||
            activeTool === 'swimlane'
          }
          label="Shapes (Rectangle, Diamond, Cylinder, Cloud, Sticky, Swimlane)"
          shortcut="R"
          onClick={() => setPopover(popover === 'shapes' ? null : 'shapes')}
        >
          <Square className="h-4 w-4" />
        </RailButton>

        <RailButton
          active={activeTool === 'ellipse'}
          label="Ellipse"
          shortcut="O"
          onClick={() => selectTool('ellipse')}
        >
          <Circle className="h-4 w-4" />
        </RailButton>

        <RailButton
          testId="rail-tool-connector"
          active={activeTool === 'connector' || activeTool === 'arrow'}
          label="Port Connector Arrow"
          shortcut="A"
          onClick={() => selectTool('connector')}
        >
          <ArrowUpRight className="h-4 w-4" />
        </RailButton>

        <RailButton
          active={activeTool === 'line'}
          label="Line"
          shortcut="L"
          onClick={() => selectTool('line')}
        >
          <Minus className="h-4 w-4 -rotate-45" />
        </RailButton>

        <RailButton
          active={activeTool === 'pen'}
          label="Freehand Draw"
          shortcut="D"
          onClick={() => selectTool('pen')}
        >
          <PenTool className="h-4 w-4" />
        </RailButton>

        <RailButton
          active={activeTool === 'text'}
          label="Text"
          shortcut="T"
          onClick={() => selectTool('text')}
        >
          <Type className="h-4 w-4" />
        </RailButton>

        <RailButton
          testId="rail-engineering-icons"
          active={popover === 'icons'}
          label="Engineering Icon Library"
          shortcut="I"
          onClick={() => setPopover(popover === 'icons' ? null : 'icons')}
        >
          <Box className="h-4 w-4" />
        </RailButton>
      </div>

      {/* Bottom Frame Tool */}
      <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-float)]">
        <RailButton
          testId="rail-tool-frame"
          active={activeTool === 'frame'}
          label="Frame Container"
          shortcut="F"
          onClick={() => selectTool('frame')}
        >
          <Frame className="h-4 w-4" />
        </RailButton>
      </div>

      {/* Popover: Shape Picker */}
      {popover === 'shapes' && (
        <div
          role="dialog"
          aria-label="Vector shapes"
          className="absolute left-14 top-12 z-30 w-56 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-float)]"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)]">Vector Shapes</span>
            <button
              type="button"
              onClick={() => setPopover(null)}
              aria-label="Close shapes"
              className="rounded p-0.5 hover:bg-[var(--bg-surface-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            {(
              [
                { id: 'rect', label: 'Rectangle', icon: Square },
                { id: 'ellipse', label: 'Ellipse', icon: Circle },
                { id: 'diamond', label: 'Diamond', icon: Diamond },
                { id: 'triangle', label: 'Triangle', icon: Triangle },
                { id: 'cylinder', label: 'Cylinder', icon: Database },
                { id: 'cloud', label: 'Cloud', icon: Cloud },
                { id: 'sticky', label: 'Sticky Note', icon: StickyNote },
                { id: 'swimlane', label: 'Swimlane', icon: LayoutTemplate },
              ] as const
            ).map((sh) => {
              const Icon = sh.icon;
              return (
                <button
                  key={sh.id}
                  type="button"
                  onClick={() => selectTool(sh.id)}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2 py-1.5 text-left text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:bg-[var(--bg-surface-hover)]"
                >
                  <Icon className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span>{sh.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Popover: 14 Manually Editable Diagram Templates */}
      {popover === 'insert' && (
        <div
          role="dialog"
          aria-label="Manual diagram templates"
          className="absolute left-14 top-0 z-30 flex max-h-[72vh] w-80 flex-col rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-float)]"
        >
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Manual Freeform Templates (14)
            </span>
            <button
              type="button"
              onClick={() => setPopover(null)}
              aria-label="Close templates"
              className="rounded p-0.5 hover:bg-[var(--bg-surface-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mb-2 text-[11px] text-[var(--text-muted)]">
            Directly editable vector shapes &amp; attached connectors (separate from Mermaid code blocks).
          </p>
          <div className="mb-2 flex flex-wrap gap-1">
            {['All', 'Architecture', 'Software', 'Process', 'Planning'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setTemplateCategory(cat)}
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  templateCategory === cat
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
            {filteredTemplates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                data-testid={`template-${tpl.id}`}
                onClick={() => {
                  insertManualTemplate(tpl.id);
                  setPopover(null);
                }}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-2 text-left hover:border-[var(--accent-primary)]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {tpl.name}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)]">{tpl.category}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{tpl.description}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Popover: Searchable Engineering Icons + Sanitized Custom SVG Import */}
      {popover === 'icons' && (
        <div
          role="dialog"
          aria-label="Engineering icon library"
          className="absolute left-14 top-0 z-30 flex max-h-[72vh] w-80 flex-col rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-float)]"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Engineering Shapes &amp; Icons
            </span>
            <button
              type="button"
              onClick={() => setPopover(null)}
              aria-label="Close icon library"
              className="rounded p-0.5 hover:bg-[var(--bg-surface-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="search"
              aria-label="Search engineering icons"
              placeholder="Search server, db, k8s, cache..."
              value={iconQuery}
              onChange={(e) => setIconQuery(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] py-1.5 pl-7 pr-2 text-xs text-[var(--text-primary)]"
            />
          </div>

          <div className="mb-2">
            <input
              ref={svgUploadRef}
              type="file"
              accept=".svg,image/svg+xml"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const text = await file.text();
                insertCustomSanitizedSvg(file.name, text);
                setPopover(null);
              }}
            />
            <button
              type="button"
              onClick={() => svgUploadRef.current?.click()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border-strong)] py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Sanitized Custom SVG
            </button>
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto pr-1">
            {filteredIcons.map((ic) => {
              const isFav = favoriteIconIds.includes(ic.id);
              return (
                <div
                  key={ic.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2 py-1.5 hover:border-[var(--accent-primary)]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      insertEngineeringIcon(ic);
                      setPopover(null);
                    }}
                    className="flex flex-1 items-center gap-2 text-left"
                  >
                    <span
                      className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-black"
                      style={{ backgroundColor: ic.accentColor }}
                    >
                      {ic.badge}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {ic.label}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">{ic.category}</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Favorite ${ic.label}`}
                    onClick={() => toggleFavoriteIcon(ic.id)}
                    className="rounded p-1 hover:bg-[var(--bg-surface-hover)]"
                  >
                    <Star
                      className={`h-3.5 w-3.5 ${isFav ? 'fill-amber-400 text-amber-400' : 'text-[var(--text-muted)]'}`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
          <p className="mt-2 border-t border-[var(--border-subtle)] pt-1.5 text-[10px] text-[var(--text-muted)]">
            Symbols: InkBoard Studio Original Generic Engineering Pack (MIT). Custom SVGs sanitized via DOMPurify.
          </p>
        </div>
      )}
    </div>
  );
}
