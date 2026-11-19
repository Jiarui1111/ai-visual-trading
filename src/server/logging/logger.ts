export type LogLevel = 'info' | 'warn' | 'error';
export interface LogFields {
  runId?: string; requestId?: string; source?: string; path?: string;
  questionVersion?: string; model?: string; aiProvider?: string;
  inputTokens?: number; outputTokens?: number; totalTokens?: number;
  title?: string; description?: string; candidateId?: string;
  role?: string; status?: string; code?: string; networkCode?: string;
  validationReason?: string; probabilitySum?: number;
  durationMs?: number; candidateCount?: number; sent?: boolean;
  httpStatus?: number; retryAt?: string; nextRunAt?: string; intervalSeconds?: number;
  gmgnConfigured?: boolean; judgeConfigured?: boolean; port?: number;
}
export interface Logger { log(level: LogLevel, event: string, fields?: LogFields): void; }
const messages: Record<string, string> = {
  'funding.config.status':'收款配置检查：not_configured=未设置文件，unreadable=无法读取，invalid=格式错误，empty=无网络，addresses_missing=无用户地址，configured=已加载待链上核验',
  'funding.config.failed':'充值配置无效，收款保持关闭', 'funding.scan.failed':'充值来源不可用或配置校验未通过', 'funding.verify.failed':'充值交易核验暂未完成',
  'server.started': '本地服务已启动', 'server.stopping': '正在停止服务',
  'gmgn.request.start': '开始请求 GMGN', 'gmgn.request.completed': 'GMGN 请求成功',
  'gmgn.request.failed': 'GMGN 请求失败或未发出',
  'bailian.choice.normalized': '候选相对分数已归一化，原始分数随决策保留',
  'bailian.request.start': '开始请求百炼模型', 'bailian.request.completed': '百炼模型判断完成', 'bailian.request.failed': '百炼模型请求失败',
  'jev.request.start': '开始请求 Jev 判断', 'jev.request.completed': 'Jev 响应已收到', 'jev.request.failed': 'Jev 请求失败',
  'scan.started': '开始扫描', 'scan.finished': '扫描结束', 'scan.scheduled': '已安排下一轮扫描',
  'source.completed': '来源采集完成', 'source.failed': '来源不可用',
  'agent.event': '角色任务更新', 'judgment.failed': 'AI 判断失败',
  'scan.persistence_failed': '观察记录保存失败',
};
const allowed = ['validationReason', 'probabilitySum', 'title', 'description', 'candidateId', 'model', 'aiProvider', 'inputTokens', 'outputTokens', 'totalTokens', 'questionVersion', 'runId', 'requestId', 'source', 'path', 'role', 'status', 'code', 'networkCode', 'durationMs',
  'candidateCount', 'sent', 'httpStatus', 'retryAt', 'nextRunAt', 'intervalSeconds', 'gmgnConfigured', 'judgeConfigured', 'port'] as const;

/** One JSON line per event. Never serialize Error objects, request headers, bodies or config. */
export function createLogger(write: (level: LogLevel, line: string) => void = (level, line) => {
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}): Logger {
  return { log(level, event, fields = {}) {
    const safe = Object.fromEntries(allowed.filter((key) => fields[key] !== undefined)
      .map((key) => [key, typeof fields[key] === 'string' ? fields[key].slice(0, 300) : fields[key]]));
    // Log transport failures must not alter collection or account state.
    try { write(level, JSON.stringify({ time: new Date().toISOString(), level, event, message: messages[event] ?? event, ...safe })); }
    catch { /* The terminal may be closed while shutdown is in progress. */ }
  } };
}
export const logger = createLogger();
