import JSZip from 'jszip';
import type { CanvasElement, DocumentBlock, FileRecord, Page } from '@/core/model';
import { exportElementsToSvg } from './exportService';

/**
 * Exports a portable Markdown + linked diagram SVG assets ZIP bundle.
 * All paths are relative (./assets/...) and code diagrams include both source blocks and SVGs.
 */
export async function buildPortableMarkdownZip(
  file: FileRecord,
  docBlock: DocumentBlock | null,
  elements: CanvasElement[],
  pages: Page[],
): Promise<Blob> {
  const zip = new JSZip();
  const safeBase = (file.title || 'design-doc').replace(/[^a-z0-9-_]+/gi, '_').toLowerCase();
  const assetsFolder = zip.folder('assets');

  let md = docBlock?.markdownCache ?? `# ${file.title}\n\n`;
  const byId = new Map(elements.map((e) => [e.id, e]));

  if (docBlock && docBlock.diagramRefs.length > 0) {
    md += '\n\n## Embedded Diagrams\n\n';
    for (let i = 0; i < docBlock.diagramRefs.length; i++) {
      const ref = docBlock.diagramRefs[i]!;
      const el = byId.get(ref.targetId);
      const caption = ref.caption || `Diagram ${i + 1}`;
      if (!el) {
        md += `> Missing diagram reference (${ref.targetId})\n\n`;
        continue;
      }

      if (el.type === 'code-diagram') {
        md += `### ${caption}\n\n\`\`\`mermaid\n${el.source.trim()}\n\`\`\`\n\n`;
        if (el.lastValidSvg && assetsFolder) {
          const svgName = `diagram-${i + 1}.svg`;
          assetsFolder.file(svgName, el.lastValidSvg);
          md += `![${caption}](./assets/${svgName})\n\n`;
        }
      } else {
        const page = pages.find((p) => p.id === el.pageId) ?? null;
        const svg = exportElementsToSvg([el], page, {
          background: 'solid',
          backgroundColor: '#1b1c1e',
        });
        const svgName = `canvas-ref-${i + 1}.svg`;
        assetsFolder?.file(svgName, svg);
        md += `### ${caption}\n\n![${caption}](./assets/${svgName})\n\n`;
      }
    }
  }

  zip.file(`${safeBase}.md`, md);
  return zip.generateAsync({ type: 'blob' });
}
