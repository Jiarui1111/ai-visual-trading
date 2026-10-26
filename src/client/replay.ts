import { getFrame } from '../shared/replay.ts';
import type { RoleId, ScenarioRecord } from '../shared/types.ts';
import { loadScenario } from './data/loadScenario.ts';
import { renderDashboard } from './render/dashboard.ts';
import { element } from './render/html.ts';

let scenario: ScenarioRecord;
let currentIndex = 0;
let playing = true;
let speed = 1;
let timer: ReturnType<typeof setInterval> | null = null;
let selectedRole: RoleId | null = null;
let selectedCandidate: string | null = null;

element('observationControls').hidden = true;
element('sourceStatuses').hidden = true;
element('observationSummary').hidden = true;
element('accountPanel').hidden = false;
element('playbackBar').hidden = false;
element('clockLabel').textContent = 'SCENARIO TIME';
element('deskStatus').textContent = '示例数据回放 · 单币工作流';
element('topValueLabel').textContent = '账户权益';
element('topResultLabel').textContent = '已实现收益';
element('topProgressLabel').textContent = '场景进度';
element('modeDescription').textContent = '本页代币、价格与成交均为示例数据 · 与后台观察记录独立';

function render(): void {
  renderDashboard(getFrame(scenario, currentIndex), scenario, {
    role: selectedRole,
    candidate: selectedCandidate,
  }, { playing, speed });
}

function stopTimer(): void {
  if (timer !== null) clearInterval(timer);
  timer = null;
}

function startTimer(): void {
  stopTimer();
  if (!playing) return;
  timer = setInterval(() => {
    if (currentIndex < scenario.events.length - 1) {
      currentIndex += 1;
      render();
    } else {
      playing = false;
      stopTimer();
      render();
    }
  }, 1900 / speed);
}

function seek(index: number): void {
  currentIndex = Math.max(0, Math.min(scenario.events.length - 1, index));
  render();
  if (playing) startTimer();
}

function bindControls(): void {
  element('timeline').addEventListener('input', (event) => seek(Number((event.target as HTMLInputElement).value)));
  element('prevBtn').addEventListener('click', () => seek(currentIndex - 1));
  element('nextBtn').addEventListener('click', () => seek(currentIndex + 1));
  element('restartBtn').addEventListener('click', () => { playing = true; seek(0); });
  element('playBtn').addEventListener('click', () => {
    if (!playing && currentIndex === scenario.events.length - 1) currentIndex = 0;
    playing = !playing;
    render();
    if (playing) startTimer(); else stopTimer();
  });
  element('speedBtn').addEventListener('click', () => {
    speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
    render();
    if (playing) startTimer();
  });
  for (const containerId of ['agentGrid', 'workstations']) {
    element(containerId).addEventListener('click', (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLButtonElement>('[data-role]');
      if (!button) return;
      selectedRole = button.dataset.role as RoleId;
      selectedCandidate = null;
      render();
    });
  }
  element('candidateList').addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('[data-candidate]');
    if (!button) return;
    selectedCandidate = button.dataset.candidate ?? null;
    selectedRole = null;
    render();
  });
}

try {
  scenario = await loadScenario();
  element('modeLabel').textContent = scenario.label;
  bindControls();
  render();
  startTimer();
} catch (error) {
  element('eventTitle').textContent = '回放数据暂时不可用';
  element('eventDescription').textContent = error instanceof Error ? error.message : '请稍后重试';
  element('modeLabel').textContent = '示例数据未加载';
  console.error(error);
}
