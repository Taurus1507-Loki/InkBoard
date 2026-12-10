import { afterEach, describe, expect, it } from 'vitest';
import { InkBoardDatabase } from '@/storage/local/db';
import {
  AutosaveCoordinator,
  ensureFileScene,
  persistCameraState,
  persistFileElements,
} from '@/storage/local/fileRepository';
import { CURRENT_SCHEMA_VERSION, createId, type StrokeElement } from '@/core/model';

describe('Local persistence & AutosaveCoordinator', () => {
  const testDb = new InkBoardDatabase(`InkBoardAutosaveTest_${Date.now()}`);

  afterEach(async () => {
    await testDb.delete();
  });

  it('persists strokes and camera separately and restores both on reload', async () => {
    await testDb.open();
    const initial = await ensureFileScene('demo-note', testDb);
    const pageId = initial.pages[0]!.id;
    const now = Date.now();

    const stroke: StrokeElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId: 'demo-note',
      pageId,
      parentId: null,
      type: 'stroke',
      tool: 'ballpoint',
      zIndex: 1,
      locked: false,
      visible: true,
      points: [
        [10, 10, 0.5],
        [80, 40, 0.6],
      ],
      strokeOptions: {
        size: 4,
        thinning: 0.15,
        smoothing: 0.5,
        streamline: 0.5,
        simulatePressure: true,
      },
      bbox: [8, 8, 82, 42],
      transform: { x: 8, y: 8, width: 74, height: 34, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: '#f59e0b', fillColor: 'transparent', strokeWidth: 4, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };

    const states: string[] = [];
    const coordinator = new AutosaveCoordinator((s) => states.push(s), 50);
    coordinator.schedule(async () => {
      await persistFileElements('demo-note', [stroke], 'My Persisted Note', testDb);
    });
    await coordinator.flush();

    await persistCameraState(
      {
        fileId: 'demo-note',
        pageId,
        x: 55,
        y: -25,
        zoom: 1.4,
        splitRatio: 0.5,
        viewMode: 'canvas',
        updatedAt: now,
      },
      testDb,
    );

    const reloaded = await ensureFileScene('demo-note', testDb);
    expect(reloaded.file.title).toBe('My Persisted Note');
    expect(reloaded.elements).toHaveLength(1);
    expect(reloaded.elements[0]?.id).toBe(stroke.id);
    expect(reloaded.camera?.zoom).toBe(1.4);
    expect(states).toContain('saving');
    expect(states[states.length - 1]).toBe('saved');
  });
});
