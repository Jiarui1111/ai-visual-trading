import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import { aiReviewMarkup, decisionMarkup, assessmentMarkup } from './decision.ts';
import type { CandidateObservation, ObservationRun, ObservationSnapshot } from '../../shared/observation.ts';
import type { RoleId } from '../../shared/types.ts';
import { roles } from '../../shared/roles.ts';
import { element, escapeHtml } from '../render/html.ts';
import { renderOfficeRoles } from '../render/roles.ts';
import { observationRoleState, selectObservedCandidate } from './view.ts';
import { gmgnEvidenceMarkup } from './evidence.ts';
import { paperAccountMarkup, paperEntryMarkup, paperOrdersMarkup, paperRiskRoleState } from './paper.ts';
import { sourceCards, sourceLabels } from './sources.ts';

const statusLabels = { running: '扫描中', completed: '扫描完成', partial: '部分完成', failed: '扫描失败', interrupted: '已中断' };
const candidateLabels = { rejected: '拒绝', waiting: '等待复查', incomplete: '数据不足', awaiting_review: '等待审查', review_passed: 'AI 审查通过' };
export const displayTime = (time: string | null): string => time ? new Date(time).toLocaleString(getLocale(), { hour12: false }) : '—';
const metric = (value: number | null): string => value === null ? tr("m4d8c1c5b42") : value.toLocaleString(getLocale(), { maximumSignificantDigits: 7 });
type EvidenceRow = [label: string, value: string, tone?: 'danger' | 'warning'];
// Severity comes from machine-readable state, never translated text or AI prose.
const rowMarkup = (rows: EvidenceRow[]) => rows.map(([label, value, tone = '']) => `<div class="evidence-row ${tone}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('');

function evidence(candidate: CandidateObservation): string {
  const { token } = candidate;
  const rows: EvidenceRow[] = [
    [tr("m6320b4a872"), trText(candidateLabels[candidate.status]), candidate.status === 'rejected' ? 'danger' : candidate.status !== 'review_passed' ? 'warning' : undefined], [tr("mf029d9cb4a"), candidate.reason], [tr("m7f728bef5e"), token.id], [tr("mc94b2a23ca"), token.poolAddress ?? tr("m66a2657ce0"), token.poolAddress === null ? 'warning' : undefined],
    [tr("mfbfb60e549"), displayTime(token.fetchedAt)], [tr("m578fe7fc49"), token.source], [tr("m22344d335e"), sourceLabels(token)], [tr("m88b29f9e92"), token.sourceUrl],
    [tr("mbfff0964d8"), metric(token.priceUsd), token.priceUsd === null ? 'warning' : undefined], [tr("mebb32df3d6"), displayTime(token.poolCreatedAt), token.poolCreatedAt === null ? 'warning' : undefined], [tr("m4e338c38ef"), tr("ma82400a0b3"), 'warning'],
  ];
  for (const listing of token.listings ?? []) {
    const label = `${listing.source} 1h #${listing.rank}`;
    rows.push([tr("m0649e55b6b",{"0":(label)}), listing.scope === 'pool' ? tr("m06c5ccc93b",{"0":(listing.poolAddress)}) : tr("me396a6fcb9")],
      [tr("m49a0c0080d",{"0":(label)}), displayTime(listing.fetchedAt)], [tr("m442619e198",{"0":(label)}), tr("m9ad57b2630",{"0":(metric(listing.volume1hUsd)),"1":(metric(listing.trades1h))}), listing.volume1hUsd === null || listing.trades1h === null ? 'warning' : undefined],
      [tr("m2b5f96c268",{"0":(label)}), `${metric(listing.priceUsd)} / ${metric(listing.liquidityUsd)} USD`, listing.priceUsd === null || listing.liquidityUsd === null ? 'warning' : undefined],
      [tr("m7c48a27a8f",{"0":(label)}), `${metric(listing.marketCapUsd)} USD / ${metric(listing.priceChange1hPercent)}%`, listing.marketCapUsd === null || listing.priceChange1hPercent === null ? 'warning' : undefined]);
  }
  for (const check of candidate.checks) rows.push([check.label,
    tr("m136e16ff22",{"0":(metric(check.value)),"1":(check.unit),"2":(metric(check.minimum)),"3":(check.maximum === null ? tr("m1804ddb183") : `～${metric(check.maximum)}`),"4":(check.status === 'passed' ? tr("m1e9f2561b7") : check.status === 'unknown' ? tr("m4d8c1c5b42") : tr("m2875bc4f7f"))}), check.status === 'rejected' ? 'danger' : check.status === 'unknown' ? 'warning' : undefined]);
  if (candidate.nextReviewAt) rows.push([tr("mdf0de6ea5c"), displayTime(candidate.nextReviewAt)]);
  rows.push([tr("ma3b20494af"), tr("mee531f07bf"), 'warning'], [tr("mfb6fc23382"), tr("mf83e035352"), 'warning']);
  if (candidate.judgment) {
    const judgment = candidate.judgment;
    rows.push([tr("m2f68455214"), judgment.model], [tr("m5bcfd17c62"), judgment.questionVersion],
      [judgment.assessment ? tr("m8e7716ccf0") : tr("m290ed69755"), String(judgment.answers.momentum_already_spent)],
      [judgment.assessment ? tr("ma58bee30a4") : tr("mc5db62cdd7"), String(judgment.answers.liquidity_fits_ticket)],
      [tr("m36e6f16e44"), judgment.passed ? tr("mb40ec3c7af") : tr("m76807a3295"), judgment.passed ? undefined : 'danger']);
  } else rows.push([tr("m03edff0fc0"), tr("m158e74f7fd"), 'warning']);
  return rowMarkup(rows) + assessmentMarkup(candidate.judgment?.assessment) + aiReviewMarkup(candidate) + (candidate.evidence ? gmgnEvidenceMarkup(candidate.evidence) : '') + `<details class="raw-evidence"><summary>${(th("m6097f7c945"))}${(candidate.judgment ? tr("mb0b927c5ce") : '')}</summary><pre>${(escapeHtml(JSON.stringify({ primarySource: token.sourceSnapshot, ...(candidate.evidence ? { gmgnEvidence: candidate.evidence } : {}), ...(token.listings ? { rankings: token.listings } : {}), ...(candidate.judgment ? { judgmentInput: candidate.judgment.input } : {}), ...(candidate.chainJudgment ? { chainJudgment: candidate.chainJudgment } : {}) }, null, 2)))}</pre></details>`;
}

export function renderObservation(snapshot: ObservationSnapshot, run: ObservationRun | null,
  selection: { role: RoleId | null; candidate: string | null; runId: string }, funded=false): void {
  element('modeLabel').textContent = snapshot.paperAccount?.autoExecution?tr("m30dfc86f70"):tr("m8b0bad1956");
  element('paperAccountPanel').hidden = !snapshot.paperAccount;
  element('paperAccountContent').innerHTML = snapshot.paperAccount ? paperAccountMarkup(snapshot.paperAccount, Boolean(selection.runId)) : '';
  const candidates = run?.candidates ?? [];
  const selected = selectObservedCandidate(run, selection.candidate);
  const last = run?.events.at(-1);
  element('sourceStatuses').innerHTML = sourceCards(run);
  element('clock').textContent = run ? new Date(run.startedAt).toLocaleTimeString(getLocale(), { hour12: false }) : '—';
  element('clock').title = displayTime(run?.startedAt ?? null);
  element('deskStatus').textContent = selection.runId ? tr("m690ef5ef45") : snapshot.running ? tr("m3a350b4c52") : tr("m62e56f49d7");
  element('topEquity').textContent = String(candidates.length);
  element('topPnl').textContent = String(candidates.filter((candidate) => candidate.checks.every((check) => check.status === 'passed')).length);
  element('topProgress').textContent = snapshot.nextRunAt ? new Date(snapshot.nextRunAt).toLocaleTimeString(getLocale(), { hour12: false }) : snapshot.running ? tr("ma55df7a163") : tr("mfea0fc6011");
  element('phaseLabel').textContent = run ? trText(statusLabels[run.status]) : tr("m026c793ab2");
  element('marketChainLabel').textContent = 'MARKET / SOLANA';
  element('screenSymbol').textContent = selected ? `${selected.token.symbol} / SOLANA` : tr("md26c7400a7");
  element('screenPrice').textContent = selected?.token.priceUsd != null ? `$${metric(selected.token.priceUsd)}` : '—';
  element('screenStatus').textContent = tr("md43184de07");
  element('marketChart').innerHTML = selected ? `<div class="market-snapshot">${([['LIQUIDITY', selected.token.liquidityUsd], [run?.feed === 'trending-1h' ? 'VOLUME 1H' : 'VOLUME 24H', run?.feed === 'trending-1h' ? selected.token.volume1hUsd ?? null : selected.token.volume24hUsd], ['MARKET CAP', selected.token.marketCapUsd]].map(([label, value]) => `<div><small>${label}</small><strong>${escapeHtml(metric(value as number | null))}</strong></div>`).join(''))}<p>${(escapeHtml(selected.token.source))} ${(th("m9295fa121a"))}</p></div>` : `<div class="empty-copy">${(th("m7519320680"))}</div>`;
  const roleState=(role:RoleId)=>{
    const state=role==='RISK'&&!selection.runId ? paperRiskRoleState(snapshot.paperAccount)??observationRoleState(run,role) : observationRoleState(run,role);
    const lastEvent=run?.events.at(-1);
    const spotlight=Boolean(lastEvent&&lastEvent.role===role&&lastEvent.status!=='running'&&Date.now()-Date.parse(lastEvent.time)<30_000);
    return {...state,spotlight};
  };
  renderOfficeRoles(roleState, selection.role, snapshot.running);

  const alert = element('observationAlert');
  alert.hidden = false;
  alert.textContent = run?.error ? `${run.error.code} · ${run.error.message}`
    : tr("mc1544a5415",{"0":(snapshot.intervalSeconds / 60),"1":(snapshot.judgeConfigured ? tr("mde8184da1e") : tr("m80a57e03f0")),"2":(run?.status === 'partial' ? tr("m88bec8371c") : ''),"3":(snapshot.paperAccount?.autoExecution?tr(funded?'funded.mode':'m50bb501ea7'):tr("mbb20028df0"))});
  alert.classList.toggle('error', Boolean(run?.error));
  element('observationMeta').textContent = run ? `${displayTime(run.startedAt)} · ${run.ruleVersion}` : tr("mc147f57a44");
  element('observationStats').innerHTML = [
    [tr("mdcf2e69e84"), candidates.length], [tr("m136de7a8c4"), candidates.filter((candidate) => candidate.status === 'rejected').length],
    [tr("m2329bc02cd"), candidates.filter((candidate) => ['waiting', 'incomplete', 'awaiting_review'].includes(candidate.status)).length],
    [tr("ma723402571"), candidates.filter((candidate) => candidate.status === 'review_passed').length],
  ].map(([label, count]) => `<div><span>${escapeHtml(label)}</span><strong>${count}</strong></div>`).join('');
  element('candidateCount').textContent = tr("maff9f7bac1",{"0":(candidates.length)});
  element('candidateList').innerHTML = candidates.length ? candidates.map((candidate) => `<button type="button" class="candidate-card" data-candidate="${escapeHtml(candidate.token.id)}" aria-pressed="${candidate.token.id === selected?.token.id}"><span><strong>${escapeHtml(candidate.token.symbol)}</strong><small>${escapeHtml(candidate.token.id)}</small><small class="candidate-sources">${escapeHtml(sourceLabels(candidate.token))}</small></span><span class="tag ${candidate.status === 'rejected' ? 'rejected' : ''}">${escapeHtml(trText(candidateLabels[candidate.status]))}</span></button>`).join('')
    : `<div class="empty-copy">${run?.sourceStatus === 'failed' ? tr("m4f05668fd7") : run?.status === 'running' ? tr("m6dc9829172") : tr("m3f0507a648")}</div>`;

  if (selection.role) {
    const role = roles.find((role) => role.id === selection.role)!;
    const state = roleState(role.id);
    element('selectedRoleName').textContent = `${role.id} · ${trText(role.name)}`;
    const rows: EvidenceRow[] = [[tr("m6d513de90d"), trText(role.description)], [tr("m6320b4a872"), state.label, state.event?.status === 'error' || state.event?.status === 'blocked' ? 'danger' : state.event?.status === 'waiting' ? 'warning' : undefined], [tr("m7b9c61ad81"), state.title]];
    if (state.event) rows.push([tr("m8b6ff49851"), displayTime(state.event.time)], [tr("m9fad24e2c3"), state.event.description]);
    const matching = state.event?.candidateId ? candidates.find((candidate) => candidate.token.id === state.event?.candidateId) : null;
    element('evidenceList').innerHTML = rowMarkup(rows) + (matching ? evidence(matching) : '');
  } else {
    element('selectedRoleName').textContent = selected ? tr("m9e49d51fe6",{"0":(selected.token.symbol)}) : tr("m266ec7c530");
    element('evidenceList').innerHTML = selected ? evidence(selected) : `<div class="empty-copy">${(th("m8c37de74d8"))}</div>`;
  }
  element('evidenceList').innerHTML = decisionMarkup(run) + paperEntryMarkup(run?.paperEntry) + element('evidenceList').innerHTML;
  element('eventCount').textContent = tr("me37f2d645f",{"0":(run?.events.length ?? 0)});
  element('activeRoleTag').textContent = last?.role ?? 'SYSTEM';
  element('eventTitle').textContent = last?.title ?? tr("m23e253085c");
  element('eventDescription').textContent = run?.decision.reason ?? tr("m03122b2f0f");
  element('activityList').innerHTML = run?.events.slice().reverse().map((event) => `<div class="activity-row"><time title="${escapeHtml(displayTime(event.time))}">${escapeHtml(new Date(event.time).toLocaleTimeString(getLocale(), { hour12: false }))}</time><b>${event.role}</b><span title="${escapeHtml(event.description)}">${escapeHtml(event.title)}</span></div>`).join('') ?? '';
  const count=selection.runId?0:(snapshot.paperAccount?.fills.length??0)+(snapshot.paperAccount?.sales?.length??0);
  element('orderCount').textContent = tr("m92b6c4cccc",{"0":(count)});
  element('orderList').innerHTML = paperOrdersMarkup(snapshot.paperAccount,Boolean(selection.runId));

  const options = `<option value="">${(th("m814d60614f"))}</option>` + snapshot.runs.map((summary) => `<option value="${(escapeHtml(summary.id))}">${(escapeHtml(displayTime(summary.startedAt)))} · ${(escapeHtml(trText(statusLabels[summary.status])))} · ${(summary.candidateCount)} ${(th("ma6479735c8"))}</option>`).join('');
  const select = element('runSelect') as HTMLSelectElement;
  if (select.innerHTML !== options) select.innerHTML = options;
  select.value = selection.runId;
}
