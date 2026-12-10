import type {
  CanvasElement,
  ConnectorBinding,
  ConnectorElement,
  ConnectorRouting,
  Point2D,
  PortDef,
  ShapeElement,
} from '@/core/model';
import { distanceToSegmentSquared } from './partialErase';

export const DEFAULT_SHAPE_PORTS: PortDef[] = [
  { id: 'top', side: 'top', offset: 0.5 },
  { id: 'right', side: 'right', offset: 0.5 },
  { id: 'bottom', side: 'bottom', offset: 0.5 },
  { id: 'left', side: 'left', offset: 0.5 },
];

export function getPortWorldPosition(el: CanvasElement, portId: string | null): Point2D {
  const { x, y, width, height } = el.transform;
  const ports = el.type === 'shape' && el.ports.length > 0 ? el.ports : DEFAULT_SHAPE_PORTS;
  const port = ports.find((p) => p.id === portId) ?? ports[0]!;

  switch (port.side) {
    case 'top':
      return { x: x + width * port.offset, y };
    case 'right':
      return { x: x + width, y: y + height * port.offset };
    case 'bottom':
      return { x: x + width * port.offset, y: y + height };
    case 'left':
      return { x, y: y + height * port.offset };
  }
}

export function findNearestPort(
  el: ShapeElement | CanvasElement,
  worldPoint: Point2D,
): { portId: string; point: Point2D; distance: number } {
  const ports = el.type === 'shape' && el.ports.length > 0 ? el.ports : DEFAULT_SHAPE_PORTS;
  let best = { portId: ports[0]!.id, point: getPortWorldPosition(el, ports[0]!.id), distance: Infinity };
  for (const port of ports) {
    const pos = getPortWorldPosition(el, port.id);
    const d = Math.hypot(pos.x - worldPoint.x, pos.y - worldPoint.y);
    if (d < best.distance) {
      best = { portId: port.id, point: pos, distance: d };
    }
  }
  return best;
}

export function resolveBindingPoint(
  binding: ConnectorBinding,
  elementsById: Map<string, CanvasElement>,
): Point2D {
  if (binding.elementId) {
    const target = elementsById.get(binding.elementId);
    if (target) {
      return getPortWorldPosition(target, binding.portId);
    }
  }
  return binding.fallbackPoint;
}

export function resolveConnectorEndpoints(
  connector: ConnectorElement,
  elementsById: Map<string, CanvasElement>,
): { start: Point2D; end: Point2D } {
  return {
    start: resolveBindingPoint(connector.startBinding, elementsById),
    end: resolveBindingPoint(connector.endBinding, elementsById),
  };
}

export function computeConnectorPoints(
  start: Point2D,
  end: Point2D,
  routing: ConnectorRouting,
  waypoints: Point2D[] = [],
): Point2D[] {
  if (waypoints.length > 0) {
    return [start, ...waypoints, end];
  }
  if (routing === 'straight') {
    return [start, end];
  }
  if (routing === 'elbow') {
    // Collapse near-aligned endpoints to a crisp straight segment with no middle kink
    if (Math.abs(end.y - start.y) < 4 || Math.abs(end.x - start.x) < 4) {
      return [start, end];
    }
    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2;
    if (Math.abs(end.x - start.x) >= Math.abs(end.y - start.y)) {
      return [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
    }
    return [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
  }
  // Curved: sample deterministic quadratic Bezier points for clean Konva & SVG rendering
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const ctrl: Point2D = {
    x: (start.x + end.x) / 2 - dy * 0.18,
    y: (start.y + end.y) / 2 + dx * 0.18,
  };
  const samples = 16;
  const pts: Point2D[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const omt = 1 - t;
    pts.push({
      x: omt * omt * start.x + 2 * omt * t * ctrl.x + t * t * end.x,
      y: omt * omt * start.y + 2 * omt * t * ctrl.y + t * t * end.y,
    });
  }
  return pts;
}

export function hitTestConnector(
  connector: ConnectorElement,
  elementsById: Map<string, CanvasElement>,
  point: Point2D,
  tolerance = 10,
): boolean {
  const { start, end } = resolveConnectorEndpoints(connector, elementsById);
  const pts = computeConnectorPoints(start, end, connector.routing, connector.waypoints);
  const tolSq = tolerance * tolerance;
  for (let i = 0; i < pts.length - 1; i++) {
    if (distanceToSegmentSquared(point, pts[i]!, pts[i + 1]!) <= tolSq) {
      return true;
    }
  }
  return false;
}
