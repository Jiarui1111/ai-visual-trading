import { proposedRun, reviewNow } from './ai.ts';
import type { PaperAccountSnapshot, PaperQuote } from '../../src/shared/paperTrading.ts';
export const paperAccount: PaperAccountSnapshot = { mode:'paper',policyVersion:'paper-entry-v1',autoExecution:false,executionBlockedReason:'exit_monitoring_unavailable',initialCashMicros:1000000000,cashMicros:1000000000,version:0,position:null,fills:[] };
export async function paperEntryFixture() {
 const run = await proposedRun();
 const quote: PaperQuote = {source:'GMGN',tokenId:run.candidates[0].token.id,poolAddress:run.candidates[0].token.poolAddress!,fetchedAt:new Date(reviewNow).toISOString(),pricePicoUsd:'2000000000000',liquidityMicros:100000000000};
 return {run,quote};
}
