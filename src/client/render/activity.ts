import type { Frame } from '../../shared/types.ts';
import { formatMoney } from '../../shared/replay.ts';
import { element, escapeHtml } from './html.ts';

export function renderActivity(frame: Frame): void {
  element('activeRoleTag').textContent = frame.role ?? 'SYSTEM';
  element('eventTitle').textContent = frame.title;
  element('eventDescription').textContent = frame.description;
  element('eventCount').textContent = `${frame.activity.length} 条事件`;
  element('activityList').innerHTML = [...frame.activity].reverse().map((event) => `<div class="activity-row"><time>${escapeHtml(event.time)}</time><b>${escapeHtml(event.role ?? '系统')}</b><span title="${escapeHtml(event.title)}">${escapeHtml(event.title)}</span></div>`).join('');
  element('orderCount').textContent = `${frame.orders.length} 笔`;
  element('orderList').innerHTML = frame.orders.length ? [...frame.orders].reverse().map((order) => `<div class="order-row ${order.side === '卖出' ? 'sell' : ''}"><span>${escapeHtml(order.time)} · ${order.side} ${order.quantity} ${escapeHtml(order.symbol)}</span><strong>${formatMoney(order.quantity * order.price)} · 费 ${formatMoney(order.fee)}</strong></div>`).join('') : '<div class="order-empty">本轮暂无模拟成交</div>';
}
