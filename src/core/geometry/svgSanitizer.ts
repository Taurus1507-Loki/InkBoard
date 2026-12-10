import DOMPurify from 'dompurify';

export function sanitizeSvgMarkup(rawSvg: string): string {
  const cleaned = DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true, svgFilters: false },
    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed', 'style'],
    FORBID_ATTR: [
      'onload',
      'onerror',
      'onclick',
      'onmouseover',
      'onfocus',
      'href',
      'xlink:href',
    ],
  });
  return cleaned.trim();
}

export function sanitizeHtmlMarkup(rawHtml: string): string {
  return DOMPurify.sanitize(rawHtml, {
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
  });
}
