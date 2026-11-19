import {paperEntryFixture} from './paper.ts';import {randomUUID} from 'node:crypto';
export async function orderFor(address:string){const {run,quote}=await paperEntryFixture();const c=run.candidates[0];const old=c.token.id;c.token={...c.token,id:'solana:'+address,address};c.evidence!.tokenId=c.token.id;c.judgment!.input.token_id=c.token.id;c.chainJudgment!.input.token_id=c.token.id;
 if(run.decision.status!=='proposed')throw Error();const d=run.decision;d.proposal.id=randomUUID();d.proposal.tokenId=c.token.id;d.judgment.candidateIds=[c.token.id];d.judgment.selectedTokenId=c.token.id;(d.judgment.input.candidates as {token_id:string}[])[0].token_id=c.token.id;
 run.id=randomUUID();return {run,quote:{...quote,tokenId:c.token.id}};}
