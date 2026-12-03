import type { ActiveFilter, PbixReport, VisualConfig, VisualDataResult } from './types';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export async function uploadPbixFile(file: File): Promise<PbixReport> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(apiUrl('/api/upload'), {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Error al subir archivo' }));
    throw new Error(err.detail || 'Error al subir archivo');
  }
  return res.json();
}

export async function loadDemoPbix(): Promise<PbixReport> {
  const res = await fetch(apiUrl('/api/demo'), { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Error al cargar demo' }));
    throw new Error(err.detail || 'Error al cargar demo');
  }
  return res.json();
}

export async function queryReportPage(
  reportId: string,
  pageId: string,
  filters: ActiveFilter[],
  visualsOverride?: VisualConfig[]
): Promise<{ pageId: string; visuals: Record<string, VisualDataResult> }> {
  const res = await fetch(apiUrl(`/api/reports/${encodeURIComponent(reportId)}/query`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pageId,
      filters: filters.map((f) => ({
        table: f.table,
        column: f.column,
        values: f.values,
        sourceVisualId: f.sourceVisualId,
      })),
      ...(visualsOverride ? { visualsOverride } : {}),
    }),
  });
  if (!res.ok) {
    throw new Error('Error consultando datos de la página');
  }
  return res.json();
}

export async function fetchTablePreview(
  reportId: string,
  tableName: string
): Promise<{ table: string; totalRows: number; columns: string[]; rows: Record<string, unknown>[] }> {
  const res = await fetch(
    apiUrl(`/api/reports/${encodeURIComponent(reportId)}/tables/${encodeURIComponent(tableName)}?limit=200`)
  );
  if (!res.ok) {
    throw new Error('Error cargando tabla');
  }
  return res.json();
}

export async function exportFilteredData(
  reportId: string,
  filters: ActiveFilter[],
  format: 'xlsx' | 'csv',
  fallbackFilename: string
): Promise<void> {
  const res = await fetch(
    apiUrl(`/api/reports/${encodeURIComponent(reportId)}/export?format=${format}`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filters: filters.map((f) => ({
          table: f.table,
          column: f.column,
          values: f.values,
          sourceVisualId: f.sourceVisualId,
        })),
      }),
    }
  );
  if (!res.ok) {
    throw new Error('Error al exportar los datos filtrados');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fallbackFilename}_filtrado.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
