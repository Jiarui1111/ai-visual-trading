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

export function renderOfficeRoles(stateFor: (id: RoleId) => { label: string; active: boolean; title: string; spotlight?: boolean }, selectedRole: RoleId | null, live = false): void {
  element('agentGrid').innerHTML = roles.map((role) => {
    const state = stateFor(role.id);
    return `<button type="button" class="agent-card ${(state.active ? 'active' : '')} ${(selectedRole === role.id ? 'selected' : '')}" style="--role-color:${(colors[role.color])}" data-role="${(role.id)}" aria-label="${(th("mdb8db05304"))}${(escapeHtml(trText(role.name)))}${(th("m6320b4a872"))}"><div class="agent-top"><span class="agent-icon">${(role.icon)}</span>${(role.id)}<span class="agent-state">${(escapeHtml(state.label))}</span></div><div class="agent-sub">${(escapeHtml(trText(role.name)))} / ${(escapeHtml(trText(role.description)))}</div><div class="agent-count">${(escapeHtml(state.title))}</div><div class="agent-meter"></div></button>`;
  }).join('');
  const byId = Object.fromEntries(roles.map((role) => [role.id, role])) as Record<RoleId, (typeof roles)[number]>;
  element('workstations').innerHTML = workstationOrder.map((id, index) => {
    const role = byId[id];
    const state = stateFor(id);
    const hasNote = state.active || state.spotlight;
    const thought = hasNote ? `<span class="station-thought" title="${escapeHtml(state.title)}"><small>${escapeHtml(state.label)}</small>${escapeHtml(state.title)}</span>` : '';
    const label = `${th("mdb8db05304")}${trText(role.name)} · ${state.label}${hasNote ? ` · ${state.title}` : ''}`;
    return `<button type="button" class="station ${(state.active ? 'active' : '')} ${state.spotlight && !state.active ? 'spotlight' : ''}" style="--role-color:${(colors[role.color])};--agent-delay:${(index * 0.31).toFixed(2)}s" data-role="${(id)}" data-work-state="${state.active ? 'active' : 'idle'}" aria-label="${escapeHtml(label)}">${thought}<span class="station-avatar">${(role.icon)}</span><span class="station-body"></span><span class="station-desk"></span><span class="station-name">${(id)}</span></button>`;
  }).join('');
  renderSignalNetwork(live, workstationOrder);
}

let signalResizeObserver: ResizeObserver | null = null;
let observedSignalScene: HTMLElement | null = null;
let signalFrame = 0;

function renderSignalNetwork(live: boolean, routeRoles: RoleId[]): void {
  const scene = document.querySelector<HTMLElement>('.office-scene');
  const screen = scene?.querySelector<HTMLElement>('.main-screen');
  if (!scene || !screen) return;
  scene.classList.toggle('signal-live', live);
  let svg = scene.querySelector<SVGSVGElement>('.signal-network');
  if (!svg) {
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('signal-network');
    svg.setAttribute('aria-hidden', 'true');
    scene.prepend(svg);
  }
  svg.classList.toggle('is-live', live);
  const activeRoles = new Set(routeRoles.filter((id) => scene.querySelector(`[data-role="${id}"]`)?.classList.contains('active')));
  const fallbackRole = live && activeRoles.size === 0 ? 'CRAWLER' : null;
  const sceneRect = scene.getBoundingClientRect();
  const screenRect = screen.getBoundingClientRect();
  const startX = screenRect.left + screenRect.width / 2 - sceneRect.left;
  const startY = screenRect.bottom - sceneRect.top - 2;
  const paths: string[] = [];
  for (const [index, roleId] of routeRoles.entries()) {
    const station = scene.querySelector<HTMLElement>(`.station[data-role="${roleId}"]`);
    const avatar = station?.querySelector<HTMLElement>('.station-avatar');
    if (!avatar) continue;
    const rect = avatar.getBoundingClientRect();
    const endX = rect.left + rect.width / 2 - sceneRect.left;
    const endY = rect.top + rect.height / 2 - sceneRect.top;
    const bend = (endX - startX) * 0.24;
    const routeId = `signal-route-${roleId}`;
    const active = activeRoles.has(roleId) || fallbackRole === roleId;
    paths.push(`<path id="${routeId}" class="signal-route${active ? ' is-active' : ''}" d="M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${(startX + bend).toFixed(1)} ${(startY + 34 + index * 3).toFixed(1)}, ${(endX - bend).toFixed(1)} ${(endY - 36).toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}"/>`);
  }
  svg.setAttribute('viewBox', `0 0 ${Math.max(sceneRect.width, 1)} ${Math.max(sceneRect.height, 1)}`);
  svg.innerHTML = `<defs><filter id="signal-glow"><feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>${paths.join('')}`;
  const hub = scene.querySelector<HTMLElement>('.signal-hub');
  if (hub) {
    hub.style.left = `${startX}px`;
    hub.style.top = `${startY}px`;
  }
  if (!signalResizeObserver) {
    signalResizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(signalFrame);
      signalFrame = requestAnimationFrame(() => {
        const activeScene = document.querySelector<HTMLElement>('.office-scene');
        if (activeScene) renderSignalNetwork(activeScene.classList.contains('signal-live'), routeRoles);
      });
    });
  }
  if (observedSignalScene !== scene) {
    if (observedSignalScene) signalResizeObserver.unobserve(observedSignalScene);
    observedSignalScene = scene;
    signalResizeObserver.observe(scene);
  }
}
