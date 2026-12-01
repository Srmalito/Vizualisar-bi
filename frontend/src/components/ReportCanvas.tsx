import React, { useEffect, useRef, useState } from 'react';
import type { ActiveFilter, ReportPage, ReportTheme, VisualDataResult } from '../types';
import { VisualRenderer } from './VisualRenderer';

interface ReportCanvasProps {
  page: ReportPage;
  visualsData: Record<string, VisualDataResult>;
  theme: ReportTheme;
  images: Record<string, string>;
  zoomMode: 'fit' | number;
  loading: boolean;
  activeFilters: ActiveFilter[];
  onToggleFilter: (table: string, column: string, value: string, sourceVisualId: string, multi?: boolean) => void;
  onClearVisualFilter: (sourceVisualId: string) => void;
}

export const ReportCanvas: React.FC<ReportCanvasProps> = ({
  page,
  visualsData,
  theme,
  images,
  zoomMode,
  loading,
  activeFilters,
  onToggleFilter,
  onClearVisualFilter,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const padding = 36;
      const availW = Math.max(200, el.clientWidth - padding);
      const availH = Math.max(200, el.clientHeight - padding);
      const scaleW = availW / page.width;
      const scaleH = availH / page.height;
      setFitScale(Math.min(scaleW, scaleH, 1.35));
    };

    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [page.width, page.height]);

  const scale = zoomMode === 'fit' ? fitScale : zoomMode;

  return (
    <div
      ref={containerRef}
      className="flex-1 overflow-auto bg-slate-200/80 flex items-center justify-center p-4 relative"
    >
      <div
        style={{
          width: `${page.width * scale}px`,
          height: `${page.height * scale}px`,
          position: 'relative',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: `${page.width}px`,
            height: `${page.height}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            backgroundColor: page.background || '#F5F7FA',
          }}
          className="relative rounded-lg shadow-xl border border-slate-300/70 overflow-hidden"
        >
          {page.visuals.map((visual) => (
            <VisualRenderer
              key={visual.id}
              visual={visual}
              data={visualsData[visual.id]}
              theme={theme}
              images={images}
              activeFilters={activeFilters}
              onToggleFilter={onToggleFilter}
              onClearVisualFilter={onClearVisualFilter}
            />
          ))}

          {loading && (
            <div className="absolute inset-0 bg-white/35 backdrop-blur-[1px] flex items-center justify-center z-[2000] pointer-events-none">
              <div className="bg-slate-900/85 text-white text-xs font-medium px-3.5 py-2 rounded-full shadow-lg flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                Actualizando visuales...
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
