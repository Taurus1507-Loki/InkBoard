export type TextTransformMode =
  | 'bullets'
  | 'numbered'
  | 'checklist'
  | 'indent'
  | 'outdent'
  | 'upper'
  | 'lower'
  | 'title'
  | 'sentence';

const BULLET_RE = /^(\s*)•\s+/;
const NUMBER_RE = /^(\s*)\d+\.\s+/;
const CHECK_RE = /^(\s*)(?:☐|☑)\s+/;

function stripListPrefix(line: string): { indent: string; body: string } {
  const m =
    line.match(BULLET_RE) ?? line.match(NUMBER_RE) ?? line.match(CHECK_RE);
  if (m) {
    return { indent: m[1] ?? '', body: line.slice(m[0].length) };
  }
  const lead = line.match(/^(\s*)/)?.[1] ?? '';
  return { indent: lead, body: line.slice(lead.length) };
}

export function buildTextDecoration(underline?: boolean, strikethrough?: boolean): string {
  const parts: string[] = [];
  if (underline) parts.push('underline');
  if (strikethrough) parts.push('line-through');
  return parts.join(' ');
}

export function applyTextContentTransform(content: string, mode: TextTransformMode): string {
  const lines = content.split('\n');

  if (mode === 'bullets') {
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    const allBulleted = nonEmpty.length > 0 && nonEmpty.every((l) => BULLET_RE.test(l));
    return lines
      .map((line) => {
        if (line.trim().length === 0) return line;
        const { indent, body } = stripListPrefix(line);
        return allBulleted ? `${indent}${body}` : `${indent}• ${body}`;
      })
      .join('\n');
  }

  if (mode === 'numbered') {
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    const allNumbered = nonEmpty.length > 0 && nonEmpty.every((l) => NUMBER_RE.test(l));
    let num = 0;
    return lines
      .map((line) => {
        if (line.trim().length === 0) return line;
        const { indent, body } = stripListPrefix(line);
        if (allNumbered) return `${indent}${body}`;
        num += 1;
        return `${indent}${num}. ${body}`;
      })
      .join('\n');
  }

  if (mode === 'checklist') {
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    const allChecked = nonEmpty.length > 0 && nonEmpty.every((l) => CHECK_RE.test(l));
    return lines
      .map((line) => {
        if (line.trim().length === 0) return line;
        const { indent, body } = stripListPrefix(line);
        return allChecked ? `${indent}${body}` : `${indent}☐ ${body}`;
      })
      .join('\n');
  }

  if (mode === 'indent') {
    return lines.map((line) => (line.length > 0 ? `  ${line}` : line)).join('\n');
  }

  if (mode === 'outdent') {
    return lines.map((line) => line.replace(/^(\t| {1,2})/, '')).join('\n');
  }

  if (mode === 'upper') {
    return content.toUpperCase();
  }

  if (mode === 'lower') {
    return content.toLowerCase();
  }

  if (mode === 'title') {
    return content.replace(/\b([a-zA-Z])([a-zA-Z]*)/g, (_, first: string, rest: string) => {
      return first.toUpperCase() + rest.toLowerCase();
    });
  }

  if (mode === 'sentence') {
    return content
      .toLowerCase()
      .replace(/(^\s*[a-z]|[.!?]\s+[a-z]|\n\s*[a-z])/g, (m) => m.toUpperCase());
  }

  return content;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
