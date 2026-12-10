import {
  CURRENT_SCHEMA_VERSION,
  createId,
  type CanvasElement,
  type ConnectorElement,
  type FrameElement,
  type ShapeElement,
  type ShapeKind,
} from '@/core/model';
import { DEFAULT_SHAPE_PORTS } from '@/core/geometry';

export interface ManualTemplateDef {
  id: string;
  name: string;
  category: 'Architecture' | 'Software' | 'Process' | 'Planning';
  description: string;
  build: (fileId: string, pageId: string, baseZ: number) => CanvasElement[];
}

interface NodeSpec {
  key: string;
  label: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  kind?: ShapeKind;
  stroke?: string;
  fill?: string;
  iconId?: string;
}

interface EdgeSpec {
  from: string;
  fromPort?: string;
  to: string;
  toPort?: string;
  label?: string;
  routing?: 'straight' | 'elbow' | 'curved';
}

function buildGraphTemplate(
  fileId: string,
  pageId: string,
  baseZ: number,
  frameTitle: string,
  nodes: NodeSpec[],
  edges: EdgeSpec[],
): CanvasElement[] {
  const now = Date.now();
  let z = baseZ;
  const out: CanvasElement[] = [];

  // Compute enclosing frame
  const minX = Math.min(...nodes.map((n) => n.x)) - 36;
  const minY = Math.min(...nodes.map((n) => n.y)) - 48;
  const maxX = Math.max(...nodes.map((n) => n.x + (n.w ?? 160))) + 36;
  const maxY = Math.max(...nodes.map((n) => n.y + (n.h ?? 68))) + 36;

  const frame: FrameElement = {
    id: createId(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    fileId,
    pageId,
    parentId: null,
    type: 'frame',
    title: frameTitle,
    presentationOrder: 1,
    clipContent: false,
    zIndex: ++z,
    locked: false,
    visible: true,
    transform: {
      x: minX,
      y: minY,
      width: Math.max(320, maxX - minX),
      height: Math.max(200, maxY - minY),
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
    },
    style: {
      strokeColor: '#475569',
      fillColor: 'rgba(15, 23, 42, 0.22)',
      strokeWidth: 1.5,
      opacity: 1,
      dash: [6, 4],
      cornerRadius: 12,
    },
    createdAt: now,
    updatedAt: now,
  };
  out.push(frame);

  const keyToEl = new Map<string, ShapeElement>();
  for (const n of nodes) {
    const w = n.w ?? 160;
    const h = n.h ?? 68;
    const shape: ShapeElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId,
      pageId,
      parentId: null,
      type: 'shape',
      shapeKind: n.kind ?? 'rounded-rect',
      label: n.label,
      iconId: n.iconId,
      fontSize: 13,
      textColor: '#f8fafc',
      ports: DEFAULT_SHAPE_PORTS,
      zIndex: ++z,
      locked: false,
      visible: true,
      transform: { x: n.x, y: n.y, width: w, height: h, rotation: 0, scaleX: 1, scaleY: 1 },
      style: {
        strokeColor: n.stroke ?? '#3b82f6',
        fillColor: n.fill ?? 'rgba(37, 99, 235, 0.16)',
        strokeWidth: 2,
        opacity: 1,
        cornerRadius: 10,
      },
      createdAt: now,
      updatedAt: now,
    };
    keyToEl.set(n.key, shape);
    out.push(shape);
  }

  for (const e of edges) {
    const src = keyToEl.get(e.from);
    const dst = keyToEl.get(e.to);
    if (!src || !dst) continue;
    const conn: ConnectorElement = {
      id: createId(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      fileId,
      pageId,
      parentId: null,
      type: 'connector',
      routing: e.routing ?? 'elbow',
      startBinding: {
        elementId: src.id,
        portId: e.fromPort ?? 'right',
        fallbackPoint: { x: src.transform.x + src.transform.width, y: src.transform.y + src.transform.height / 2 },
      },
      endBinding: {
        elementId: dst.id,
        portId: e.toPort ?? 'left',
        fallbackPoint: { x: dst.transform.x, y: dst.transform.y + dst.transform.height / 2 },
      },
      waypoints: [],
      startArrow: 'none',
      endArrow: 'arrow',
      label: e.label,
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

/**
 * 14 Manually Editable Freeform Starter Templates (explicitly distinct from V0.4 Diagram-as-Code formats).
 */
export const MANUAL_DIAGRAM_TEMPLATES: ManualTemplateDef[] = [
  {
    id: 'tpl-system-arch',
    name: 'System Architecture',
    category: 'Architecture',
    description: 'Client -> API Gateway -> Services -> Cache & Primary DB',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'System Architecture',
        [
          { key: 'client', label: 'Web Client', x: 80, y: 180, stroke: '#38bdf8', iconId: 'eng-client-web' },
          { key: 'gw', label: 'API Gateway', x: 300, y: 180, stroke: '#f59e0b', fill: 'rgba(245,158,11,0.16)', iconId: 'eng-api-gateway' },
          { key: 'svc', label: 'Core Service', x: 520, y: 120, stroke: '#3b82f6', iconId: 'eng-app-server' },
          { key: 'cache', label: 'Redis Cache', x: 520, y: 250, stroke: '#ef4444', fill: 'rgba(239,68,68,0.14)', iconId: 'eng-redis-cache' },
          { key: 'db', label: 'PostgreSQL DB', x: 750, y: 180, kind: 'cylinder', stroke: '#10b981', fill: 'rgba(16,185,129,0.16)', iconId: 'eng-postgres-db' },
        ],
        [
          { from: 'client', to: 'gw', label: 'HTTPS' },
          { from: 'gw', to: 'svc', label: 'REST' },
          { from: 'gw', to: 'cache', label: 'Lookup' },
          { from: 'svc', to: 'db', label: 'SQL' },
        ],
      ),
  },
  {
    id: 'tpl-c4-context',
    name: 'C4 Context / Container',
    category: 'Architecture',
    description: 'User actor, Web SPA, API Container, and Storage Container',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'C4 Container Diagram',
        [
          { key: 'actor', label: 'Engineer Actor', x: 80, y: 160, kind: 'ellipse', stroke: '#c6f043', fill: 'rgba(198,240,67,0.14)' },
          { key: 'spa', label: 'Web App [React]', x: 300, y: 160, stroke: '#38bdf8' },
          { key: 'api', label: 'Sync API [Node]', x: 520, y: 160, stroke: '#f59e0b' },
          { key: 'db', label: 'Database [PG]', x: 740, y: 160, kind: 'cylinder', stroke: '#10b981' },
        ],
        [
          { from: 'actor', to: 'spa', label: 'Uses' },
          { from: 'spa', to: 'api', label: 'JSON/TLS' },
          { from: 'api', to: 'db', label: 'Reads/Writes' },
        ],
      ),
  },
  {
    id: 'tpl-microservices',
    name: 'Microservices',
    category: 'Architecture',
    description: 'Ingress LB, Auth/Billing/Orders services, and Event Bus',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'Microservices Mesh',
        [
          { key: 'lb', label: 'Load Balancer', x: 80, y: 190, kind: 'diamond', w: 140, h: 80, stroke: '#a855f7' },
          { key: 'auth', label: 'Auth Service', x: 300, y: 90, stroke: '#3b82f6' },
          { key: 'orders', label: 'Orders Service', x: 300, y: 190, stroke: '#f59e0b' },
          { key: 'billing', label: 'Billing Service', x: 300, y: 290, stroke: '#10b981' },
          { key: 'bus', label: 'Event Broker', x: 540, y: 190, stroke: '#f97316' },
        ],
        [
          { from: 'lb', to: 'auth' },
          { from: 'lb', to: 'orders' },
          { from: 'lb', to: 'billing' },
          { from: 'orders', to: 'bus', label: 'OrderCreated' },
          { from: 'billing', to: 'bus', label: 'Paid' },
        ],
      ),
  },
  {
    id: 'tpl-data-pipeline',
    name: 'Data Pipelines',
    category: 'Architecture',
    description: 'Ingest -> Stream Queue -> ETL Transform -> Warehouse',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'Data Pipeline',
        [
          { key: 'src', label: 'Event Producers', x: 80, y: 160, stroke: '#38bdf8' },
          { key: 'q', label: 'Stream Queue', x: 290, y: 160, stroke: '#f97316' },
          { key: 'etl', label: 'Transform Workers', x: 500, y: 160, stroke: '#f59e0b' },
          { key: 'wh', label: 'Analytics Warehouse', x: 720, y: 160, kind: 'cylinder', stroke: '#c6f043' },
        ],
        [
          { from: 'src', to: 'q', label: 'Events' },
          { from: 'q', to: 'etl', label: 'Batch/Stream' },
          { from: 'etl', to: 'wh', label: 'Parquet' },
        ],
      ),
  },
  {
    id: 'tpl-deployment',
    name: 'Deployment Topology',
    category: 'Architecture',
    description: 'CDN Edge -> Region VPC -> Kubernetes Cluster -> Replicated DB',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'Deployment Topology',
        [
          { key: 'cdn', label: 'Edge CDN', x: 80, y: 160, kind: 'cloud', stroke: '#c6f043' },
          { key: 'k8s', label: 'K8s Cluster (AZ-1/2)', x: 310, y: 160, w: 190, stroke: '#3b82f6' },
          { key: 'primary', label: 'Primary DB', x: 560, y: 110, kind: 'cylinder', stroke: '#10b981' },
          { key: 'replica', label: 'Read Replica', x: 560, y: 220, kind: 'cylinder', stroke: '#14b8a6' },
        ],
        [
          { from: 'cdn', to: 'k8s', label: 'TLS' },
          { from: 'k8s', to: 'primary', label: 'RW' },
          { from: 'primary', fromPort: 'bottom', to: 'replica', toPort: 'top', label: 'WAL Sync' },
        ],
      ),
  },
  {
    id: 'tpl-flowchart',
    name: 'Flowchart',
    category: 'Process',
    description: 'Start -> Decision Branch -> Success / Retry Paths',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'Decision Flowchart',
        [
          { key: 'start', label: 'Start Request', x: 100, y: 160, kind: 'ellipse', stroke: '#c6f043' },
          { key: 'check', label: 'Valid Schema?', x: 320, y: 150, kind: 'diamond', w: 150, h: 90, stroke: '#f59e0b' },
          { key: 'ok', label: 'Commit Transaction', x: 550, y: 100, stroke: '#10b981' },
          { key: 'err', label: 'Return 400 Error', x: 550, y: 220, stroke: '#ef4444' },
        ],
        [
          { from: 'start', to: 'check' },
          { from: 'check', to: 'ok', label: 'Yes' },
          { from: 'check', to: 'err', label: 'No' },
        ],
      ),
  },
  {
    id: 'tpl-erd',
    name: 'Entity Relationship (ERD)',
    category: 'Software',
    description: 'Workspace -> Files -> Pages & Revisions relational entities',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'Entity Relationship Diagram',
        [
          { key: 'ws', label: 'WORKSPACE\nid (PK) | name', x: 80, y: 160, h: 86, stroke: '#f59e0b' },
          { key: 'file', label: 'FILE\nid (PK) | workspace_id (FK)', x: 320, y: 160, w: 195, h: 86, stroke: '#3b82f6' },
          { key: 'page', label: 'PAGE\nid (PK) | file_id (FK)', x: 590, y: 100, h: 86, stroke: '#10b981' },
          { key: 'rev', label: 'REVISION\nid (PK) | file_id (FK)', x: 590, y: 220, h: 86, stroke: '#a855f7' },
        ],
        [
          { from: 'ws', to: 'file', label: '1 : N' },
          { from: 'file', to: 'page', label: '1 : N' },
          { from: 'file', to: 'rev', label: '1 : N' },
        ],
      ),
  },
  {
    id: 'tpl-sequence',
    name: 'Sequence Diagram',
    category: 'Software',
    description: 'Client, Editor Store, and IndexedDB autosave sequence',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'Sequence Interaction',
        [
          { key: 'u', label: 'User Input', x: 80, y: 110, stroke: '#c6f043' },
          { key: 's', label: 'Command History', x: 310, y: 110, stroke: '#3b82f6' },
          { key: 'd', label: 'Dexie IndexedDB', x: 540, y: 110, kind: 'cylinder', stroke: '#f59e0b' },
        ],
        [
          { from: 'u', to: 's', label: '1. Commit Stroke' },
          { from: 's', to: 'd', label: '2. Debounced Write' },
          { from: 'd', fromPort: 'bottom', to: 'u', toPort: 'bottom', label: '3. Saved Badge', routing: 'curved' },
        ],
      ),
  },
  {
    id: 'tpl-uml-class',
    name: 'UML Class / State',
    category: 'Software',
    description: 'SceneCommand interface and Add/Replace/Remove implementations',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'UML Class Hierarchy',
        [
          { key: 'base', label: '<<interface>> SceneCommand\n+ apply() / invert()', x: 280, y: 80, w: 220, h: 84, stroke: '#f59e0b' },
          { key: 'add', label: 'AddElementsCmd', x: 100, y: 220, stroke: '#3b82f6' },
          { key: 'rep', label: 'ReplaceElementsCmd', x: 310, y: 220, stroke: '#3b82f6' },
          { key: 'rem', label: 'RemoveElementsCmd', x: 520, y: 220, stroke: '#3b82f6' },
        ],
        [
          { from: 'add', fromPort: 'top', to: 'base', toPort: 'bottom' },
          { from: 'rep', fromPort: 'top', to: 'base', toPort: 'bottom' },
          { from: 'rem', fromPort: 'top', to: 'base', toPort: 'bottom' },
        ],
      ),
  },
  {
    id: 'tpl-bpmn',
    name: 'BPMN Process',
    category: 'Process',
    description: 'Swimlane workflow from Draft -> Review -> Release Gate',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'BPMN Release Process',
        [
          { key: 'lane', label: 'Engineering Lane', x: 70, y: 110, w: 680, h: 150, kind: 'swimlane', stroke: '#64748b', fill: 'rgba(100,116,139,0.08)' },
          { key: 'draft', label: 'Author Spec', x: 110, y: 150, stroke: '#38bdf8' },
          { key: 'gate', label: 'Tests Pass?', x: 330, y: 145, kind: 'diamond', w: 130, h: 80, stroke: '#f59e0b' },
          { key: 'ship', label: 'Create Checkpoint', x: 530, y: 150, stroke: '#10b981' },
        ],
        [
          { from: 'draft', to: 'gate' },
          { from: 'gate', to: 'ship', label: 'Pass' },
        ],
      ),
  },
  {
    id: 'tpl-network',
    name: 'Network Topology',
    category: 'Architecture',
    description: 'Internet -> Firewall -> Public & Private Subnets',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'Network Topology',
        [
          { key: 'net', label: 'Public Internet', x: 80, y: 170, kind: 'cloud', stroke: '#38bdf8' },
          { key: 'fw', label: 'WAF / Firewall', x: 300, y: 170, stroke: '#ef4444' },
          { key: 'pub', label: 'Public Subnet', x: 520, y: 110, stroke: '#f59e0b' },
          { key: 'priv', label: 'Private Subnet', x: 520, y: 230, stroke: '#10b981' },
        ],
        [
          { from: 'net', to: 'fw', label: '443' },
          { from: 'fw', to: 'pub' },
          { from: 'pub', fromPort: 'bottom', to: 'priv', toPort: 'top', label: 'Internal' },
        ],
      ),
  },
  {
    id: 'tpl-mindmap',
    name: 'Mind Map',
    category: 'Planning',
    description: 'Central concept branching into 4 curved topic nodes',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'Concept Mind Map',
        [
          { key: 'root', label: 'Core Topic', x: 320, y: 170, kind: 'ellipse', stroke: '#f59e0b', fill: 'rgba(245,158,11,0.2)' },
          { key: 'b1', label: 'Requirements', x: 90, y: 90, kind: 'sticky', stroke: '#c6f043', fill: 'rgba(198,240,67,0.16)' },
          { key: 'b2', label: 'Constraints', x: 90, y: 250, kind: 'sticky', stroke: '#38bdf8', fill: 'rgba(56,189,248,0.16)' },
          { key: 'b3', label: 'Architecture', x: 560, y: 90, kind: 'sticky', stroke: '#a855f7', fill: 'rgba(168,85,247,0.16)' },
          { key: 'b4', label: 'Verification', x: 560, y: 250, kind: 'sticky', stroke: '#fb7185', fill: 'rgba(251,113,133,0.16)' },
        ],
        [
          { from: 'root', fromPort: 'left', to: 'b1', toPort: 'right', routing: 'curved' },
          { from: 'root', fromPort: 'left', to: 'b2', toPort: 'right', routing: 'curved' },
          { from: 'root', fromPort: 'right', to: 'b3', toPort: 'left', routing: 'curved' },
          { from: 'root', fromPort: 'right', to: 'b4', toPort: 'left', routing: 'curved' },
        ],
      ),
  },
  {
    id: 'tpl-wireframe',
    name: 'UI Wireframe',
    category: 'Planning',
    description: 'Header, Sidebar, and Main Card Grid low-fidelity wireframe',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'App Wireframe',
        [
          { key: 'hdr', label: 'Top Navigation Bar', x: 90, y: 80, w: 560, h: 48, kind: 'rectangle', stroke: '#94a3b8', fill: 'rgba(148,163,184,0.12)' },
          { key: 'nav', label: 'Sidebar Nav', x: 90, y: 142, w: 140, h: 240, kind: 'rectangle', stroke: '#94a3b8', fill: 'rgba(148,163,184,0.08)' },
          { key: 'hero', label: 'Primary Content Panel', x: 246, y: 142, w: 404, h: 112, kind: 'rectangle', stroke: '#3b82f6' },
          { key: 'c1', label: 'Card A', x: 246, y: 270, w: 194, h: 112, kind: 'rectangle', stroke: '#64748b' },
          { key: 'c2', label: 'Card B', x: 456, y: 270, w: 194, h: 112, kind: 'rectangle', stroke: '#64748b' },
        ],
        [],
      ),
  },
  {
    id: 'tpl-roadmap',
    name: 'Basic Roadmap',
    category: 'Planning',
    description: 'Quarterly milestone track with sequential dependencies',
    build: (f, p, z) =>
      buildGraphTemplate(
        f,
        p,
        z,
        'Product Roadmap',
        [
          { key: 'q1', label: 'Q1 · Foundation', x: 80, y: 150, stroke: '#c6f043' },
          { key: 'q2', label: 'Q2 · Canvas & PDF', x: 290, y: 150, stroke: '#38bdf8' },
          { key: 'q3', label: 'Q3 · Diagrams & Docs', x: 500, y: 150, stroke: '#f59e0b' },
          { key: 'q4', label: 'Q4 · Offline PWA', x: 710, y: 150, stroke: '#a855f7' },
        ],
        [
          { from: 'q1', to: 'q2' },
          { from: 'q2', to: 'q3' },
          { from: 'q3', to: 'q4' },
        ],
      ),
  },
];
