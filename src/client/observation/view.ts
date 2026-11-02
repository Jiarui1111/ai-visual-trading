import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import type { ObservationRun } from '../../shared/observation.ts';
import type { RoleId } from '../../shared/types.ts';

export function selectObservedCandidate(run: ObservationRun | null, id: string | null) {
  return run?.candidates.find((candidate) => candidate.token.id === id) ?? run?.candidates[0] ?? null;
}

export function observationRoleState(run: ObservationRun | null, role: RoleId) {
  const event = run?.events.slice().reverse().find((event) => event.role === role);
  const active = run?.status === 'running' && event?.status === 'running';
  const label = active ? tr("mf420822637") : event ? ({ running: tr("m88cf2dc00c"), completed: tr("mf28461bb49"), blocked: tr("m2329bc02cd"), error: tr("m428fb8bfee"), waiting: tr("m26c8cfcbf7") }[event.status])
    : ['SIZE', 'FILLS', 'RISK'].includes(role) ? tr("mf95ea7f4c0") : tr("m1a474c3207");
  return { label, active, title: event?.title ?? (label === tr("mf95ea7f4c0") ? tr("m472bc6975a") : tr("m95ad9fea4b")), event };
}
