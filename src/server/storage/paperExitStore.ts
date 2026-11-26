import {migratePaperMultiPosition} from '../funded/multiPositionMigration.ts';
import type {DatabaseSync} from 'node:sqlite';
import type {ObservedToken,ObservationRun} from '../../shared/observation.ts';
import type {PaperPosition,PaperQuote,PaperSale,PaperRiskState,PaperExitAssessment} from '../../shared/paperTrading.ts';
import {evaluateExit} from '../trading/exits.ts';
import {PaperTradingError} from '../trading/policy.ts';
import {safeInteger} from '../trading/decimal.ts';
import {DEFAULT_EXIT_POLICY,type ExitPolicySnapshot} from '../../shared/exitPolicy.ts';

export class PaperExitStore {
 private db:DatabaseSync;
 private exitPolicy:ExitPolicySnapshot;
 constructor(db:DatabaseSync,exitPolicy:ExitPolicySnapshot=DEFAULT_EXIT_POLICY) {
  this.db=db;this.exitPolicy=exitPolicy;
  this.transaction(()=>{
   const schema=String(db.prepare("SELECT sql FROM sqlite_master WHERE name='paper_ledger'").get()!.sql);
   if(!schema.includes("'sell'")) {
    db.exec(`CREATE TABLE paper_ledger_exit_migration (id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('deposit','buy','sell')),
      delta_micros INTEGER NOT NULL,fee_micros INTEGER NOT NULL CHECK(fee_micros>=0),balance_after_micros INTEGER NOT NULL CHECK(balance_after_micros>=0),order_id TEXT UNIQUE);
      INSERT INTO paper_ledger_exit_migration SELECT * FROM paper_ledger;
      DROP TABLE paper_ledger; ALTER TABLE paper_ledger_exit_migration RENAME TO paper_ledger;`);
   }
   db.exec(`CREATE TABLE IF NOT EXISTS paper_sales(id TEXT PRIMARY KEY,position_id TEXT NOT NULL UNIQUE,pnl_micros INTEGER NOT NULL,payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS paper_risk(id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL);`);
  });
  migratePaperMultiPosition(db);
 }
 private transaction<T>(work:()=>T):T {
  this.db.exec('BEGIN IMMEDIATE');try{const result=work();this.db.exec('COMMIT');return result;}catch(error){this.db.exec('ROLLBACK');throw error;}
 }
 listPositionIds():string[]{return this.db.prepare("SELECT id FROM paper_positions WHERE state='open' ORDER BY rowid").all().map(r=>String(r.id));}
 listContexts(){return this.db.prepare("SELECT id FROM paper_positions WHERE state='open' ORDER BY rowid").all().map(r=>this.context(String(r.id))!);}
 context(positionId?:string):{position:PaperPosition;token:ObservedToken;poolAddress:string}|null {
  const rows=positionId?this.db.prepare("SELECT payload FROM paper_positions WHERE state='open' AND id=?").all(positionId):this.db.prepare("SELECT payload FROM paper_positions WHERE state='open'").all();
  if(rows.length>1)throw new PaperTradingError('paper_position_required');const row=rows[0];if(!row)return null;
  const position=JSON.parse(String(row.payload)) as PaperPosition;
  const fill=this.db.prepare('SELECT plan_id FROM paper_fills WHERE id=?').get(position.id);
  const plan=fill?this.db.prepare('SELECT payload FROM paper_plans WHERE id=?').get(fill.plan_id!):undefined;
  if(!plan)throw new PaperTradingError('paper_position_context_missing');
  const saved=JSON.parse(String(plan.payload)) as {run:ObservationRun;quote:PaperQuote};
  const token=saved.run.candidates.find(c=>c.token.id===position.tokenId)?.token;
  if(!token||!saved.quote.poolAddress)throw new PaperTradingError('paper_position_context_missing');
  return {position,token,poolAddress:saved.quote.poolAddress};
 }
 snapshot():{sales:PaperSale[];realizedPnlMicros:number;risk?:PaperRiskState;positionRisks:Record<string,PaperRiskState>} {
  const risk=this.db.prepare('SELECT payload FROM paper_risk WHERE id=1').get();
  const pnl=Number(this.db.prepare('SELECT COALESCE(SUM(pnl_micros),0) AS pnl FROM paper_sales').get()!.pnl);
  if(!Number.isSafeInteger(pnl))throw new PaperTradingError('paper_amount_out_of_range');
  const positionRisks=Object.fromEntries(this.db.prepare('SELECT position_id,payload FROM paper_position_risk ORDER BY rowid').all().map(r=>[String(r.position_id),JSON.parse(String(r.payload))]));
  return {positionRisks,sales:this.db.prepare('SELECT payload FROM paper_sales ORDER BY rowid DESC').all().map(r=>JSON.parse(String(r.payload)) as PaperSale),realizedPnlMicros:pnl,
   ...(risk?{risk:JSON.parse(String(risk.payload)) as PaperRiskState}:{})};
 }
 setRisk(state:PaperRiskState,positionId?:string):void {
  const id=positionId??state.assessment?.positionId??this.context()?.position.id;
  if(id){this.db.prepare('INSERT INTO paper_position_risk VALUES(?,?) ON CONFLICT(position_id) DO UPDATE SET payload=excluded.payload').run(id,JSON.stringify(state));return;}
  this.db.prepare('INSERT INTO paper_risk(id,payload) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(JSON.stringify(state));
 }
 fail(code:string,now:number,positionId?:string):void {
  const id=positionId??this.listPositionIds()[0];const prior=id?this.snapshot().positionRisks[id]?.assessment:undefined;
  const context=id&&this.db.prepare("SELECT id FROM paper_positions WHERE id=? AND state='open'").get(id)?{position:{id}}:null;
  const assessment=prior&&context?.position.id===prior.positionId?prior:undefined;
  this.setRisk({status:'error',checkedAt:new Date(now).toISOString(),code,...(assessment?{assessment}:{})},context?.position.id);
 }
 assess(quote:PaperQuote,now:number,manualStop=false,positionId?:string):PaperExitAssessment {
  return this.transaction(()=>{
   const ctx=this.context(positionId);if(!ctx)throw new PaperTradingError('paper_position_missing');
   const assessment=evaluateExit(ctx.position,quote,ctx.poolAddress,now,manualStop,this.exitPolicy);
   this.setRisk({status:assessment.reason==='hold'?'holding':'signal',checkedAt:assessment.checkedAt,code:null,assessment});return assessment;
  });
 }
 sell(positionId:string,quote:PaperQuote,now:number,manualStop=false):PaperSale {
  return this.transaction(()=>{
   const prior=this.db.prepare('SELECT payload FROM paper_sales WHERE position_id=?').get(positionId);if(prior)return JSON.parse(String(prior.payload)) as PaperSale;
   const ctx=this.context(positionId);if(!ctx||ctx.position.id!==positionId)throw new PaperTradingError('paper_position_changed');
   const a=evaluateExit(ctx.position,quote,ctx.poolAddress,now,manualStop,this.exitPolicy);if(a.reason==='hold')throw new PaperTradingError('paper_exit_not_triggered');
   const account=this.db.prepare('SELECT cash_micros,version FROM paper_accounts WHERE id=1').get()!;
   const cash=BigInt(String(account.cash_micros)),ledger=this.db.prepare('SELECT SUM(delta_micros) AS cash FROM paper_ledger').get()!;
   if(cash!==BigInt(String(ledger.cash)))throw new PaperTradingError('paper_ledger_inconsistent');
   const after=safeInteger(cash+BigInt(a.creditMicros));
   const sale:PaperSale={...a,reason:a.reason,id:`paper-sell:${positionId}`,symbol:ctx.position.symbol,...(ctx.position.imageUrl?{imageUrl:ctx.position.imageUrl}:{}),createdAt:a.checkedAt,cashAfterMicros:after};
   this.db.prepare('INSERT INTO paper_sales(id,position_id,pnl_micros,payload) VALUES(?,?,?,?)').run(sale.id,positionId,sale.pnlMicros,JSON.stringify(sale));
   const closed=this.db.prepare("UPDATE paper_positions SET state='closed' WHERE id=? AND state='open'").run(positionId);if(Number(closed.changes)!==1)throw new PaperTradingError('paper_position_changed');
   this.db.prepare('UPDATE paper_accounts SET cash_micros=?,version=version+1 WHERE id=1').run(after);
   this.db.prepare("INSERT INTO paper_ledger(id,kind,delta_micros,fee_micros,balance_after_micros,order_id) VALUES(?,'sell',?,?,?,?)").run(sale.id,sale.creditMicros,sale.feeMicros,after,sale.id);
   this.setRisk({status:'sold',checkedAt:a.checkedAt,code:null,assessment:a});return sale;
  });
 }
}
