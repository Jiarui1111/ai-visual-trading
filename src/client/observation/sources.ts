import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import { ACTIVE_MARKET_PROVIDERS, MARKET_PROVIDERS, type ObservedToken, type ObservationRun } from '../../shared/observation.ts';
import { escapeHtml } from '../render/html.ts';

export function sourceLabels(token: ObservedToken): string {
  if (!token.listings?.length) return tr("mf1faca5170",{"0":(token.source)});
  return MARKET_PROVIDERS.flatMap((source) => {
    const listings = token.listings!.filter((listing) => listing.source === source);
    return listings.length ? [`${source} 1h #${Math.min(...listings.map((listing) => listing.rank))}`] : [];
  }).join(' · ');
}

export function sourceCards(run: ObservationRun | null): string {
  if (run && run.feed !== 'trending-1h') return `<div class="legacy-source-note">${(th("m68116b98ef"))}</div>`;
  return (run?.sources?.map((report) => report.source) ?? ACTIVE_MARKET_PROVIDERS).map((source) => {
    const report = run?.sources?.find((report) => report.source === source);
    const state = report?.state ?? 'pending';
    const label = { ready: tr("mc1263fe80d"), pending: tr("m517d59e833"), failed: tr("m29b3a1b57e"), not_configured: tr("m93ae902da0") }[state];
    const description = state === 'ready' ? tr("maff9f7bac1",{"0":(report!.candidateCount)})
      : state === 'not_configured' ? tr("m85de250c14") : report?.errorCode ?? tr("md34f5389b8");
    const ranking = { GeckoTerminal: tr("m7f0bab4944"), GMGN: tr("m3a36f71077"), OKX: tr("mcdb84cc356") }[source];
    const completed = report?.completedAt ? new Date(report.completedAt).toLocaleTimeString(getLocale(), { hour12: false }) : '';
    return `<div class="source-card ${(state)}"><div><strong>${(source)}</strong><span>${(th("m049eaf24ff"))}</span></div><p>${(label)}<small>${(escapeHtml(description))}</small></p><small>${(ranking)}${(completed ? ` · ${escapeHtml(completed)}` : '')}</small></div>`;
  }).join('');
}
