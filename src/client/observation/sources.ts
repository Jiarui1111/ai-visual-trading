import { ACTIVE_MARKET_PROVIDERS, MARKET_PROVIDERS, type ObservedToken, type ObservationRun } from '../../shared/observation.ts';
import { escapeHtml } from '../render/html.ts';

export function sourceLabels(token: ObservedToken): string {
  if (!token.listings?.length) return `历史快照 · ${token.source}`;
  return MARKET_PROVIDERS.flatMap((source) => {
    const listings = token.listings!.filter((listing) => listing.source === source);
    return listings.length ? [`${source} 1h #${Math.min(...listings.map((listing) => listing.rank))}`] : [];
  }).join(' · ');
}

export function sourceCards(run: ObservationRun | null): string {
  if (run && run.feed !== 'trending-1h') return '<div class="legacy-source-note">历史新池扫描记录 · 未记录热门榜窗口和排名</div>';
  return (run?.sources?.map((report) => report.source) ?? ACTIVE_MARKET_PROVIDERS).map((source) => {
    const report = run?.sources?.find((report) => report.source === source);
    const state = report?.state ?? 'pending';
    const label = { ready: '已获取', pending: '等待获取', failed: '获取失败', not_configured: '尚未连接' }[state];
    const description = state === 'ready' ? `${report!.candidateCount} 个候选`
      : state === 'not_configured' ? '需要配置接入凭证' : report?.errorCode ?? '后台正在读取';
    const ranking = { GeckoTerminal: '平台热门池排序', GMGN: '1h 成交量排序', OKX: '平台热度评分排序' }[source];
    const completed = report?.completedAt ? new Date(report.completedAt).toLocaleTimeString('zh-CN', { hour12: false }) : '';
    return `<div class="source-card ${state}"><div><strong>${source}</strong><span>1h 热门</span></div><p>${label}<small>${escapeHtml(description)}</small></p><small>${ranking}${completed ? ` · ${escapeHtml(completed)}` : ''}</small></div>`;
  }).join('');
}
