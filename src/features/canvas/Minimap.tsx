import { useMemo } from 'react';
import { getElementBBox, unionBoxes } from '@/core/geometry';
import { useCanvasStore } from './canvasStore';

export function Minimap() {
  const elements = useCanvasStore((s) => s.elements);
  const activePageId = useCanvasStore((s) => s.activePageId);
  const camera = useCanvasStore((s) => s.camera);
  const setCamera = useCanvasStore((s) => s.setCamera);

  const pageEls = useMemo(
    () => elements.filter((e) => e.pageId === activePageId && e.visible),
    [elements, activePageId],
  );

  const bounds = useMemo(() => {
    const merged = unionBoxes(pageEls.map(getElementBBox));
    if (!merged) return [0, 0, 1200, 800] as const;
    const pad = 120;
    return [
      Math.min(0, merged[0] - pad),
      Math.min(0, merged[1] - pad),
      Math.max(1200, merged[2] + pad),
      Math.max(800, merged[3] + pad),
    ] as const;
  }, [pageEls]);

  const mapW = 168;
  const mapH = 108;
  const worldW = Math.max(1, bounds[2] - bounds[0]);
  const worldH = Math.max(1, bounds[3] - bounds[1]);
  const scale = Math.min(mapW / worldW, mapH / worldH);

  const vpW = (typeof window !== 'undefined' ? window.innerWidth : 1200) / camera.zoom;
  const vpH = (typeof window !== 'undefined' ? window.innerHeight - 96 : 700) / camera.zoom;
  const vpX = -camera.x / camera.zoom;
  const vpY = -camera.y / camera.zoom;

  const handleJump = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const worldX = bounds[0] + clickX / scale;
    const worldY = bounds[1] + clickY / scale;
    const screenW = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const screenH = typeof window !== 'undefined' ? window.innerHeight - 96 : 700;
    setCamera({
      ...camera,
      x: screenW / 2 - worldX * camera.zoom,
      y: screenH / 2 - worldY * camera.zoom,
    });
  };

  return (
    <div
      aria-label="Canvas minimap"
      data-testid="canvas-minimap"
      className="absolute bottom-3 right-3 z-20 overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 p-1.5 shadow-[var(--shadow-float)]"
    >
      <svg
        width={mapW}
        height={mapH}
        onClick={handleJump}
        className="block cursor-pointer rounded bg-[var(--bg-canvas)]"
      >
        {pageEls.map((el) => {
          if (el.type === 'connector') return null;
          const b = getElementBBox(el);
          return (
            <rect
              key={el.id}
              x={(b[0] - bounds[0]) * scale}
              y={(b[1] - bounds[1]) * scale}
              width={Math.max(2, (b[2] - b[0]) * scale)}
              height={Math.max(2, (b[3] - b[1]) * scale)}
              fill={el.type === 'frame' ? 'rgba(148,163,184,0.22)' : el.style.strokeColor}
              opacity={el.type === 'frame' ? 0.5 : 0.85}
              rx={1}
            />
          );
        })}
        <rect
          x={(vpX - bounds[0]) * scale}
          y={(vpY - bounds[1]) * scale}
          width={Math.max(8, vpW * scale)}
          height={Math.max(8, vpH * scale)}
          fill="rgba(37, 99, 235, 0.14)"
          stroke="#60a5fa"
          strokeWidth={1.2}
        />
      </svg>
    </div>
  );
}
