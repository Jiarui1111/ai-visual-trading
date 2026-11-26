import { resolve } from 'node:path';
import { BAILIAN_MODELS, isSupportedBailianModel } from '../shared/aiModels.ts';

export function readRuntimeConfig(environment: NodeJS.ProcessEnv, projectDirectory: string) {
  const funded=environment.FUNDED_STRATEGIES_ENABLED??'true';
  if(!['true','false'].includes(funded))throw new Error('FUNDED_STRATEGIES_ENABLED must be true or false');
  const paperAutoExecution=environment.PAPER_AUTO_EXECUTION??'false';
  if(!['true','false'].includes(paperAutoExecution))throw new Error('PAPER_AUTO_EXECUTION must be true or false');
  const port = Number(environment.PORT ?? 8000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
  const seconds = Number(environment.SCAN_INTERVAL_SECONDS ?? 600);
  if (!Number.isInteger(seconds) || seconds < 60 || seconds > 86400) throw new Error('SCAN_INTERVAL_SECONDS must be between 60 and 86400');
  const aiProvider = environment.AI_PROVIDER?.trim() || (environment.DASHSCOPE_API_KEY?.trim() ? 'bailian' : 'jev');
  if (aiProvider !== 'bailian' && aiProvider !== 'jev') throw new Error('AI_PROVIDER must be bailian or jev');
  const bailianModel = environment.DASHSCOPE_MODEL?.trim() || 'qwen3.5-122b-a10b';
  if (!isSupportedBailianModel(bailianModel)) throw new Error(`DASHSCOPE_MODEL must be one of: ${BAILIAN_MODELS.join(', ')}`);
  return { fundedStrategiesEnabled:funded==='true', paperAutoExecution:paperAutoExecution==='true', aiProvider: aiProvider as 'bailian' | 'jev', bailianModel, bailianKey: environment.DASHSCOPE_API_KEY ?? '', port, intervalMs: seconds * 1000,
    databasePath: resolve(projectDirectory, environment.DATA_DIRECTORY ?? 'data', 'office.sqlite'),
    typesafeKey: environment.TYPESAFE_API_KEY ?? '', gmgnKey: environment.GMGN_API_KEY ?? '' };
}
