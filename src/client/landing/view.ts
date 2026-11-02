const agents=[['CRAWLER','市场采集','◉'],['VET','风险审查','◇'],['CHIEF','策略决策','✦'],['FILLS','交易执行','↗']];
export function landingView(authenticated:boolean):string {
 return `<section class="landing-hero">
  <div class="hero-copy"><span class="ws-eyebrow"><i></i> YOUR AI TRADING WORKSPACE</span><h1>一个团队。<br>让交易过程<span>清晰可见。</span></h1><p class="hero-description">设置运行金额，启动你的 AI 团队。<br>从发现代币到分析、风控与执行，每一步都有迹可循。</p>
  <div class="hero-actions"><button class="ws-primary" data-${authenticated?'navigate="/workspace"':'auth="register"'}>${authenticated?'进入我的工作台':'注册并开始'} <span>↗</span></button><a class="ws-secondary" href="#how-it-works">了解运行流程 <span>↓</span></a></div>
  <div class="hero-support"><span>◈ SOLANA</span><span>GMGN 数据</span><span>独立模拟账户</span></div></div>
  <div class="office-preview" aria-label="办公室界面预览"><div class="preview-top"><span><i></i> THE OFFICE</span><small>界面预览</small></div><div class="preview-orbit"><div class="orbit-ring orbit-one"></div><div class="orbit-ring orbit-two"></div><div class="preview-center"><span>✦</span><strong>YOUR STRATEGY</strong><small>一个目标，多角色协作</small></div>${agents.map(([id,name,mark],i)=>`<div class="preview-agent preview-agent-${i}"><span>${mark}</span><div><b>${id}</b><small>${name}</small></div><i></i></div>`).join('')}</div><div class="preview-footer"><span>发现 → 分析 → 风控 → 执行</span><b>你掌握启动权</b></div></div>
 </section>
 <section id="how-it-works" class="how-section"><div class="section-intro"><span class="ws-eyebrow">FROM IDEA TO ACTION</span><h2>三步，进入你的交易办公室。</h2><p>团队的每一次行动，都从你的指令开始。</p></div><div class="steps-grid">${[['01','设置运行金额','为这次策略设置独立模拟本金，先了解规则，再开始。','◎'],['02','启动你的团队','Agent 持续寻找机会、交换分析结果，并按规则检查风险。','✦'],['03','追踪每次决策','查看为什么买、为什么等待，以及每笔模拟交易的结果。','↗']].map(([num,title,description,icon])=>`<article class="step-card"><div><span class="step-icon">${icon}</span><small>${num}</small></div><h3>${title}</h3><p>${description}</p></article>`).join('')}</div></section>
 <section class="landing-principles"><div><span class="ws-eyebrow">BUILT TO BE UNDERSTOOD</span><h2>看得见判断，<br>也看得见克制。</h2></div><div><p>没有合适机会时，团队会等待。数据不完整、风险超限或已有持仓时，系统会记录拒绝原因。</p><span>独立运行记录</span><span>明确的风控规则</span><span>含手续费与滑点</span></div></section>
 <div class="landing-bottom"><span>当前为模拟交易，不使用真实资金。策略运行不代表收益保证。</span><button data-${authenticated?'navigate="/workspace"':'auth="register"'}>开启你的办公室 ↗</button></div>`;
}
