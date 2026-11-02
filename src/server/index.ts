import {handleAccountRequest} from './api/account.ts';
import {createAccountApplication,type AccountApplication} from './identity/application.ts';
import {PaperRiskMonitor} from './trading/riskMonitor.ts';
import { PaperEntryWorkflow } from './trading/entryWorkflow.ts';
import { GmgnQuoteSource } from './sources/gmgn/quote.ts';
import { logger } from './logging/logger.ts';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './api/scenarios.ts';
import { handleObservationRequest, type ObservationView } from './api/observation.ts';
import { readRuntimeConfig } from './config.ts';
import { ObservationStore } from './storage/observationStore.ts';
import { GmgnClient } from './sources/gmgn/client.ts';
import { GmgnEvidenceSource } from './sources/gmgn/evidence.ts';
import { GmgnTrendingSource } from './sources/gmgn/trending.ts';
import { TrendingMarketSource } from './sources/trendingMarket.ts';
import { createJudges } from './judgments/factory.ts';
import { ObservationRunner } from './observation/runner.ts';
import { shutdownObservation, stopWorkers } from './lifecycle.ts';

const staticFiles: Record<string, { file: string; contentType: string }> = {
  '/': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/app.js': { file: 'app.js', contentType: 'text/javascript; charset=utf-8' },
  '/account.css': { file:'account.css',contentType:'text/css; charset=utf-8' },
  '/styles.css': { file: 'styles.css', contentType: 'text/css; charset=utf-8' },
};

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

export function createApplicationServer(publicDirectory: string, observation?: ObservationView, account?:AccountApplication): Server {
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const accountResponse=await handleAccountRequest(request,url,account);
      if(accountResponse){
        const headers:Record<string,string|string[]>={...securityHeaders,...Object.fromEntries(accountResponse.headers)};
        const cookies=accountResponse.headers.getSetCookie();if(cookies.length)headers['set-cookie']=cookies;
        response.writeHead(accountResponse.status,headers);
        response.end(Buffer.from(await accountResponse.arrayBuffer()));return;
      }
      const apiRequest = new Request(url, { method: request.method });
      const apiResponse = handleObservationRequest(apiRequest, observation) ?? handleApiRequest(apiRequest);
      if (apiResponse) {
        response.writeHead(apiResponse.status, { ...securityHeaders, ...Object.fromEntries(apiResponse.headers) });
        response.end(Buffer.from(await apiResponse.arrayBuffer()));
        return;
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { ...securityHeaders, Allow: 'GET, HEAD' });
        response.end();
        return;
      }
      const asset = staticFiles[url.pathname];
      if (!asset) {
        response.writeHead(404, securityHeaders);
        response.end();
        return;
      }
      const contents = await readFile(join(publicDirectory, asset.file));
      response.writeHead(200, { ...securityHeaders, 'Content-Type': asset.contentType, 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : contents);
    } catch (error) {
      console.error('Request failed:', error);
      response.writeHead(500, securityHeaders);
      response.end('Internal server error');
    }
  });
}

const executedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executedDirectly) {
  try {
    const publicDirectory = join(dirname(fileURLToPath(import.meta.url)), 'public');
    const config = readRuntimeConfig(process.env, resolve(publicDirectory, '../..'));
    const store = new ObservationStore(config.databasePath);
    let account:AccountApplication;
    try{account=createAccountApplication(dirname(config.databasePath),process.env,config.port);}catch(error){store.close();throw error;}
    const gmgn = new GmgnClient(config.gmgnKey);
    const source = new TrendingMarketSource([new GmgnTrendingSource(gmgn)]);
    const judges = createJudges(config);
    const quotes=new GmgnQuoteSource(gmgn);
    const riskMonitor=new PaperRiskMonitor({store:store.paper,quotes,autoExecution:config.paperAutoExecution});
    const runner = new ObservationRunner({ store, source, evidence: new GmgnEvidenceSource(gmgn),
      ...judges, riskMonitor, paperEntry: new PaperEntryWorkflow(store.paper, quotes), intervalMs: config.intervalMs });
    const server = createApplicationServer(publicDirectory, { snapshot: () => runner.snapshot(), getRun: (id) => store.get(id) },account);
    let stopping = false;
    const shutdown = async () => {
      if (stopping) return;
      stopping = true;
      logger.log('info', 'server.stopping');
      try { await shutdownObservation(server, {stop:()=>stopWorkers([runner,riskMonitor])}, {close:()=>{try{store.close();}finally{account.close();}}}); }
      catch { console.error('服务已关闭，但观察记录保存失败。请检查数据目录。'); process.exitCode = 1; }
    };
    server.once('error', (error: NodeJS.ErrnoException) => {
      console.error(error.code === 'EADDRINUSE' ? `端口 ${config.port} 已被占用。请停止已有服务，或通过 PORT 指定其他端口。` : '本地服务启动失败。');
      void shutdown().finally(() => { process.exitCode = 1; });
    });
    process.once('SIGINT', () => { void shutdown(); });
    process.once('SIGTERM', () => { void shutdown(); });
    server.listen(config.port, '127.0.0.1', () => {
      console.log(`AI 可视化交易已启动：http://127.0.0.1:${config.port} · 观察模式`);
      logger.log('info', 'server.started', { port: config.port, intervalSeconds: config.intervalMs / 1000, gmgnConfigured: Boolean(config.gmgnKey.trim()), judgeConfigured: judges.judge.configured, aiProvider: config.aiProvider });
      riskMonitor.start();
      runner.start();
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    console.error(message === 'database_in_use' ? '观察数据目录正在被另一个服务使用。请停止已有服务后再启动。'
      : message.startsWith('PAPER_AUTO_EXECUTION must') || message.startsWith('PORT must') || message.startsWith('SCAN_INTERVAL_SECONDS must') || message.startsWith('AI_PROVIDER must') || message.startsWith('DASHSCOPE_MODEL must') ? message : '无法初始化观察服务，请检查数据目录权限与配置。');
    process.exitCode = 1;
  }
}
