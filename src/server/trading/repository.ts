import type {PaperAccountStore} from '../storage/paperAccountStore.ts';
import type {ObservationRun} from '../../shared/observation.ts';
import type {PaperFill} from '../../shared/paperTrading.ts';
type ExitMethods=Pick<PaperAccountStore['exits'],'context'|'snapshot'|'setRisk'|'fail'|'assess'|'sell'>;
export interface TradingAccountRepository extends Pick<PaperAccountStore,'snapshot'|'getPreview'|'savePreview'> {
 exits:ExitMethods;
 fill(planId:string,now:number,completedRun?:ObservationRun):PaperFill;
}
