import type { ScenarioRecord } from '../../shared/types.ts';

function isScenarioRecord(value: unknown): value is ScenarioRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<ScenarioRecord>;
  return record.kind === 'sample_replay'
    && typeof record.label === 'string'
    && typeof record.market?.symbol === 'string'
    && typeof record.market?.chain === 'string'
    && typeof record.openingBalance === 'number'
    && Number.isFinite(record.openingBalance)
    && Array.isArray(record.events)
    && record.events.length > 0
    && record.events.every((event) => typeof event.time === 'string'
      && typeof event.title === 'string'
      && typeof event.description === 'string'
      && typeof event.price === 'number'
      && Number.isFinite(event.price));
}

export async function loadScenario(): Promise<ScenarioRecord> {
  const response = await fetch('/api/scenarios/office-shift');
  if (!response.ok) throw new Error(`回放数据读取失败：HTTP ${response.status}`);
  const payload: unknown = await response.json();
  if (!isScenarioRecord(payload)) throw new Error('回放数据格式不正确');
  return payload;
}
