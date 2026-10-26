import type { GmgnEvidence } from '../../shared/gmgnEvidence.ts';
import { escapeHtml } from '../render/html.ts';

export function gmgnEvidenceMarkup(evidence: GmgnEvidence): string {
  const field = (label: string, value: unknown) => `<div class="evidence-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value ?? '未知')}</strong></div>`;
  const boolean = (value: boolean | null) => value === null ? '未知' : value ? '已放弃权限' : '未放弃权限';
  const n = evidence.normalized;
  return '<h4>GMGN 取证记录</h4>' + [evidence.info, evidence.security, evidence.pool].map((part) =>
    field(part.endpoint, `${{ ready: '已获取', failed: '失败', skipped: '未请求' }[part.state]} · ${part.fetchedAt ? new Date(part.fetchedAt).toLocaleString('zh-CN', { hour12: false }) : '—'}${part.errorCode ? ` · ${part.errorCode}` : ''}`)).join('')
    + field('铸币权限', boolean(n.mintRenounced)) + field('冻结权限', boolean(n.freezeRenounced))
    + field('前十持仓比例（GMGN 平台口径）', n.top10HolderRate) + field('开发团队持仓比例（GMGN 平台口径）', n.devHolderRate)
    + field('项目 X 标识（未核验）', n.projectX) + field('SOCIAL', '社交内容未核验；没有账号正文与历史，不生成社交评分')
    + field('审查范围', '上述事实与市场判断不等于完整安全审查；当前不选币、不下单');
}
