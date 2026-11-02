import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import { roles, workstationOrder } from '../../shared/roles.ts';
import type { Frame, RoleId, ScenarioRecord } from '../../shared/types.ts';
import { colors } from './charts.ts';
import { element, escapeHtml } from './html.ts';

export function latestRoleEvent(scenario: ScenarioRecord, index: number, role: RoleId) {
  return scenario.events.slice(0, index + 1).reverse().find((event) => event.role === role);
}

export function renderRoles(frame: Frame, scenario: ScenarioRecord, selectedRole: RoleId | null): void {
  renderOfficeRoles((id) => ({ label: frame.roleStatuses[id], active: frame.roleStatuses[id] === tr("mf420822637"),
    title: latestRoleEvent(scenario, frame.index, id)?.title ?? tr("m95ad9fea4b") }), selectedRole);
}

export function renderOfficeRoles(stateFor: (id: RoleId) => { label: string; active: boolean; title: string }, selectedRole: RoleId | null): void {
  element('agentGrid').innerHTML = roles.map((role) => {
    const state = stateFor(role.id);
    return `<button type="button" class="agent-card ${(state.active ? 'active' : '')} ${(selectedRole === role.id ? 'selected' : '')}" style="--role-color:${(colors[role.color])}" data-role="${(role.id)}" aria-label="${(th("mdb8db05304"))}${(escapeHtml(trText(role.name)))}${(th("m6320b4a872"))}"><div class="agent-top"><span class="agent-icon">${(role.icon)}</span>${(role.id)}<span class="agent-state">${(escapeHtml(state.label))}</span></div><div class="agent-sub">${(escapeHtml(trText(role.name)))} / ${(escapeHtml(trText(role.description)))}</div><div class="agent-count">${(escapeHtml(state.title))}</div><div class="agent-meter"></div></button>`;
  }).join('');
  const byId = Object.fromEntries(roles.map((role) => [role.id, role])) as Record<RoleId, (typeof roles)[number]>;
  element('workstations').innerHTML = workstationOrder.map((id) => {
    const role = byId[id];
    return `<button type="button" class="station ${(stateFor(id).active ? 'active' : '')}" style="--role-color:${(colors[role.color])}" data-role="${(id)}" aria-label="${(th("mdb8db05304"))}${(escapeHtml(trText(role.name)))}"><span class="station-avatar">${(role.icon)}</span><span class="station-body"></span><span class="station-desk"></span><span class="station-name">${(id)}</span></button>`;
  }).join('');
}
