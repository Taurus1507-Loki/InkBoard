export interface EngineeringIconDef {
  id: string;
  label: string;
  category:
    | 'Servers'
    | 'Databases'
    | 'Queues'
    | 'Load Balancers'
    | 'API Gateways'
    | 'Caches'
    | 'Clients'
    | 'Containers'
    | 'Networks'
    | 'Kubernetes'
    | 'Cloud Services';
  badge: string;
  accentColor: string;
  defaultShapeKind: 'rounded-rect' | 'cylinder' | 'cloud' | 'diamond' | 'ellipse';
  attribution: string;
}

export const ENGINEERING_ICONS: EngineeringIconDef[] = [
  {
    id: 'eng-client-web',
    label: 'Web / Mobile Client',
    category: 'Clients',
    badge: 'CLIENT',
    accentColor: '#38bdf8',
    defaultShapeKind: 'rounded-rect',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-api-gateway',
    label: 'API Gateway',
    category: 'API Gateways',
    badge: 'GATEWAY',
    accentColor: '#f59e0b',
    defaultShapeKind: 'rounded-rect',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-load-balancer',
    label: 'Load Balancer',
    category: 'Load Balancers',
    badge: 'LB',
    accentColor: '#a855f7',
    defaultShapeKind: 'diamond',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-app-server',
    label: 'Application Server',
    category: 'Servers',
    badge: 'SERVER',
    accentColor: '#2563eb',
    defaultShapeKind: 'rounded-rect',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-worker-node',
    label: 'Background Worker',
    category: 'Servers',
    badge: 'WORKER',
    accentColor: '#3b82f6',
    defaultShapeKind: 'rounded-rect',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-postgres-db',
    label: 'Relational Database',
    category: 'Databases',
    badge: 'SQL DB',
    accentColor: '#10b981',
    defaultShapeKind: 'cylinder',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-object-store',
    label: 'Object Storage',
    category: 'Cloud Services',
    badge: 'STORAGE',
    accentColor: '#14b8a6',
    defaultShapeKind: 'cylinder',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-redis-cache',
    label: 'In-Memory Cache',
    category: 'Caches',
    badge: 'CACHE',
    accentColor: '#ef4444',
    defaultShapeKind: 'rounded-rect',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-message-queue',
    label: 'Message Queue / Broker',
    category: 'Queues',
    badge: 'QUEUE',
    accentColor: '#f97316',
    defaultShapeKind: 'rounded-rect',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-container',
    label: 'Container Service',
    category: 'Containers',
    badge: 'DOCKER',
    accentColor: '#0ea5e9',
    defaultShapeKind: 'rounded-rect',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-k8s-cluster',
    label: 'Kubernetes Cluster',
    category: 'Kubernetes',
    badge: 'K8S',
    accentColor: '#3b82f6',
    defaultShapeKind: 'rounded-rect',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-vpc-network',
    label: 'VPC / Private Network',
    category: 'Networks',
    badge: 'VPC',
    accentColor: '#6366f1',
    defaultShapeKind: 'rounded-rect',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
  {
    id: 'eng-cdn-edge',
    label: 'CDN / Cloud Edge',
    category: 'Cloud Services',
    badge: 'CLOUD',
    accentColor: '#c6f043',
    defaultShapeKind: 'cloud',
    attribution: 'InkBoard Studio Original Generic Symbols (MIT)',
  },
];

export interface SavedStylePreset {
  id: string;
  name: string;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  dash?: number[];
  cornerRadius: number;
}

export const DEFAULT_STYLE_PRESETS: SavedStylePreset[] = [
  {
    id: 'preset-service',
    name: 'Service Blue',
    strokeColor: '#3b82f6',
    fillColor: 'rgba(37, 99, 235, 0.16)',
    strokeWidth: 2,
    cornerRadius: 10,
  },
  {
    id: 'preset-amber',
    name: 'Highlight Amber',
    strokeColor: '#f59e0b',
    fillColor: 'rgba(245, 158, 11, 0.16)',
    strokeWidth: 2,
    cornerRadius: 10,
  },
  {
    id: 'preset-lime',
    name: 'Data Lime',
    strokeColor: '#c6f043',
    fillColor: 'rgba(198, 240, 67, 0.14)',
    strokeWidth: 2,
    cornerRadius: 10,
  },
  {
    id: 'preset-dashed',
    name: 'Boundary Dashed',
    strokeColor: '#94a3b8',
    fillColor: 'rgba(148, 163, 184, 0.08)',
    strokeWidth: 2,
    dash: [6, 4],
    cornerRadius: 12,
  },
];
