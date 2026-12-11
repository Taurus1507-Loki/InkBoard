import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled.js';

const elk = new ELK();

interface ElkWorkerRequest {
  reqId: number;
  graph: ElkNode;
}

self.onmessage = async (event: MessageEvent<ElkWorkerRequest>) => {
  const { reqId, graph } = event.data;
  try {
    const laidOut = await elk.layout(graph);
    self.postMessage({ reqId, laidOut });
  } catch (err) {
    self.postMessage({
      reqId,
      error: err instanceof Error ? err.message : 'ELK worker layout failed',
    });
  }
};
