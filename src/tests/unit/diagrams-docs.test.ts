import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { ENGINEERING_DOC_TEMPLATES } from '@/features/documents/docTemplates';
import {
  countWords,
  extractOutlineFromHtml,
  htmlToMarkdown,
  markdownToSafeHtml,
} from '@/features/documents/markdownCodec';
import {
  MERMAID_SAMPLES,
  convertMermaidFlowchartToFreeform,
  extractMermaidErrorLine,
} from '@/features/diagrams/mermaidService';
import { buildPortableMarkdownZip } from '@/export/portableExport';
import { computeContinuousPageLayout } from '@/core/geometry';
import {
  createCustomStylePreset,
  createSavedComponent,
} from '@/features/canvas/customLibrary';
import {
  extractInternalFileLinks,
  findBacklinksForFile,
} from '@/storage/local/documentRepository';
import { InkBoardDatabase } from '@/storage/local/db';
import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type CodeDiagramElement,
  type DocumentBlock,
  type ShapeElement,
  type FileRecord,
} from '@/core/model';

describe('V0.4 Technical Docs, Markdown Codec & Diagram-as-Code', () => {
  it('ships all 8 engineering doc templates with full TDD sections', () => {
    expect(ENGINEERING_DOC_TEMPLATES).toHaveLength(8);
    const tdd = ENGINEERING_DOC_TEMPLATES[0]!;
    for (const requiredHeading of [
      'Context',
      'Goals & Non-Goals',
      'Architecture',
      'Data Model',
      'API',
      'Alternatives',
      'Rollout',
      'Risks',
      'Open Questions',
    ]) {
      expect(tdd.markdown).toContain(requiredHeading);
    }
  });

  it('converts Markdown <-> safe HTML, strips unsafe links with warnings, and extracts outline', () => {
    const md = `# Architecture\n\n## Security\n\n- [x] Sanitize SVG\n- [ ] Check [bad](javascript:alert(1)) and [good](https://example.com)\n`;
    const { output: html, warnings } = markdownToSafeHtml(md);
    expect(html).toContain('<h1>Architecture</h1>');
    expect(html).toContain('https://example.com');
    expect(html).not.toContain('javascript:');
    expect(warnings.length).toBeGreaterThan(0);

    const outline = extractOutlineFromHtml(html);
    expect(outline.map((h) => h.text)).toEqual(['Architecture', 'Security']);
    expect(countWords('one two three four')).toBe(4);

    const roundTrip = htmlToMarkdown(html);
    expect(roundTrip.output).toContain('# Architecture');
    expect(roundTrip.output).toContain('- [x] Sanitize SVG');
  });

  it('provides Flowchart, ERD, Sequence, Class, and State Mermaid samples and deterministic freeform conversion', () => {
    expect(MERMAID_SAMPLES.length).toBeGreaterThanOrEqual(5);
    expect(extractMermaidErrorLine('Parse error on line 4: unexpected token')).toBe(4);

    const converted = convertMermaidFlowchartToFreeform(
      MERMAID_SAMPLES[0]!.source,
      'file-1',
      'page-1',
      0,
    );
    const shapes = converted.filter((c) => c.type === 'shape');
    const connectors = converted.filter((c) => c.type === 'connector');
    expect(shapes.length).toBe(5);
    expect(connectors.length).toBe(4);
  });

  it('builds a portable Markdown + linked SVG assets ZIP bundle', async () => {
    const now = Date.now();
    const diagId = createId();
    const file: FileRecord = {
      id: 'f1',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      workspaceId: 'ws-1',
      folderId: null,
      title: 'Sync Design Doc',
      mode: 'hybrid',
      tags: [],
      pinned: false,
      archived: false,
      activePageId: 'p1',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    const diag: CodeDiagramElement = {
      id: diagId,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'f1',
      pageId: 'p1',
      parentId: null,
      type: 'code-diagram',
      format: 'mermaid',
      source: 'flowchart TD\nA[Start] --> B[Done]',
      rendererVersion: 'mermaid-11',
      theme: 'dark',
      lastValidSvg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
      zIndex: 1,
      locked: false,
      visible: true,
      transform: { x: 0, y: 0, width: 300, height: 200, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: '#3b82f6', fillColor: '#16181d', strokeWidth: 1, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };
    const block: DocumentBlock = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'f1',
      order: 0,
      tiptapJson: {},
      markdownCache: '# Sync Design Doc\n\nOverview text.',
      plainTextIndex: 'Sync Design Doc Overview text.',
      diagramRefs: [{ refId: createId(), targetType: 'code-diagram', targetId: diagId, caption: 'Flow' }],
      createdAt: now,
      updatedAt: now,
    };

    const zipBlob = await buildPortableMarkdownZip(file, block, [diag], []);
    const zip = await JSZip.loadAsync(zipBlob);
    const mdFile = zip.file('sync_design_doc.md');
    const svgFile = zip.file('assets/diagram-1.svg');
    expect(mdFile).not.toBeNull();
    expect(svgFile).not.toBeNull();
    const mdText = await mdFile!.async('string');
    expect(mdText).toContain('```mermaid');
    expect(mdText).toContain('./assets/diagram-1.svg');
  });

  it('extracts internal #file/ links, discovers cross-file backlinks, supports single-page mode, and normalizes reusable components', async () => {
    expect(
      extractInternalFileLinks('See [Arch](#file/file-arch) and [Notes](#file/file-notes-2).'),
    ).toEqual(['file-arch', 'file-notes-2']);

    const testDb = new InkBoardDatabase(`test-backlinks-${createId()}`);
    const now = Date.now();
    await testDb.files.bulkPut([
      {
        id: 'doc-a',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        workspaceId: 'ws-1',
        folderId: null,
        title: 'API Overview',
        mode: 'document',
        tags: [],
        pinned: false,
        archived: false,
        activePageId: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      {
        id: 'doc-b',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        workspaceId: 'ws-1',
        folderId: null,
        title: 'Auth Spec',
        mode: 'document',
        tags: [],
        pinned: false,
        archived: false,
        activePageId: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ]);
    await testDb.documentBlocks.put({
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'doc-a',
      order: 0,
      tiptapJson: {},
      markdownCache: 'Depends on [Auth Spec](#file/doc-b) for token refresh.',
      plainTextIndex: 'Depends on Auth Spec for token refresh.',
      diagramRefs: [],
      createdAt: now,
      updatedAt: now,
    });

    const backlinks = await findBacklinksForFile('doc-b', testDb);
    expect(backlinks).toHaveLength(1);
    expect(backlinks[0]?.sourceFileId).toBe('doc-a');
    expect(backlinks[0]?.sourceTitle).toBe('API Overview');
    await testDb.delete();

    // Single-page mode isolates only the active sheet
    const pages = [
      {
        id: 'p1',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        fileId: 'f1',
        order: 0,
        title: 'Page 1',
        bookmarked: false,
        kind: 'fixed' as const,
        sizePreset: 'A4' as const,
        width: 794,
        height: 1123,
        orientation: 'portrait' as const,
        template: 'dark' as const,
        backgroundColor: '#1b1c1e',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'p2',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        fileId: 'f1',
        order: 1,
        title: 'Page 2',
        bookmarked: false,
        kind: 'fixed' as const,
        sizePreset: 'A4' as const,
        width: 794,
        height: 1123,
        orientation: 'portrait' as const,
        template: 'dark' as const,
        backgroundColor: '#1b1c1e',
        createdAt: now,
        updatedAt: now,
      },
    ];
    const singleLayout = computeContinuousPageLayout(pages, 'p2', 48, 'single')!;
    expect(singleLayout.sheets).toHaveLength(1);
    expect(singleLayout.sheets[0]?.pageId).toBe('p2');
    expect(singleLayout.sheets[0]?.x).toBe(0);
    expect(singleLayout.sheets[0]?.y).toBe(0);

    // Custom style presets & normalized reusable components
    const stylePreset = createCustomStylePreset('Amber Card', {
      strokeColor: '#f59e0b',
      fillColor: '#1f2937',
      strokeWidth: 2,
      cornerRadius: 12,
    });
    expect(stylePreset.name).toBe('Amber Card');

    const shape: ShapeElement = {
      id: 's1',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'f1',
      pageId: 'p1',
      parentId: null,
      type: 'shape',
      shapeKind: 'rounded-rect',
      label: 'Gateway',
      ports: [],
      zIndex: 1,
      locked: false,
      visible: true,
      transform: { x: 250, y: 180, width: 140, height: 80, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: '#3b82f6', fillColor: 'transparent', strokeWidth: 2, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };
    const comp = createSavedComponent('API Card', [shape]);
    expect(comp.elementCount).toBe(1);
    expect(comp.elements[0]?.transform.x).toBe(0);
    expect(comp.elements[0]?.transform.y).toBe(0);
  });
});
