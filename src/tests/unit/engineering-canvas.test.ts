import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHAPE_PORTS,
  SceneSpatialIndex,
  computeAlignedDeltas,
  computeConnectorPoints,
  computeDistributedDeltas,
  resolveConnectorEndpoints,
  sanitizeSvgMarkup,
} from '@/core/geometry';
import {
  CURRENT_SCHEMA_VERSION,
  canvasElementSchema,
  type CanvasElement,
  type ConnectorElement,
  type ShapeElement,
} from '@/core/model';
import { MANUAL_DIAGRAM_TEMPLATES } from '@/features/canvas/diagramTemplates';
import { computeDeterministicElkLayout } from '@/workers/elkLayout';

function makeShape(id: string, x: number, y: number, w = 140, h = 60): ShapeElement {
  const now = Date.now();
  return {
    id,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    fileId: 'f1',
    pageId: 'p1',
    parentId: null,
    type: 'shape',
    shapeKind: 'rounded-rect',
    label: id,
    ports: DEFAULT_SHAPE_PORTS,
    zIndex: 1,
    locked: false,
    visible: true,
    transform: { x, y, width: w, height: h, rotation: 0, scaleX: 1, scaleY: 1 },
    style: { strokeColor: '#3b82f6', fillColor: '#1e3a8a', strokeWidth: 2, opacity: 1 },
    createdAt: now,
    updatedAt: now,
  };
}

describe('V0.3 Engineering Canvas Core', () => {
  it('keeps port-attached connectors dynamically synced when nodes move or resize', () => {
    const a = makeShape('n1', 100, 100, 120, 60);
    const b = makeShape('n2', 360, 100, 120, 60);
    const now = Date.now();
    const conn: ConnectorElement = {
      id: 'c1',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'f1',
      pageId: 'p1',
      parentId: null,
      type: 'connector',
      routing: 'elbow',
      startBinding: { elementId: 'n1', portId: 'right', fallbackPoint: { x: 0, y: 0 } },
      endBinding: { elementId: 'n2', portId: 'left', fallbackPoint: { x: 0, y: 0 } },
      waypoints: [],
      startArrow: 'none',
      endArrow: 'arrow',
      zIndex: 2,
      locked: false,
      visible: true,
      transform: { x: 0, y: 0, width: 1, height: 1, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: '#94a3b8', fillColor: 'transparent', strokeWidth: 2, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };

    const map1 = new Map<string, CanvasElement>([
      [a.id, a],
      [b.id, b],
    ]);
    const ep1 = resolveConnectorEndpoints(conn, map1);
    expect(ep1.start).toEqual({ x: 220, y: 130 });
    expect(ep1.end).toEqual({ x: 360, y: 130 });

    // Move & resize target node b
    const bMoved: ShapeElement = {
      ...b,
      transform: { ...b.transform, x: 500, y: 240, height: 100 },
    };
    const map2 = new Map<string, CanvasElement>([
      [a.id, a],
      [bMoved.id, bMoved],
    ]);
    const ep2 = resolveConnectorEndpoints(conn, map2);
    expect(ep2.end).toEqual({ x: 500, y: 290 });

    const elbowPts = computeConnectorPoints(ep2.start, ep2.end, 'elbow');
    expect(elbowPts.length).toBe(4);
    const curvedPts = computeConnectorPoints(ep2.start, ep2.end, 'curved');
    expect(curvedPts.length).toBe(17);
  });

  it('indexes shapes in RBush spatial index and aligns/distributes accurately', () => {
    const n1 = makeShape('n1', 0, 10, 100, 50);
    const n2 = makeShape('n2', 200, 90, 100, 50);
    const n3 = makeShape('n3', 600, 40, 100, 50);

    const index = new SceneSpatialIndex();
    index.rebuild([n1, n2, n3]);
    const hits = index.queryBox([180, 0, 320, 200]);
    expect(hits.has('n2')).toBe(true);
    expect(hits.has('n3')).toBe(false);

    const alignedTop = computeAlignedDeltas([n1, n2, n3], 'top');
    expect(alignedTop.get('n2')?.dy).toBe(-80);

    const distH = computeDistributedDeltas([n1, n2, n3], 'horizontal');
    // Span 0..700, total widths 300 -> gap 200 -> n2 should sit at x = 300 (dx = +100)
    expect(distH.get('n2')?.dx).toBeCloseTo(100, 4);
  });

  it('strips malicious script, foreignObject, and event handlers from custom SVGs', () => {
    const dirty =
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>evil()</script><foreignObject><div>xss</div></foreignObject><rect x="0" y="0" width="20" height="20" onclick="hack()" fill="#38bdf8" /></svg>';
    const clean = sanitizeSvgMarkup(dirty);
    expect(clean).toContain('<svg');
    expect(clean).toContain('<rect');
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onload');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('foreignObject');
  });

  it('ships all 14 valid manual starter templates and computes deterministic ELK layouts', async () => {
    expect(MANUAL_DIAGRAM_TEMPLATES).toHaveLength(14);
    for (const tpl of MANUAL_DIAGRAM_TEMPLATES) {
      const built = tpl.build('f1', 'p1', 0);
      expect(built.length).toBeGreaterThanOrEqual(4);
      for (const el of built) {
        const res = canvasElementSchema.safeParse(el);
        expect(res.success).toBe(true);
      }
    }

    const sysArch = MANUAL_DIAGRAM_TEMPLATES[0]!.build('f1', 'p1', 0);
    const layoutA = await computeDeterministicElkLayout(sysArch, 'RIGHT');
    const layoutB = await computeDeterministicElkLayout(sysArch, 'RIGHT');
    expect(layoutA).not.toBeNull();
    expect(layoutA!.positions.size).toBe(5);
    expect(Array.from(layoutA!.positions.entries())).toEqual(
      Array.from(layoutB!.positions.entries()),
    );
  });
});
