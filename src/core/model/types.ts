export const CURRENT_SCHEMA_VERSION = 1 as const;

export type ThemeMode = 'dark' | 'light';
export type DocumentMode = 'notebook' | 'whiteboard' | 'document' | 'hybrid';
export type ViewMode = 'canvas' | 'document' | 'split' | 'stage3d';
export type PaperTemplate =
  | 'blank'
  | 'ruled'
  | 'grid'
  | 'dotted'
  | 'cornell'
  | 'dark'
  | 'dark-dotted'
  | 'dark-ruled'
  | 'dark-grid';
export type PageSizePreset = 'A4' | 'Letter' | 'custom';
export type PageOrientation = 'portrait' | 'landscape';
export type InkToolPreset = 'ballpoint' | 'fountain' | 'pencil' | 'marker' | 'highlighter';

export type BoundingBox = [minX: number, minY: number, maxX: number, maxY: number];

/** [x, y, pressure (0..1), optional timestamp ms] */
export type StrokePoint = [x: number, y: number, pressure: number, time?: number];

export interface BaseEntity {
  id: string;
  schemaVersion: number;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
}

export interface Workspace extends BaseEntity {
  name: string;
  icon?: string;
}

export interface Folder extends BaseEntity {
  workspaceId: string;
  parentFolderId: string | null;
  name: string;
  color?: string;
  order: number;
}

export interface FileRecord extends BaseEntity {
  workspaceId: string;
  folderId: string | null;
  title: string;
  mode: DocumentMode;
  tags: string[];
  pinned: boolean;
  archived: boolean;
  activePageId: string | null;
  baseRevisionId?: string | null;
}

export interface Page extends BaseEntity {
  fileId: string;
  order: number;
  title?: string;
  bookmarked: boolean;
  kind: 'fixed' | 'infinite';
  sizePreset: PageSizePreset;
  width: number;
  height: number;
  orientation: PageOrientation;
  template: PaperTemplate;
  backgroundColor: string;
  pdfAssetId?: string | null;
  pdfPageIndex?: number | null;
}

export interface ElementTransform {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
}

export interface ElementStyle {
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  opacity: number;
  dash?: number[];
  cornerRadius?: number;
  shadowBlur?: number;
  shadowColor?: string;
}

export interface BaseElement extends BaseEntity {
  fileId: string;
  pageId: string;
  parentId: string | null;
  zIndex: number;
  locked: boolean;
  visible: boolean;
  transform: ElementTransform;
  style: ElementStyle;
  meta?: Record<string, unknown>;
}

export interface StrokeOptions {
  size: number;
  thinning: number;
  smoothing: number;
  streamline: number;
  simulatePressure: boolean;
}

export interface StrokeElement extends BaseElement {
  type: 'stroke';
  tool: InkToolPreset;
  points: StrokePoint[];
  strokeOptions: StrokeOptions;
  bbox: BoundingBox;
}

export type ShapeKind =
  | 'rectangle'
  | 'rounded-rect'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'cylinder'
  | 'cloud'
  | 'line'
  | 'arrow'
  | 'sticky'
  | 'swimlane'
  | 'icon';

export interface PortDef {
  id: string;
  side: 'top' | 'right' | 'bottom' | 'left';
  offset: number; // 0..1 along side
}

export interface ShapeElement extends BaseElement {
  type: 'shape';
  shapeKind: ShapeKind;
  label: string;
  fontSize?: number;
  textColor?: string;
  iconId?: string;
  customSvg?: string;
  ports: PortDef[];
}

export interface Point2D {
  x: number;
  y: number;
}

export interface ConnectorBinding {
  elementId: string | null;
  portId: string | null;
  fallbackPoint: Point2D;
}

export type ConnectorRouting = 'straight' | 'elbow' | 'curved';
export type ArrowHeadKind = 'none' | 'arrow' | 'triangle' | 'diamond';

export interface ConnectorElement extends BaseElement {
  type: 'connector';
  routing: ConnectorRouting;
  startBinding: ConnectorBinding;
  endBinding: ConnectorBinding;
  waypoints: Point2D[];
  startArrow: ArrowHeadKind;
  endArrow: ArrowHeadKind;
  label?: string;
}

export interface GroupElement extends BaseElement {
  type: 'group';
  childIds: string[];
}

export interface FrameElement extends BaseElement {
  type: 'frame';
  title: string;
  presentationOrder?: number;
  clipContent: boolean;
}

export interface PdfTextMaskRect {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

export interface TextElement extends BaseElement {
  type: 'text';
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  letterSpacing?: number;
  align: 'left' | 'center' | 'right';
  lineHeight: number;
  pdfMaskRect?: PdfTextMaskRect;
}

export interface ImageElement extends BaseElement {
  type: 'image';
  assetId: string;
  naturalWidth: number;
  naturalHeight: number;
  alt?: string;
}

export interface CodeDiagramElement extends BaseElement {
  type: 'code-diagram';
  format: 'mermaid';
  source: string;
  rendererVersion: string;
  theme: 'dark' | 'default' | 'neutral' | 'forest';
  lastValidSvg?: string;
  lastError?: string | null;
}

export type CanvasElement =
  | StrokeElement
  | ShapeElement
  | ConnectorElement
  | GroupElement
  | FrameElement
  | TextElement
  | ImageElement
  | CodeDiagramElement;

export interface DiagramReference {
  refId: string;
  targetType: 'element' | 'frame' | 'code-diagram' | 'page';
  targetId: string;
  caption?: string;
}

export interface DocumentBlock extends BaseEntity {
  fileId: string;
  order: number;
  tiptapJson: Record<string, unknown>;
  markdownCache: string;
  plainTextIndex: string;
  diagramRefs: DiagramReference[];
}

export interface AssetRecord extends BaseEntity {
  workspaceId: string;
  sha256Hash: string;
  mimeType: string;
  byteLength: number;
  storageKey: string;
  width?: number;
  height?: number;
  blob?: Blob;
  bytes?: Uint8Array;
}

export interface RevisionRecord extends BaseEntity {
  fileId: string;
  parentRevisionId: string | null;
  name?: string;
  kind: 'periodic' | 'named' | 'conflict-backup';
  snapshotJson: string;
}

export interface CameraState {
  fileId: string;
  pageId: string | null;
  x: number;
  y: number;
  zoom: number;
  splitRatio: number;
  viewMode: ViewMode;
  updatedAt: number;
}

export interface AppSettings {
  key: string;
  theme: ThemeMode;
  fingerDrawingEnabled: boolean;
  recentColors: string[];
  favoriteColors: string[];
  brandName: string;
}
