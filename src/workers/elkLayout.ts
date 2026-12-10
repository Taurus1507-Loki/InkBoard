import type { ElkNode } from 'elkjs/lib/elk.bundled.js';
import type { CanvasElement, ConnectorElement, Point2D } from '@/core/model';

export type ElkDirection = 'RIGHT' | 'DOWN' | 'LEFT' | 'UP';

export interface ElkLayoutResult {
  positions: Map<string, Point2D>;
  width: number;
  height: number;
}

type ElkInstance = { layout: (graph: ElkNode) => Promise<ElkNode> };

let elkInstancePromise: Promise<ElkInstance> | null = null;
let latestRequestSeq = 0;

async function getElkInstance(): Promise<ElkInstance> {
  if (!elkInstancePromise) {
    elkInstancePromise = import('elkjs/lib/elk.bundled.js').then((mod) => {
      const ELKClass = mod.default;
      return new ELKClass();
    });
  }
  return elkInstancePromise;
}

/**
 * Computes a deterministic ELK layered layout for shape nodes and their connectors.
 * Lazy-loads ELK on demand and supersedes stale concurrent requests.
 */
export async function computeDeterministicElkLayout(
  elements: CanvasElement[],
  direction: ElkDirection = 'RIGHT',
  origin: Point2D = { x: 80, y: 80 },
): Promise<ElkLayoutResult | null> {
  const reqId = ++latestRequestSeq;

  const nodes = elements.filter(
    (el) => (el.type === 'shape' || el.type === 'code-diagram') && !el.locked && el.visible,
  );
  if (nodes.length === 0) {
    return { positions: new Map(), width: 0, height: 0 };
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges = elements
    .filter((el): el is ConnectorElement => el.type === 'connector')
    .filter(
      (c) =>
        c.startBinding.elementId &&
        c.endBinding.elementId &&
        nodeIds.has(c.startBinding.elementId) &&
        nodeIds.has(c.endBinding.elementId) &&
        c.startBinding.elementId !== c.endBinding.elementId,
    );

  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction,
      'elk.spacing.nodeNode': '48',
      'elk.layered.spacing.nodeNodeBetweenLayers': '72',
      'elk.padding': '[top=24,left=24,bottom=24,right=24]',
    },
    children: nodes.map((n) => ({
      id: n.id,
      width: Math.max(80, n.transform.width),
      height: Math.max(48, n.transform.height),
    })),
    edges: edges.map((e) => ({
      id: e.id,
      sources: [e.startBinding.elementId!],
      targets: [e.endBinding.elementId!],
    })),
  };

  const elk = await getElkInstance();
  const laidOut = await elk.layout(graph);
  if (reqId !== latestRequestSeq) {
    return null;
  }

  const positions = new Map<string, Point2D>();
  for (const child of laidOut.children ?? []) {
    positions.set(child.id, {
      x: Math.round(origin.x + (child.x ?? 0)),
      y: Math.round(origin.y + (child.y ?? 0)),
    });
  }

  return {
    positions,
    width: laidOut.width ?? 0,
    height: laidOut.height ?? 0,
  };
}
