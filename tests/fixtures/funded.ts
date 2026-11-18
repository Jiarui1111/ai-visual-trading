import {FundingStore} from '../../src/server/funding/store.ts';
import {FundedStrategyStore} from '../../src/server/funded/strategyStore.ts';
const network='ethereum' as const,symbol='USDC' as const;
export function fundedFixture(path=':memory:'){
 const funding=new FundingStore(path),address='0x'+'1'.repeat(40),contract='0x'+'2'.repeat(40);
 funding.asset(network,{symbol,contract,decimals:6});funding.bind('owner',network,address,100);
 funding.credit('owner',{id:'initial',network,symbol,contract,receiver:address,transactionHash:'0x'+'a'.repeat(64),units:'1000000000'});
 const registry=new FundedStrategyStore(funding);
 return {funding,registry,input:{amount:'1000',network,symbol,idempotencyKey:'initial-start-0001'}};
}
