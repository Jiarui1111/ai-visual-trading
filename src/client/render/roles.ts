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

function agentPortrait(role: (typeof roles)[number]): string {
  const id = role.id.toLowerCase();
  const eyes: Record<RoleId, string> = {
    CHIEF: '<path class="agent-eye" d="M34 35l5-4 5 4-5 4z"/><path class="agent-eye" d="M56 35l5-4 5 4-5 4z"/>',
    SCAN: '<path class="agent-eye" d="M35 31h7v9h-7z"/><path class="agent-eye" d="M56 31h7v9h-7z"/>',
    VET: '<circle class="agent-eye" cx="39" cy="35" r="4.2"/><circle class="agent-eye" cx="59" cy="35" r="4.2"/>',
    SOCIAL: '<path class="agent-eye" d="M39 30l1.8 3.4 3.7.6-2.7 2.6.6 3.7-3.4-1.8-3.4 1.8.6-3.7-2.7-2.6 3.7-.6z"/><path class="agent-eye" d="M59 30l1.8 3.4 3.7.6-2.7 2.6.6 3.7-3.4-1.8-3.4 1.8.6-3.7-2.7-2.6 3.7-.6z"/>',
    SIZE: '<path class="agent-eye" d="M39 30l5 5-5 5-5-5z"/><path class="agent-eye" d="M59 30l5 5-5 5-5-5z"/>',
    FILLS: '<ellipse class="agent-eye" cx="39" cy="35" rx="3.5" ry="5"/><ellipse class="agent-eye" cx="59" cy="35" rx="3.5" ry="5"/>',
    RISK: '<path class="agent-eye" d="M39 30l4.5 2.5v5L39 40l-4.5-2.5v-5z"/><path class="agent-eye" d="M59 30l4.5 2.5v5L59 40l-4.5-2.5v-5z"/>',
    CRAWLER: '<path class="agent-eye" d="M34 32l3-3h4l3 3v6l-3 3h-4l-3-3z"/><path class="agent-eye" d="M54 32l3-3h4l3 3v6l-3 3h-4l-3-3z"/>',
  };
  return `<svg class="agent-head" viewBox="0 0 100 70" aria-hidden="true" focusable="false">
    <defs><linearGradient id="head-${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="color-mix(in srgb,var(--role-color) 72%,#f3f5ff)"/><stop offset=".48" stop-color="color-mix(in srgb,var(--role-color) 48%,#667087)"/><stop offset="1" stop-color="#343d4d"/></linearGradient><linearGradient id="visor-${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1b2430"/><stop offset="1" stop-color="#080d14"/></linearGradient></defs>
    <path class="agent-antenna" d="M50 12V7"/><circle class="agent-antenna-tip" cx="50" cy="6" r="2.5"/>
    <path class="agent-ear" d="M15 29q-5 1-5 7t5 8M85 29q5 1 5 7t-5 8"/>
    <path class="agent-shell" fill="url(#head-${id})" d="M19 29Q20 13 37 12h26q17 1 18 17l-1 21q-1 12-14 13H34Q21 62 20 50z"/>
    <path class="agent-shell-highlight" d="M27 25q3-8 12-9"/>
    <path class="agent-visor" fill="url(#visor-${id})" d="M27 29q1-7 10-7h26q9 0 10 7v17q-1 8-10 8H37q-9 0-10-8z"/>
    <path class="agent-visor-glint" d="M33 28q3-3 8-3"/>
    <g class="agent-eyes">${eyes[role.id]}</g>
    <path class="agent-mouth" d="M46 47q4 2 8 0"/>
    <path class="agent-scan-beam" d="M29 34h42"/>
    <circle class="agent-temple" cx="23" cy="37" r="2"/><circle class="agent-temple" cx="77" cy="37" r="2"/>
    <path class="agent-role-mark" d="M47 15h6"/>
  </svg>`;
}

function agentTorso(): string {
  return `<svg class="agent-torso" viewBox="0 0 100 46" aria-hidden="true" focusable="false">
    <path class="agent-neck" d="M43 0h14v8H43z"/>
    <path class="agent-arm agent-arm-left" d="M31 13Q20 15 18 26l-5 7q-2 4 2 5t7-3l9-8"/>
    <path class="agent-arm agent-arm-right" d="M69 13q11 2 13 13l5 7q2 4-2 5t-7-3l-9-8"/>
    <path class="agent-shoulders" d="M31 11q8-5 19-5t19 5l5 7-4 23H30l-4-23z"/>
    <path class="agent-chest" d="M39 15h22l2 15H37z"/>
    <circle class="agent-chest-light" cx="50" cy="22" r="2.6"/>
  </svg>`;
}

export function renderOfficeRoles(stateFor: (id: RoleId) => { label: string; active: boolean; title: string; spotlight?: boolean }, selectedRole: RoleId | null, live = false): void {
  element('agentGrid').innerHTML = roles.map((role) => {
    const state = stateFor(role.id);
    return `<button type="button" class="agent-card ${(state.active ? 'active' : '')} ${(selectedRole === role.id ? 'selected' : '')}" style="--role-color:${(colors[role.color])}" data-role="${(role.id)}" aria-label="${(th("mdb8db05304"))}${(escapeHtml(trText(role.name)))}${(th("m6320b4a872"))}"><div class="agent-top"><span class="agent-icon">${(role.icon)}</span>${(role.id)}<span class="agent-state">${(escapeHtml(state.label))}</span></div><div class="agent-sub">${(escapeHtml(trText(role.name)))} / ${(escapeHtml(trText(role.description)))}</div><div class="agent-count">${(escapeHtml(state.title))}</div><div class="agent-meter"></div></button>`;
  }).join('');
  const byId = Object.fromEntries(roles.map((role) => [role.id, role])) as Record<RoleId, (typeof roles)[number]>;
  const workstations = element('workstations');
  let stations = Array.from(workstations.querySelectorAll<HTMLButtonElement>('.station'));
  const canReuse = stations.length === workstationOrder.length && stations.every((station, index) => station.dataset.role === workstationOrder[index]);
  if (!canReuse) {
    workstations.innerHTML = `<span class="compass-core" aria-hidden="true">✦</span>${workstationOrder.map((id, index) => {
      const role = byId[id];
      return `<button type="button" class="station" style="--role-color:${(colors[role.color])};--agent-delay:${(index * 0.31).toFixed(2)}s" data-role="${(id)}"><span class="station-avatar">${agentPortrait(role)}</span><span class="station-body">${agentTorso()}</span><span class="station-desk"><span class="station-console-status" aria-hidden="true"><small></small><span></span></span></span><span class="station-name">${(id)}</span></button>`;
    }).join('')}`;
    stations = Array.from(workstations.querySelectorAll<HTMLButtonElement>('.station'));
  }
  if (!workstations.querySelector('.compass-core')) {
    const core = document.createElement('span');
    core.className = 'compass-core';
    core.setAttribute('aria-hidden', 'true');
    core.textContent = '✦';
    workstations.prepend(core);
  }
  for (const [index, id] of workstationOrder.entries()) {
    const role = byId[id];
    const state = stateFor(id);
    const station = stations[index];
    const hasNote = state.active || state.spotlight;
    station.classList.toggle('active', state.active);
    station.classList.toggle('spotlight', Boolean(state.spotlight && !state.active));
    station.dataset.workState = state.active ? 'active' : 'idle';
    station.setAttribute('aria-label', `${th("mdb8db05304")}${trText(role.name)} · ${state.label} · ${state.title}`);
    let consoleStatus = station.querySelector<HTMLElement>('.station-console-status');
    if (!consoleStatus) {
      const desk = station.querySelector<HTMLElement>('.station-desk');
      if (desk) {
        consoleStatus = document.createElement('span');
        consoleStatus.className = 'station-console-status';
        consoleStatus.setAttribute('aria-hidden', 'true');
        consoleStatus.innerHTML = '<small></small><span></span>';
        desk.append(consoleStatus);
      }
    }
    if (consoleStatus) {
      consoleStatus.querySelector('small')!.textContent = state.label;
      consoleStatus.querySelector('span')!.textContent = state.title;
      consoleStatus.title = state.title;
    }
    const thought = station.querySelector<HTMLElement>('.station-thought');
    if (hasNote) {
      const bubble = thought ?? document.createElement('span');
      if (!thought) {
        bubble.className = 'station-thought';
        bubble.innerHTML = `<small></small><span></span>`;
      }
      bubble.title = state.title;
      bubble.setAttribute('aria-hidden', 'true');
      bubble.querySelector('small')!.textContent = state.label;
      bubble.querySelector('span')!.textContent = state.title;
      if (!thought) station.prepend(bubble);
    } else thought?.remove();
  }
  animateOfficeCompass(workstations, stations);
  renderSignalNetwork(live, workstationOrder);
}

function animateOfficeCompass(container: HTMLElement, stations: HTMLButtonElement[]): void {
  if (!container.closest('.office-terminal')) {
    if (compassContainer === container) {
      cancelAnimationFrame(compassFrame);
      compassContainer = null;
      compassFrame = 0;
    }
    return;
  }
  if (compassContainer !== container) {
    cancelAnimationFrame(compassFrame);
    compassContainer = container;
    compassStartedAt = performance.now();
    compassFrame = 0;
  }
  if (compassFrame) return;

  const scene = container.closest<HTMLElement>('.office-scene');
  if (!scene) return;
  const render = (now: number): void => {
    compassFrame = 0;
    if (!container.isConnected || !scene.isConnected) {
      compassContainer = null;
      return;
    }
    const width = scene.clientWidth;
    const height = scene.clientHeight;
    const centerX = width / 2;
    const centerY = height * 0.68;
    const radiusX = Math.min(width * 0.34, 390);
    const radiusY = Math.min(height * 0.17, 78);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rotation = reducedMotion ? 0 : ((now - compassStartedAt) / 28_000) * Math.PI * 2;

    stations.forEach((station, index) => {
      const angle = (index / stations.length) * Math.PI * 2 + rotation;
      const depth = (Math.cos(angle) + 1) / 2;
      const hiddenBehind = !reducedMotion && depth < 0.085;
      station.classList.toggle('front-focus', depth >= 0.92);
      const x = centerX + Math.sin(angle) * radiusX;
      const y = centerY + Math.cos(angle) * radiusY;
      const scale = 0.56 + depth * 0.48 + (station.classList.contains('active') ? 0.04 : 0);
      const opacity = reducedMotion ? 0.68 + depth * 0.32 : hiddenBehind ? 0 : Math.min(1, 0.12 + depth * 0.88);
      station.style.left = `${x.toFixed(1)}px`;
      station.style.top = `${y.toFixed(1)}px`;
      station.style.setProperty('--orbit-scale', scale.toFixed(3));
      station.style.opacity = opacity.toFixed(3);
      station.style.zIndex = String(Math.round(depth * 100));
      station.style.visibility = hiddenBehind ? 'hidden' : 'visible';
      station.setAttribute('aria-hidden', hiddenBehind ? 'true' : 'false');
    });
    compassFrame = requestAnimationFrame(render);
  };
  compassFrame = requestAnimationFrame(render);
}

let signalResizeObserver: ResizeObserver | null = null;
let observedSignalScene: HTMLElement | null = null;
let signalFrame = 0;
let compassContainer: HTMLElement | null = null;
let compassStartedAt = 0;
let compassFrame = 0;

function renderSignalNetwork(live: boolean, routeRoles: RoleId[]): void {
  const scene = document.querySelector<HTMLElement>('.office-scene');
  if (!scene) return;
  scene.classList.toggle('signal-live', live);
  if (scene.closest('.office-terminal')) return;
  const screen = scene?.querySelector<HTMLElement>('.main-screen');
  if (!screen) return;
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
  const activePathIds = new Set<string>();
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
    activePathIds.add(routeId);
    let path = svg.querySelector<SVGPathElement>(`#${routeId}`);
    if (!path) {
      path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.id = routeId;
      path.classList.add('signal-route');
      svg.append(path);
    }
    path.setAttribute('d', `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${(startX + bend).toFixed(1)} ${(startY + 34 + index * 3).toFixed(1)}, ${(endX - bend).toFixed(1)} ${(endY - 36).toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`);
    path.classList.toggle('is-active', active);
  }
  svg.setAttribute('viewBox', `0 0 ${Math.max(sceneRect.width, 1)} ${Math.max(sceneRect.height, 1)}`);
  let glow = svg.querySelector('#signal-glow');
  if (!glow) {
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
    filter.id = 'signal-glow';
    const blur = document.createElementNS('http://www.w3.org/2000/svg', 'feGaussianBlur');
    blur.setAttribute('stdDeviation', '3');
    blur.setAttribute('result', 'blur');
    const merge = document.createElementNS('http://www.w3.org/2000/svg', 'feMerge');
    const blurredNode = document.createElementNS('http://www.w3.org/2000/svg', 'feMergeNode');
    blurredNode.setAttribute('in', 'blur');
    const sourceNode = document.createElementNS('http://www.w3.org/2000/svg', 'feMergeNode');
    sourceNode.setAttribute('in', 'SourceGraphic');
    merge.append(blurredNode, sourceNode);
    filter.append(blur, merge);
    defs.append(filter);
    svg.prepend(defs);
  }
  svg.querySelectorAll<SVGPathElement>('.signal-route').forEach((path) => {
    if (!activePathIds.has(path.id)) path.remove();
  });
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
