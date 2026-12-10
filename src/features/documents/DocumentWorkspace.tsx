import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import LinkExt from '@tiptap/extension-link';
import ImageExt from '@tiptap/extension-image';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import {
  AlertTriangle,
  Bold,
  CheckSquare,
  Code,
  Code2,
  Download,
  ExternalLink,
  Eye,
  FileCode,
  FileUp,
  Heading1,
  Heading2,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Package,
  Printer,
  Quote,
  Search,
  Table as TableIcon,
  Trash2,
} from 'lucide-react';
import { isSafeUrl, type CodeDiagramElement, type DocumentBlock } from '@/core/model';
import {
  addDiagramRefToList,
  loadOrCreateDocumentBlock,
  persistDocumentBlock,
} from '@/storage/local/documentRepository';
import { buildPortableMarkdownZip } from '@/export/portableExport';
import { exportElementsToSvg, triggerBrowserDownload } from '@/export/exportService';
import { useCanvasStore } from '@/features/canvas/canvasStore';
import { ENGINEERING_DOC_TEMPLATES } from './docTemplates';
import {
  countWords,
  extractOutlineFromHtml,
  htmlToMarkdown,
  markdownToSafeHtml,
} from './markdownCodec';

const lowlight = createLowlight(common);

interface DocumentWorkspaceProps {
  fileId: string;
  onOpenDiagramInCanvas: (elementId: string) => void;
  onEditCodeDiagram: (diagram: CodeDiagramElement) => void;
  onCreateCodeDiagram: () => void;
}

export function DocumentWorkspace({
  fileId,
  onOpenDiagramInCanvas,
  onEditCodeDiagram,
  onCreateCodeDiagram,
}: DocumentWorkspaceProps) {
  const mdImportRef = useRef<HTMLInputElement | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [docBlock, setDocBlock] = useState<DocumentBlock | null>(null);
  const [htmlSnapshot, setHtmlSnapshot] = useState('');
  const [readOnlyMode, setReadOnlyMode] = useState(false);
  const [showFindBar, setShowFindBar] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [conversionWarnings, setConversionWarnings] = useState<string[]>([]);
  const [docStatus, setDocStatus] = useState<'saved' | 'saving'>('saved');

  const file = useCanvasStore((s) => s.file);
  const pages = useCanvasStore((s) => s.pages);
  const elements = useCanvasStore((s) => s.elements);

  const scheduleBlockSave = useCallback((nextBlock: DocumentBlock) => {
    setDocStatus('saving');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void persistDocumentBlock(nextBlock).then(() => setDocStatus('saved'));
    }, 350);
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ codeBlock: false }),
      CodeBlockLowlight.configure({ lowlight }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      LinkExt.configure({
        openOnClick: false,
        validate: (href) => isSafeUrl(href),
      }),
      ImageExt,
    ],
    editable: !readOnlyMode,
    content: '',
    editorProps: {
      attributes: {
        class:
          'prose prose-invert max-w-none min-h-[280px] p-5 focus:outline-none text-sm leading-relaxed text-[var(--text-primary)]',
        'aria-label': 'Markdown technical document editor',
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      setHtmlSnapshot(html);
      const { output: md, warnings } = htmlToMarkdown(html);
      setConversionWarnings(warnings);
      const plain = ed.getText();
      setDocBlock((prev) => {
        if (!prev) return prev;
        const updated: DocumentBlock = {
          ...prev,
          tiptapJson: ed.getJSON() as Record<string, unknown>,
          markdownCache: md,
          plainTextIndex: plain,
          updatedAt: Date.now(),
        };
        scheduleBlockSave(updated);
        return updated;
      });
    },
  });

  useEffect(() => {
    if (editor) editor.setEditable(!readOnlyMode);
  }, [editor, readOnlyMode]);

  useEffect(() => {
    let active = true;
    void loadOrCreateDocumentBlock(fileId).then((loaded) => {
      if (!active) return;
      setDocBlock(loaded);
      if (editor) {
        const hasJson = Object.keys(loaded.tiptapJson || {}).length > 0;
        if (hasJson) {
          editor.commands.setContent(loaded.tiptapJson);
          setHtmlSnapshot(editor.getHTML());
        } else {
          const { output: safeHtml, warnings } = markdownToSafeHtml(loaded.markdownCache);
          setConversionWarnings(warnings);
          editor.commands.setContent(safeHtml);
          setHtmlSnapshot(safeHtml);
        }
      }
    });
    return () => {
      active = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [editor, fileId]);

  const outline = useMemo(() => extractOutlineFromHtml(htmlSnapshot), [htmlSnapshot]);
  const wordCount = useMemo(
    () => countWords(docBlock?.plainTextIndex ?? ''),
    [docBlock?.plainTextIndex],
  );

  const embeddableDiagrams = useMemo(
    () =>
      elements.filter(
        (el) => el.type === 'code-diagram' || el.type === 'frame' || el.type === 'shape',
      ),
    [elements],
  );

  const elementsById = useMemo(() => new Map(elements.map((e) => [e.id, e])), [elements]);

  const applyTemplate = (templateId: string) => {
    const tpl = ENGINEERING_DOC_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl || !editor) return;
    const { output: safeHtml, warnings } = markdownToSafeHtml(tpl.markdown);
    setConversionWarnings(warnings);
    editor.commands.setContent(safeHtml);
    setHtmlSnapshot(safeHtml);
  };

  const handleEmbedDiagram = (targetId: string) => {
    const target = elementsById.get(targetId);
    if (!target || !docBlock) return;
    const targetType =
      target.type === 'code-diagram'
        ? 'code-diagram'
        : target.type === 'frame'
          ? 'frame'
          : 'element';
    const caption =
      target.type === 'frame'
        ? target.title
        : target.type === 'shape'
          ? target.label || target.shapeKind
          : 'Mermaid Diagram';
    const nextRefs = addDiagramRefToList(docBlock.diagramRefs, targetType, target.id, caption);
    const updated: DocumentBlock = { ...docBlock, diagramRefs: nextRefs, updatedAt: Date.now() };
    setDocBlock(updated);
    scheduleBlockSave(updated);
  };

  const handleRemoveEmbed = (refId: string) => {
    if (!docBlock) return;
    const updated: DocumentBlock = {
      ...docBlock,
      diagramRefs: docBlock.diagramRefs.filter((r) => r.refId !== refId),
      updatedAt: Date.now(),
    };
    setDocBlock(updated);
    scheduleBlockSave(updated);
  };

  const handleReplaceAll = () => {
    if (!editor || !findText) return;
    const currentHtml = editor.getHTML();
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const replaced = currentHtml.replace(new RegExp(escaped, 'g'), replaceText);
    editor.commands.setContent(replaced);
  };

  const handleImportMarkdown = async (f: File) => {
    if (!editor) return;
    const text = await f.text();
    const { output: safeHtml, warnings } = markdownToSafeHtml(text);
    setConversionWarnings(warnings);
    editor.commands.setContent(safeHtml);
  };

  const handleExportPortableZip = async () => {
    if (!file) return;
    const zipBlob = await buildPortableMarkdownZip(file, docBlock, elements, pages);
    const safeName = (file.title || 'design-doc').replace(/[^a-z0-9-_]+/gi, '_').toLowerCase();
    triggerBrowserDownload(zipBlob, `${safeName}-portable.zip`);
  };

  const handleExportMarkdownOnly = () => {
    if (!file || !docBlock) return;
    const safeName = (file.title || 'design-doc').replace(/[^a-z0-9-_]+/gi, '_').toLowerCase();
    triggerBrowserDownload(
      new Blob([docBlock.markdownCache], { type: 'text/markdown;charset=utf-8' }),
      `${safeName}.md`,
    );
  };

  return (
    <div
      data-testid="document-workspace"
      className="flex h-full flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]"
    >
      {/* Formatting, Template & Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
            title="Heading 1"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <Heading1 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
            title="Heading 2"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <Heading2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            title="Bold"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            title="Italic"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() => editor?.chain().focus().toggleCode().run()}
            title="Inline Code"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <Code className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
            title="Code Block"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <FileCode className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            title="Bullet List"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            title="Ordered List"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() => editor?.chain().focus().toggleTaskList().run()}
            title="Task List"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <CheckSquare className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            title="Blockquote"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <Quote className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() =>
              editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            }
            title="Insert Table"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <TableIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={readOnlyMode}
            onClick={() => {
              const url = window.prompt('Link URL (https://, http://, mailto:, or #heading):');
              if (url && isSafeUrl(url)) {
                editor?.chain().focus().setLink({ href: url }).run();
              } else if (url) {
                setConversionWarnings(['Blocked unsafe link URL scheme.']);
              }
            }}
            title="Insert Link"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
          >
            <LinkIcon className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Engineering document template"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) applyTemplate(e.target.value);
              e.target.value = '';
            }}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
          >
            <option value="" disabled>
              Templates (8)...
            </option>
            {ENGINEERING_DOC_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <input
            ref={mdImportRef}
            type="file"
            accept=".md,.txt,.mmd"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleImportMarkdown(f);
            }}
          />
          <button
            type="button"
            onClick={() => mdImportRef.current?.click()}
            title="Import .md or .txt"
            className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-2 py-1 hover:bg-[var(--bg-surface-hover)]"
          >
            <FileUp className="h-3.5 w-3.5" />
            Import
          </button>

          <button
            type="button"
            onClick={handleExportMarkdownOnly}
            title="Export Markdown (.md)"
            className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-2 py-1 hover:bg-[var(--bg-surface-hover)]"
          >
            <Download className="h-3.5 w-3.5" />
            .md
          </button>

          <button
            type="button"
            data-testid="export-portable-zip-btn"
            onClick={() => void handleExportPortableZip()}
            title="Export Portable Markdown + Linked Diagram Assets (.zip)"
            className="inline-flex items-center gap-1 rounded bg-[var(--accent-primary)] px-2 py-1 text-white hover:bg-[var(--accent-primary-hover)]"
          >
            <Package className="h-3.5 w-3.5" />
            Export Zip
          </button>

          <button
            type="button"
            onClick={() => setShowFindBar((v) => !v)}
            title="Find and Replace"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)]"
          >
            <Search className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setReadOnlyMode((v) => !v)}
            aria-pressed={readOnlyMode}
            title="Toggle read-only presentation view"
            className={`rounded p-1.5 ${readOnlyMode ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]' : 'hover:bg-[var(--bg-surface-hover)]'}`}
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            title="Print document"
            className="rounded p-1.5 hover:bg-[var(--bg-surface-hover)]"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Find & Replace Bar */}
      {showFindBar && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs">
          <input
            placeholder="Find..."
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs"
          />
          <input
            placeholder="Replace with..."
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs"
          />
          <button
            type="button"
            onClick={handleReplaceAll}
            className="rounded bg-[var(--accent-primary)] px-2.5 py-1 text-white"
          >
            Replace All
          </button>
        </div>
      )}

      {conversionWarnings.length > 0 && (
        <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-950/50 px-3 py-1.5 text-[11px] text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{conversionWarnings[0]}</span>
        </div>
      )}

      {/* Body: Outline + Tiptap Editor + Live Diagram Embeds */}
      <div className="flex flex-1 overflow-hidden">
        {/* Heading Outline */}
        {outline.length > 0 && (
          <aside className="hidden w-48 shrink-0 overflow-y-auto border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs lg:block">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Outline
            </div>
            <ul className="space-y-1">
              {outline.map((h) => (
                <li
                  key={h.id}
                  style={{ paddingLeft: (h.level - 1) * 10 }}
                  className="truncate text-[var(--text-secondary)]"
                >
                  {h.text}
                </li>
              ))}
            </ul>
            <div className="mt-4 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-muted)]">
              {wordCount} words · {docStatus === 'saving' ? 'Saving...' : 'Saved'}
            </div>
          </aside>
        )}

        {/* Rich Document + Embedded Live Diagrams */}
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl pb-12">
            <EditorContent editor={editor} />

            {/* Live Stable-ID Diagram References Panel */}
            <section
              aria-label="Live embedded diagrams"
              className="mx-5 mt-4 space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <Code2 className="h-4 w-4 text-[var(--ink-amber)]" />
                  Live Diagram Embeds (Stored by Stable ID)
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label="Embed live diagram"
                    data-testid="embed-diagram-select"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleEmbedDiagram(e.target.value);
                      e.target.value = '';
                    }}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs text-[var(--text-primary)]"
                  >
                    <option value="" disabled>
                      + Embed Canvas / Mermaid Diagram...
                    </option>
                    {embeddableDiagrams.map((el) => (
                      <option key={el.id} value={el.id}>
                        {el.type === 'code-diagram'
                          ? `Mermaid (${el.source.split('\n')[0]?.slice(0, 28)})`
                          : el.type === 'frame'
                            ? `Frame: ${el.title}`
                            : `Shape: ${el.label || el.shapeKind}`}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    data-testid="doc-new-mermaid-btn"
                    onClick={onCreateCodeDiagram}
                    className="rounded bg-[var(--accent-primary)] px-2.5 py-1 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)]"
                  >
                    + New Mermaid
                  </button>
                </div>
              </div>

              {docBlock && docBlock.diagramRefs.length === 0 && (
                <p className="text-xs text-[var(--text-muted)]">
                  No diagrams embedded yet. Create a Mermaid code diagram or select a canvas frame to
                  insert a live, auto-updating reference.
                </p>
              )}

              <div className="space-y-3">
                {docBlock?.diagramRefs.map((ref) => {
                  const target = elementsById.get(ref.targetId);
                  if (!target) {
                    return (
                      <div
                        key={ref.refId}
                        className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-950/30 p-3 text-xs text-amber-200"
                      >
                        <span>
                          Missing reference ({ref.targetId.slice(0, 8)}…) — source element was
                          deleted.
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveEmbed(ref.refId)}
                          className="rounded px-2 py-1 text-red-300 hover:bg-red-500/20"
                        >
                          Remove
                        </button>
                      </div>
                    );
                  }

                  const liveSvg =
                    target.type === 'code-diagram'
                      ? target.lastValidSvg
                      : exportElementsToSvg([target], null, {
                          background: 'solid',
                          backgroundColor: '#1b1c1e',
                        });

                  return (
                    <figure
                      key={ref.refId}
                      data-testid={`live-embed-${target.id}`}
                      className="overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)]"
                    >
                      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs">
                        <span className="font-medium text-[var(--text-primary)]">
                          {ref.caption || 'Embedded Diagram'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {target.type === 'code-diagram' && (
                            <button
                              type="button"
                              onClick={() => onEditCodeDiagram(target)}
                              className="rounded px-2 py-0.5 text-[11px] text-[var(--ink-amber)] hover:bg-[var(--bg-surface-hover)]"
                            >
                              Edit Code
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenDiagramInCanvas(target.id)}
                            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-[var(--accent-primary)] hover:bg-[var(--bg-surface-hover)]"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Open in Canvas
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveEmbed(ref.refId)}
                            aria-label="Remove embed"
                            className="rounded p-1 text-red-400 hover:bg-red-500/15"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <div className="flex justify-center overflow-auto bg-[#f8fafc] p-4">
                        {liveSvg ? (
                          <div
                            className="max-w-full"
                            dangerouslySetInnerHTML={{ __html: liveSvg }}
                          />
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">
                            No valid preview available yet.
                          </span>
                        )}
                      </div>
                    </figure>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
