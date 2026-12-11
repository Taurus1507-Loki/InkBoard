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
  ArrowUpRight,
  Bold,
  CheckSquare,
  Code,
  Code2,
  Download,
  ExternalLink,
  Eye,
  FileCode,
  FileText,
  FileUp,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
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
  findBacklinksForFile,
  listLinkableFiles,
  loadOrCreateDocumentBlock,
  persistDocumentBlock,
  type BacklinkEntry,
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

interface SlashMenuItem {
  id: string;
  label: string;
  description: string;
  keywords: string;
  icon: typeof Heading1;
}

const SLASH_MENU_ITEMS: SlashMenuItem[] = [
  { id: 'h1', label: 'Heading 1', description: 'Large section title', keywords: 'h1 title heading', icon: Heading1 },
  { id: 'h2', label: 'Heading 2', description: 'Medium subsection heading', keywords: 'h2 subtitle heading', icon: Heading2 },
  { id: 'h3', label: 'Heading 3', description: 'Small topic heading', keywords: 'h3 heading', icon: Heading3 },
  { id: 'bullet', label: 'Bullet List', description: 'Unordered bullet points', keywords: 'bullet list ul', icon: List },
  { id: 'ordered', label: 'Numbered List', description: 'Ordered step list', keywords: 'number ordered list ol', icon: ListOrdered },
  { id: 'todo', label: 'Checklist', description: 'Interactive task checkboxes', keywords: 'todo task check checklist', icon: CheckSquare },
  { id: 'table', label: 'Table (3×3)', description: 'Structured grid with header row', keywords: 'table grid data', icon: TableIcon },
  { id: 'code', label: 'Code Block', description: 'Syntax-highlighted code snippet', keywords: 'code block snippet', icon: FileCode },
  { id: 'quote', label: 'Blockquote', description: 'Callout or quoted note', keywords: 'quote callout blockquote', icon: Quote },
  { id: 'divider', label: 'Divider', description: 'Horizontal separator line', keywords: 'divider hr line rule', icon: Minus },
  { id: 'mermaid', label: 'Mermaid Diagram', description: 'Create a live diagram-as-code block', keywords: 'mermaid diagram chart flow erd', icon: Code2 },
  { id: 'link-note', label: 'Link to Note / Page', description: 'Insert an internal link with backlink', keywords: 'link note file page backlink ref', icon: FileText },
];

interface SlashMenuState {
  query: string;
  from: number;
  to: number;
  top: number;
  left: number;
  selectedIndex: number;
}

interface DocumentWorkspaceProps {
  fileId: string;
  onOpenDiagramInCanvas: (elementId: string) => void;
  onEditCodeDiagram: (diagram: CodeDiagramElement) => void;
  onCreateCodeDiagram: () => void;
  onNavigateToFile?: (targetFileId: string) => void;
  onNavigateToPage?: (targetPageId: string) => void;
}

export function DocumentWorkspace({
  fileId,
  onOpenDiagramInCanvas,
  onEditCodeDiagram,
  onCreateCodeDiagram,
  onNavigateToFile,
  onNavigateToPage,
}: DocumentWorkspaceProps) {
  const mdImportRef = useRef<HTMLInputElement | null>(null);
  const editorContainerRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slashStateRef = useRef<SlashMenuState | null>(null);
  const executeSlashRef = useRef<(itemId: string) => void>(() => undefined);

  const [docBlock, setDocBlock] = useState<DocumentBlock | null>(null);
  const [htmlSnapshot, setHtmlSnapshot] = useState('');
  const [readOnlyMode, setReadOnlyMode] = useState(false);
  const [showFindBar, setShowFindBar] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [conversionWarnings, setConversionWarnings] = useState<string[]>([]);
  const [docStatus, setDocStatus] = useState<'saved' | 'saving'>('saved');
  const [slashMenu, setSlashMenu] = useState<SlashMenuState | null>(null);
  const [showNoteLinkPicker, setShowNoteLinkPicker] = useState(false);
  const [noteLinkSearch, setNoteLinkSearch] = useState('');
  const [linkableFiles, setLinkableFiles] = useState<Array<{ id: string; title: string; mode: string }>>([]);
  const [backlinks, setBacklinks] = useState<BacklinkEntry[]>([]);

  const filteredSlashItems = useMemo(() => {
    if (!slashMenu) return [];
    const q = slashMenu.query.trim().toLowerCase();
    if (!q) return SLASH_MENU_ITEMS;
    return SLASH_MENU_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.includes(q) ||
        item.description.toLowerCase().includes(q),
    );
  }, [slashMenu]);

  useEffect(() => {
    slashStateRef.current = slashMenu;
  }, [slashMenu]);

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
      handleKeyDown: (_view, event) => {
        const sm = slashStateRef.current;
        if (!sm) return false;
        const q = sm.query.trim().toLowerCase();
        const items = q
          ? SLASH_MENU_ITEMS.filter(
              (item) =>
                item.label.toLowerCase().includes(q) ||
                item.keywords.includes(q) ||
                item.description.toLowerCase().includes(q),
            )
          : SLASH_MENU_ITEMS;
        if (event.key === 'Escape') {
          event.preventDefault();
          setSlashMenu(null);
          return true;
        }
        if (items.length === 0) return false;
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setSlashMenu((prev) =>
            prev ? { ...prev, selectedIndex: (prev.selectedIndex + 1) % items.length } : null,
          );
          return true;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setSlashMenu((prev) =>
            prev
              ? { ...prev, selectedIndex: (prev.selectedIndex - 1 + items.length) % items.length }
              : null,
          );
          return true;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          event.preventDefault();
          const chosen = items[Math.min(sm.selectedIndex, items.length - 1)];
          if (chosen) executeSlashRef.current(chosen.id);
          return true;
        }
        return false;
      },
      handleClick: (_view, _pos, event) => {
        const target = event.target instanceof HTMLElement ? event.target.closest('a') : null;
        const href = target?.getAttribute('href');
        if (!href) return false;
        if (href.startsWith('#file/')) {
          event.preventDefault();
          const targetId = href.slice('#file/'.length);
          if (targetId && onNavigateToFile) onNavigateToFile(targetId);
          return true;
        }
        if (href.startsWith('#page/')) {
          event.preventDefault();
          const targetPageId = href.slice('#page/'.length);
          if (targetPageId && onNavigateToPage) onNavigateToPage(targetPageId);
          return true;
        }
        return false;
      },
    },
    onSelectionUpdate: ({ editor: ed }) => {
      if (readOnlyMode) {
        if (slashStateRef.current) setSlashMenu(null);
        return;
      }
      const { $from, empty } = ed.state.selection;
      if (!empty) {
        if (slashStateRef.current) setSlashMenu(null);
        return;
      }
      const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\0', '\0');
      const match = /(?:^|\s)\/([a-z0-9-]*)$/i.exec(textBefore);
      if (match) {
        const query = match[1] ?? '';
        const slashLen = query.length + 1;
        const from = $from.pos - slashLen;
        const to = $from.pos;
        const containerRect = editorContainerRef.current?.getBoundingClientRect();
        let top = 48;
        let left = 24;
        try {
          const coords = ed.view.coordsAtPos($from.pos);
          if (containerRect) {
            top = coords.bottom - containerRect.top + 6;
            left = Math.max(12, Math.min(containerRect.width - 260, coords.left - containerRect.left));
          }
        } catch {
          // coordsAtPos may throw in jsdom
        }
        setSlashMenu((prev) => ({
          query,
          from,
          to,
          top,
          left,
          selectedIndex: prev && prev.query === query ? prev.selectedIndex : 0,
        }));
      } else if (slashStateRef.current) {
        setSlashMenu(null);
      }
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

  const executeSlashCommand = useCallback(
    (itemId: string) => {
      const sm = slashStateRef.current;
      if (!editor || !sm) return;
      editor.chain().focus().deleteRange({ from: sm.from, to: sm.to }).run();
      setSlashMenu(null);
      if (itemId === 'h1') editor.chain().focus().toggleHeading({ level: 1 }).run();
      else if (itemId === 'h2') editor.chain().focus().toggleHeading({ level: 2 }).run();
      else if (itemId === 'h3') editor.chain().focus().toggleHeading({ level: 3 }).run();
      else if (itemId === 'bullet') editor.chain().focus().toggleBulletList().run();
      else if (itemId === 'ordered') editor.chain().focus().toggleOrderedList().run();
      else if (itemId === 'todo') editor.chain().focus().toggleTaskList().run();
      else if (itemId === 'table')
        editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      else if (itemId === 'code') editor.chain().focus().toggleCodeBlock().run();
      else if (itemId === 'quote') editor.chain().focus().toggleBlockquote().run();
      else if (itemId === 'divider') editor.chain().focus().setHorizontalRule().run();
      else if (itemId === 'mermaid') onCreateCodeDiagram();
      else if (itemId === 'link-note') setShowNoteLinkPicker(true);
    },
    [editor, onCreateCodeDiagram],
  );

  useEffect(() => {
    executeSlashRef.current = executeSlashCommand;
  }, [executeSlashCommand]);

  useEffect(() => {
    let active = true;
    void Promise.all([listLinkableFiles(fileId), findBacklinksForFile(fileId)]).then(
      ([filesList, foundBacklinks]) => {
        if (!active) return;
        setLinkableFiles(filesList);
        setBacklinks(foundBacklinks);
      },
    );
    return () => {
      active = false;
    };
  }, [fileId]);

  const insertInternalLink = (label: string, href: string) => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'text',
        text: label,
        marks: [{ type: 'link', attrs: { href } }],
      })
      .insertContent(' ')
      .run();
    setShowNoteLinkPicker(false);
    setNoteLinkSearch('');
  };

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
          <div className="relative">
            <button
              type="button"
              disabled={readOnlyMode}
              data-testid="insert-note-link-btn"
              onClick={() => setShowNoteLinkPicker((v) => !v)}
              title="Link to another notebook, document, or page (creates backlink)"
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium hover:bg-[var(--bg-surface-hover)] disabled:opacity-40 ${
                showNoteLinkPicker
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Link Note
            </button>
            {showNoteLinkPicker && (
              <div
                data-testid="note-link-picker"
                className="absolute left-0 top-full z-40 mt-1 w-64 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 shadow-2xl"
              >
                <input
                  type="text"
                  autoFocus
                  placeholder="Search notes or pages..."
                  value={noteLinkSearch}
                  onChange={(e) => setNoteLinkSearch(e.target.value)}
                  className="mb-2 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs text-[var(--text-primary)]"
                />
                <div className="max-h-48 space-y-1 overflow-y-auto text-xs">
                  <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Other Notebooks &amp; Docs
                  </div>
                  {linkableFiles
                    .filter((f) =>
                      f.title.toLowerCase().includes(noteLinkSearch.trim().toLowerCase()),
                    )
                    .map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => insertInternalLink(f.title, `#file/${f.id}`)}
                        className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-[var(--bg-surface-hover)]"
                      >
                        <span className="truncate text-[var(--text-primary)]">{f.title}</span>
                        <span className="ml-2 shrink-0 text-[10px] text-[var(--text-muted)]">
                          {f.mode}
                        </span>
                      </button>
                    ))}
                  {linkableFiles.length === 0 && (
                    <p className="px-2 py-1 text-[11px] text-[var(--text-muted)]">
                      No other files yet.
                    </p>
                  )}
                  {pages.length > 0 && (
                    <>
                      <div className="mt-2 border-t border-[var(--border-subtle)] px-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Pages in This File
                      </div>
                      {pages
                        .filter((p, idx) =>
                          (p.title || `Page ${idx + 1}`)
                            .toLowerCase()
                            .includes(noteLinkSearch.trim().toLowerCase()),
                        )
                        .map((p, idx) => {
                          const label = p.title || `Page ${idx + 1}`;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => insertInternalLink(label, `#page/${p.id}`)}
                              className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-[var(--bg-surface-hover)]"
                            >
                              <span className="truncate text-[var(--text-primary)]">{label}</span>
                              <span className="text-[10px] text-[var(--text-muted)]">Page</span>
                            </button>
                          );
                        })}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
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
              {outline.map((h, idx) => (
                <li
                  key={h.id}
                  style={{ paddingLeft: (h.level - 1) * 10 }}
                  className="truncate"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const headings = editorContainerRef.current?.querySelectorAll('h1, h2, h3, h4');
                      headings?.[idx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="w-full truncate text-left text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {h.text}
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-4 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-muted)]">
              {wordCount} words · {docStatus === 'saving' ? 'Saving...' : 'Saved'}
            </div>
          </aside>
        )}

        {/* Rich Document + Embedded Live Diagrams + Backlinks */}
        <div className="flex-1 overflow-y-auto">
          <div ref={editorContainerRef} className="relative mx-auto max-w-3xl pb-12">
            <div className="px-5 pt-2 text-[10px] text-[var(--text-muted)]">
              Tip: Type <kbd className="rounded border border-[var(--border-subtle)] px-1 py-0.5 font-mono">/</kbd> anywhere to insert headings, tables, checklists, code blocks, diagrams, or links to other notes.
            </div>
            <EditorContent editor={editor} />

            {/* Floating "/" Slash Command Menu */}
            {slashMenu && !readOnlyMode && (
              <div
                role="listbox"
                aria-label="Slash commands"
                data-testid="doc-slash-menu"
                style={{ top: slashMenu.top, left: slashMenu.left }}
                className="absolute z-40 w-64 overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-1.5 shadow-2xl"
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Insert Block {slashMenu.query ? `· /${slashMenu.query}` : ''}
                </div>
                {filteredSlashItems.length === 0 ? (
                  <div className="px-2 py-2 text-xs text-[var(--text-muted)]">
                    No matching commands
                  </div>
                ) : (
                  <div className="max-h-64 space-y-0.5 overflow-y-auto">
                    {filteredSlashItems.map((item, idx) => {
                      const Icon = item.icon;
                      const isSel = idx === Math.min(slashMenu.selectedIndex, filteredSlashItems.length - 1);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={isSel}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            executeSlashCommand(item.id);
                          }}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors ${
                            isSel
                              ? 'bg-[var(--accent-primary)] text-white'
                              : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium">{item.label}</div>
                            <div
                              className={`truncate text-[10px] ${
                                isSel ? 'text-white/80' : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {item.description}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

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

            {/* Backlinks Panel (Referenced By Other Notes) */}
            <section
              aria-label="Backlinks"
              data-testid="doc-backlinks-panel"
              className="mx-5 mt-4 space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
                <span className="inline-flex items-center gap-1.5">
                  <ArrowUpRight className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  Backlinks ({backlinks.length})
                </span>
                <span className="text-[10px] font-normal text-[var(--text-muted)]">
                  Notes linking here
                </span>
              </div>
              {backlinks.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No other notes link to this document yet. Use <strong>Link Note</strong> or type{' '}
                  <code className="rounded bg-[var(--bg-app)] px-1">/link</code> in another note to
                  create a live connection.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {backlinks.map((bl) => (
                    <button
                      key={bl.sourceFileId}
                      type="button"
                      onClick={() => onNavigateToFile?.(bl.sourceFileId)}
                      className="flex w-full flex-col gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-2.5 text-left transition-colors hover:border-[var(--accent-primary)]"
                    >
                      <span className="flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)]">
                        <FileText className="h-3.5 w-3.5" />
                        {bl.sourceTitle}
                      </span>
                      {bl.snippet && (
                        <span className="line-clamp-2 text-[11px] text-[var(--text-muted)]">
                          {bl.snippet}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
