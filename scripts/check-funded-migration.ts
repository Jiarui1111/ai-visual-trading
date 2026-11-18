/** Read-only; no default paths and no balance migration. */
import {inspectFundedMigration} from '../src/server/funded/preflight.ts';
const [legacy,funding,...rest]=process.argv.slice(2);if(!legacy||!funding||rest.length)throw Error('Usage: <legacy strategies.sqlite> <funding.sqlite>');
try{const result=inspectFundedMigration(legacy,funding);console.log(JSON.stringify(result));if(!result.ready)process.exitCode=1;}catch{console.error('Preflight failed; no balances were modified. Check database paths and ledger consistency.');process.exitCode=1;}
