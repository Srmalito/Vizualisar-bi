import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import type { PbixReport, ReportPage } from '../types';

export interface SavedTemplate {
  id: string;
  name: string;
  savedAt: string;
  pages: ReportPage[];
}

const STORAGE_KEY = 'visor_bi_templates_v1';

async function captureCanvasDataUrl(el: HTMLElement, width: number, height: number): Promise<string> {
  // Temporarily neutralize CSS scale transform so export is always full-resolution 1280x720
  return toPng(el, {
    width,
    height,
    pixelRatio: 2,
    cacheBust: true,
    style: {
      transform: 'none',
      transformOrigin: 'top left',
    },
  });
}

export async function exportCanvasToPng(
  el: HTMLElement,
  width: number,
  height: number,
  filenameBase: string
): Promise<void> {
  const dataUrl = await captureCanvasDataUrl(el, width, height);
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `${filenameBase}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function exportCanvasToPdf(
  el: HTMLElement,
  width: number,
  height: number,
  filenameBase: string
): Promise<void> {
  const dataUrl = await captureCanvasDataUrl(el, width, height);
  const orientation = width >= height ? 'landscape' : 'portrait';
  const pdf = new jsPDF({
    orientation,
    unit: 'px',
    format: [width, height],
  });
  pdf.addImage(dataUrl, 'PNG', 0, 0, width, height);
  pdf.save(`${filenameBase}.pdf`);
}

export function loadSavedTemplates(): SavedTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTemplateToStorage(name: string, pages: ReportPage[]): SavedTemplate[] {
  const current = loadSavedTemplates();
  const next: SavedTemplate[] = [
    {
      id: `tpl_${Date.now().toString(36)}`,
      name: name.trim() || 'Plantilla sin nombre',
      savedAt: new Date().toISOString(),
      pages,
    },
    ...current.filter((t) => t.name.toLowerCase() !== name.trim().toLowerCase()),
  ].slice(0, 20);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function deleteSavedTemplate(id: string): SavedTemplate[] {
  const next = loadSavedTemplates().filter((t) => t.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function downloadTemplateJson(name: string, pages: ReportPage[]): void {
  const payload = {
    version: 1,
    name,
    savedAt: new Date().toISOString(),
    pages,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[^a-zA-Z0-9_-]/g, '_')}_plantilla.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Remaps table names inside a template's visual bindings to the current report's tables
 * when a saved template from e.g. "DATA" is applied to a new Excel sheet named "Sheet1".
 */
export function remapTemplatePagesToReport(
  templatePages: ReportPage[],
  report: PbixReport
): ReportPage[] {
  const availableTables = report.model.tableSummaries.map((t) => t.name);
  if (availableTables.length === 0) return templatePages;
  const primaryTable = availableTables[0];
  const tableSet = new Set(availableTables);

  return templatePages.map((page) => ({
    ...page,
    visuals: page.visuals.map((v) => {
      const nextBindings: typeof v.bindings = {};
      for (const [role, items] of Object.entries(v.bindings || {})) {
        nextBindings[role] = items.map((b) => {
          if (b.table && !tableSet.has(b.table)) {
            return {
              ...b,
              table: primaryTable,
              queryRef: b.queryRef.replace(b.table, primaryTable),
            };
          }
          return b;
        });
      }
      return { ...v, bindings: nextBindings };
    }),
  }));
}
