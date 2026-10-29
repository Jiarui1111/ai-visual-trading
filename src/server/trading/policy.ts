export { PAPER_ENTRY_POLICY as PAPER_POLICY } from '../../shared/paperPolicy.ts';
export class PaperTradingError extends Error {
  readonly code: string;
  constructor(code: string) { super(code); this.code = code; }
}
