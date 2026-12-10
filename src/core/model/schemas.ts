import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION } from './types';

export const ALLOWED_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function isSafeUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('/') || trimmed.startsWith('./')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return ALLOWED_URL_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

const baseEntitySchema = z.object({
  id: z.string().min(1).max(128),
  schemaVersion: z.number().int().min(1).default(CURRENT_SCHEMA_VERSION),
  createdAt: z.number().finite(),
  updatedAt: z.number().finite(),
  deletedAt: z.number().finite().nullable().optional(),
});

export const transformSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().min(0),
  height: z.number().finite().min(0),
  rotation: z.number().finite(),
  scaleX: z.number().finite(),
  scaleY: z.number().finite(),
});

export const elementStyleSchema = z.object({
  strokeColor: z.string().min(1).max(64),
  fillColor: z.string().max(64),
  strokeWidth: z.number().finite().min(0).max(200),
  opacity: z.number().finite().min(0).max(1),
  dash: z.array(z.number().finite().min(0)).optional(),
  cornerRadius: z.number().finite().min(0).optional(),
  shadowBlur: z.number().finite().min(0).optional(),
  shadowColor: z.string().max(64).optional(),
});

const baseElementSchema = baseEntitySchema.extend({
  fileId: z.string().min(1),
  pageId: z.string().min(1),
  parentId: z.string().min(1).nullable(),
  zIndex: z.number().finite(),
  locked: z.boolean(),
  visible: z.boolean(),
  transform: transformSchema,
  style: elementStyleSchema,
  meta: z.record(z.unknown()).optional(),
});

const strokePointSchema = z.union([
  z.tuple([z.number().finite(), z.number().finite(), z.number().finite().min(0).max(1)]),
  z.tuple([
    z.number().finite(),
    z.number().finite(),
    z.number().finite().min(0).max(1),
    z.number().finite().optional(),
  ]),
]);

export const strokeElementSchema = baseElementSchema.extend({
  type: z.literal('stroke'),
  tool: z.enum(['ballpoint', 'fountain', 'pencil', 'marker', 'highlighter']),
  points: z.array(strokePointSchema).min(1).max(100_000),
  strokeOptions: z.object({
    size: z.number().finite().min(0.5).max(120),
    thinning: z.number().finite().min(-1).max(1),
    smoothing: z.number().finite().min(0).max(1),
    streamline: z.number().finite().min(0).max(1),
    simulatePressure: z.boolean(),
  }),
  bbox: z.tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()]),
});

export const shapeElementSchema = baseElementSchema.extend({
  type: z.literal('shape'),
  shapeKind: z.enum([
    'rectangle',
    'rounded-rect',
    'ellipse',
    'diamond',
    'triangle',
    'cylinder',
    'cloud',
    'line',
    'arrow',
    'sticky',
    'swimlane',
    'icon',
  ]),
  label: z.string().max(20_000),
  fontSize: z.number().finite().min(6).max(200).optional(),
  textColor: z.string().max(64).optional(),
  iconId: z.string().max(128).optional(),
  customSvg: z.string().max(200_000).optional(),
  ports: z.array(
    z.object({
      id: z.string().min(1),
      side: z.enum(['top', 'right', 'bottom', 'left']),
      offset: z.number().finite().min(0).max(1),
    }),
  ),
});

const point2dSchema = z.object({ x: z.number().finite(), y: z.number().finite() });

const bindingSchema = z.object({
  elementId: z.string().nullable(),
  portId: z.string().nullable(),
  fallbackPoint: point2dSchema,
});

export const connectorElementSchema = baseElementSchema.extend({
  type: z.literal('connector'),
  routing: z.enum(['straight', 'elbow', 'curved']),
  startBinding: bindingSchema,
  endBinding: bindingSchema,
  waypoints: z.array(point2dSchema),
  startArrow: z.enum(['none', 'arrow', 'triangle', 'diamond']),
  endArrow: z.enum(['none', 'arrow', 'triangle', 'diamond']),
  label: z.string().max(500).optional(),
});

export const groupElementSchema = baseElementSchema.extend({
  type: z.literal('group'),
  childIds: z.array(z.string().min(1)),
});

export const frameElementSchema = baseElementSchema.extend({
  type: z.literal('frame'),
  title: z.string().max(500),
  presentationOrder: z.number().int().min(0).optional(),
  clipContent: z.boolean(),
});

export const textElementSchema = baseElementSchema.extend({
  type: z.literal('text'),
  content: z.string().max(100_000),
  fontFamily: z.string().max(128),
  fontSize: z.number().finite().min(6).max(200),
  fontWeight: z.number().int().min(100).max(900),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  strikethrough: z.boolean().optional(),
  letterSpacing: z.number().finite().min(-2).max(20).optional(),
  align: z.enum(['left', 'center', 'right']),
  lineHeight: z.number().finite().min(0.8).max(4),
  pdfMaskRect: z
    .object({
      x: z.number().finite(),
      y: z.number().finite(),
      width: z.number().finite().min(1),
      height: z.number().finite().min(1),
      color: z.string().max(64),
    })
    .optional(),
});

export const imageElementSchema = baseElementSchema.extend({
  type: z.literal('image'),
  assetId: z.string().min(1),
  naturalWidth: z.number().finite().min(1),
  naturalHeight: z.number().finite().min(1),
  alt: z.string().max(1000).optional(),
});

export const codeDiagramElementSchema = baseElementSchema.extend({
  type: z.literal('code-diagram'),
  format: z.literal('mermaid'),
  source: z.string().max(200_000),
  rendererVersion: z.string().max(64),
  theme: z.enum(['dark', 'default', 'neutral', 'forest']),
  lastValidSvg: z.string().max(2_000_000).optional(),
  lastError: z.string().max(4000).nullable().optional(),
});

export const canvasElementSchema = z.discriminatedUnion('type', [
  strokeElementSchema,
  shapeElementSchema,
  connectorElementSchema,
  groupElementSchema,
  frameElementSchema,
  textElementSchema,
  imageElementSchema,
  codeDiagramElementSchema,
]);

export const workspaceSchema = baseEntitySchema.extend({
  name: z.string().min(1).max(200),
  icon: z.string().max(64).optional(),
});

export const folderSchema = baseEntitySchema.extend({
  workspaceId: z.string().min(1),
  parentFolderId: z.string().nullable(),
  name: z.string().min(1).max(200),
  color: z.string().max(64).optional(),
  order: z.number().finite(),
});

export const fileRecordSchema = baseEntitySchema.extend({
  workspaceId: z.string().min(1),
  folderId: z.string().nullable(),
  title: z.string().min(1).max(300),
  mode: z.enum(['notebook', 'whiteboard', 'document', 'hybrid']),
  tags: z.array(z.string().max(64)),
  pinned: z.boolean(),
  archived: z.boolean(),
  activePageId: z.string().nullable(),
  baseRevisionId: z.string().nullable().optional(),
});

export const pageSchema = baseEntitySchema.extend({
  fileId: z.string().min(1),
  order: z.number().finite(),
  title: z.string().max(300).optional(),
  bookmarked: z.boolean(),
  kind: z.enum(['fixed', 'infinite']),
  sizePreset: z.enum(['A4', 'Letter', 'custom']),
  width: z.number().finite().min(100).max(20_000),
  height: z.number().finite().min(100).max(20_000),
  orientation: z.enum(['portrait', 'landscape']),
  template: z.enum([
    'blank',
    'ruled',
    'grid',
    'dotted',
    'cornell',
    'dark',
    'dark-dotted',
    'dark-ruled',
    'dark-grid',
  ]),
  backgroundColor: z.string().min(1).max(64),
  pdfAssetId: z.string().nullable().optional(),
  pdfPageIndex: z.number().int().min(0).nullable().optional(),
});

export const documentBlockSchema = baseEntitySchema.extend({
  fileId: z.string().min(1),
  order: z.number().finite(),
  tiptapJson: z.record(z.unknown()),
  markdownCache: z.string(),
  plainTextIndex: z.string(),
  diagramRefs: z.array(
    z.object({
      refId: z.string().min(1),
      targetType: z.enum(['element', 'frame', 'code-diagram', 'page']),
      targetId: z.string().min(1),
      caption: z.string().max(500).optional(),
    }),
  ),
});

export const nativeBackupSchema = z.object({
  format: z.literal('inkboard-studio-backup'),
  schemaVersion: z.number().int().min(1),
  exportedAt: z.number().finite(),
  workspaces: z.array(workspaceSchema),
  folders: z.array(folderSchema),
  files: z.array(fileRecordSchema),
  pages: z.array(pageSchema),
  elements: z.array(canvasElementSchema),
  documentBlocks: z.array(documentBlockSchema),
});
