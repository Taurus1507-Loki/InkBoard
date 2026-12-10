import { isSafeUrl } from '@/core/model';
import { sanitizeHtmlMarkup } from '@/core/geometry';

export interface MarkdownConversionResult {
  output: string;
  warnings: string[];
}

export interface HeadingOutlineItem {
  id: string;
  level: number;
  text: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineMarkdownToHtml(text: string, warnings: string[]): string {
  let out = escapeHtml(text);
  // Inline code
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Italic
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  // Links with strict URL scheme guard
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, url: string) => {
    if (!isSafeUrl(url)) {
      warnings.push(`Blocked unsafe URL scheme in Markdown link: "${url}"`);
      return label;
    }
    return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  return out;
}

/**
 * Converts our documented Markdown subset into safe HTML for Tiptap.
 * Reports explicit warnings for unsupported or unsafe constructs rather than silently misbehaving.
 */
export function markdownToSafeHtml(markdown: string): MarkdownConversionResult {
  const warnings: string[] = [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let inCodeBlock = false;
  let codeLang = '';
  let codeLines: string[] = [];
  let listType: 'ul' | 'ol' | 'task' | null = null;
  let tableRows: string[][] = [];

  const flushList = () => {
    if (!listType) return;
    if (listType === 'task') htmlParts.push('</ul>');
    else htmlParts.push(`</${listType}>`);
    listType = null;
  };

  const flushTable = () => {
    if (tableRows.length === 0) return;
    const header = tableRows[0]!;
    const body = tableRows.slice(1);
    htmlParts.push('<table><thead><tr>');
    header.forEach((cell) => htmlParts.push(`<th>${inlineMarkdownToHtml(cell, warnings)}</th>`));
    htmlParts.push('</tr></thead><tbody>');
    body.forEach((row) => {
      htmlParts.push('<tr>');
      row.forEach((cell) => htmlParts.push(`<td>${inlineMarkdownToHtml(cell, warnings)}</td>`));
      htmlParts.push('</tr>');
    });
    htmlParts.push('</tbody></table>');
    tableRows = [];
  };

  for (const rawLine of lines) {
    const line = rawLine;
    if (line.trim().startsWith('```')) {
      flushList();
      flushTable();
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLang = line.trim().slice(3).trim();
        codeLines = [];
      } else {
        inCodeBlock = false;
        const langAttr = codeLang ? ` class="language-${escapeHtml(codeLang)}"` : '';
        htmlParts.push(`<pre><code${langAttr}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        codeLang = '';
        codeLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    // Markdown table row
    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      flushList();
      const cells = line
        .trim()
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      if (cells.every((c) => /^[-:]+$/.test(c))) {
        continue; // separator row
      }
      tableRows.push(cells);
      continue;
    } else {
      flushTable();
    }

    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      flushList();
      htmlParts.push('<hr />');
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      flushList();
      const level = headingMatch[1]!.length;
      htmlParts.push(`<h${level}>${inlineMarkdownToHtml(headingMatch[2]!, warnings)}</h${level}>`);
      continue;
    }

    const taskMatch = trimmed.match(/^-\s+\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      if (listType !== 'task') {
        flushList();
        listType = 'task';
        htmlParts.push('<ul data-type="taskList">');
      }
      const checked = taskMatch[1]!.toLowerCase() === 'x';
      htmlParts.push(
        `<li data-type="taskItem" data-checked="${checked}"><p>${inlineMarkdownToHtml(taskMatch[2]!, warnings)}</p></li>`,
      );
      continue;
    }

    const ulMatch = trimmed.match(/^[-*]\s+(.*)$/);
    if (ulMatch) {
      if (listType !== 'ul') {
        flushList();
        listType = 'ul';
        htmlParts.push('<ul>');
      }
      htmlParts.push(`<li><p>${inlineMarkdownToHtml(ulMatch[1]!, warnings)}</p></li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      if (listType !== 'ol') {
        flushList();
        listType = 'ol';
        htmlParts.push('<ol>');
      }
      htmlParts.push(`<li><p>${inlineMarkdownToHtml(olMatch[1]!, warnings)}</p></li>`);
      continue;
    }

    const bqMatch = trimmed.match(/^>\s+(.*)$/);
    if (bqMatch) {
      flushList();
      htmlParts.push(`<blockquote><p>${inlineMarkdownToHtml(bqMatch[1]!, warnings)}</p></blockquote>`);
      continue;
    }

    if (/^<script|<iframe/i.test(trimmed)) {
      warnings.push('Raw HTML script/iframe tags are stripped for security.');
      continue;
    }

    flushList();
    htmlParts.push(`<p>${inlineMarkdownToHtml(trimmed, warnings)}</p>`);
  }

  flushList();
  flushTable();

  return {
    output: sanitizeHtmlMarkup(htmlParts.join('\n')),
    warnings,
  };
}

/**
 * Serializes Tiptap HTML back into our documented portable Markdown subset.
 * Flags any unsupported rich formatting nodes with explicit warnings.
 */
export function htmlToMarkdown(html: string): MarkdownConversionResult {
  const warnings: string[] = [];
  if (typeof DOMParser === 'undefined') {
    return { output: html.replace(/<[^>]+>/g, ''), warnings };
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines: string[] = [];

  const serializeInline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = Array.from(el.childNodes).map(serializeInline).join('');
    switch (tag) {
      case 'strong':
      case 'b':
        return `**${inner}**`;
      case 'em':
      case 'i':
        return `*${inner}*`;
      case 'code':
        return `\`${inner}\``;
      case 'a': {
        const href = el.getAttribute('href') ?? '';
        return isSafeUrl(href) ? `[${inner}](${href})` : inner;
      }
      case 'br':
        return '\n';
      default:
        return inner;
    }
  };

  const walkBlock = (el: HTMLElement) => {
    const tag = el.tagName.toLowerCase();
    switch (tag) {
      case 'h1':
        lines.push(`# ${serializeInline(el)}`, '');
        break;
      case 'h2':
        lines.push(`## ${serializeInline(el)}`, '');
        break;
      case 'h3':
        lines.push(`### ${serializeInline(el)}`, '');
        break;
      case 'p': {
        const txt = serializeInline(el).trim();
        if (txt) lines.push(txt, '');
        break;
      }
      case 'hr':
        lines.push('---', '');
        break;
      case 'blockquote':
        lines.push(`> ${serializeInline(el).trim()}`, '');
        break;
      case 'pre': {
        const codeEl = el.querySelector('code');
        const langClass = codeEl?.className ?? '';
        const langMatch = langClass.match(/language-([a-z0-9_-]+)/i);
        const lang = langMatch ? langMatch[1] : '';
        lines.push(`\`\`\`${lang}`, codeEl?.textContent ?? el.textContent ?? '', '```', '');
        break;
      }
      case 'ul': {
        const isTaskList = el.getAttribute('data-type') === 'taskList';
        Array.from(el.children).forEach((li) => {
          if (isTaskList) {
            const checked = li.getAttribute('data-checked') === 'true';
            lines.push(`- [${checked ? 'x' : ' '}] ${serializeInline(li).trim()}`);
          } else {
            lines.push(`- ${serializeInline(li).trim()}`);
          }
        });
        lines.push('');
        break;
      }
      case 'ol': {
        Array.from(el.children).forEach((li, idx) => {
          lines.push(`${idx + 1}. ${serializeInline(li).trim()}`);
        });
        lines.push('');
        break;
      }
      case 'table': {
        const rows = Array.from(el.querySelectorAll('tr'));
        rows.forEach((tr, rowIdx) => {
          const cells = Array.from(tr.querySelectorAll('th, td')).map((c) =>
            serializeInline(c).trim(),
          );
          lines.push(`| ${cells.join(' | ')} |`);
          if (rowIdx === 0) {
            lines.push(`| ${cells.map(() => '---').join(' | ')} |`);
          }
        });
        lines.push('');
        break;
      }
      default: {
        if (el.children.length > 0) {
          Array.from(el.children).forEach((c) => walkBlock(c as HTMLElement));
        } else if (el.textContent?.trim()) {
          warnings.push(`Converted <${tag}> as plain paragraph (lossy formatting).`);
          lines.push(el.textContent.trim(), '');
        }
      }
    }
  };

  Array.from(doc.body.children).forEach((child) => walkBlock(child as HTMLElement));
  return { output: lines.join('\n').trim() + '\n', warnings };
}

export function extractOutlineFromHtml(html: string): HeadingOutlineItem[] {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const headings = Array.from(doc.querySelectorAll('h1, h2, h3'));
  return headings.map((h, i) => ({
    id: `heading-${i}`,
    level: Number(h.tagName.slice(1)) || 1,
    text: h.textContent?.trim() || 'Untitled Heading',
  }));
}

export function countWords(plainText: string): number {
  const words = plainText.trim().split(/\s+/).filter(Boolean);
  return words.length;
}
