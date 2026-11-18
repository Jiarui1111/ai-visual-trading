import type {FundingStore,Binding} from './store.ts';
import {isNetwork,normalizeAddress,type FundingNetwork} from '../../shared/funding/types.ts';
import {transaction} from '../funded/schema.ts';
export class AddressPool {
 private funding:FundingStore;
 constructor(funding:FundingStore){this.funding=funding;funding.db.exec(`CREATE TABLE IF NOT EXISTS funding_address_pool(network TEXT NOT NULL,address TEXT NOT NULL,owner TEXT,after_height INTEGER,actor TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(network,address),UNIQUE(network,owner));
 CREATE TABLE IF NOT EXISTS funding_allocation_attempts(owner TEXT NOT NULL,time INTEGER NOT NULL);`);
  transaction(funding.db,()=>{for(const r of funding.db.prepare('SELECT * FROM funding_bindings').all()){
   const old=funding.db.prepare('SELECT * FROM funding_address_pool WHERE network=? AND address=?').get(r.network!,r.address!);
   if(old&&old.owner!==null&&old.owner!==r.owner)throw Error('funding_address_conflict');
   funding.db.prepare('INSERT INTO funding_address_pool VALUES(?,?,?,?,?,?) ON CONFLICT(network,address) DO UPDATE SET owner=excluded.owner,after_height=excluded.after_height').run(r.network!,r.address!,r.owner!,r.after_height!,'existing-binding',Date.now());
  }});
 }
 import(network:FundingNetwork,addresses:string[],actor:string,now:number):{added:number}{
  if(!isNetwork(network)||!Array.isArray(addresses)||addresses.length>10000||!actor.trim()||actor.length>100||!Number.isSafeInteger(now))throw Error('funding_invalid_pool');
  const normalized=addresses.map(a=>normalizeAddress(network,a));
  return transaction(this.funding.db,()=>{let added=0;for(const address of new Set(normalized)){const result=this.funding.db.prepare('INSERT OR IGNORE INTO funding_address_pool VALUES(?,?,NULL,NULL,?,?)').run(network,address,actor,now);added+=Number(result.changes);}return {added};});
 }
 allocate(owner:string,network:FundingNetwork,afterHeight:number,now:number):Binding{
  if(!isNetwork(network)||!/^[a-zA-Z0-9_-]{1,100}$/.test(owner)||!Number.isSafeInteger(afterHeight)||afterHeight<0)throw Error('funding_invalid_owner');
  return transaction(this.funding.db,()=>{const old=this.funding.binding(owner,network);if(old)return old;
   const next=this.funding.db.prepare('SELECT address FROM funding_address_pool WHERE network=? AND owner IS NULL AND NOT EXISTS (SELECT 1 FROM funding_bindings b WHERE b.network=funding_address_pool.network AND b.address=funding_address_pool.address) ORDER BY rowid LIMIT 1').get(network);if(!next)throw Error('funding_address_pool_empty');
   this.funding.db.prepare('INSERT INTO funding_bindings(owner,network,address,after_height) VALUES(?,?,?,?)').run(owner,network,next.address!,afterHeight);
   this.funding.db.prepare('UPDATE funding_address_pool SET owner=?,after_height=?,created=? WHERE network=? AND address=? AND owner IS NULL').run(owner,afterHeight,now,network,next.address!);return this.funding.binding(owner,network)!;
  });
 }
 attempt(owner:string,now:number){transaction(this.funding.db,()=>{this.funding.db.prepare('DELETE FROM funding_allocation_attempts WHERE time<?').run(now-3600000);if(Number(this.funding.db.prepare('SELECT COUNT(*) AS n FROM funding_allocation_attempts WHERE owner=?').get(owner)!.n)>=10)throw Error('funding_rate_limited');this.funding.db.prepare('INSERT INTO funding_allocation_attempts VALUES(?,?)').run(owner,now);});}
}
