import type { ChartPoint } from '../../shared/types.ts';

export const colors = {
  pink: '#f263a8', blue: '#53a7ef', white: '#f3eef7', coral: '#ff758f',
  green: '#48d4a8', yellow: '#f4b94c', purple: '#ad86ef',
} as const;

interface ChartOptions {
  grid?: boolean;
  fill?: boolean;
  endpoint?: boolean;
  gradientId: string;
}

export function chartSvg(points: ChartPoint[], color: string, options: ChartOptions): string {
  if (points.length === 0) return '';
  const { grid = true, fill = true, endpoint = false, gradientId } = options;
  const width = 600;
  const height = 126;
  const padding = 9;
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = Math.max(high - low, Math.abs(high) * .006, .001);
  const min = low - span * .22;
  const max = high + span * .22;
  const x = (index: number) => padding + index * (width - padding * 2) / Math.max(points.length - 1, 1);
  const y = (value: number) => height - padding - (value - min) / (max - min) * (height - padding * 2);
  const coords = points.map((point, index) => [x(index), y(point.value)]);
  const path = coords.map(([px, py], index) => `${index ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  const last = coords.at(-1)!;
  const area = `${path} L${last[0].toFixed(1)} ${height} L${coords[0][0].toFixed(1)} ${height} Z`;
  const gridLines = grid ? [26, 63, 100].map((gy) => `<line x1="0" y1="${gy}" x2="600" y2="${gy}" stroke="#ffffff" stroke-opacity=".07" stroke-dasharray="3 5" />`).join('') : '';
  const endpointMarkup = endpoint ? `<circle cx="${last[0]}" cy="${last[1]}" r="4" fill="${color}" stroke="#101520" stroke-width="2" />` : '';
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="从场景开始到当前事件的走势"><defs><linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity=".3"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>${gridLines}${fill ? `<path d="${area}" fill="url(#${gradientId})"/>` : ''}<path d="${path}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>${endpointMarkup}</svg>`;
}
