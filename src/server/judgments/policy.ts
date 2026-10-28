export { AI_POLICY_VERSION, AI_LIMITS } from '../../shared/aiPolicy.ts';
export const solanaQuestions = {
  concentration_is_exit_risk: { type: 'noul', instructions: 'Do the supplied GMGN platform concentration metrics indicate material exit-liquidity risk for a new position? Pool exclusions are unverified: do not assume these are circulating-wallet shares. Judge only supplied evidence, not overall token safety.' },
  manipulated_activity_risk: { type: 'noul', instructions: 'Do the supplied platform wash-trading, insider or rug-risk signals indicate materially manipulated activity? Missing signals are unknown, not clean. Rat/bundler volume shares and bot wallet shares have different denominators; bot activity alone does not prove wash trading. This is a platform-evidence judgment, not an independent chain audit.' },
};
export function pickQuestions(options: string[]) {
  return {
    best_candidate: { type: 'choice', instructions: 'Choose the relatively strongest already-reviewed candidate using the supplied market and platform-risk summaries. A relative winner need not be worth trading. Do not infer missing social evidence.',
      criteria: Object.fromEntries(options.map((option) => [option, `Candidate with option_id ${option} in state.candidates`])) },
    worth_trading_at_all: { type: 'noul', instructions: 'Do the provided reviewed candidates include a sufficiently evidenced opportunity worth advancing to an observation-only proposed selection, considering market momentum, exit liquidity, platform risk and unverified social content? Relative rank alone is not affirmative evidence. No order is authorized.' },
  };
}
