import { roles } from '../../shared/roles.ts';
import type { Frame, RoleId, ScenarioRecord } from '../../shared/types.ts';
import { latestRoleEvent } from './roles.ts';
import { element, escapeHtml } from './html.ts';

export interface Selection {
  role: RoleId | null;
  candidate: string | null;
}

export function renderCandidates(frame: Frame, scenario: ScenarioRecord, selection: Selection): void {
  element('candidateCount').textContent = `${frame.candidates.length} 个候选`;
  element('candidateList').innerHTML = frame.candidates.length ? frame.candidates.map((candidate) => {
    const tagClass = candidate.status === '拒绝' ? 'rejected' : candidate.status === '入选' ? 'selected' : '';
    return `<button type="button" class="candidate-card" data-candidate="${escapeHtml(candidate.symbol)}" aria-label="查看${escapeHtml(candidate.symbol)}候选详情"><span><strong>${escapeHtml(candidate.symbol)}</strong><small>${escapeHtml(candidate.chain)} · ${escapeHtml(candidate.address)}</small></span><span class="tag ${tagClass}">${escapeHtml(candidate.status)}</span></button>`;
  }).join('') : '<div class="empty-copy">等待扫描产生候选代币…</div>';

  const rows: [string, string][] = [];
  if (selection.role) {
    const role = roles.find((item) => item.id === selection.role)!;
    element('selectedRoleName').textContent = `${role.id} · ${role.name}`;
    rows.push(['职责', role.description]);
    const last = latestRoleEvent(scenario, frame.index, selection.role);
    rows.push(['最近动作', last?.title ?? '本轮尚未行动']);
    if (last) rows.push(['处理结果', last.description]);
  } else if (selection.candidate) {
    const candidate = frame.candidates.find((item) => item.symbol === selection.candidate);
    element('selectedRoleName').textContent = `${selection.candidate} · 候选详情`;
    if (candidate) {
      rows.push(['链与合约', `${candidate.chain} / ${candidate.address}`]);
      rows.push(['当前状态', candidate.status]);
      rows.push(['判断原因', candidate.reason]);
    }
  } else {
    element('selectedRoleName').textContent = '点击工位查看角色';
  }
  Object.entries(frame.evidence).forEach(([key, value]) => rows.push([key, value]));
  element('evidenceList').innerHTML = rows.length ? rows.map(([key, value]) => `<div class="evidence-row ${value.includes('低于') ? 'danger' : ''}"><span>${escapeHtml(key)}</span><strong>${escapeHtml(value)}</strong></div>`).join('') : '<div class="empty-copy">本轮审查尚未开始。点击角色可了解其职责。</div>';
}
