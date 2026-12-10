import RBush from 'rbush';
import type { BoundingBox, CanvasElement } from '@/core/model';
import { getElementBBox } from './lasso';

interface SpatialEntry {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  id: string;
}

export class SceneSpatialIndex {
  private tree = new RBush<SpatialEntry>();

  rebuild(elements: CanvasElement[]): void {
    this.tree.clear();
    const entries: SpatialEntry[] = elements
      .filter((el) => el.visible)
      .map((el) => {
        const box = getElementBBox(el);
        return {
          minX: box[0],
          minY: box[1],
          maxX: box[2],
          maxY: box[3],
          id: el.id,
        };
      });
    this.tree.load(entries);
  }

  queryBox(box: BoundingBox): Set<string> {
    const hits = this.tree.search({
      minX: box[0],
      minY: box[1],
      maxX: box[2],
      maxY: box[3],
    });
    return new Set(hits.map((h) => h.id));
  }
}
