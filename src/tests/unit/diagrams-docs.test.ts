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
import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type CodeDiagramElement,
  type DocumentBlock,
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
});
