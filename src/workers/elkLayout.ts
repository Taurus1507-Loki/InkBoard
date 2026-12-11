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
let elkWorker: Worker | null = null;
let workerFailed = false;
let latestRequestSeq = 0;

const pendingWorkerResolvers = new Map<
  number,
  { resolve: (node: ElkNode) => void; reject: (err: Error) => void }
>();

async function getElkFallbackInstance(): Promise<ElkInstance> {
  if (!elkInstancePromise) {
    elkInstancePromise = import('elkjs/lib/elk.bundled.js').then((mod) => {
      const ELKClass = mod.default;
      return new ELKClass();
    });
  }
  return elkInstancePromise;
}

function getOrCreateElkWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return null;
  if (elkWorker) return elkWorker;
  try {
    const w = new Worker(new URL('./elk.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (event: MessageEvent<{ reqId: number; laidOut?: ElkNode; error?: string }>) => {
      const { reqId, laidOut, error } = event.data;
      const pending = pendingWorkerResolvers.get(reqId);
      if (!pending) return;
      pendingWorkerResolvers.delete(reqId);
      if (error || !laidOut) {
        pending.reject(new Error(error || 'ELK worker returned empty result'));
      } else {
        pending.resolve(laidOut);
      }
    };
    w.onerror = () => {
      workerFailed = true;
      for (const [, p] of pendingWorkerResolvers) {
        p.reject(new Error('ELK worker unavailable'));
      }
      pendingWorkerResolvers.clear();
      w.terminate();
      elkWorker = null;
    };
    elkWorker = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

async function runElkGraphLayout(reqId: number, graph: ElkNode): Promise<ElkNode> {
  const worker = getOrCreateElkWorker();
  if (worker) {
    try {
      return await new Promise<ElkNode>((resolve, reject) => {
        pendingWorkerResolvers.set(reqId, { resolve, reject });
        worker.postMessage({ reqId, graph });
      });
    } catch {
      // Fall back cleanly to in-process ELK if Worker fails in restricted environments
    }
  }
  const elk = await getElkFallbackInstance();
  return elk.layout(graph);
}

/**
 * Computes a deterministic ELK layered layout for shape nodes and their connectors.
 * Offloads layout calculation to a dedicated Web Worker in browsers (zero UI stutter),
 * supersedes stale concurrent requests, and falls back cleanly in non-Worker environments.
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

  const laidOut = await runElkGraphLayout(reqId, graph);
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
