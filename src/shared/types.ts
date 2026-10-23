export type RoleId = 'CHIEF' | 'SCAN' | 'VET' | 'SOCIAL' | 'SIZE' | 'FILLS' | 'RISK' | 'CRAWLER';
export type RoleColor = 'pink' | 'blue' | 'white' | 'coral' | 'green' | 'yellow' | 'purple';
export type RoleStatus = '待命' | '工作中' | '已完成';

export interface RoleDefinition {
  id: RoleId;
  name: string;
  color: RoleColor;
  icon: string;
  description: string;
}

export interface Candidate {
  symbol: string;
  chain: string;
  address: string;
  status: '观察' | '审查中' | '拒绝' | '入选';
  reason: string;
}

export interface TradeFill {
  symbol: string;
  quantity: number;
  price: number;
  fee: number;
}

export interface ScenarioEvent {
  time: string;
  phase: string;
  role: RoleId | null;
  title: string;
  description: string;
  price: number;
  candidates?: Candidate[];
  candidateUpdate?: Partial<Candidate> & Pick<Candidate, 'symbol'>;
  evidence?: Record<string, string>;
  decision?: string;
  buy?: TradeFill;
  sell?: TradeFill;
}

export interface ScenarioRecord {
  id: string;
  kind: 'sample_replay';
  label: string;
  market: Pick<Candidate, 'symbol' | 'chain'>;
  openingBalance: number;
  events: ScenarioEvent[];
}

export interface OrderRecord extends TradeFill {
  side: '买入' | '卖出';
  time: string;
}

export interface Position {
  symbol: string;
  quantity: number;
  entryPrice: number;
  entryFee: number;
}

export interface ChartPoint {
  time: string;
  value: number;
}

export interface Frame extends ScenarioEvent {
  index: number;
  balance: number;
  position: Position | null;
  realizedPnl: number;
  orders: OrderRecord[];
  candidates: Candidate[];
  evidence: Record<string, string>;
  roleStatuses: Record<RoleId, RoleStatus>;
  equity: number;
  equityHistory: ChartPoint[];
  priceHistory: ChartPoint[];
  activity: Pick<ScenarioEvent, 'time' | 'role' | 'title' | 'description'>[];
}
