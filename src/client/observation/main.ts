import type { ObservationRun, ObservationSnapshot } from '../../shared/observation.ts';
import { isObservationRun, isObservationSnapshot } from '../../shared/observationValidation.ts';
import type { RoleId } from '../../shared/types.ts';
import { roles } from '../../shared/roles.ts';
import { element } from '../render/html.ts';
import { displayTime, renderObservation } from './render.ts';

let snapshot: ObservationSnapshot = { mode: 'observation', chain: 'solana', intervalSeconds: 600, nextRunAt: null,
  running: false, judgeConfigured: false, latestRun: null, runs: [] };
let displayedRun: ObservationRun | null = null;
const selection: { role: RoleId | null; candidate: string | null; runId: string } = { role: null, candidate: null, runId: '' };
let version = 0;
let request: AbortController | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let stopped = false;

const render = () => renderObservation(snapshot, displayedRun, selection);

async function refresh(): Promise<void> {
  const current = ++version;
  request?.abort();
  if (timer) clearTimeout(timer);
  const controller = new AbortController();
  request = controller;
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
  try {
    const response = await fetch('/api/observation', { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body: unknown = await response.json();
    if (!isObservationSnapshot(body)) throw new Error('观察数据格式不正确');
    let run = body.latestRun;
    if (selection.runId) {
      const archivedResponse = await fetch(`/api/observation/runs/${encodeURIComponent(selection.runId)}`, { signal });
      if (!archivedResponse.ok) throw new Error(`历史记录 HTTP ${archivedResponse.status}`);
      const archived: unknown = await archivedResponse.json();
      if (!isObservationRun(archived)) throw new Error('历史记录格式不正确');
      run = archived;
    }
    if (current !== version || stopped) return;
    snapshot = body;
    displayedRun = run;
    render();
    element('connectionBanner').hidden = true;
    element('syncStatus').textContent = `已同步 ${displayTime(new Date().toISOString())} · 每 5 秒更新`;
  } catch (error) {
    if (current !== version || controller.signal.aborted || stopped) return;
    element('connectionBanner').hidden = false;
    element('connectionBanner').textContent = `无法更新后台记录：${error instanceof Error ? error.message : '连接失败'}。${displayedRun ? '当前画面保留上次记录。' : '等待服务连接。'}`;
    element('syncStatus').textContent = '连接中断，将自动重试';
  } finally {
    if (current === version && !stopped) { request = null; timer = setTimeout(() => { void refresh(); }, 5000); }
  }
}

element('refreshObservation').addEventListener('click', () => { void refresh(); });
element('runSelect').addEventListener('change', (event) => {
  selection.runId = (event.target as HTMLSelectElement).value;
  selection.candidate = null;
  selection.role = null;
  displayedRun = null;
  render();
  void refresh();
});
for (const container of ['agentGrid', 'workstations']) element(container).addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const role = event.target.closest<HTMLButtonElement>('[data-role]')?.dataset.role;
  if (!roles.some((definition) => definition.id === role)) return;
  selection.role = role as RoleId;
  render();
});
element('candidateList').addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const id = event.target.closest<HTMLButtonElement>('[data-candidate]')?.dataset.candidate;
  if (!id) return;
  selection.candidate = id;
  selection.role = null;
  render();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !stopped) void refresh(); });
window.addEventListener('pagehide', () => { stopped = true; request?.abort(); if (timer) clearTimeout(timer); });
window.addEventListener('pageshow', (event) => {
  if (event.persisted) { stopped = false; void refresh(); }
});
render();
void refresh();
