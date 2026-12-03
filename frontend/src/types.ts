export interface ReportTheme {
  name: string;
  dataColors: string[];
  background: string;
  foreground: string;
  tableAccent: string;
}

export interface FieldBinding {
  queryRef: string;
  table: string | null;
  column: string | null;
  measure: string | null;
  aggregation: string | null;
  displayName: string;
}

export interface TextRun {
  text: string;
  fontSize?: string;
  fontWeight?: string;
  fontStyle?: string;
  color?: string;
  fontFamily?: string;
}

export interface TextParagraph {
  horizontalTextAlignment?: string;
  runs: TextRun[];
}

export type DataLabelMode = 'none' | 'value' | 'percent' | 'both';

export interface VisualConfig {
  id: string;
  visualType: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  title: string | null;
  showTitle: boolean;
  subtitle: string | null;
  background: string | null;
  showBackground: boolean;
  showBorder: boolean;
  borderColor: string | null;
  bindings: Record<string, FieldBinding[]>;
  paragraphs: TextParagraph[];
  imageName: string | null;
  filters: unknown[];
  dataLabelMode?: DataLabelMode;
}

export interface ReportPage {
  id: string;
  displayName: string;
  ordinal: number;
  width: number;
  height: number;
  background: string;
  filters: unknown[];
  visuals: VisualConfig[];
}

export interface TableSummary {
  name: string;
  rowCount: number;
  columns: { name: string; dtype: string }[];
}

export interface ReportModel {
  hasDataModel: boolean;
  engine: string | null;
  error: string | null;
  tableSummaries: TableSummary[];
  relationships: Record<string, unknown>[];
  measures: Record<string, unknown>[];
  powerQuery: Record<string, unknown>[];
}

export interface PbixReport {
  reportId: string;
  filename: string;
  theme: ReportTheme;
  images: Record<string, string>;
  pages: ReportPage[];
  reportFilters: unknown[];
  model: ReportModel;
}

export interface ActiveFilter {
  id: string;
  table: string;
  column: string;
  values: string[];
  sourceVisualId?: string;
  label?: string;
}

export interface VisualDataResult {
  kind: 'static' | 'slicer' | 'kpi' | 'chart' | 'table' | 'empty' | 'no_data' | 'error';
  message?: string;
  // slicer
  table?: string;
  column?: string;
  displayName?: string;
  options?: string[];
  // kpi
  items?: { label: string; value: number | string | null }[];
  // chart
  categoryTable?: string | null;
  categoryColumn?: string | null;
  series?: string[];
  data?: Record<string, unknown>[];
  // table
  columns?: { key: string; isNumeric: boolean; table?: string; column?: string }[];
  rows?: Record<string, unknown>[];
  totalRows?: number;
}
