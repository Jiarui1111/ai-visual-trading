import type { ObservationRun } from '../../shared/observation.ts';
import type { RoleId } from '../../shared/types.ts';

export function selectObservedCandidate(run: ObservationRun | null, id: string | null) {
  return run?.candidates.find((candidate) => candidate.token.id === id) ?? run?.candidates[0] ?? null;
}

export function observationRoleState(run: ObservationRun | null, role: RoleId) {
  const event = run?.events.slice().reverse().find((event) => event.role === role);
  const active = run?.status === 'running' && event?.status === 'running';
  const label = active ? '工作中' : event ? ({ running: '已中断', completed: '已完成', blocked: '待检查', error: '异常', waiting: '等待中' }[event.status])
    : ['SIZE', 'FILLS', 'RISK'].includes(role) ? '未启用' : '待命';
  return { label, active, title: event?.title ?? (label === '未启用' ? '观察模式不执行订单' : '等待本轮任务'), event };
}
