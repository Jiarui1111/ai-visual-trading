import type {AccountSession} from '../../shared/account.ts';
/** Discard reads superseded by another read or an authentication mutation. */
export class AccountSessionLoader {
 private generation=0;private load:()=>Promise<AccountSession>;
 constructor(load:()=>Promise<AccountSession>){this.load=load;}
 invalidate():void {this.generation++;}
 async read():Promise<AccountSession|null> {
  const generation=++this.generation;
  try{const session=await this.load();return generation===this.generation?session:null;}
  catch(error){if(generation!==this.generation)return null;throw error;}
 }
}
