export interface TextMeasureInput {
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic?: boolean;
  lineHeight: number;
  maxWidth?: number;
  padding?: number;
}

export interface TextMeasureResult {
  width: number;
  height: number;
}

let sharedMeasureCtx: CanvasRenderingContext2D | null | undefined;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (sharedMeasureCtx !== undefined) return sharedMeasureCtx;
  if (typeof document === 'undefined') {
    sharedMeasureCtx = null;
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    sharedMeasureCtx = canvas.getContext('2d');
  } catch {
    sharedMeasureCtx = null;
  }
  return sharedMeasureCtx;
}

export function measureFreeFlowText(input: TextMeasureInput): TextMeasureResult {
  const {
    text,
    fontFamily,
    fontSize,
    fontWeight,
    italic = false,
    lineHeight,
    maxWidth = 760,
    padding = 6,
  } = input;

  const linePx = fontSize * lineHeight;
  const contentMaxW = Math.max(80, maxWidth - padding * 2);

  if (!text) {
    return {
      width: Math.ceil(Math.max(24, fontSize * 1.4) + padding * 2),
      height: Math.ceil(linePx + padding * 2),
    };
  }

  const ctx = getMeasureCtx();
  const measureLine = (str: string): number => {
    if (!str) return 0;
    if (ctx) {
      ctx.font = `${italic ? 'italic ' : ''}${fontWeight} ${fontSize}px ${fontFamily}`;
      return ctx.measureText(str).width;
    }
    return str.length * fontSize * 0.58;
  };

  const paragraphs = text.split('\n');
  let maxMeasuredW = 0;
  let totalLines = 0;

  for (const para of paragraphs) {
    if (para.length === 0) {
      totalLines += 1;
      continue;
    }
    const rawW = measureLine(para);
    if (rawW <= contentMaxW) {
      maxMeasuredW = Math.max(maxMeasuredW, rawW);
      totalLines += 1;
      continue;
    }

    // Wrap long paragraphs deterministically at word boundaries
    maxMeasuredW = contentMaxW;
    const words = para.split(/(\s+)/);
    let currentLine = '';
    let wrappedCount = 0;

    for (const token of words) {
      const candidate = currentLine + token;
      if (currentLine && measureLine(candidate) > contentMaxW) {
        wrappedCount += 1;
        currentLine = token.trimStart();
        // If a single unbroken token still exceeds max width, account for hard wraps
        const tokenW = measureLine(currentLine);
        if (tokenW > contentMaxW) {
          const extraWraps = Math.floor(tokenW / contentMaxW);
          wrappedCount += extraWraps;
          currentLine = '';
        }
      } else {
        currentLine = candidate;
      }
    }
    if (currentLine.length > 0 || wrappedCount === 0) {
      wrappedCount += 1;
    }
    totalLines += wrappedCount;
  }

  // Add slight horizontal breathing room (+10px) so KonvaText never prematurely wraps the last glyph
  const width = Math.ceil(Math.max(28, maxMeasuredW + padding * 2 + 10));
  const height = Math.ceil(Math.max(1, totalLines) * linePx + padding * 2);
  return { width, height };
}
