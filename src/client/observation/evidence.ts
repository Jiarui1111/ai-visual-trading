import {tr,th,trText,getLocale,formatNumber,formatDate} from '../i18n/index.ts';
import type { GmgnEvidence } from '../../shared/gmgnEvidence.ts';
import { escapeHtml } from '../render/html.ts';

export function gmgnEvidenceMarkup(evidence: GmgnEvidence): string {
  const field = (label: string, value: unknown) => `<div class="evidence-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value ?? tr("m4d8c1c5b42"))}</strong></div>`;
  const boolean = (value: boolean | null) => value === null ? tr("m4d8c1c5b42") : value ? tr("m70a99e84dc") : tr("m9e2b3d43b1");
  const n = evidence.normalized;
  return `<h4>${(th("mfc6c677c87"))}</h4>` + [evidence.info, evidence.security, evidence.pool].map((part) =>
    field(part.endpoint, `${{ ready: tr("mc1263fe80d"), failed: tr("m28384d7afd"), skipped: tr("me344754bc6") }[part.state]} · ${part.fetchedAt ? new Date(part.fetchedAt).toLocaleString(getLocale(), { hour12: false }) : '—'}${part.errorCode ? ` · ${part.errorCode}` : ''}`)).join('')
    + field(tr("m28f988a580"), boolean(n.mintRenounced)) + field(tr("mb1b6d5589a"), boolean(n.freezeRenounced))
    + field(tr("m711ee702c0"), n.top10HolderRate) + field(tr("m6f97a0be16"), n.devHolderRate)
    + field(tr("mf8b9911c74"), n.projectX) + field('SOCIAL', tr("m40b0702138"))
    + field(tr("mabb3d1967f"), tr("ma7da93787c"));
}
