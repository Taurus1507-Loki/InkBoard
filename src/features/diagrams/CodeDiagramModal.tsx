import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Code2,
  Copy,
  Download,
  GitBranch,
  Play,
  Wand2,
  X,
} from 'lucide-react';
import type { EditorView } from '@codemirror/view';
import type { CodeDiagramElement } from '@/core/model';
import { triggerBrowserDownload } from '@/export/exportService';
import {
  MERMAID_SAMPLES,
  renderMermaidSafely,
  type MermaidTheme,
} from './mermaidService';

interface CodeDiagramModalProps {
  initialDiagram?: CodeDiagramElement | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    source: string;
    theme: MermaidTheme;
    rendererVersion: string;
    lastValidSvg?: string;
    lastError?: string | null;
  }) => void;
  onConvertToFreeform?: (source: string) => void;
}

export function CodeDiagramModal({
  initialDiagram,
  onClose,
  onSave,
  onConvertToFreeform,
}: CodeDiagramModalProps) {
  const editorHostRef = useRef<HTMLDivElement | null>(null);
  const cmViewRef = useRef<EditorView | null>(null);

  const [source, setSource] = useState(
    initialDiagram?.source ?? MERMAID_SAMPLES[0]!.source,
  );
  const [theme, setTheme] = useState<MermaidTheme>(initialDiagram?.theme ?? 'dark');
  const [lastValidSvg, setLastValidSvg] = useState<string>(initialDiagram?.lastValidSvg ?? '');
  const [rendererVersion, setRendererVersion] = useState<string>(
    initialDiagram?.rendererVersion ?? 'mermaid-11',
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(initialDiagram?.lastError ?? null);
  const [errorLine, setErrorLine] = useState<number | null>(null);
  const [rendering, setRendering] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const runRender = useCallback(
    async (code: string, selectedTheme: MermaidTheme) => {
      setRendering(true);
      const res = await renderMermaidSafely(code, selectedTheme);
      setRendering(false);
      setRendererVersion(res.rendererVersion);
      if (res.ok && res.svg) {
        setLastValidSvg(res.svg);
        setErrorMsg(null);
        setErrorLine(null);
      } else {
        // Strictly retain lastValidSvg when parsing fails!
        setErrorMsg(res.error ?? 'Syntax error in diagram code.');
        setErrorLine(res.errorLine ?? null);
      }
    },
    [],
  );

  // Lazy-load CodeMirror 6 editor
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const [{ EditorView, lineNumbers, keymap }, { EditorState }, { defaultKeymap }] =
        await Promise.all([
          import('@codemirror/view'),
          import('@codemirror/state'),
          import('@codemirror/commands'),
        ]);
      if (!mounted || !editorHostRef.current) return;

      const darkTheme = EditorView.theme(
        {
          '&': {
            height: '100%',
            fontSize: '12px',
            backgroundColor: '#121316',
            color: '#f3f4f6',
          },
          '.cm-content': {
            fontFamily: 'var(--font-mono)',
            padding: '8px 0',
          },
          '.cm-gutters': {
            backgroundColor: '#1a1c21',
            color: '#6b7280',
            borderRight: '1px solid rgba(255,255,255,0.08)',
          },
          '.cm-cursor': { borderLeftColor: '#f59e0b' },
        },
        { dark: true },
      );

      const state = EditorState.create({
        doc: source,
        extensions: [
          lineNumbers(),
          keymap.of(defaultKeymap),
          darkTheme,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              setSource(update.state.doc.toString());
            }
          }),
        ],
      });

      const view = new EditorView({ state, parent: editorHostRef.current });
      cmViewRef.current = view;
    })();

    return () => {
      mounted = false;
      cmViewRef.current?.destroy();
      cmViewRef.current = null;
    };
    // Mount CodeMirror once for modal lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced live preview on source/theme change
  useEffect(() => {
    const t = setTimeout(() => {
      void runRender(source, theme);
    }, 320);
    return () => clearTimeout(t);
  }, [runRender, source, theme]);

  const replaceSource = (nextCode: string) => {
    setSource(nextCode);
    const view = cmViewRef.current;
    if (view) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.toString().length, insert: nextCode },
      });
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg(`Copied ${label}`);
      setTimeout(() => setCopiedMsg(null), 1800);
    } catch {
      setCopiedMsg(`Copy failed`);
    }
  };

  const handleCommit = () => {
    onSave({
      id: initialDiagram?.id,
      source,
      theme,
      rendererVersion,
      lastValidSvg: lastValidSvg || undefined,
      lastError: errorMsg,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Diagram as Code Editor"
      data-testid="mermaid-editor-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div className="flex h-[82vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-[var(--ink-amber)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Diagram as Code (Mermaid · Deterministic)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Mermaid sample diagram"
              defaultValue=""
              onChange={(e) => {
                const sample = MERMAID_SAMPLES.find((s) => s.id === e.target.value);
                if (sample) replaceSource(sample.source);
              }}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-[var(--text-primary)]"
            >
              <option value="" disabled>
                Load Example...
              </option>
              {MERMAID_SAMPLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Mermaid theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value as MermaidTheme)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-[var(--text-primary)]"
            >
              <option value="dark">Dark Theme</option>
              <option value="default">Default Theme</option>
              <option value="neutral">Neutral Theme</option>
              <option value="forest">Forest Theme</option>
            </select>

            <button
              type="button"
              onClick={() => void runRender(source, theme)}
              className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-2.5 py-1 hover:bg-[var(--bg-surface-hover)]"
            >
              <Play className="h-3 w-3" />
              Render
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close diagram editor"
              className="rounded p-1 hover:bg-[var(--bg-surface-hover)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Split Code + Live Preview */}
        <div className="grid flex-1 grid-cols-1 overflow-hidden md:grid-cols-2">
          {/* CodeMirror Editor + Accessible fallback textarea synced for testing */}
          <div className="flex flex-col border-b border-[var(--border-subtle)] md:border-b-0 md:border-r">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[11px] text-[var(--text-secondary)]">
              <span>Mermaid Source ({rendererVersion})</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopy(source, 'source')}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-[var(--bg-surface-hover)]"
                >
                  <Copy className="h-3 w-3" />
                  Copy Source
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerBrowserDownload(
                      new Blob([source], { type: 'text/plain;charset=utf-8' }),
                      'diagram.mmd',
                    )
                  }
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-[var(--bg-surface-hover)]"
                >
                  <Download className="h-3 w-3" />
                  .mmd
                </button>
              </div>
            </div>

            <div ref={editorHostRef} className="min-h-0 flex-1 overflow-auto" />

            {/* Accessible direct-edit mirror input for screen readers & deterministic automation */}
            <textarea
              aria-label="Mermaid source input"
              data-testid="mermaid-source-textarea"
              value={source}
              onChange={(e) => replaceSource(e.target.value)}
              rows={3}
              className="border-t border-[var(--border-subtle)] bg-[var(--bg-app)] p-2 font-mono text-[11px] text-[var(--text-secondary)] focus:text-[var(--text-primary)]"
              placeholder="Quick edit or paste Mermaid syntax..."
            />

            {errorMsg && (
              <div
                role="alert"
                data-testid="mermaid-error-banner"
                className="flex items-start gap-2 border-t border-amber-500/40 bg-amber-950/60 px-3 py-2 text-[11px] text-amber-200"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <div>
                  <div className="font-semibold">
                    Syntax Error{errorLine ? ` (Line ${errorLine})` : ''} — retaining last valid
                    preview
                  </div>
                  <div className="mt-0.5 line-clamp-2 opacity-90">{errorMsg}</div>
                </div>
              </div>
            )}
          </div>

          {/* Live Sanitized SVG Preview */}
          <div className="flex flex-col overflow-hidden bg-[var(--bg-canvas)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[11px] text-[var(--text-secondary)]">
              <span>
                Sanitized SVG Preview {rendering ? '(rendering...)' : lastValidSvg ? '(valid)' : ''}
              </span>
              <div className="flex items-center gap-1.5">
                {copiedMsg && <span className="text-emerald-400">{copiedMsg}</span>}
                {lastValidSvg && (
                  <button
                    type="button"
                    onClick={() => void handleCopy(lastValidSvg, 'SVG')}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-[var(--bg-surface-hover)]"
                  >
                    <Copy className="h-3 w-3" />
                    Copy SVG
                  </button>
                )}
              </div>
            </div>

            <div
              data-testid="mermaid-svg-preview"
              className="flex flex-1 items-center justify-center overflow-auto bg-[#f8fafc] p-6"
            >
              {lastValidSvg ? (
                <div
                  className="max-w-full"
                  dangerouslySetInnerHTML={{ __html: lastValidSvg }}
                />
              ) : (
                <span className="text-xs text-[var(--text-muted)]">
                  Enter valid Mermaid syntax to render a deterministic diagram.
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
            <GitBranch className="h-3.5 w-3.5" />
            <span>
              Supports Flowchart, Sequence, ERD, Class, State. Safe strict mode (no raw HTML/scripts).
            </span>
          </div>

          <div className="flex items-center gap-2">
            {onConvertToFreeform && (
              <button
                type="button"
                onClick={() => {
                  onConvertToFreeform(source);
                  onClose();
                }}
                title="Convert supported flowchart edges to editable canvas shapes while preserving source"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs hover:bg-[var(--bg-surface-hover)]"
              >
                <Wand2 className="h-3.5 w-3.5 text-[var(--ink-lime)]" />
                Convert to Freeform
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs hover:bg-[var(--bg-surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="mermaid-save-btn"
              onClick={handleCommit}
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
            >
              {initialDiagram ? 'Update Diagram Block' : 'Insert Diagram Block'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
