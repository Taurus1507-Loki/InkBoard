import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  canvasElementSchema,
  createId,
  isSafeUrl,
  nativeBackupSchema,
} from '@/core/model';

describe('Canonical core model & security validation', () => {
  it('generates unique sortable IDs', () => {
    const a = createId();
    const b = createId();
    expect(a).not.toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(32);
  });

  it('validates a canonical stroke element with Zod', () => {
    const now = Date.now();
    const validStroke = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'file-1',
      pageId: 'page-1',
      parentId: null,
      type: 'stroke' as const,
      tool: 'ballpoint' as const,
      zIndex: 1,
      locked: false,
      visible: true,
      transform: { x: 0, y: 0, width: 100, height: 40, rotation: 0, scaleX: 1, scaleY: 1 },
      style: {
        strokeColor: '#f59e0b',
        fillColor: 'transparent',
        strokeWidth: 4,
        opacity: 1,
      },
      points: [
        [10, 20, 0.5, now],
        [40, 35, 0.7, now + 16],
      ],
      strokeOptions: {
        size: 4,
        thinning: 0.2,
        smoothing: 0.5,
        streamline: 0.5,
        simulatePressure: true,
      },
      bbox: [10, 20, 40, 35],
      createdAt: now,
      updatedAt: now,
    };

    const parsed = canvasElementSchema.safeParse(validStroke);
    expect(parsed.success).toBe(true);
  });

  it('rejects corrupt elements and invalid backups', () => {
    const badStroke = {
      id: 's-1',
      type: 'stroke',
      points: [], // min 1 required
    };
    expect(canvasElementSchema.safeParse(badStroke).success).toBe(false);
    expect(nativeBackupSchema.safeParse({ format: 'wrong' }).success).toBe(false);
  });

  it('allows safe URL schemes and rejects javascript/data HTML URLs', () => {
    expect(isSafeUrl('https://example.com/docs')).toBe(true);
    expect(isSafeUrl('http://localhost:5173')).toBe(true);
    expect(isSafeUrl('mailto:team@example.com')).toBe(true);
    expect(isSafeUrl('#architecture')).toBe(true);
    expect(isSafeUrl('./assets/diagram.svg')).toBe(true);

    expect(isSafeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeUrl('JAVASCRIPT:alert(1)')).toBe(false);
    expect(isSafeUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeUrl('vbscript:msgbox(1)')).toBe(false);
  });
});
