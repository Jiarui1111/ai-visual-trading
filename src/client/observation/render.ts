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
export const displayTime = (time: string | null): string => time ? new Date(time).toLocaleString('zh-CN', { hour12: false }) : '—';
const metric = (value: number | null): string => value === null ? '未知' : value.toLocaleString('en-US', { maximumSignificantDigits: 7 });
const rowMarkup = (rows: [string, string][]) => rows.map(([label, value]) => `<div class="evidence-row ${/未通过/.test(value) ? 'danger' : /未知|未验证|未接入|尚未|缺失/.test(value) ? 'warning' : ''}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('');

function evidence(candidate: CandidateObservation): string {
  const { token } = candidate;
  const rows: [string, string][] = [
    ['状态', candidateLabels[candidate.status]], ['原因', candidate.reason], ['链与合约', token.id], ['交易池', token.poolAddress ?? '来源未提供'],
    ['采集时间', displayTime(token.fetchedAt)], ['主指标来源', token.source], ['入榜来源', sourceLabels(token)], ['来源请求', token.sourceUrl],
    ['价格快照 USD', metric(token.priceUsd)], ['池创建时间', displayTime(token.poolCreatedAt)], ['代币发行时间', '未接入（池创建时间不能替代）'],
  ];
  for (const listing of token.listings ?? []) {
    const label = `${listing.source} 1h #${listing.rank}`;
    rows.push([`${label} 数据范围`, listing.scope === 'pool' ? `交易池 ${listing.poolAddress}` : '代币汇总（非单池）'],
      [`${label} 采集时间`, displayTime(listing.fetchedAt)], [`${label} 成交量 / 交易次数`, `${metric(listing.volume1hUsd)} USD / ${metric(listing.trades1h)} 笔`],
      [`${label} 价格 / 流动性`, `${metric(listing.priceUsd)} / ${metric(listing.liquidityUsd)} USD`],
      [`${label} 市值 / 涨跌幅`, `${metric(listing.marketCapUsd)} USD / ${metric(listing.priceChange1hPercent)}%`]);
  }
  for (const check of candidate.checks) rows.push([check.label,
    `${metric(check.value)} ${check.unit} / 门槛 ${metric(check.minimum)}${check.maximum === null ? ' 以上' : `～${metric(check.maximum)}`} / ${check.status === 'passed' ? '通过' : check.status === 'unknown' ? '未知' : '未通过'}`]);
  if (candidate.nextReviewAt) rows.push(['原记录复查时间', displayTime(candidate.nextReviewAt)]);
  rows.push(['独立链上审计与可卖出性保证', '未完成；平台数据与 AI 判断不能代替'], ['项目账号及社交正文', '未核验，未生成社交结论']);
  if (candidate.judgment) {
    const judgment = candidate.judgment;
    rows.push(['AI 市场判断模型', judgment.model], ['问题版本', judgment.questionVersion],
      [judgment.assessment ? '动量已消耗评分（模型估计） / 上限 0.60' : '动量已消耗概率 / 上限 0.60', String(judgment.answers.momentum_already_spent)],
      [judgment.assessment ? '流动性适合观察金额评分（模型估计） / 下限 0.60' : '流动性适合观察金额概率 / 下限 0.60', String(judgment.answers.liquidity_fits_ticket)],
      ['市场判断结果', judgment.passed ? '市场阈值通过；不等于交易授权' : '未通过市场观察阈值']);
  } else rows.push(['AI 市场判断', '尚无结果']);
  return rowMarkup(rows) + assessmentMarkup(candidate.judgment?.assessment) + aiReviewMarkup(candidate) + (candidate.evidence ? gmgnEvidenceMarkup(candidate.evidence) : '') + `<details class="raw-evidence"><summary>查看已保存的来源字段${candidate.judgment ? '与模型输入' : ''}</summary><pre>${escapeHtml(JSON.stringify({ primarySource: token.sourceSnapshot, ...(candidate.evidence ? { gmgnEvidence: candidate.evidence } : {}), ...(token.listings ? { rankings: token.listings } : {}), ...(candidate.judgment ? { judgmentInput: candidate.judgment.input } : {}), ...(candidate.chainJudgment ? { chainJudgment: candidate.chainJudgment } : {}) }, null, 2))}</pre></details>`;
}

export function renderObservation(snapshot: ObservationSnapshot, run: ObservationRun | null,
  selection: { role: RoleId | null; candidate: string | null; runId: string }): void {
  element('modeLabel').textContent = snapshot.paperAccount?.autoExecution?'自动模拟交易':'观察模式';
  element('paperAccountPanel').hidden = !snapshot.paperAccount;
  element('paperAccountContent').innerHTML = snapshot.paperAccount ? paperAccountMarkup(snapshot.paperAccount, Boolean(selection.runId)) : '';
  const candidates = run?.candidates ?? [];
  const selected = selectObservedCandidate(run, selection.candidate);
  const last = run?.events.at(-1);
  element('sourceStatuses').innerHTML = sourceCards(run);
  element('clock').textContent = run ? new Date(run.startedAt).toLocaleTimeString('zh-CN', { hour12: false }) : '—';
  element('clock').title = displayTime(run?.startedAt ?? null);
  element('deskStatus').textContent = selection.runId ? '历史扫描记录' : snapshot.running ? '后台扫描中 · SOLANA 热门 1h' : '后台等待下一轮 · SOLANA 热门 1h';
  element('topEquity').textContent = String(candidates.length);
  element('topPnl').textContent = String(candidates.filter((candidate) => candidate.checks.every((check) => check.status === 'passed')).length);
  element('topProgress').textContent = snapshot.nextRunAt ? new Date(snapshot.nextRunAt).toLocaleTimeString('zh-CN', { hour12: false }) : snapshot.running ? '扫描中' : '等待调度';
  element('phaseLabel').textContent = run ? statusLabels[run.status] : '等待扫描记录';
  element('marketChainLabel').textContent = 'MARKET / SOLANA';
  element('screenSymbol').textContent = selected ? `${selected.token.symbol} / SOLANA` : '尚无代币快照';
  element('screenPrice').textContent = selected?.token.priceUsd != null ? `$${metric(selected.token.priceUsd)}` : '—';
  element('screenStatus').textContent = '采集快照 · 尚未采集 K 线';
  element('marketChart').innerHTML = selected ? `<div class="market-snapshot">${[['LIQUIDITY', selected.token.liquidityUsd], [run?.feed === 'trending-1h' ? 'VOLUME 1H' : 'VOLUME 24H', run?.feed === 'trending-1h' ? selected.token.volume1hUsd ?? null : selected.token.volume24hUsd], ['MARKET CAP', selected.token.marketCapUsd]].map(([label, value]) => `<div><small>${label}</small><strong>${escapeHtml(metric(value as number | null))}</strong></div>`).join('')}<p>${escapeHtml(selected.token.source)} · 榜单指标快照，取证记录见候选详情</p></div>` : '<div class="empty-copy">等待真实市场采集记录</div>';
  const roleState=(role:RoleId)=>role==='RISK'&&!selection.runId ? paperRiskRoleState(snapshot.paperAccount)??observationRoleState(run,role) : observationRoleState(run,role);
  renderOfficeRoles(roleState, selection.role);

  const alert = element('observationAlert');
  alert.hidden = false;
  alert.textContent = run?.error ? `${run.error.code} · ${run.error.message}`
    : `每 ${snapshot.intervalSeconds / 60} 分钟读取 1h 热门榜；AI 模型凭证${snapshot.judgeConfigured ? '已配置' : '未配置'}。${run?.status === 'partial' ? '部分来源或判断未完成。' : ''}市场与平台风险 AI 审查后可生成拟交易意向；社交内容未核验。${snapshot.paperAccount?.autoExecution?'自动模拟成交已开启，使用虚拟资金。':'自动模拟成交关闭，仅生成仓位计划。'}`;
  alert.classList.toggle('error', Boolean(run?.error));
  element('observationMeta').textContent = run ? `${displayTime(run.startedAt)} · ${run.ruleVersion}` : '等待首次后台扫描';
  element('observationStats').innerHTML = [
    ['采集候选', candidates.length], ['拒绝', candidates.filter((candidate) => candidate.status === 'rejected').length],
    ['待检查', candidates.filter((candidate) => ['waiting', 'incomplete', 'awaiting_review'].includes(candidate.status)).length],
    ['AI 审查通过', candidates.filter((candidate) => candidate.status === 'review_passed').length],
  ].map(([label, count]) => `<div><span>${escapeHtml(label)}</span><strong>${count}</strong></div>`).join('');
  element('candidateCount').textContent = `${candidates.length} 个候选`;
  element('candidateList').innerHTML = candidates.length ? candidates.map((candidate) => `<button type="button" class="candidate-card" data-candidate="${escapeHtml(candidate.token.id)}" aria-pressed="${candidate.token.id === selected?.token.id}"><span><strong>${escapeHtml(candidate.token.symbol)}</strong><small>${escapeHtml(candidate.token.id)}</small><small class="candidate-sources">${escapeHtml(sourceLabels(candidate.token))}</small></span><span class="tag ${candidate.status === 'rejected' ? 'rejected' : ''}">${candidateLabels[candidate.status]}</span></button>`).join('')
    : `<div class="empty-copy">${run?.sourceStatus === 'failed' ? '数据来源不可用，本轮没有可核对的候选。' : run?.status === 'running' ? '后台正在采集…' : '本轮暂无候选记录。'}</div>`;

  if (selection.role) {
    const role = roles.find((role) => role.id === selection.role)!;
    const state = roleState(role.id);
    element('selectedRoleName').textContent = `${role.id} · ${role.name}`;
    const rows: [string, string][] = [['职责', role.description], ['状态', state.label], ['最近动作', state.title]];
    if (state.event) rows.push(['时间', displayTime(state.event.time)], ['记录', state.event.description]);
    const matching = state.event?.candidateId ? candidates.find((candidate) => candidate.token.id === state.event?.candidateId) : null;
    element('evidenceList').innerHTML = rowMarkup(rows) + (matching ? evidence(matching) : '');
  } else {
    element('selectedRoleName').textContent = selected ? `${selected.token.symbol} · 候选详情` : '点击工位或候选查看记录';
    element('evidenceList').innerHTML = selected ? evidence(selected) : '<div class="empty-copy">没有候选证据。可以点击工位查看真实任务状态。</div>';
  }
  element('evidenceList').innerHTML = decisionMarkup(run) + paperEntryMarkup(run?.paperEntry) + element('evidenceList').innerHTML;
  element('eventCount').textContent = `${run?.events.length ?? 0} 条事件`;
  element('activeRoleTag').textContent = last?.role ?? 'SYSTEM';
  element('eventTitle').textContent = last?.title ?? '等待后台记录';
  element('eventDescription').textContent = run?.decision.reason ?? '服务启动后会自动扫描，页面每 5 秒读取一次状态。';
  element('activityList').innerHTML = run?.events.slice().reverse().map((event) => `<div class="activity-row"><time title="${escapeHtml(displayTime(event.time))}">${escapeHtml(new Date(event.time).toLocaleTimeString('zh-CN', { hour12: false }))}</time><b>${event.role}</b><span title="${escapeHtml(event.description)}">${escapeHtml(event.title)}</span></div>`).join('') ?? '';
  const count=selection.runId?0:(snapshot.paperAccount?.fills.length??0)+(snapshot.paperAccount?.sales?.length??0);
  element('orderCount').textContent = `最近 ${count} 笔`;
  element('orderList').innerHTML = paperOrdersMarkup(snapshot.paperAccount,Boolean(selection.runId));

  const options = '<option value="">最新扫描（自动更新）</option>' + snapshot.runs.map((summary) => `<option value="${escapeHtml(summary.id)}">${escapeHtml(displayTime(summary.startedAt))} · ${statusLabels[summary.status]} · ${summary.candidateCount} 个候选</option>`).join('');
  const select = element('runSelect') as HTMLSelectElement;
  if (select.innerHTML !== options) select.innerHTML = options;
  select.value = selection.runId;
}
