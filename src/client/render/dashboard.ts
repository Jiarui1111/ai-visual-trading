import { formatMoney } from '../../shared/replay.ts';
import type { Frame, ScenarioRecord } from '../../shared/types.ts';
import { renderActivity } from './activity.ts';
import { renderCandidates, type Selection } from './candidates.ts';
import { chartSvg, colors } from './charts.ts';
import { element } from './html.ts';
import { renderRoles } from './roles.ts';

export interface PlaybackState {
  playing: boolean;
  speed: number;
}

export function renderDashboard(frame: Frame, scenario: ScenarioRecord, selection: Selection, playback: PlaybackState): void {
  element('marketChainLabel').textContent = `MARKET / ${scenario.market.chain.toUpperCase()}`;
  element('screenSymbol').textContent = `${scenario.market.symbol} / ${scenario.market.chain.toUpperCase()}`;
  element('openingBalance').textContent = formatMoney(scenario.openingBalance);
  element('timelineStart').textContent = `${scenario.events[0].time} 开始`;
  element('timelineEnd').textContent = `${scenario.events.at(-1)!.time} 复盘`;
  element('clock').textContent = frame.time;
  element('phaseLabel').textContent = frame.phase;
  element('screenPrice').textContent = `$${frame.price.toFixed(3)}`;
  element('screenStatus').textContent = frame.phase;
  element('topEquity').textContent = formatMoney(frame.equity);
  element('topPnl').textContent = `${frame.realizedPnl >= 0 ? '+' : '−'}${formatMoney(Math.abs(frame.realizedPnl))}`;
  element('balanceBig').textContent = formatMoney(frame.equity);
  const delta = frame.equity - scenario.openingBalance;
  element('balanceDelta').textContent = `${delta >= 0 ? '＋' : '−'}${formatMoney(Math.abs(delta))} / ${delta >= 0 ? '＋' : '−'}${Math.abs(delta / scenario.openingBalance * 100).toFixed(2)}%`;
  element('marketChart').innerHTML = chartSvg(frame.priceHistory, colors.pink, { grid: true, fill: false, endpoint: true, gradientId: 'marketFill' });
  element('equityChart').innerHTML = chartSvg(frame.equityHistory, colors.green, { grid: true, fill: true, endpoint: true, gradientId: 'equityFill' });
  renderRoles(frame, scenario, selection.role);
  renderCandidates(frame, scenario, selection);
  renderActivity(frame);

  const timeline = element('timeline') as HTMLInputElement;
  timeline.max = String(scenario.events.length - 1);
  timeline.value = String(frame.index);
  timeline.style.background = `linear-gradient(90deg,#f066ab ${frame.index / Math.max(scenario.events.length - 1, 1) * 100}%,#504356 0)`;
  element('timelineNow').textContent = `${frame.time} / ${scenario.events.length} 个事件`;
  element('topProgress').textContent = `${String(frame.index + 1).padStart(2, '0')} / ${scenario.events.length}`;
  element('playIcon').textContent = playback.playing ? 'Ⅱ' : '▶';
  element('playText').textContent = playback.playing ? '暂停' : '播放';
  element('playBtn').setAttribute('aria-label', playback.playing ? '暂停播放' : '开始播放');
  element('speedBtn').textContent = `${playback.speed}×`;
}
