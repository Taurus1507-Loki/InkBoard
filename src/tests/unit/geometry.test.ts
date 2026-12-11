import { describe, expect, it } from 'vitest';
import {
  RADIAL_FIGURE_SUBS,
  RADIAL_SLICES,
  computeColorSubIndex,
  computeFigureSubIndex,
  computeRadialSliceIndex,
  getRadialColorSubs,
  isPenSideButtonHeld,
  isRadialTriggerPointerDown,
} from '@/features/canvas/radialMenuConfig';
import {
  INK_PRESETS,
  applyStraightLineConstraint,
  applyTextContentTransform,
  buildTextDecoration,
  clampContinuousPagesCamera,
  clampDpr,
  clampFixedPageCamera,
  computeContinuousPageLayout,
  computeFitViewport,
  computeFixedPageFitViewport,
  computePointsBBox,
  computeSheetFitViewport,
  countWords,
  findSheetAtWorldPoint,
  getDefaultPaletteSwatches,
  getStrokeSvgPath,
  groupPdfTextRunsIntoLines,
  hitTestPdfTextBlocks,
  hitTestStroke,
  inferPdfFontStyle,
  resolveAdaptiveColor,
  screenToWorld,
  splitStrokeByEraser,
  worldToScreen,
  worldToSheetLocal,
  zoomToPoint,
} from '@/core/geometry';
import {
  CommandHistory,
  createAddElementsCommand,
  createReplaceElementsCommand,
} from '@/core/history/CommandHistory';
import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type InkToolPreset,
  type StrokeElement,
  type StrokePoint,
} from '@/core/model';

function makeStroke(points: StrokePoint[], overrides: Partial<StrokeElement> = {}): StrokeElement {
  const now = Date.now();
  const bbox = computePointsBBox(points, 3);
  return {
    id: createId(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    fileId: 'file-1',
    pageId: 'page-1',
    parentId: null,
    type: 'stroke',
    tool: 'ballpoint',
    zIndex: 1,
    locked: false,
    visible: true,
    points,
    strokeOptions: {
      size: 6,
      thinning: 0.15,
      smoothing: 0.5,
      streamline: 0.5,
      simulatePressure: true,
    },
    bbox,
    transform: {
      x: bbox[0],
      y: bbox[1],
      width: Math.max(1, bbox[2] - bbox[0]),
      height: Math.max(1, bbox[3] - bbox[1]),
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
    },
    style: {
      strokeColor: '#f59e0b',
      fillColor: 'transparent',
      strokeWidth: 6,
      opacity: 1,
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Viewport transforms', () => {
  it('round-trips screen <-> world coordinates accurately', () => {
    const vp = { x: 140, y: -60, zoom: 1.75 };
    const world = screenToWorld({ x: 500, y: 320 }, vp);
    const screen = worldToScreen(world, vp);
    expect(screen.x).toBeCloseTo(500, 6);
    expect(screen.y).toBeCloseTo(320, 6);
  });

  it('keeps the world point under cursor stationary during zoomToPoint', () => {
    const vp = { x: 40, y: 80, zoom: 1 };
    const cursor = { x: 300, y: 240 };
    const worldBefore = screenToWorld(cursor, vp);
    const next = zoomToPoint(vp, cursor, 2.5);
    const worldAfter = screenToWorld(cursor, next);
    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 6);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 6);
  });

  it('computes fit viewport and clamps DPR to [1, 2]', () => {
    const fit = computeFitViewport([0, 0, 1000, 500], 800, 600);
    expect(fit.zoom).toBeGreaterThan(0.5);
    expect(fit.zoom).toBeLessThanOrEqual(2);
    expect(clampDpr(3.5)).toBe(2);
    expect(clampDpr(0.5)).toBe(1);
  });
});

describe('Deterministic stroke engine & partial erase', () => {
  it('generates deterministic non-empty SVG paths for all 5 ink presets', () => {
    const pts: StrokePoint[] = [
      [0, 0, 0.4],
      [20, 10, 0.7],
      [60, 15, 0.5],
      [100, 25, 0.3],
    ];
    for (const preset of Object.keys(INK_PRESETS) as InkToolPreset[]) {
      const cfg = INK_PRESETS[preset];
      const opts = {
        size: cfg.defaultSize,
        thinning: cfg.thinning,
        smoothing: cfg.smoothing,
        streamline: cfg.streamline,
        simulatePressure: cfg.simulatePressure,
      };
      const pathA = getStrokeSvgPath(pts, opts);
      const pathB = getStrokeSvgPath(pts, opts);
      expect(pathA.length).toBeGreaterThan(10);
      expect(pathA).toBe(pathB);
    }
  });

  it('constrains stroke to a straight line between endpoints', () => {
    const line = applyStraightLineConstraint([
      [0, 0, 0.5],
      [25, 99, 0.5],
      [100, 0, 0.5],
    ]);
    expect(line[0]?.[0]).toBe(0);
    expect(line[line.length - 1]?.[0]).toBe(100);
    for (const pt of line) {
      expect(pt[1]).toBeCloseTo(0, 6);
    }
  });

  it('splits a horizontal stroke into two styled fragments on partial erase', () => {
    const stroke = makeStroke(
      [
        [0, 50, 0.5],
        [50, 50, 0.5],
        [100, 50, 0.5],
        [150, 50, 0.5],
        [200, 50, 0.5],
      ],
      { tool: 'fountain', style: { strokeColor: '#c6f043', fillColor: 'transparent', strokeWidth: 6, opacity: 0.9 } },
    );

    expect(hitTestStroke(stroke, { x: 100, y: 52 }, 8)).toBe(true);
    expect(hitTestStroke(stroke, { x: 100, y: 120 }, 8)).toBe(false);

    const res = splitStrokeByEraser(
      stroke,
      [
        { x: 100, y: 30 },
        { x: 100, y: 70 },
      ],
      14,
    );

    expect(res.modified).toBe(true);
    expect(res.replacements.length).toBe(2);
    expect(res.replacements[0]?.tool).toBe('fountain');
    expect(res.replacements[0]?.style.strokeColor).toBe('#c6f043');
    expect(res.replacements[1]?.style.opacity).toBe(0.9);
  });

  it('does not erase locked strokes', () => {
    const locked = makeStroke(
      [
        [0, 0, 0.5],
        [100, 0, 0.5],
      ],
      { locked: true },
    );
    const res = splitStrokeByEraser(locked, [{ x: 50, y: 0 }], 20);
    expect(res.modified).toBe(false);
    expect(res.replacements).toHaveLength(1);
  });
});

describe('CommandHistory undo/redo transactions', () => {
  it('executes, undoes, and redoes add and partial-erase replace commands cleanly', () => {
    const hist = new CommandHistory(50);
    const s1 = makeStroke([
      [0, 0, 0.5],
      [100, 0, 0.5],
    ]);
    const s2a = makeStroke([
      [0, 0, 0.5],
      [35, 0, 0.5],
    ]);
    const s2b = makeStroke([
      [65, 0, 0.5],
      [100, 0, 0.5],
    ]);

    let scene = hist.execute([], createAddElementsCommand('c1', 'page-1', [s1], 'Draw'));
    expect(scene).toHaveLength(1);

    scene = hist.execute(
      scene,
      createReplaceElementsCommand('c2', 'page-1', [s1], [s2a, s2b], 'Partial erase'),
    );
    expect(scene).toHaveLength(2);

    const undo1 = hist.undo(scene);
    expect(undo1.command?.pageId).toBe('page-1');
    expect(undo1.elements).toHaveLength(1);
    expect(undo1.elements[0]?.id).toBe(s1.id);

    const undo2 = hist.undo(undo1.elements);
    expect(undo2.elements).toHaveLength(0);

    const redo1 = hist.redo(undo2.elements);
    expect(redo1.elements).toHaveLength(1);
  });

  it('adapts black/white ink and palette swatches cleanly between dark and white canvases', () => {
    expect(resolveAdaptiveColor('#f8fafc', true)).toBe('#0f172a');
    expect(resolveAdaptiveColor('#0f172a', false)).toBe('#f8fafc');
    expect(resolveAdaptiveColor('#ef4444', true)).toBe('#ef4444');

    const lightSwatches = getDefaultPaletteSwatches(true).map((s) => s.name);
    const darkSwatches = getDefaultPaletteSwatches(false).map((s) => s.name);
    expect(lightSwatches).toEqual(['Black', 'Red', 'Green', 'Yellow', 'Pink', 'Amber']);
    expect(darkSwatches).toEqual(['White', 'Red', 'Green', 'Yellow', 'Pink', 'Amber']);
  });

  it('keeps fixed notebook pages rigidly centered when fitting and clamped when zoomed in', () => {
    const pad = { left: 76, right: 24, top: 60, bottom: 24 };
    const fit = computeFixedPageFitViewport(794, 1123, 1024, 700, pad);
    // Entire page fits cleanly inside the safe area (no truncation or left-rail overlap)
    expect(fit.x).toBeGreaterThanOrEqual(pad.left);
    expect(fit.y).toBeGreaterThanOrEqual(pad.top);
    expect(fit.x + 794 * fit.zoom).toBeLessThanOrEqual(1024 - pad.right + 0.01);
    expect(fit.y + 1123 * fit.zoom).toBeLessThanOrEqual(700 - pad.bottom + 0.01);

    // Trying to pan off-screen or zoom smaller than full-page Fit clamps strictly inside the safe frame
    const triedOffscreen = clampFixedPageCamera({ x: -500, y: 900, zoom: 0.2 }, 794, 1123, 1024, 700, pad);
    expect(triedOffscreen.zoom).toBeCloseTo(fit.zoom, 4);
    expect(triedOffscreen.x).toBe(pad.left);
    expect(triedOffscreen.y).toBeCloseTo(700 - pad.bottom - 1123 * fit.zoom, 2);

    // Dragging inside the safe frame moves smoothly left/right without truncating
    const draggedRight = clampFixedPageCamera({ x: fit.x + 80, y: fit.y, zoom: fit.zoom }, 794, 1123, 1024, 700, pad);
    expect(draggedRight.x).toBeCloseTo(fit.x + 80, 2);

    // When zoomed in larger than viewport, panning is clamped strictly to page edges
    const zoomed = clampFixedPageCamera({ x: 500, y: -5000, zoom: 2 }, 794, 1123, 1024, 700, pad);
    expect(zoomed.x).toBe(pad.left);
    expect(zoomed.y).toBe(700 - pad.bottom - 1123 * 2);
  });

  it('applies Word-style list, indent, case, and decoration text transforms cleanly', () => {
    const bulleted = applyTextContentTransform('Alpha\nBeta', 'bullets');
    expect(bulleted).toBe('• Alpha\n• Beta');
    expect(applyTextContentTransform(bulleted, 'bullets')).toBe('Alpha\nBeta');
    expect(applyTextContentTransform(bulleted, 'numbered')).toBe('1. Alpha\n2. Beta');
    expect(applyTextContentTransform('Task 1\nTask 2', 'checklist')).toBe('☐ Task 1\n☐ Task 2');

    const indented = applyTextContentTransform('Line 1', 'indent');
    expect(indented).toBe('  Line 1');
    expect(applyTextContentTransform(indented, 'outdent')).toBe('Line 1');

    expect(applyTextContentTransform('hello world', 'upper')).toBe('HELLO WORLD');
    expect(applyTextContentTransform('hello world', 'title')).toBe('Hello World');
    expect(applyTextContentTransform('HELLO. WORLD!', 'sentence')).toBe('Hello. World!');
    expect(buildTextDecoration(true, true)).toBe('underline line-through');
    expect(countWords('one two   three\nfour')).toBe(4);
  });

  it('maps right-click radial meter cursor angles to all 11 slices (Shapes at 12:00, Write at ~10:00, Pan), sub-arcs, and cancel zone', () => {
    // Center dead-zone cancels cleanly
    expect(computeRadialSliceIndex(5, 5)).toBeNull();
    // 12 o'clock (0°) -> Shapes (figures)
    expect(RADIAL_SLICES[computeRadialSliceIndex(0, -60)!]?.id).toBe('figures');
    // ~33° -> Text
    expect(RADIAL_SLICES[computeRadialSliceIndex(32, -50)!]?.id).toBe('text');
    // ~65° -> Eraser
    expect(RADIAL_SLICES[computeRadialSliceIndex(55, -25)!]?.id).toBe('eraser');
    // ~98° -> Colors
    expect(RADIAL_SLICES[computeRadialSliceIndex(60, 10)!]?.id).toBe('colors');
    // ~164° -> Paste
    expect(RADIAL_SLICES[computeRadialSliceIndex(16, 60)!]?.id).toBe('paste');
    // ~262° -> Pan (hand)
    expect(RADIAL_SLICES[computeRadialSliceIndex(-60, 8)!]?.id).toBe('hand');
    // ~295° -> Handwriting (pen)
    expect(RADIAL_SLICES[computeRadialSliceIndex(-55, -25)!]?.id).toBe('pen');
    // ~327° -> Delete / Undo
    expect(RADIAL_SLICES[computeRadialSliceIndex(-32, -50)!]?.id).toBe('delete-or-undo');

    // Outer Figure sub-arc arches across top (-72° .. +72°, dist >= 126)
    expect(computeFigureSubIndex(0, -60)).toBeNull();
    const topLeftOuter = computeFigureSubIndex(-130, -70);
    expect(topLeftOuter).not.toBeNull();
    expect(RADIAL_FIGURE_SUBS[topLeftOuter!]?.tool).toBe('rect');
    const topRightOuter = computeFigureSubIndex(130, -70);
    expect(topRightOuter).not.toBeNull();
    expect(RADIAL_FIGURE_SUBS[topRightOuter!]?.tool).toBe('triangle');

    // Outer Color sub-arc (dist >= 126) adapts Black/White by canvas theme
    expect(computeColorSubIndex(60, 10)).toBeNull();
    const rightTopOuter = computeColorSubIndex(110, -100);
    expect(rightTopOuter).not.toBeNull();
    expect(getRadialColorSubs(false)[rightTopOuter!]?.name).toBe('White');
    expect(getRadialColorSubs(true)[rightTopOuter!]?.name).toBe('Black');

    // Mouse right-click AND Samsung S-Pen side/clear button (button 2/5 or buttons 2/32) open the Radial Tool Meter
    expect(isRadialTriggerPointerDown({ pointerType: 'mouse', button: 2, buttons: 2 })).toBe(true);
    expect(isRadialTriggerPointerDown({ pointerType: 'mouse', button: 0, buttons: 1 })).toBe(false);
    expect(isRadialTriggerPointerDown({ pointerType: 'pen', button: 5, buttons: 32 })).toBe(true);
    expect(isRadialTriggerPointerDown({ pointerType: 'pen', button: 2, buttons: 2 })).toBe(true);
    expect(isRadialTriggerPointerDown({ pointerType: 'pen', button: 0, buttons: 33 })).toBe(true);
    expect(isRadialTriggerPointerDown({ pointerType: 'pen', button: 0, buttons: 1 })).toBe(false);
    expect(isRadialTriggerPointerDown({ pointerType: 'touch', button: 0, buttons: 1 })).toBe(false);
    expect(isPenSideButtonHeld({ pointerType: 'pen', buttons: 32 })).toBe(true);
    expect(isPenSideButtonHeld({ pointerType: 'pen', buttons: 0 })).toBe(false);
  });

  it('lays out fixed notebook pages continuously one-by-one: vertical in portrait mode, horizontal in landscape mode', () => {
    const now = Date.now();
    const makePage = (id: string, order: number, orientation: 'portrait' | 'landscape') => ({
      id,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'f1',
      order,
      title: `Page ${order + 1}`,
      bookmarked: false,
      kind: 'fixed' as const,
      sizePreset: 'A4' as const,
      width: orientation === 'landscape' ? 1123 : 794,
      height: orientation === 'landscape' ? 794 : 1123,
      orientation,
      template: 'grid' as const,
      backgroundColor: '#ffffff',
      createdAt: now,
      updatedAt: now,
    });

    // Portrait mode -> vertical stack (top-to-bottom)
    const portraitPages = [makePage('p1', 0, 'portrait'), makePage('p2', 1, 'portrait')];
    const vLayout = computeContinuousPageLayout(portraitPages, 'p1', 48)!;
    expect(vLayout.direction).toBe('vertical');
    expect(vLayout.sheets[0]).toMatchObject({ x: 0, y: 0, width: 794, height: 1123 });
    expect(vLayout.sheets[1]).toMatchObject({ x: 0, y: 1123 + 48, width: 794, height: 1123 });
    expect(vLayout.totalWidth).toBe(794);
    expect(vLayout.totalHeight).toBe(1123 * 2 + 48);

    // Hit-testing finds Page 1, null inside the 48px gap, and Page 2 with local coords
    expect(findSheetAtWorldPoint(vLayout, { x: 200, y: 300 })?.pageId).toBe('p1');
    expect(findSheetAtWorldPoint(vLayout, { x: 200, y: 1140 })).toBeNull();
    const hitP2 = findSheetAtWorldPoint(vLayout, { x: 200, y: 1200 })!;
    expect(hitP2.pageId).toBe('p2');
    expect(worldToSheetLocal({ x: 200, y: 1200 }, hitP2)).toEqual({ x: 200, y: 29 });

    // Landscape mode -> horizontal strip (left-to-right)
    const landscapePages = [makePage('l1', 0, 'landscape'), makePage('l2', 1, 'landscape')];
    const hLayout = computeContinuousPageLayout(landscapePages, 'l1', 48)!;
    expect(hLayout.direction).toBe('horizontal');
    expect(hLayout.sheets[0]).toMatchObject({ x: 0, y: 0, width: 1123, height: 794 });
    expect(hLayout.sheets[1]).toMatchObject({ x: 1123 + 48, y: 0, width: 1123, height: 794 });
    expect(hLayout.totalWidth).toBe(1123 * 2 + 48);
    expect(hLayout.totalHeight).toBe(794);

    // Fitting Page 2 centers Page 2 cleanly and clamping permits scrolling across the full multi-page strip
    const pad = { left: 76, right: 24, top: 60, bottom: 24 };
    const fitP2 = computeSheetFitViewport(vLayout.sheets[1]!, 1024, 700, pad);
    const clampedP2 = clampContinuousPagesCamera(fitP2, vLayout, 1024, 700, pad);
    expect(clampedP2.y).toBeLessThan(0);
    expect(clampedP2.zoom).toBeCloseTo(fitP2.zoom, 4);
  });

  it('groups typed PDF text runs into editable line blocks, preserves columns, infers font styles, and hit-tests cleanly', () => {
    const blocks = groupPdfTextRunsIntoLines([
      { str: 'Hello', x: 50, y: 100, width: 42, height: 18, fontSize: 16, fontName: 'Helvetica-Bold' },
      { str: 'World', x: 98, y: 101, width: 46, height: 18, fontSize: 16, fontName: 'Helvetica-Bold' },
      // Far right column on same row -> separate block
      { str: '2026', x: 420, y: 100, width: 38, height: 18, fontSize: 16, fontName: 'Courier-Oblique' },
      // Next line below
      { str: 'Second paragraph line', x: 50, y: 140, width: 160, height: 16, fontSize: 14, fontName: 'Times-Roman' },
    ]);

    expect(blocks).toHaveLength(3);
    expect(blocks[0]?.text).toBe('Hello World');
    expect(blocks[0]?.fontWeight).toBe(700);
    expect(blocks[1]?.text).toBe('2026');
    expect(blocks[1]?.italic).toBe(true);
    expect(blocks[1]?.fontFamily).toContain('monospace');
    expect(blocks[2]?.text).toBe('Second paragraph line');
    expect(blocks[2]?.fontFamily).toContain('serif');

    expect(hitTestPdfTextBlocks(blocks, { x: 80, y: 108 })?.text).toBe('Hello World');
    expect(hitTestPdfTextBlocks(blocks, { x: 430, y: 108 })?.text).toBe('2026');
    expect(hitTestPdfTextBlocks(blocks, { x: 260, y: 108 })).toBeNull();
    expect(inferPdfFontStyle('Arial-BoldItalic', 'sans-serif')).toMatchObject({
      fontWeight: 700,
      italic: true,
    });
  });
});
