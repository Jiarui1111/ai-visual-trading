import {inspectFundingConfig} from '../src/server/funding/configuration.ts';
const {status,config}=inspectFundingConfig(process.env.FUNDING_CONFIG_FILE);
const messages={not_configured:'未设置 FUNDING_CONFIG_FILE。请将 .env 指向填写完整的收款 JSON 文件。',unreadable:'无法读取配置文件，请检查路径和权限。',invalid:'配置格式无效，请检查网络、合约、精度、RPC 和用户地址绑定。',empty:'配置没有网络，收款未开放。',addresses_missing:'网络已配置，但没有用户收款地址绑定。',configured:'配置格式检查通过。仍需启动服务完成网络与合约链上核验，不代表已经可以收款。'};
console.log(messages[status]);
for(const network of config.networks)console.log(`${network.id}: ${network.assets.map(a=>a.symbol).join(', ')}; 用户地址 ${network.receivers.length} 个`);
// Do not output addresses, user IDs, RPC URLs or errors containing configuration secrets.
if(status!=='configured')process.exitCode=1;
