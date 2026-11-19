import {paperEntryMarkup} from './paper.ts';
import { reviewLimitsFor, selectionLimitsFor } from '../../shared/aiPolicy.ts';
import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import type { ModelAssessment } from '../../shared/modelAssessment.ts';
import type { CandidateObservation, ObservationRun } from '../../shared/observation.ts';
import { AI_LIMITS } from '../../shared/aiPolicy.ts';
import { escapeHtml } from '../render/html.ts';
const row = (label: string, value: unknown) => `<div class="evidence-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`;

export function assessmentMarkup(assessment?: ModelAssessment): string {
  if (!assessment) return '';
  const u = assessment.usage;
  return row(tr("m9dd6748880"), tr("m531bede4b7"))
    + row(tr("me21369b9ab"), assessment.promptVersion)
    + row(tr("m85d29dad9e"), tr("m36433e6199",{"0":(u.inputTokens),"1":(u.outputTokens),"2":(u.totalTokens)}));
}
export function runUsageMarkup(run: ObservationRun): string {
  const assessments = [...run.candidates.flatMap((c) => [c.judgment?.assessment, c.chainJudgment?.assessment]), run.decision.judgment?.assessment,...(run.candidateResults??[]).map(r=>r.decision?.judgment?.assessment)]
    .filter((a): a is ModelAssessment => a !== undefined);
  if (!assessments.length) return '';
  const total = assessments.reduce((sum, a) => sum + a.usage.totalTokens, 0);
  return row(tr("m635f3ff0de"), total) + row(tr("m45d97824e6"), tr("m2e1bc0b662"));
}
export function aiReviewMarkup(candidate: CandidateObservation): string {
  const j = candidate.chainJudgment;
  if (!j) return row(tr("m2de01c76ef"), tr("m44658deabb"));
  const limits = reviewLimitsFor(j.input) ?? AI_LIMITS;
  const score = j.assessment ? tr("m003107fe9a") : tr("m44ada3f560");
  return `<h4>${(th("m2de01c76ef"))}</h4>` + assessmentMarkup(j.assessment) + row(tr("mba6b077f7b"), `${j.model} / ${j.questionVersion}`)
    + row(tr("mcf480120d5"), j.policyVersion)
    + row(tr("ma1bc877487",{"0":(score),"1":(limits.concentrationMax)}), j.answers.concentration_is_exit_risk)
    + row(tr("mc7776f87e9",{"0":(score),"1":(limits.manipulationMax)}), j.answers.manipulated_activity_risk)
    + row(tr("mf323a5b83d"), j.passed ? tr("m114c6962b0") : tr("m460e73f829"));
}
export function decisionMarkup(run: ObservationRun | null): string {
  if (!run) return '';
  const d = run.decision;
  if(d.status==='batch'){
   const items=run.candidateResults??[],labels={pending:tr('funded.pending'),skipped:tr('office.skipped'),rejected:tr('m460e73f829'),failed:tr('office.failed'),proposed:tr('mb46f0efaee'),filled:tr('m1bf2ed8187')};
   const counts=Object.fromEntries(Object.keys(labels).map(status=>[status,items.filter(r=>r.status===status).length]));
   return `<h4>${th('office.batch')}</h4><div class="batch-counts">${Object.entries(labels).map(([status,label])=>row(label,counts[status])).join('')}</div>`+items.map(item=>{
    const token=run.candidates.find(c=>c.token.id===item.tokenId)?.token;
    const limits=item.decision?.judgment?selectionLimitsFor(item.decision.judgment.input):null;
    return `<section class="batch-candidate" data-batch-token="${escapeHtml(item.tokenId)}"><h4>${escapeHtml(token?.symbol??item.tokenId)} · ${escapeHtml(labels[item.status])}</h4><code>${escapeHtml(item.tokenId)}</code>${row(tr('mf029d9cb4a'),item.reason)}${item.decision?.judgment?row(tr('mc1bdbf51ad',{'0':tr('m003107fe9a'),'1':`${limits?.exclusive?'>':'>='} ${limits?.worthMin??'—'}`}),item.decision.judgment.answers.worth_trading_at_all):''}${paperEntryMarkup(item.entry)}</section>`;
   }).join('')+runUsageMarkup(run);
  }
  const filled=run.paperEntry?.status==='filled', preview=run.paperEntry?.status==='preview';
  let html = `<h4>${(th("m44f696d247"))}</h4>` + row(tr("mbb7ef73495"), { batch: tr('office.batch'), blocked: tr("m3033b5e0d7"), no_trade: tr("mb549505787"), proposed: filled?tr("m1bf2ed8187"):tr("mb46f0efaee") }[d.status]) + row(filled?tr("maf198d8c35"):tr("mf029d9cb4a"), d.reason) + runUsageMarkup(run);
  if (d.judgment) {
    const j = d.judgment;
    const limits = selectionLimitsFor(j.input);
    html += assessmentMarkup(j.assessment) + row(tr("mba6b077f7b"), `${j.model} / ${j.questionVersion}`) + row(tr("mcf480120d5"), j.policyVersion)
      + row(tr("mc1bdbf51ad",{"0":(j.assessment ? tr("m003107fe9a") : tr("m44ada3f560")),"1":(`${limits?.exclusive ? ">" : ">="} ${limits?.worthMin ?? "—"}`)}), j.answers.worth_trading_at_all)
      + row(tr("m37191d5808"), `${j.selectedTokenId} / ${j.answers.best_candidate.confidence}`);
  }
  if (d.status === 'proposed') html += row(tr("md767383d5d"), d.proposal.tokenId) + row(tr("m76c2f36fc9"), d.proposal.sizeFactor)
    + row(filled?tr("mea6f3167e6"):tr("mf56aec6753"), d.proposal.limitations.join('；')) + row(tr("m1b7f6d458f"), filled?tr("m7265b13dc6"):preview?tr("m26ee987734"):tr("mbe40cca14d"));
  if (d.judgment) html += `<details class="raw-evidence"><summary>${(th("m484f7afea1"))}</summary><pre>${(escapeHtml(JSON.stringify(d, null, 2)))}</pre></details>`;
  return html;
}
