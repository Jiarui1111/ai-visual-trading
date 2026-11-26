import type {FundingNetwork,FundingSymbol} from './funding/types.ts';
import type {StrategyTask} from './strategy.ts';
import type {PaperAccountSnapshot} from './paperTrading.ts';
import type {ExitPolicySnapshot} from './exitPolicy.ts';
export interface SettlementAsset {network:FundingNetwork;symbol:FundingSymbol;decimals:6|18;}
export interface FundedTask extends StrategyTask {funding:SettlementAsset;control:'run'|'sell'|'stop';settledAt:string|null;}
export interface FundedAccountView {pendingSellPositionIds?:string[];kind:'funded';control:'run'|'sell'|'stop';taskId:string;funding:SettlementAsset;account:PaperAccountSnapshot;allocatedUnits:string;settledAt:string|null;}
export interface FundedStartInput {amount:string;network:FundingNetwork;symbol:FundingSymbol;idempotencyKey:string;exitPolicy?:ExitPolicySnapshot;}
