export function formatMetricValue(val: number | string | null | undefined, label = ''): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'string') return val;
  if (Number.isNaN(val)) return '—';

  const lowLabel = label.toLowerCase();
  const isPercent = lowLabel.includes('%') || lowLabel.includes('margen') || lowLabel.includes('pct');
  const isCurrency =
    lowLabel.includes('$') ||
    lowLabel.includes('ingreso') ||
    lowLabel.includes('venta') ||
    lowLabel.includes('utilidad') ||
    lowLabel.includes('costo') ||
    lowLabel.includes('precio') ||
    lowLabel.includes('revenue') ||
    lowLabel.includes('sales') ||
    lowLabel.includes('profit');

  if (isPercent) {
    // If value is already in 0..100 range vs 0..1
    const pct = Math.abs(val) <= 1 && val !== 0 ? val * 100 : val;
    return `${pct.toFixed(1)}%`;
  }

  const abs = Math.abs(val);
  const prefix = isCurrency ? '$' : '';
  if (abs >= 1_000_000_000) {
    return `${prefix}${(val / 1_000_000_000).toFixed(2)}B`;
  }
  if (abs >= 1_000_000) {
    return `${prefix}${(val / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 10_000) {
    return `${prefix}${(val / 1_000).toFixed(1)}K`;
  }
  if (Number.isInteger(val)) {
    return `${prefix}${val.toLocaleString('es-ES')}`;
  }
  return `${prefix}${val.toLocaleString('es-ES', { maximumFractionDigits: 2 })}`;
}

export function formatAxisTick(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(0)}K`;
  return String(val);
}
