import { roles } from './roles.ts';
import type { Candidate, ChartPoint, Frame, OrderRecord, Position, RoleId, RoleStatus, ScenarioRecord } from './types.ts';

const roundMoney = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

export function formatMoney(value: number): string {
  return '$' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function getFrame(scenario: ScenarioRecord, requestedIndex: number): Frame {
  if (scenario.events.length === 0) throw new Error('回放情景缺少事件');
  const numericIndex = Number.isFinite(requestedIndex) ? Math.trunc(requestedIndex) : 0;
  const index = Math.max(0, Math.min(scenario.events.length - 1, numericIndex));
  let balance = scenario.openingBalance;
  let position: Position | null = null;
  let realizedPnl = 0;
  const orders: OrderRecord[] = [];
  const candidates: Candidate[] = [];
  const evidence: Record<string, string> = {};
  const roleStatuses = Object.fromEntries(roles.map((role) => [role.id, '待命'])) as Record<RoleId, RoleStatus>;
  const equityHistory: ChartPoint[] = [];

  for (let i = 0; i <= index; i += 1) {
    const event = scenario.events[i];
    if (event.candidates) candidates.push(...event.candidates.map((candidate) => ({ ...candidate })));
    if (event.candidateUpdate) {
      const candidate = candidates.find((item) => item.symbol === event.candidateUpdate?.symbol);
      if (candidate) Object.assign(candidate, event.candidateUpdate);
    }
    if (event.evidence) Object.assign(evidence, event.evidence);
    if (event.role) roleStatuses[event.role] = '已完成';
    if (event.buy) {
      if (position) throw new Error('已有持仓时不能再次买入');
      const { symbol, quantity, price, fee } = event.buy;
      balance = roundMoney(balance - quantity * price - fee);
      position = { symbol, quantity, entryPrice: price, entryFee: fee };
      orders.push({ side: '买入', symbol, quantity, price, fee, time: event.time });
    }
    if (event.sell) {
      if (!position || position.symbol !== event.sell.symbol || position.quantity !== event.sell.quantity) {
        throw new Error('卖出记录与当前持仓不一致');
      }
      const { symbol, quantity, price, fee } = event.sell;
      balance = roundMoney(balance + quantity * price - fee);
      realizedPnl = roundMoney(balance - scenario.openingBalance);
      position = null;
      orders.push({ side: '卖出', symbol, quantity, price, fee, time: event.time });
    }
    equityHistory.push({ time: event.time, value: roundMoney(balance + (position?.quantity ?? 0) * event.price) });
  }

  const event = scenario.events[index];
  if (event.role) roleStatuses[event.role] = '工作中';
  return {
    ...event,
    index, balance, position, realizedPnl, orders, candidates, evidence, roleStatuses,
    equity: equityHistory.at(-1)!.value,
    equityHistory,
    priceHistory: scenario.events.slice(0, index + 1).map(({ time, price }) => ({ time, value: price })),
    activity: scenario.events.slice(0, index + 1).map(({ time, role, title, description }) => ({ time, role, title, description })),
  };
}
