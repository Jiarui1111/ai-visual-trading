/** Suppress late private results after identity changes or a newer read. */
export class FundingLoader<T> {
 private owner='';private version=0;private load:()=>Promise<T>;
 constructor(load:()=>Promise<T>){this.load=load;}
 setOwner(owner:string):boolean {if(owner===this.owner)return false;this.owner=owner;this.version++;return true;}
 async read():Promise<T|null>{if(!this.owner)return null;const version=++this.version;try{const value=await this.load();return version===this.version?value:null;}catch(error){if(version!==this.version)return null;throw error;}}
}
