import type {PaperAccountStore} from '../storage/paperAccountStore.ts';import type {ObservationRun,ObservedToken} from '../../shared/observation.ts';
import type {PaperFill,PaperPosition,PaperQuote,PaperSale,PaperRiskState,PaperExitAssessment} from '../../shared/paperTrading.ts';
export interface PositionContext{position:PaperPosition;token:ObservedToken;poolAddress:string;}
export interface ExitRepository{
 listPositionIds():string[];listContexts():PositionContext[];context(positionId?:string):PositionContext|null;
 snapshot():{sales:PaperSale[];realizedPnlMicros:number;positionRisks?:Record<string,PaperRiskState>;risk?:PaperRiskState};
 setRisk(state:PaperRiskState,positionId?:string):void;fail(code:string,now:number,positionId?:string):void;
 assess(quote:PaperQuote,now:number,manual?:boolean,positionId?:string):PaperExitAssessment;
 sell(positionId:string,quote:PaperQuote,now:number,manual?:boolean):PaperSale;
 exitRequested?(positionId:string):boolean;
}
export interface TradingAccountRepository extends Pick<PaperAccountStore,'snapshot'|'getPreview'|'savePreview'>{exits:ExitRepository;fill(planId:string,now:number,completedRun?:ObservationRun):PaperFill;}
