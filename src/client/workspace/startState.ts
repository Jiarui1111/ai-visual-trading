import {canAllocateAsset,parseUnits,type FundingBalance} from '../../shared/funding/types.ts';
import {parseStrategyAmount} from '../../shared/strategy.ts';
import {normalizeAmountInput} from '../i18n/numberInput.ts';
/** Returns a visible reason rather than silently disabling the strategy control. */
export function strategyStartReason(asset:FundingBalance|undefined,rawAmount:string):string|null{
 if(!asset)return 'funded.choose';
 if(!canAllocateAsset(asset))return 'funded.assetUnavailable';
 try{const amount=normalizeAmountInput(rawAmount);parseStrategyAmount(amount);if(BigInt(parseUnits(amount,asset.decimals))>BigInt(asset.availableUnits))return 'funded.insufficient';}catch{return 'funded.amount';}
 return null;
}
