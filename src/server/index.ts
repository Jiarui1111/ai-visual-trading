import {FundedStrategyStore} from './funded/strategyStore.ts';
import {createFundedRuntimeFactory} from './funded/runtime.ts';
import {localDocumentRedirect} from './identity/localOrigin.ts';
import {handleWithdrawalRequest} from './api/withdrawals.ts';
import {handleAdminRequest} from './api/admin.ts';
import {createAdminApplication,type AdminApplication} from './admin/application.ts';
import {handlePublicMetricsRequest} from './api/publicMetrics.ts';
import type {DatabaseSync} from 'node:sqlite';
import type {WithdrawalService} from './withdrawals/service.ts';
import {handleFundingRequest} from './api/funding.ts';
import {createFundingApplication} from './funding/application.ts';
import type {FundingService} from './funding/service.ts';
import {handleStrategyRequest} from './api/strategy.ts';
import {StrategyService} from './strategy/service.ts';
import {StrategyStore} from './strategy/store.ts';
import {createStrategyRuntimeFactory} from './strategy/runtime.ts';
import {handleAccountRequest} from './api/account.ts';
import {createAccountApplication,type AccountApplication} from './identity/application.ts';
import { GmgnQuoteSource } from './sources/gmgn/quote.ts';
import { logger } from './logging/logger.ts';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './api/scenarios.ts';
import { handleObservationRequest, type ObservationView } from './api/observation.ts';
import { readRuntimeConfig } from './config.ts';
import { GmgnClient } from './sources/gmgn/client.ts';
import { GmgnEvidenceSource } from './sources/gmgn/evidence.ts';
import { GmgnTrendingSource } from './sources/gmgn/trending.ts';
import { TrendingMarketSource } from './sources/trendingMarket.ts';
import { createJudges } from './judgments/factory.ts';
import { shutdownObservation } from './lifecycle.ts';

const staticFiles: Record<string, { file: string; contentType: string }> = {
  '/withdrawal-admin.js': {file:'withdrawal-admin.js',contentType:'text/javascript; charset=utf-8'},
  '/withdrawal-admin.css': {file:'withdrawal-admin.css',contentType:'text/css; charset=utf-8'},
  '/admin.js': {file:'admin.js',contentType:'text/javascript; charset=utf-8'},
  '/admin.css': {file:'admin.css',contentType:'text/css; charset=utf-8'},
  '/': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/workspace': {file:'index.html',contentType:'text/html; charset=utf-8'},
  '/office': {file:'index.html',contentType:'text/html; charset=utf-8'},
  '/history': {file:'index.html',contentType:'text/html; charset=utf-8'},
  '/withdrawal-admin': {file:'withdrawal-admin.html',contentType:'text/html; charset=utf-8'},
  '/admin': {file:'admin.html',contentType:'text/html; charset=utf-8'},
  '/i18n.css': {file:'i18n.css',contentType:'text/css; charset=utf-8'},
  '/workspace.css': {file:'workspace.css',contentType:'text/css; charset=utf-8'},
  '/brand-mark.svg': {file:'brand-mark.svg',contentType:'image/svg+xml'},
  '/brand-mark-light.svg': {file:'brand-mark-light.svg',contentType:'image/svg+xml'},
  '/apple-touch-icon.png': {file:'apple-touch-icon.png',contentType:'image/png'},
  '/index.html': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/app.js': { file: 'app.js', contentType: 'text/javascript; charset=utf-8' },
  '/account.css': { file:'account.css',contentType:'text/css; charset=utf-8' },
  '/styles.css': { file: 'styles.css', contentType: 'text/css; charset=utf-8' },
};

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://gmgn.ai https://*.gmgn.ai; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

export function createApplicationServer(publicDirectory: string, observation?: ObservationView, account?:AccountApplication,strategies?:StrategyService,funding?:FundingService,withdrawals?:WithdrawalService,metricsDatabase?:DatabaseSync,admin?:AdminApplication): Server {
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const page=staticFiles[url.pathname];
      if(account&&page?.contentType==='text/html; charset=utf-8'){
        const target=localDocumentRedirect(request.headers.host,request.method??'GET',url.pathname,url.search,account.config.origin);
        if(target){response.writeHead(307,{...securityHeaders,Location:target,'Cache-Control':'no-store'});response.end();return;}
      }
      const accountResponse=await handleAdminRequest(request,url,admin,account,withdrawals)??await handleWithdrawalRequest(request,url,account,withdrawals)??await handleFundingRequest(request,url,account,funding)??await handleStrategyRequest(request,url,account,strategies,funding)??await handleAccountRequest(request,url,account);
      if(accountResponse){
        const headers:Record<string,string|string[]>={...securityHeaders,...Object.fromEntries(accountResponse.headers)};
        const cookies=accountResponse.headers.getSetCookie();if(cookies.length)headers['set-cookie']=cookies;
        response.writeHead(accountResponse.status,headers);
        response.end(Buffer.from(await accountResponse.arrayBuffer()));return;
      }
      const apiRequest = new Request(url, { method: request.method });
      const apiResponse = handlePublicMetricsRequest(apiRequest,metricsDatabase) ?? handleObservationRequest(apiRequest, observation) ?? handleApiRequest(apiRequest);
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
    const directory=dirname(config.databasePath);
    const account=createAccountApplication(directory,process.env,config.port);
    let registry:StrategyStore;
    try{registry=new StrategyStore(join(directory,'strategies.sqlite'));}catch(error){account.close();throw error;}
    let funds:ReturnType<typeof createFundingApplication>;
    try{funds=createFundingApplication(directory,process.env);}catch(error){registry.close();account.close();throw error;}
    const gmgn = new GmgnClient(config.gmgnKey);
    const source = new TrendingMarketSource([new GmgnTrendingSource(gmgn)]);
    const judges = createJudges(config);
    const quotes=new GmgnQuoteSource(gmgn);
    const enabled=config.fundedStrategiesEnabled;
    const dependencies={source,evidence:new GmgnEvidenceSource(gmgn),...judges,quotes,intervalMs:config.intervalMs};
    funds.service.strategyMode=enabled?'funded':'paper';
    const funded=enabled?new FundedStrategyStore(funds.store):null;
    if(funded&&registry.unfinished().length)throw Error('funded_legacy_tasks_active');
    if(!funded&&funds.store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='funded_tasks'").get()&&funds.store.db.prepare("SELECT id FROM funded_tasks WHERE state NOT IN ('stopped','failed') LIMIT 1").get())throw Error('funded_mode_required');
    const historyService=funded?new StrategyService(registry,createStrategyRuntimeFactory(directory,dependencies)):undefined;
    const strategies=new StrategyService(funded??registry,funded?createFundedRuntimeFactory(directory,funds.store,funded,dependencies):createStrategyRuntimeFactory(directory,dependencies),Date.now,historyService);
    const admin=createAdminApplication(directory,resolve(publicDirectory,'../..'),process.env,account.store,funds.store,funds.withdrawals);
    const server=createApplicationServer(publicDirectory,undefined,account,strategies,funds.service,funds.withdrawals,funds.store.db,admin);
    let stopping = false;
    const shutdown = async () => {
      if (stopping) return;
      stopping = true;
      logger.log('info', 'server.stopping');
      try { await shutdownObservation(server, {stop:async()=>{await Promise.all([strategies.close(),funds.service.stop(),funds.withdrawals.stop()]);}}, {close:()=>{try{admin.close();}finally{try{funds.store.close();}finally{try{registry.close();}finally{account.close();}}}}}); }
      catch { console.error('服务已关闭，但观察记录保存失败。请检查数据目录。'); process.exitCode = 1; }
    };
    server.once('error', (error: NodeJS.ErrnoException) => {
      console.error(error.code === 'EADDRINUSE' ? `端口 ${config.port} 已被占用。请停止已有服务，或通过 PORT 指定其他端口。` : '本地服务启动失败。');
      void shutdown().finally(() => { process.exitCode = 1; });
    });
    process.once('SIGINT', () => { void shutdown(); });
    process.once('SIGTERM', () => { void shutdown(); });
    server.listen(config.port, '127.0.0.1', () => {
      console.log(`TraceTrade 已启动：${account.config.origin} · ${strategies.funded?'资金策略工作台':'虚拟策略工作台'}`);
      logger.log('info', 'server.started', { status:strategies.funded?'funded':'paper', port: config.port, intervalSeconds: config.intervalMs / 1000, gmgnConfigured: Boolean(config.gmgnKey.trim()), judgeConfigured: judges.judge.configured, aiProvider: config.aiProvider });
      strategies.run();funds.service.start();funds.withdrawals.start();
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    console.error(message === 'database_in_use' ? '观察数据目录正在被另一个服务使用。请停止已有服务后再启动。'
      : message.startsWith('FUNDED_STRATEGIES_ENABLED must') || message.startsWith('PAPER_AUTO_EXECUTION must') || message.startsWith('PORT must') || message.startsWith('SCAN_INTERVAL_SECONDS must') || message.startsWith('AI_PROVIDER must') || message.startsWith('DASHSCOPE_MODEL must') ? message : '无法初始化观察服务，请检查数据目录权限与配置。');
    process.exitCode = 1;
  }
}
