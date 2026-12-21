import{r as e}from"./rolldown-runtime-QTnfLwEv.js";import{t}from"./react-Biaal4sZ.js";import{t as n}from"./message-BBELhIMu.js";import{a as r}from"./chunk-62JRHF6Z-CKglNuPV.js";import{t as i}from"./createLucideIcon-BH-UdBI-.js";import{t as a}from"./badge-check-DTXx5dyN.js";import{t as o}from"./earth-Bo2U99Hf.js";import{t as s}from"./palette-hClbg6Nf.js";import{t as c}from"./pencil-sssVsES_.js";import{t as l}from"./x-DABKLv87.js";import{t as u}from"./jsx-runtime-By8HlURe.js";import{n as d}from"./attach-y4w4HXhR.js";import{B as f,E as p,F as m,G as h,H as g,L as _,O as v,U as y,b,k as ee}from"./client-characters-Sv1kzKwX.js";import{a as x}from"./custom-tool-registry-nSN8rVOS.js";import{Dt as S,Jt as C,Ot as w,Qt as T,St as E,Wt as D,ct as O,dt as k,ft as A,gt as j,mn as M,mt as N,nn as P,rn as F}from"./index-BXPnwfDf.js";import{n as I}from"./capability-label-_-UJyg1D.js";var L=i(`code-xml`,[[`path`,{d:`m18 16 4-4-4-4`,key:`1inbqp`}],[`path`,{d:`m6 8-4 4 4 4`,key:`15zrgr`}],[`path`,{d:`m14.5 4-5 16`,key:`e7oirm`}]]),R=e(t(),1);function z(e){return e.display_name?.trim()||e.call_name?.trim()||e.name}function B(e){return e.call_name?.trim()||e.name}function V(e){return e>=1e4?`${(e/1e4).toFixed(1)}万`:e>=1e3?`${(e/1e3).toFixed(1)}k`:String(e)}var H={"retro-report":`retro`,"interview-drill":`interview`,"competitor-table":`compare`,"translate-terms":`translate`,"excel-formula":`excel`,"sql-generator":`sql`,"data-quick-analysis":`analysis`,"contract-risk":`risk`,"resume-polish":`resume`,"email-rewrite":`email`,"weekly-report":`weekly`,"meeting-minutes":`meeting`,"competitor-brief":`compare`,"web-research":`research`,"article-digest":`digest`,"copy-polisher":`polish`,"qr-assistant":`qr`,"holiday-planner":`holiday`,"currency-compare":`currency`,"weather-briefing":`weather`,crossref_doi:`tool-doi`,github_repo:`tool-github-repo`,github_user:`tool-github-user`,ip_lookup:`tool-ip`,hitokoto_quote:`tool-quote`,world_clock:`tool-world-clock`,qr_code:`tool-qr`,public_holidays:`tool-holiday`,weather_now:`tool-weather`,quick_translate:`tool-translate`,currency_rates:`tool-currency`,crossref_work:`tool-paper`,color_info:`tool-color`,"meeting-insights":`feat-meeting`,"file-organizer":`feat-file`,"content-research-writer":`feat-writing`,"internal-comms":`feat-comms`,"invoice-organizer":`feat-invoice`,"raffle-winner-picker":`feat-raffle`,"domain-name-brainstormer":`feat-domain`,"theme-factory":`feat-theme`,"daily-quote":`feat-quote`,"decision-coin-flip":`feat-decision`},U={9045:`retro`,9044:`interview`,9043:`compare`,9042:`translate`,9041:`excel`,9040:`sql`,9039:`analysis`,9038:`risk`,9037:`resume`,9036:`email`,9035:`weekly`,9034:`meeting`,9021:`compare`,9019:`research`,9018:`digest`,9017:`polish`,9016:`qr`,9015:`holiday`,9014:`currency`,9013:`weather`,131:`tool-doi`,128:`tool-github-repo`,129:`tool-github-user`,117:`tool-ip`,127:`tool-quote`,134:`tool-world-clock`,116:`tool-qr`,115:`tool-holiday`,71:`tool-weather`,133:`tool-translate`,114:`tool-currency`,130:`tool-paper`,132:`tool-color`};function W(e){let t=e.call_name?.trim().toLowerCase()||e.name?.trim().toLowerCase(),n=t&&H[t]||U[e.id];return n?`/icons/skills/${n}.svg`:e.icon?.trim()||``}var G=[{id:8101,name:`meeting-insights`,display_name:`会议洞察分析`,call_name:`meeting-insights`,description:`从会议记录里提炼决策、待办、风险与责任人。`,remark:`把零散纪要变成能直接跟进的行动清单。`,icon:`/icons/skills/meeting.svg`,category:`text`,version:`1.0.0`,source:`featured`,tags:[`会议`,`纪要`,`待办`,`决策`],installed_count:0,rating:5,whenToUse:`会议结束后整理纪要，或从长记录里找结论和待办`,body:`# 会议洞察分析

## 目标
把会议记录整理成可执行的结构化结论。

## 步骤
1. 通读记录，标出所有决策、待办、风险和未决问题。
2. 每条待办补全：事项、责任人、截止时间、验收标准；缺失的标注「待确认」，不要编造。
3. 区分「已决定」和「讨论中」，避免把建议写成结论。
4. 单独列出争议点与需要跟进的风险。

## 输出
分四块：关键决策 / 行动清单 / 风险与阻塞 / 待确认问题。行动清单用表格，其余用短条目。

## 边界
不臆测责任人和日期；涉及人事、财务、法务的结论提醒用户复核。`},{id:8102,name:`file-organizer`,display_name:`文件整理助手`,call_name:`file-organizer`,description:`按类型、日期与 project 规则归类杂乱的文件夹。`,remark:`给下载目录和桌面做一次不删文件的清爽整理。`,icon:`/icons/skills/feat-file.svg`,category:`system`,version:`1.0.0`,source:`featured`,tags:[`文件`,`整理`,`归档`],installed_count:0,rating:5,whenToUse:`用户想整理下载目录、桌面或某个杂乱文件夹`,body:`# 文件整理助手

## 目标
在不丢失文件的前提下，提出并执行一套归类方案。

## 步骤
1. 先列出目录结构和文件类型分布，不急着移动。
2. 按「类型 / 日期 / 项目」三种维度设计目录，优先沿用用户已有命名习惯。
3. 所有移动、重命名操作前先向用户展示计划并获得确认。
4. 遇到同名文件不覆盖，追加序号或移到冲突目录。

## 输出
整理方案 + 移动清单 + 需要用户确认的冲突项。

## 边界
绝不擅自删除文件；不碰系统目录和隐藏配置；路径不确定时先问。`},{id:8103,name:`content-research-writer`,display_name:`内容调研写作`,call_name:`content-research-writer`,description:`围绕一个主题做资料检索并写出有引用的成稿。`,remark:`从选题、提纲到初稿一次完成，关键事实都标来源。`,icon:`/icons/skills/feat-writing.svg`,category:`writing`,version:`1.0.0`,source:`featured`,tags:[`写作`,`调研`,`引用`],installed_count:0,rating:5,whenToUse:`要写一篇有资料支撑的文章、报告或公众号内容`,body:`# 内容调研写作

## 目标
产出一篇结构清晰、事实可核查的成稿。

## 步骤
1. 明确读者、目的和篇幅，先给出提纲让用户确认方向。
2. 围绕每个分论点检索资料，记录来源链接或出处。
3. 写初稿时把关键事实与来源对应，无法核实的标注「待核实」。
4. 结尾给出延伸阅读与仍需确认的问题。

## 输出
提纲 + 成稿 + 来源清单。

## 边界
不编造引用和数据；不把推测写成事实；敏感 topic 提醒用户复核。`},{id:8104,name:`internal-comms`,display_name:`内部沟通写作`,call_name:`internal-comms`,description:`把复杂事项写成清楚、得体的团队内部沟通。`,remark:`通知、复盘、请求支持，都能写得专业又不生硬。`,icon:`/icons/skills/feat-comms.svg`,category:`writing`,version:`1.0.0`,source:`featured`,tags:[`沟通`,`邮件`,`通知`,`复盘`],installed_count:0,rating:5,whenToUse:`要写团队通知、项目复盘、跨部门请求或状态同步`,body:`# 内部沟通写作

## 目标
让信息在组织内被准确理解并推动下一步行动。

## 步骤
1. 先确定受众、语气和要对方做什么。
2. 结论前置，背景放后面；一份沟通只保留一个主要诉求。
3. 用短段落和要点，避免堆砌术语和长句。
4. 结尾明确下一步、责任人和时间。

## 输出
可直接发送的文本，附一句「核心诉求」摘要。

## 边界
不替用户做承诺；涉及绩效、人事、财务的表述保持中性并提醒复核。`},{id:8105,name:`invoice-organizer`,display_name:`发票整理助手`,call_name:`invoice-organizer`,description:`从票据里提取金额、日期与抬头，整理成报销台账。`,remark:`把一堆发票照片变成一张能对账的表格。`,icon:`/icons/skills/feat-invoice.svg`,category:`data`,version:`1.0.0`,source:`featured`,tags:[`发票`,`报销`,`台账`,`表格`],installed_count:0,rating:5,whenToUse:`用户要整理发票、报销单或费用凭证`,body:`# 发票整理助手

## 目标
把票据信息结构化，生成可核对的报销台账。

## 步骤
1. 逐张识别：日期、金额、抬头、税号、类型、事由。
2. 字段看不清的标「待核实」，不要猜测金额或抬头。
3. 按日期排序，检查重复票据并单独列出。
4. 汇总总金额与分类小计。

## 输出
表格台账 + 汇总金额 + 待核实与重复项清单。

## 边界
不伪造票据信息；涉及税务和合规的判断提醒用户找专业人员复核。`},{id:8106,name:`raffle-winner-picker`,display_name:`抽奖选择器`,call_name:`raffle-winner-picker`,description:`从名单里公平随机地抽取获奖者，支持去重和权重。`,remark:`年会、群活动抽奖用的小工具，过程可复现。`,icon:`/icons/skills/feat-raffle.svg`,category:`efficiency`,version:`1.0.0`,source:`featured`,tags:[`抽奖`,`随机`,`活动`,`有趣`],installed_count:0,rating:5,whenToUse:`要从名单中随机抽取中奖者或分组`,body:`# 抽奖选择器

## 目标
公开、公平、可复现地产生随机结果。

## 步骤
1. 确认候选名单、中奖名额和是否允许重复中奖。
2. 说明随机方法（例如给名单编号后用随机数生成器），让用户能看到过程。
3. 逐个抽取并即时公布，已中奖者在允许重复为否时移出候选池。
4. 记录抽取时间、随机种子或方法，便于复盘。

## 输出
中奖名单 + 抽取过程记录。

## 边界
不暗中操纵结果；结果有争议时重新抽取并说明规则。`},{id:8107,name:`domain-name-brainstormer`,display_name:`域名创意生成`,call_name:`domain-name-brainstormer`,description:`围绕品牌含义想出一批好记、可注册的域名候选。`,remark:`起名卡壳时来一波脑暴，顺便附上含义解释。`,icon:`/icons/skills/feat-domain.svg`,category:`design`,version:`1.0.0`,source:`featured`,tags:[`起名`,`域名`,`脑暴`,`有趣`],installed_count:0,rating:5,whenToUse:`要给项目、产品或活动想域名或名字`,body:`# 域名创意生成

## 目标
产出一批简短、好记、贴合品牌含义的域名候选。

## 步骤
1. 明确品牌关键词、目标受众和想要的调性。
2. 从缩写、谐音、合成词、意象词几个方向各想一批。
3. 每个候选附一句含义和适用场景。
4. 标注需要去查询注册状态，不声称域名一定可注册。

## 输出
候选清单（按推荐度排序）+ 含义说明 + 查询建议。

## 边界
不保证域名可注册；不故意使用他人商标。`},{id:8108,name:`theme-factory`,display_name:`主题配色工厂`,call_name:`theme-factory`,description:`为页面或小工具快速生成一套协调的主题配色。`,remark:`给个关键词就产出一套能直接用的设计 token。`,icon:`/icons/skills/feat-theme.svg`,category:`design`,version:`1.0.0`,source:`featured`,tags:[`配色`,`主题`,`设计`,`有趣`],installed_count:0,rating:5,whenToUse:`要给界面、PPT 或小工具配一套主题色`,body:`# 主题配色工厂

## 目标
根据关键词生成一套可落地、对比度达标的配色方案。

## 步骤
1. 确认关键词、使用场景和明暗模式需求。
2. 给出主色、强调色、中性色与语义色，说明各自用途。
3. 检查正文与背景的对比度，保证可读性。
4. 输出可直接使用的 CSS 变量。

## 输出
配色方案 + 使用说明 + CSS 变量片段。

## 边界
不只堆砌好看的颜色，要考虑可访问性和实际场景。`},{id:8109,name:`daily-quote`,display_name:`每日一言`,call_name:`daily-quote`,description:`每天给一句应景的短句，附一点轻松解读。`,remark:`打开客户端就能收到一点小惊喜，纯图一乐。`,icon:`/icons/skills/feat-quote.svg`,category:`content`,version:`1.0.0`,source:`featured`,tags:[`每日`,`短句`,`治愈`,`有趣`],installed_count:0,rating:5,whenToUse:`用户想要一句每日激励、治愈或有趣的短句`,body:`# 每日一言

## 目标
用一句短句给用户一点轻松的情绪价值。

## 步骤
1. 根据当天氛围或用户当前话题挑一句贴合的短句。
2. 用一两句话解释为什么选它，保持轻松不鸡汤。
3. 可以附一个很小的话题延展，让对话继续。

## 输出
短句 + 简短解读。

## 边界
不编造名人名言出处；不确定来源时只说「一句话」而不署名。`},{id:8110,name:`decision-coin-flip`,display_name:`选择困难终结器`,call_name:`decision-coin-flip`,description:`把纠结的选择拆成维度对比，再给出一个带理由的建议。`,remark:`选择困难症专用，帮你把「随便」变成有依据的决定。`,icon:`/icons/skills/feat-decision.svg`,category:`reasoning`,version:`1.0.0`,source:`featured`,tags:[`决策`,`纠结`,`对比`,`有趣`],installed_count:0,rating:5,whenToUse:`用户在两个或多个选项之间反复纠结`,body:`# 选择困难终结器

## 目标
把模糊的纠结变成清晰对比，并给出一个可执行建议。

## 步骤
1. 列出所有选项和用户真正在意的判断维度。
2. 逐项对比，标出每个选项的明显优势和代价。
3. 给出倾向性建议并说明前提，同时告诉用户什么情况下该改选另一个。
4. 如果差异真的很小，用抛硬币式随机并明确告诉用户结果只是打破僵局。

## 输出
对比表 + 建议 + 改变建议的条件。

## 边界
重大决策（健康、法律、财务）只做分析，替用户保留最终判断。`}];function K(e){return G.some(t=>t.id===e)}function q(e){return G.find(t=>t.id===e)}var J=u(),Y={text:T,code:L,data:F,image:C,search:E,system:A,knowledge:j,reasoning:S,web:o,desktop:A,content:T,communication:O,automation:S,media:C,design:s,writing:T,analytics:F,research:E,efficiency:j},te={writing:`写作`,efficiency:`效率`,research:`调研`,analytics:`数据分析`,knowledge:`知识检索`,code:`代码`,data:`数据`,text:`文本`,search:`检索`,system:`系统`,media:`媒体`,image:`图像`,design:`设计`,web:`网页`,desktop:`桌面`,automation:`自动化`,communication:`沟通`,content:`内容`,reasoning:`推理`},X=[`linear-gradient(140deg, #eef7f0 0%, #e3f1e8 100%)`,`linear-gradient(140deg, #eaf1fb 0%, #dee9f8 100%)`,`linear-gradient(140deg, #f3eefb 0%, #e9e0f7 100%)`,`linear-gradient(140deg, #fff2e8 0%, #fbe7d6 100%)`,`linear-gradient(140deg, #f2f5f8 0%, #e5ebf0 100%)`];function ne(e){let t=0;for(let n=0;n<e.length;n+=1)t=t*31+e.charCodeAt(n)>>>0;return X[t%X.length]}function Z(e,t){let n=(t??``).toLowerCase();return te[n]||I(e,t)||n||`其他`}function re(e){return Y[(e??``).toLowerCase()]??j}function Q({skill:e,className:t,iconClassName:n,tinted:r=!1}){let i=W(e),a=re(e.category);return(0,J.jsx)(`span`,{className:t,style:r?{background:ne(e.category?.trim()||String(e.id))}:void 0,children:i?(0,J.jsx)(`img`,{src:d(i),alt:``,className:`size-[64%] object-contain`,loading:`lazy`}):(0,J.jsx)(a,{className:n,strokeWidth:1.7})})}function $({active:e,label:t,count:n,onClick:r}){return(0,J.jsxs)(`button`,{type:`button`,onClick:r,"aria-current":e?`true`:void 0,className:`flex h-8 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-[13px] transition-colors ${e?`bg-(--color-surface-muted) font-semibold text-(--color-text-primary)`:`text-(--color-text-secondary) hover:bg-(--color-surface-muted)/70 hover:text-(--color-text-primary)`}`,children:[(0,J.jsx)(`span`,{className:`truncate`,children:t}),(0,J.jsx)(`span`,{className:`shrink-0 text-[11px] tabular-nums ${e?`font-medium text-(--color-accent-text)`:`text-(--color-text-secondary)/70`}`,children:n})]})}function ie({skills:e}){let t=r(),[i,a]=(0,R.useState)({skills:new Set,tools:new Set}),[o,s]=(0,R.useState)(new Set),[c,l]=(0,R.useState)(`skill`),[u,d]=(0,R.useState)(``),[S,C]=(0,R.useState)(`all`),[T,D]=(0,R.useState)(`default`),O=()=>Promise.all([p().catch(()=>null),b().catch(()=>null),(async()=>{let e=h(),t=typeof window>`u`?void 0:window.skillTools;if(!e||!t?.getRegistry)return[];try{return((await t.getRegistry(e)).data?.entries??[]).filter(e=>e.status===`available`&&K(Number(e.id))).map(e=>Number(e.id))}catch{return[]}})()]).then(([e,t,n])=>{a({skills:new Set((e?.data?.data??[]).filter(e=>e.is_enabled).map(e=>e.skill_id)),tools:new Set((t?.data?.data??[]).filter(e=>e.is_enabled).map(e=>e.tool_id))}),s(new Set(n))}).catch(()=>{a({skills:new Set,tools:new Set}),s(new Set)});(0,R.useEffect)(()=>{O()},[]);let k=async e=>{let t=e.extension_type===`tool`;if(K(e.id)){let t=o.has(e.id);try{if(t){let t=await f(e.id);if(t)throw Error(t);await g()}else{let t=q(e.id);if(!t)throw Error(`技能定义不存在`);let n=await y({skillId:t.id,name:t.name,description:t.description,whenToUse:t.whenToUse,category:t.category,version:t.version,body:t.body,tags:t.tags,source:`featured`});if(n.error)throw Error(n.error);await g()}await O(),n.success(t?`技能已卸载`:`技能安装成功`)}catch(e){n.error(e instanceof Error?e.message:`操作失败`)}return}let r=t?i.tools.has(e.id):i.skills.has(e.id);try{if(t){r?await _(e.id):await v(e.id),await Promise.all([O(),x()]),n.success(r?`工具扩展已卸载`:`工具扩展已安装`);return}let i=``;if(i=r?(await m(e.id,!1)).data?.local_save_error||``:(await ee(e.id)).data?.local_save_error||``,await O(),i){n.warning(r?`服务器已停用，但本地技能目录移除失败：${i}`:`服务器已安装，但本地技能目录创建失败：${i}`);return}n.success(r?`技能已卸载`:`技能安装成功`)}catch(e){n.error(e instanceof Error?e.message:`操作失败`)}},A=e=>K(e.id)?o.has(e.id):e.extension_type===`tool`?i.tools.has(e.id):i.skills.has(e.id),j=(0,R.useMemo)(()=>e.filter(e=>e.publish_status===`draft`?!1:c===`tool`?e.extension_type===`tool`:e.extension_type!==`tool`),[e,c]),M=(0,R.useMemo)(()=>{let e=new Map;for(let t of j){let n=t.category?.trim()||`other`,r=Z(t.extension_type,t.category),i=e.get(n);i?i.count+=1:e.set(n,{key:n,label:r,count:1})}return[...e.values()].sort((e,t)=>t.count-e.count)},[j]),N=(0,R.useMemo)(()=>{let e=u.trim().toLowerCase(),t=j.filter(t=>S!==`all`&&(t.category?.trim()||`other`)!==S?!1:!e||[z(t),B(t),t.description,t.remark].filter(Boolean).some(t=>String(t).toLowerCase().includes(e)));return T===`hot`?[...t].sort((e,t)=>(t.installed_count??0)-(e.installed_count??0)):T===`latest`?[...t].sort((e,t)=>t.id-e.id):t},[j,u,S,T]),P=[{key:`default`,label:`综合`},{key:`hot`,label:`最热`},{key:`latest`,label:`最新`}],F=[{key:`skill`,label:`技能`,count:e.filter(e=>e.extension_type!==`tool`&&e.publish_status!==`draft`).length},{key:`tool`,label:`工具`,count:e.filter(e=>e.extension_type===`tool`&&e.publish_status!==`draft`).length}];return(0,J.jsxs)(`div`,{className:`grid grid-cols-1 gap-6 lg:grid-cols-[188px_minmax(0,1fr)] lg:gap-8`,children:[(0,J.jsx)(`aside`,{className:`hidden lg:sticky lg:top-4 lg:block lg:self-start`,children:(0,J.jsxs)(`div`,{className:`max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain pr-1`,children:[(0,J.jsx)(`p`,{className:`mb-2 px-2.5 text-[11px] font-medium text-(--color-text-secondary)/80`,children:`分类`}),(0,J.jsxs)(`nav`,{className:`flex flex-col gap-0.5`,"aria-label":`扩展分类`,children:[(0,J.jsx)($,{active:S===`all`,label:`全部`,count:j.length,onClick:()=>C(`all`)}),M.map(e=>(0,J.jsx)($,{active:S===e.key,label:e.label,count:e.count,onClick:()=>C(e.key)},e.key))]}),(0,J.jsx)(`div`,{className:`mt-3 border-t border-(--color-border) pt-3`,children:(0,J.jsxs)(`button`,{type:`button`,onClick:()=>t(`/extensions/installed`),className:`flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-[13px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)`,children:[(0,J.jsx)(`span`,{className:`truncate`,children:`我安装的`}),(0,J.jsx)(`span`,{className:`shrink-0 text-[11px] text-(--color-text-secondary)/70 tabular-nums`,children:i.skills.size+i.tools.size})]})})]})}),(0,J.jsxs)(`div`,{className:`min-w-0 space-y-5`,children:[(0,J.jsxs)(`div`,{className:`flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between`,children:[(0,J.jsxs)(`header`,{className:`min-w-0`,children:[(0,J.jsx)(`h1`,{className:`text-[26px] font-bold tracking-tight text-(--color-text-primary) md:text-[32px]`,children:`扩展中心`}),(0,J.jsx)(`p`,{className:`mt-1.5 max-w-[54ch] text-[13px] leading-6 text-(--color-text-secondary)`,children:`安装技能与工具，让 0i0 获得你需要的能力。按分类浏览，或直接搜索。`})]}),(0,J.jsxs)(`div`,{className:`flex shrink-0 flex-wrap items-center gap-2 self-start sm:self-auto`,children:[(0,J.jsxs)(`label`,{className:`relative block`,children:[(0,J.jsx)(`span`,{className:`sr-only`,children:`搜索扩展`}),(0,J.jsx)(E,{className:`pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-(--color-text-secondary)`}),(0,J.jsx)(`input`,{value:u,onChange:e=>d(e.target.value),placeholder:`搜索扩展`,className:`h-[34px] w-[188px] rounded-full border border-(--color-border) bg-(--color-surface-raised) pr-3 pl-8 text-[12.5px] text-(--color-text-primary) outline-none transition-colors placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/55`})]}),(0,J.jsxs)(`button`,{type:`button`,onClick:()=>t(`/extensions/installed`),className:`inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-(--color-border) bg-(--color-surface-raised) px-3.5 text-[12.5px] text-(--color-text-primary) transition-colors hover:border-(--color-text-primary)/25`,children:[`我安装的`,(0,J.jsx)(`span`,{className:`text-[11px] text-(--color-text-secondary) tabular-nums`,children:i.skills.size+i.tools.size})]}),(0,J.jsxs)(`button`,{type:`button`,onClick:()=>t(`/extensions/create`),className:`inline-flex h-[34px] cursor-pointer items-center gap-1 rounded-full bg-(--color-accent-strong) px-4 text-[12.5px] font-medium text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover)`,children:[(0,J.jsx)(w,{className:`size-3.5`}),`创建`]})]})]}),(0,J.jsxs)(`div`,{className:`-mt-1 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none lg:hidden`,children:[(0,J.jsxs)(`button`,{type:`button`,onClick:()=>C(`all`),className:`shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${S===`all`?`border-(--color-accent-strong) bg-(--color-accent-strong) text-(--color-accent-fg)`:`border-(--color-border) text-(--color-text-secondary) hover:bg-(--color-surface-muted)`}`,children:[`全部 `,j.length]}),M.map(e=>(0,J.jsxs)(`button`,{type:`button`,onClick:()=>C(e.key),className:`shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors ${S===e.key?`border-(--color-accent-strong) bg-(--color-accent-strong) text-(--color-accent-fg)`:`border-(--color-border) text-(--color-text-secondary) hover:bg-(--color-surface-muted)`}`,children:[e.label,` `,e.count]},e.key))]}),(0,J.jsxs)(`div`,{className:`flex flex-wrap items-center gap-3 border-b border-(--color-border) pb-3`,children:[(0,J.jsx)(`div`,{className:`inline-flex items-center rounded-full border border-(--color-border) bg-(--color-surface-raised) p-1`,children:F.map(e=>{let t=c===e.key;return(0,J.jsxs)(`button`,{type:`button`,"aria-pressed":t,onClick:()=>{l(e.key),C(`all`)},className:`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[12.5px] transition-colors ${t?`bg-(--color-accent-strong) font-medium text-(--color-accent-fg)`:`text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)`}`,children:[e.label,(0,J.jsx)(`span`,{className:`text-[10.5px] tabular-nums ${t?`opacity-70`:`opacity-60`}`,children:e.count})]},e.key)})}),(0,J.jsxs)(`span`,{className:`text-[12px] text-(--color-text-secondary) tabular-nums`,children:[c===`tool`?`工具`:`技能`,` · `,N.length,` 个`]}),(0,J.jsx)(`div`,{className:`ml-auto flex items-center gap-0.5`,children:P.map(e=>{let t=T===e.key;return(0,J.jsx)(`button`,{type:`button`,"aria-pressed":t,onClick:()=>D(e.key),className:`inline-flex h-7 cursor-pointer items-center rounded-md px-2 text-[12px] transition-colors ${t?`bg-(--color-surface-muted) font-medium text-(--color-text-primary)`:`text-(--color-text-secondary) hover:text-(--color-text-primary)`}`,children:e.label},e.key)})})]}),N.length===0?(0,J.jsxs)(`div`,{className:`flex flex-col items-center justify-center rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/60 px-6 py-14 text-center`,children:[(0,J.jsx)(`p`,{className:`text-[13px] font-medium text-(--color-text-primary)`,children:u.trim()||S!==`all`?`没有匹配的扩展`:`还没有可用的扩展`}),(0,J.jsx)(`p`,{className:`mt-1 max-w-[40ch] text-[12px] leading-5 text-(--color-text-secondary)`,children:u.trim()||S!==`all`?`换个关键词或分类试试。`:`创建一个属于自己的技能扩展。`}),(0,J.jsx)(`button`,{type:`button`,onClick:()=>{u.trim()||S!==`all`?(d(``),C(`all`)):t(`/extensions/create`)},className:`mt-3 inline-flex h-7 cursor-pointer items-center rounded-full border border-(--color-border) px-3 text-[12px] font-medium text-(--color-text-primary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)`,children:u.trim()||S!==`all`?`清除筛选`:`创建扩展`})]}):(0,J.jsx)(`div`,{className:`grid grid-cols-[repeat(auto-fill,minmax(232px,1fr))] gap-3.5`,children:N.map(e=>(0,J.jsx)(ae,{skill:e,installed:A(e),onToggleInstall:()=>void k(e)},`${e.extension_type}:${e.id}`))})]})]})}function ae({skill:e,installed:t,onToggleInstall:n}){let r=e.extension_type===`tool`,i=(e.remark||e.description||``).trim(),a=(e.tags??[]).filter(e=>!!e?.trim());return(0,J.jsxs)(`article`,{className:`group flex h-full flex-col rounded-xl bg-(--color-bg-secondary) p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] ring-1 ring-(--color-border)/70 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-12px_rgba(16,24,40,0.28)] hover:ring-(--color-accent)/30`,children:[(0,J.jsxs)(`div`,{className:`flex items-start gap-2.5`,children:[(0,J.jsx)(Q,{skill:e,tinted:!0,className:`grid size-9 shrink-0 place-items-center overflow-hidden rounded-full ring-1 ring-(--color-border)/60`,iconClassName:`size-[19px] text-white/85`}),(0,J.jsxs)(`div`,{className:`min-w-0 flex-1`,children:[(0,J.jsx)(`h3`,{className:`truncate text-[13.5px] leading-5 font-semibold text-(--color-text-primary)`,children:z(e)}),(0,J.jsxs)(`p`,{className:`mt-0.5 truncate text-[11px] text-(--color-text-secondary)`,children:[r?`工具`:`技能`,` · `,Z(e.extension_type,e.category)]})]}),(0,J.jsx)(`button`,{type:`button`,onClick:n,"aria-pressed":t,title:t?`卸载`:`安装`,"aria-label":t?`卸载`:`安装`,className:`grid size-7 shrink-0 cursor-pointer place-items-center rounded-full transition-colors ${t?`bg-(--color-surface-muted) text-(--color-text-secondary) hover:text-red-600`:`border border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/50 hover:bg-(--color-accent)/10 hover:text-(--color-accent-text)`}`,children:t?(0,J.jsxs)(J.Fragment,{children:[(0,J.jsx)(M,{className:`size-3.5 group-hover:hidden`}),(0,J.jsx)(l,{className:`hidden size-3.5 group-hover:block`})]}):(0,J.jsx)(w,{className:`size-3.5`})})]}),(0,J.jsx)(`p`,{className:`mt-2.5 mb-0 line-clamp-2 min-h-[36px] text-[12px] leading-[1.55] text-(--color-text-secondary)`,children:i||`还没有填写描述`}),a.length>0&&(0,J.jsx)(`div`,{className:`mt-2.5 flex flex-wrap gap-1`,children:a.slice(0,3).map(e=>(0,J.jsx)(`span`,{className:`max-w-[110px] truncate rounded-md bg-(--color-surface-muted) px-1.5 py-0.5 text-[10.5px] text-(--color-text-secondary)`,children:e},e))}),(0,J.jsxs)(`div`,{className:`mt-auto flex items-center gap-1 pt-2.5 text-[11px] text-(--color-text-muted)`,children:[(0,J.jsx)(O,{className:`size-3`}),(0,J.jsxs)(`span`,{className:`tabular-nums`,children:[V(e.installed_count??0),` 人使用`]})]})]})}function oe({skill:e,installed:t,enabled:n=!1,mode:r=`catalog`,busy:i=!1,onToggleInstall:o,onToggleEnabled:s,onEdit:l}){let u=e.installed_count??0,d=e.source===`builtin`,f=e.extension_type===`tool`,p=(e.tags??[]).filter(e=>!!e?.trim()),m=(e.remark||e.description||``).trim(),h=Number(e.rating??0),g=r===`installed`?n?`使用中`:`已停用`:t?`已安装`:e.owned?e.publish_status===`draft`?`草稿`:`我的扩展`:``;return(0,J.jsxs)(`article`,{className:`group flex h-full flex-col rounded-xl bg-(--color-bg-secondary) p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] ring-1 ring-(--color-border)/70 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-12px_rgba(16,24,40,0.28)] hover:ring-(--color-accent)/30`,children:[(0,J.jsxs)(`div`,{className:`flex items-start gap-2.5`,children:[(0,J.jsx)(Q,{skill:e,tinted:!0,className:`grid size-10 shrink-0 place-items-center overflow-hidden rounded-full ring-1 ring-(--color-border)/60`,iconClassName:`size-5 text-white/85`}),(0,J.jsxs)(`div`,{className:`min-w-0 flex-1`,children:[(0,J.jsxs)(`div`,{className:`flex min-w-0 items-center gap-1.5`,children:[(0,J.jsx)(`h3`,{className:`m-0 truncate text-[13.5px] font-semibold text-(--color-text-primary)`,children:z(e)}),d&&(0,J.jsx)(a,{className:`size-3.5 shrink-0 text-(--color-accent)`,"aria-label":`官方扩展`})]}),(0,J.jsxs)(`p`,{className:`mt-0.5 truncate text-[11px] text-(--color-text-secondary)`,children:[f?`工具`:`技能`,` · `,Z(e.extension_type,e.category)]})]}),g&&(0,J.jsx)(`span`,{className:`shrink-0 text-[10.5px] text-(--color-text-secondary)`,children:g})]}),(0,J.jsx)(`p`,{className:`mt-2.5 line-clamp-2 min-h-[36px] text-[12px] leading-[1.55] text-(--color-text-secondary)`,children:m||`这个扩展还没有填写描述`}),p.length>0&&(0,J.jsxs)(`div`,{className:`mt-2.5 flex min-h-5 flex-wrap items-center gap-1`,children:[p.slice(0,3).map(e=>(0,J.jsx)(`span`,{className:`max-w-[110px] truncate rounded-md bg-(--color-surface-muted) px-1.5 py-0.5 text-[10.5px] text-(--color-text-secondary)`,children:e},e)),p.length>3&&(0,J.jsxs)(`span`,{className:`text-[10.5px] tabular-nums text-(--color-text-secondary)`,children:[`+`,p.length-3]})]}),(0,J.jsxs)(`div`,{className:`mt-auto flex items-center gap-3 pt-2.5 text-[11px] text-(--color-text-muted)`,children:[(0,J.jsxs)(`span`,{className:`inline-flex items-center gap-1`,children:[(0,J.jsx)(O,{className:`size-3`}),(0,J.jsxs)(`span`,{className:`tabular-nums`,children:[V(u),` 人使用`]})]}),(0,J.jsxs)(`span`,{className:`inline-flex items-center gap-1`,children:[(0,J.jsx)(N,{className:`size-3 text-amber-500`,"aria-hidden":`true`}),(0,J.jsx)(`span`,{className:`tabular-nums`,children:h>0?h.toFixed(1):`—`})]}),(0,J.jsxs)(`span`,{className:`ml-auto flex items-center gap-1`,children:[l&&r===`catalog`&&(0,J.jsxs)(`button`,{type:`button`,onClick:l,className:`inline-flex h-8 cursor-pointer items-center rounded-full px-2 text-[11.5px] font-medium text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)`,children:[(0,J.jsx)(c,{className:`size-3`}),`编辑`]}),r===`installed`?(0,J.jsx)(`button`,{type:`button`,role:`switch`,"aria-checked":n,"aria-label":n?`停用该扩展`:`启用该扩展`,disabled:i,onClick:s,className:`relative h-5 w-9 cursor-pointer rounded-full transition-colors ${n?`bg-(--color-accent-strong)`:`bg-(--color-surface-muted)`}`,children:(0,J.jsx)(`span`,{className:`absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-[left] ${n?`left-[18px]`:`left-0.5`}`})}):(0,J.jsxs)(`button`,{type:`button`,disabled:i,onClick:o,"aria-pressed":t,className:`inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border px-3 text-[11.5px] font-semibold transition-colors ${t?`border-(--color-border) text-(--color-text-secondary) hover:border-red-500/35 hover:text-red-600`:`border-(--color-border) text-(--color-text-primary) hover:border-(--color-accent)/40 hover:text-(--color-accent-text)`}`,children:[i?(0,J.jsx)(D,{className:`size-3 animate-spin`}):t?(0,J.jsx)(k,{className:`size-3`}):(0,J.jsx)(P,{className:`size-3`}),t?`卸载`:`安装`]})]})]})]})}export{oe as SkillCard,ie as SkillsView,G as t};