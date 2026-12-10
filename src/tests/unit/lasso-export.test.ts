import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  doesConnectorIntersectBox,
  getElementBBox,
  isElementInsideLasso,
  isPointInPolygon,
} from '@/core/geometry';
import { exportElementsToSvg, exportNotebookToPdfBytes } from '@/export/exportService';
import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type ConnectorElement,
  type Page,
  type StrokeElement,
  type TextElement,
} from '@/core/model';

describe('V0.2 Lasso selection & Export pipeline', () => {
  it('detects points and strokes inside a lasso polygon', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(isPointInPolygon({ x: 50, y: 50 }, square)).toBe(true);
    expect(isPointInPolygon({ x: 150, y: 50 }, square)).toBe(false);

    const now = Date.now();
    const strokeInside: StrokeElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'f1',
      pageId: 'p1',
      parentId: null,
      type: 'stroke',
      tool: 'ballpoint',
      zIndex: 1,
      locked: false,
      visible: true,
      points: [
        [20, 20, 0.5],
        [60, 60, 0.5],
      ],
      strokeOptions: { size: 4, thinning: 0.2, smoothing: 0.5, streamline: 0.5, simulatePressure: true },
      bbox: [18, 18, 62, 62],
      transform: { x: 18, y: 18, width: 44, height: 44, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: '#f59e0b', fillColor: 'transparent', strokeWidth: 4, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };

    expect(isElementInsideLasso(strokeInside, square)).toBe(true);
  });

  it('selects free lines and arrows with square lasso marquee and polygon lasso', () => {
    const now = Date.now();
    const diagArrow: ConnectorElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'f1',
      pageId: 'p1',
      parentId: null,
      type: 'connector',
      routing: 'straight',
      startBinding: { elementId: null, portId: null, fallbackPoint: { x: 100, y: 100 } },
      endBinding: { elementId: null, portId: null, fallbackPoint: { x: 300, y: 300 } },
      waypoints: [],
      startArrow: 'none',
      endArrow: 'arrow',
      label: '',
      zIndex: 2,
      locked: false,
      visible: true,
      transform: { x: 0, y: 0, width: 1, height: 1, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: '#f8fafc', fillColor: 'transparent', strokeWidth: 2.5, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };

    // Enclosing square lasso around the arrow
    expect(doesConnectorIntersectBox(diagArrow, [80, 80, 320, 320])).toBe(true);
    // Partial crossing across the middle of the diagonal line
    expect(doesConnectorIntersectBox(diagArrow, [180, 180, 220, 220])).toBe(true);
    // Non-overlapping corner of the diagonal's bounding box must NOT match
    expect(doesConnectorIntersectBox(diagArrow, [260, 100, 300, 140])).toBe(false);
    // Real bbox reflects endpoints rather than (0,0,1,1)
    expect(getElementBBox(diagArrow)).toEqual([100, 100, 300, 300]);
    // Polygon lasso also matches
    expect(
      isElementInsideLasso(diagArrow, [
        { x: 90, y: 90 },
        { x: 310, y: 90 },
        { x: 310, y: 310 },
        { x: 90, y: 310 },
      ]),
    ).toBe(true);
  });

  it('exports vector SVG retaining stroke paths and text', () => {
    const now = Date.now();
    const textEl: TextElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'f1',
      pageId: 'p1',
      parentId: null,
      type: 'text',
      zIndex: 1,
      locked: false,
      visible: true,
      content: 'Architecture Notes',
      fontFamily: 'Inter, sans-serif',
      fontSize: 18,
      fontWeight: 600,
      align: 'left',
      lineHeight: 1.4,
      transform: { x: 20, y: 30, width: 200, height: 40, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: '#f59e0b', fillColor: 'transparent', strokeWidth: 0, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };

    const svg = exportElementsToSvg([textEl], null, {
      background: 'solid',
      backgroundColor: '#1b1c1e',
    });

    expect(svg).toContain('<svg');
    expect(svg).toContain('Architecture Notes');
    expect(svg).toContain('#1b1c1e');
  });

  it('overlays editable ink & text onto an imported multi-page PDF via pdf-lib', async () => {
    // Create a genuine 2-page source PDF
    const srcPdf = await PDFDocument.create();
    srcPdf.addPage([600, 800]);
    srcPdf.addPage([600, 800]);
    const srcBytes = await srcPdf.save();
    const srcBlob = new Blob([new Uint8Array(srcBytes)], { type: 'application/pdf' });

    const now = Date.now();
    const pages: Page[] = [
      {
        id: 'p1',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        fileId: 'f1',
        order: 0,
        title: 'PDF Page 1',
        bookmarked: false,
        kind: 'fixed',
        sizePreset: 'custom',
        width: 900,
        height: 1200,
        orientation: 'portrait',
        template: 'blank',
        backgroundColor: '#ffffff',
        pdfAssetId: 'pdf-asset-1',
        pdfPageIndex: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'p2',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        fileId: 'f1',
        order: 1,
        title: 'PDF Page 2',
        bookmarked: false,
        kind: 'fixed',
        sizePreset: 'custom',
        width: 900,
        height: 1200,
        orientation: 'portrait',
        template: 'blank',
        backgroundColor: '#ffffff',
        pdfAssetId: 'pdf-asset-1',
        pdfPageIndex: 1,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const annotation: StrokeElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'f1',
      pageId: 'p1',
      parentId: null,
      type: 'stroke',
      tool: 'ballpoint',
      zIndex: 1,
      locked: false,
      visible: true,
      points: [
        [100, 100, 0.5],
        [300, 150, 0.5],
      ],
      strokeOptions: { size: 5, thinning: 0.15, smoothing: 0.5, streamline: 0.5, simulatePressure: true },
      bbox: [97, 97, 303, 153],
      transform: { x: 97, y: 97, width: 206, height: 56, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: '#f59e0b', fillColor: 'transparent', strokeWidth: 5, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };

    const exportedBytes = await exportNotebookToPdfBytes(pages, [annotation], async (id) =>
      id === 'pdf-asset-1' ? srcBlob : null,
    );

    const parsedOut = await PDFDocument.load(exportedBytes);
    expect(parsedOut.getPageCount()).toBe(2);
    expect(exportedBytes.byteLength).toBeGreaterThan(srcBytes.byteLength);
  });
});
