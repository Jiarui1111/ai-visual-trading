import { roles, workstationOrder } from '../../shared/roles.ts';
import type { Frame, RoleId, ScenarioRecord } from '../../shared/types.ts';
import { colors } from './charts.ts';
import { element, escapeHtml } from './html.ts';

export function latestRoleEvent(scenario: ScenarioRecord, index: number, role: RoleId) {
  return scenario.events.slice(0, index + 1).reverse().find((event) => event.role === role);
}

export function renderRoles(frame: Frame, scenario: ScenarioRecord, selectedRole: RoleId | null): void {
  element('agentGrid').innerHTML = roles.map((role) => {
    const state = frame.roleStatuses[role.id];
    const last = latestRoleEvent(scenario, frame.index, role.id);
    return `<button type="button" class="agent-card ${state === '工作中' ? 'active' : ''} ${selectedRole === role.id ? 'selected' : ''}" style="--role-color:${colors[role.color]}" data-role="${role.id}" aria-label="查看${role.name}状态"><div class="agent-top"><span class="agent-icon">${role.icon}</span>${role.id}<span class="agent-state">${state}</span></div><div class="agent-sub">${role.name} / ${escapeHtml(role.description)}</div><div class="agent-count">${escapeHtml(last?.title ?? '等待本轮任务')}</div><div class="agent-meter"></div></button>`;
  }).join('');
  const byId = Object.fromEntries(roles.map((role) => [role.id, role])) as Record<RoleId, (typeof roles)[number]>;
  element('workstations').innerHTML = workstationOrder.map((id) => {
    const role = byId[id];
    return `<button type="button" class="station ${frame.roleStatuses[id] === '工作中' ? 'active' : ''}" style="--role-color:${colors[role.color]}" data-role="${id}" aria-label="查看${role.name}"><span class="station-avatar">${role.icon}</span><span class="station-body"></span><span class="station-desk"></span><span class="station-name">${id}</span></button>`;
  }).join('');
}
