import {initialWithdrawalForm} from './view.ts';import {withdrawalSnapshot,withdrawalQuote,withdrawalSubmit,withdrawalRequest} from './api.ts';import {parseUnits,formatUnits,isNetwork,isSymbol,type FundingView} from '../../shared/funding/types.ts';import {tr} from '../i18n/index.ts';
export class WithdrawalController {
 state=initialWithdrawalForm();private owner='';private epoch=0;private update:()=>void;private refreshFunding:()=>void;private funding:()=>FundingView|null|undefined;
 constructor(update:()=>void,refreshFunding:()=>void,funding:()=>FundingView|null|undefined){this.update=update;this.refreshFunding=refreshFunding;this.funding=funding;}
 setOwner(owner:string){if(owner===this.owner)return;this.owner=owner;this.epoch++;this.state=initialWithdrawalForm();if(owner)void this.refresh();}
 async refresh(){const epoch=this.epoch;try{const v=await withdrawalSnapshot();if(epoch!==this.epoch)return;this.state.snapshot=v;this.update();}catch{if(epoch===this.epoch){this.state.error='w.error';this.update();}}}
 input(input:HTMLInputElement){if(input.name==='withdrawalAddress')this.state.address=input.value;if(input.name==='withdrawalAmount')this.state.amount=input.value;if(input.name==='withdrawalCode')this.state.code=input.value;}
 private async action(work:()=>Promise<void>){if(this.state.busy||!this.owner)return;const epoch=this.epoch,old=this.state;old.busy=true;old.error='';this.update();try{await work();}catch{if(epoch===this.epoch)old.error='w.error';}finally{if(epoch===this.epoch){old.busy=false;this.update();}}}
 click(button:HTMLButtonElement){if(this.state.busy)return;
 if(isNetwork(button.dataset.wNetwork)){this.state.network=button.dataset.wNetwork;this.state.quote=null;this.state.challenge='';this.state.code='';this.update();return;}
 if(isSymbol(button.dataset.wSymbol)){this.state.symbol=button.dataset.wSymbol;this.state.quote=null;this.state.challenge='';this.state.code='';this.update();return;}
 if(button.dataset.w==='edit'){this.state.quote=null;this.state.challenge='';this.state.code='';this.update();}
 if(button.dataset.w==='all'){const p=this.state.snapshot?.policies.find(p=>p.network===this.state.network&&p.symbol===this.state.symbol),a=this.funding()?.assets.find(a=>a.network===this.state.network&&a.symbol===this.state.symbol);if(p&&a){const units=BigInt(a.availableUnits)-BigInt(p.feeUnits);this.state.amount=units>0n?formatUnits(units>BigInt(p.maxUnits)?p.maxUnits:units.toString(),p.decimals):'0';this.update();}}
 if(button.dataset.w==='send-code'){const s=this.state;void this.action(async()=>{if(!s.quote)return;const value=await withdrawalRequest('withdrawals/code',{quoteId:s.quote.id});if(this.state!==s)return;if(!value||typeof value!=='object'||!('id'in value)||typeof value.id!=='string')throw Error();s.challenge=value.id;});}
 if(button.dataset.wCancel){const s=this.state;void this.action(async()=>{await withdrawalRequest('withdrawals/cancel',{id:button.dataset.wCancel});if(this.state!==s)return;await this.refresh();this.refreshFunding();});}
 }
 submit(form:HTMLFormElement){const s=this.state;
 if(form.dataset.form==='withdrawal-quote')void this.action(async()=>{const p=s.snapshot?.policies.find(p=>p.network===s.network&&p.symbol===s.symbol);if(!p)throw Error();const q=await withdrawalQuote({network:s.network,symbol:s.symbol,address:s.address,units:parseUnits(s.amount,p.decimals)});if(this.state!==s)return;s.quote=q;s.key=crypto.randomUUID();s.challenge='';s.code='';});
 if(form.dataset.form==='withdrawal-submit')void this.action(async()=>{if(!s.quote||!s.challenge)throw Error();await withdrawalSubmit({quoteId:s.quote.id,key:s.key,challengeId:s.challenge,code:s.code});if(this.state!==s)return;s.quote=null;s.code='';s.challenge='';s.amount='';await this.refresh();this.refreshFunding();});
 }
}
