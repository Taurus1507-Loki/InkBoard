import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type CanvasElement,
  type ConnectorElement,
  type ShapeElement,
} from '@/core/model';
import { DEFAULT_SHAPE_PORTS, sanitizeSvgMarkup } from '@/core/geometry';

export type MermaidTheme = 'dark' | 'default' | 'neutral' | 'forest';

export interface MermaidSample {
  id: string;
  name: string;
  diagramType: string;
  source: string;
}

export const MERMAID_SAMPLES: MermaidSample[] = [
  {
    id: 'sample-flowchart',
    name: 'Flowchart with Decision',
    diagramType: 'flowchart',
    source: `flowchart TD
    A[Client Request] --> B{Valid Schema?}
    B -->|Yes| C[Commit to IndexedDB]
    B -->|No| D[Show Validation Error]
    C --> E[Update Live Previews]`,
  },
  {
    id: 'sample-erd',
    name: 'ERD with Foreign Keys',
    diagramType: 'erDiagram',
    source: `erDiagram
    WORKSPACE ||--o{ FILE : owns
    FILE ||--o{ PAGE : contains
    FILE ||--o{ REVISION : tracks
    PAGE ||--o{ ELEMENT : holds
    WORKSPACE {
      uuid id PK
      string name
    }
    FILE {
      uuid id PK
      uuid workspace_id FK
      string title
    }`,
  },
  {
    id: 'sample-sequence',
    name: 'Sequence Request/Response',
    diagramType: 'sequenceDiagram',
    source: `sequenceDiagram
    participant User
    participant Editor
    participant LocalDB
    User->>Editor: Edit Mermaid Source
    Editor->>Editor: Validate & Sanitize SVG
    Editor->>LocalDB: Persist Canonical Source
    LocalDB-->>User: Saved Status`,
  },
  {
    id: 'sample-class',
    name: 'Class Diagram',
    diagramType: 'classDiagram',
    source: `classDiagram
    class SceneCommand {
      +string id
      +string pageId
      +apply(elements)
      +invert(elements)
    }
    class CommandHistory {
      +execute(cmd)
      +undo()
      +redo()
    }
    CommandHistory --> SceneCommand`,
  },
  {
    id: 'sample-state',
    name: 'State Diagram',
    diagramType: 'stateDiagram-v2',
    source: `stateDiagram-v2
    [*] --> Idle
    Idle --> Drawing : pointerdown
    Drawing --> Idle : pointerup (commit)
    Idle --> Erasing : eraser down
    Erasing --> Idle : pointerup (split/remove)`,
  },
];

export interface MermaidRenderResult {
  ok: boolean;
  svg?: string;
  error?: string;
  errorLine?: number | null;
  rendererVersion: string;
}

let mermaidModulePromise: Promise<typeof import('mermaid')> | null = null;
let renderSeq = 0;

async function getMermaid() {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import('mermaid');
  }
  const mod = await mermaidModulePromise;
  return mod.default;
}

export function extractMermaidErrorLine(message: string): number | null {
  const match = message.match(/line\s+(\d+)/i);
  return match ? Number(match[1]) : null;
}

/**
 * Deterministically validates & renders Mermaid code with securityLevel: 'strict'
 * and runs all output SVG through DOMPurify.
 */
export async function renderMermaidSafely(
  source: string,
  theme: MermaidTheme = 'dark',
): Promise<MermaidRenderResult> {
  const trimmed = source.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Diagram source is empty.',
      errorLine: 1,
      rendererVersion: 'mermaid-11',
    };
  }

  try {
    const mermaid = await getMermaid();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme,
      flowchart: { htmlLabels: false },
    });

    // Validate syntax before rendering
    await mermaid.parse(trimmed);
    const id = `inkboard_mmd_${++renderSeq}_${Date.now()}`;
    const { svg } = await mermaid.render(id, trimmed);
    const sanitized = sanitizeSvgMarkup(svg);

    return {
      ok: true,
      svg: sanitized,
      rendererVersion: 'mermaid-11',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: msg,
      errorLine: extractMermaidErrorLine(msg),
      rendererVersion: 'mermaid-11',
    };
  }
}

/**
 * Deterministic subset converter: converts simple Mermaid flowchart edges (`A[Label] --> B[Label]`)
 * into editable freeform ShapeElement + ConnectorElement nodes without deleting the source block.
 */
export function convertMermaidFlowchartToFreeform(
  source: string,
  fileId: string,
  pageId: string,
  baseZ: number,
): CanvasElement[] {
  const lines = source
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%') && !/^(flowchart|graph)\s+/i.test(l));

  const nodeLabels = new Map<string, string>();
  const edges: Array<{ from: string; to: string; label?: string }> = [];

  const parseToken = (raw: string): { id: string; label: string } | null => {
    const m = raw.trim().match(/^([A-Za-z0-9_]+)(?:\[([^\]]+)\]|\{([^}]+)\}|\(([^)]+)\))?/);
    if (!m) return null;
    const id = m[1]!;
    const label = (m[2] ?? m[3] ?? m[4] ?? id).trim();
    if (!nodeLabels.has(id) || label !== id) {
      nodeLabels.set(id, label);
    }
    return { id, label };
  };

  for (const line of lines) {
    const edgeMatch = line.match(/^(.+?)\s*-->(?:\|([^|]+)\|)?\s*(.+)$/);
    if (!edgeMatch) continue;
    const left = parseToken(edgeMatch[1]!);
    const right = parseToken(edgeMatch[3]!);
    if (left && right) {
      edges.push({ from: left.id, to: right.id, label: edgeMatch[2]?.trim() });
    }
  }

  if (nodeLabels.size === 0) return [];

  const now = Date.now();
  let z = baseZ;
  const shapesByKey = new Map<string, ShapeElement>();
  const out: CanvasElement[] = [];

  let col = 0;
  let row = 0;
  for (const [key, label] of nodeLabels.entries()) {
    const shape: ShapeElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId,
      pageId,
      parentId: null,
      type: 'shape',
      shapeKind: 'rounded-rect',
      label,
      fontSize: 13,
      textColor: '#f8fafc',
      ports: DEFAULT_SHAPE_PORTS,
      zIndex: ++z,
      locked: false,
      visible: true,
      transform: {
        x: 100 + col * 220,
        y: 120 + row * 120,
        width: 164,
        height: 64,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: {
        strokeColor: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.14)',
        strokeWidth: 2,
        opacity: 1,
        cornerRadius: 10,
      },
      createdAt: now,
      updatedAt: now,
    };
    shapesByKey.set(key, shape);
    out.push(shape);
    col++;
    if (col >= 3) {
      col = 0;
      row++;
    }
  }

  for (const edge of edges) {
    const src = shapesByKey.get(edge.from);
    const dst = shapesByKey.get(edge.to);
    if (!src || !dst) continue;
    const conn: ConnectorElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId,
      pageId,
      parentId: null,
      type: 'connector',
      routing: 'elbow',
      startBinding: {
        elementId: src.id,
        portId: 'right',
        fallbackPoint: {
          x: src.transform.x + src.transform.width,
          y: src.transform.y + src.transform.height / 2,
        },
      },
      endBinding: {
        elementId: dst.id,
        portId: 'left',
        fallbackPoint: { x: dst.transform.x, y: dst.transform.y + dst.transform.height / 2 },
      },
      waypoints: [],
      startArrow: 'none',
      endArrow: 'arrow',
      label: edge.label,
      zIndex: ++z,
      locked: false,
      visible: true,
      transform: { x: 0, y: 0, width: 1, height: 1, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { strokeColor: '#94a3b8', fillColor: 'transparent', strokeWidth: 2, opacity: 1 },
      createdAt: now,
      updatedAt: now,
    };
    out.push(conn);
  }

  return out;
}
