export type AuthenticationPurpose='login'|'register';
export interface AccountUser { id:string;email:string;createdAt:string;authProvider?:'email'|'google'; }
export interface FundingAvailability {
  enabled:false;reason:'network_not_configured';asset:null;network:null;
  availableUnits:'0';frozenUnits:'0';totalUnits:'0';records:never[];
}
export interface AccountSession {
  authenticated:boolean;user:AccountUser|null;delivery:'local'|'resend';
  funding:FundingAvailability;
  googleConfigured?:boolean;
}
export const unavailableFunding=():FundingAvailability=>({enabled:false,reason:'network_not_configured',asset:null,network:null,availableUnits:'0',frozenUnits:'0',totalUnits:'0',records:[]});
export class AccountError extends Error {
  readonly code:string;readonly status:number;
  constructor(code:string,status=400){super(code);this.code=code;this.status=status;}
}
