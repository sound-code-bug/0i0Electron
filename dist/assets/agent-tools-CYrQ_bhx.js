import{r as e}from"./rolldown-runtime-XKyaHtl9.js";import{t}from"./react-DlmbjZJV.js";import{a as n,f as r,n as i,t as a,y as o}from"./request-CU-ScQQq.js";import{i as s,k as c}from"./client-characters-Dn_U6kTM.js";import"./middleware-D5Hsqn_W.js";import{n as l}from"./api-C18u-qgF.js";import"./client-auth-8NxeY0kb.js";import{t as u}from"./attach-DdjSnPjs.js";import{S as d,a as f,i as p,x as m}from"./client-chat-CdPJLglk.js";import"./client-settings-B57ihDhX.js";import{n as h,r as g}from"./notificationStore-BxIOE4Y_.js";import{a as _,i as v}from"./client-proactive-CCpEnoiL.js";import"./client-upload-DrIvDAf6.js";import{a as y,n as b,o as ee}from"./interaction-tools-Cd84eAPB.js";import{a as te,i as ne}from"./system-permissions-CreSgfzn.js";import{s as re,u as ie}from"./body-profile-0lXwGAT8.js";function x(e){return i(`/client/scheduled-tasks`,e?{conversation_id:e}:void 0,{repeatable:!0})}function S(e){return n(`/client/scheduled-tasks`,e)}function ae(e,t){return n(`/client/scheduled-tasks/${e}/resolve`,{action:t})}function C(e){return a(`/client/scheduled-tasks/${e}`)}function w(e){return n(`/client/scheduled-tasks/${e}/run-now`)}function oe(e){return n(`/client/agent-learning`,e)}var se=e(t(),1),T={status:`idle`},E=null,D=null,O=null,k=null,ce=new Set;function A(e){T=e,ce.forEach(e=>e())}function le(e){return ce.add(e),()=>ce.delete(e)}function j(){return T}function ue(){return E}function de(){return(0,se.useSyncExternalStore)(le,j,j)}function fe(){E?.getTracks().forEach(e=>e.stop()),E=null,D&&(D.pause(),D.srcObject=null),D=null,k=null}async function pe(e){e.readyState>=2&&e.videoWidth>0||await new Promise((t,n)=>{let r=window.setTimeout(()=>n(Error(`等待摄像头画面超时`)),8e3);e.onloadeddata=()=>{window.clearTimeout(r),t()},e.onerror=()=>{window.clearTimeout(r),n(Error(`摄像头画面加载失败`))}})}async function me(){if(T.status!==`active`)return O||(O=(async()=>{A({status:`starting`});try{if(!navigator.mediaDevices?.getUserMedia)throw Error(`当前环境不支持摄像头访问`);E=await navigator.mediaDevices.getUserMedia({audio:!1,video:{facingMode:`user`,width:{ideal:960},height:{ideal:540}}}),D=document.createElement(`video`),D.muted=!0,D.playsInline=!0,D.srcObject=E,await pe(D),await D.play(),E.getVideoTracks()[0]?.addEventListener(`ended`,()=>he(),{once:!0}),A({status:`active`})}catch(e){throw fe(),A({status:`error`,error:e instanceof Error?e.message:`摄像头开启失败`}),e}finally{O=null}})(),O)}function he(){fe(),A({status:`idle`})}function ge(e,t,n){let r=document.createElement(`canvas`);r.width=32,r.height=18;let i=r.getContext(`2d`);if(!i)return[];i.drawImage(e.canvas,0,0,t,n,0,0,32,18);let a=i.getImageData(0,0,32,18).data,o=[];for(let e=0;e<a.length;e+=4)o.push((a[e]*.299+a[e+1]*.587+a[e+2]*.114)/255);return o}async function _e(e){if(T.status!==`active`||!D)return null;await pe(D);let t=D.videoWidth||960,n=D.videoHeight||540,r=Math.min(640,t),i=Math.max(1,Math.round(n/t*r)),a=document.createElement(`canvas`);a.width=r,a.height=i;let o=a.getContext(`2d`,{willReadFrequently:!0});if(!o)throw Error(`无法创建摄像头画布`);o.drawImage(D,0,0,r,i);let s=ge(o,r,i),c=e?.changeThreshold??.075,l=!k||e?.force===!0||s.reduce((e,t,n)=>e+Math.abs(t-(k?.[n]??t)),0)/Math.max(1,s.length)>=c,u=Date.now();return l&&(k=s,A({status:`active`,lastFrameAt:u,lastChangedAt:u})),{imageDataUrl:a.toDataURL(`image/jpeg`,.78),width:r,height:i,changed:l}}var ve=`app-settings`;function ye(e){let t=e.route??``;return t.startsWith(`/dialogue`)||t.startsWith(`/chat/characters`)||t.startsWith(`/scenes`)?`dialogue`:t.startsWith(`/recharge`)?`recharge`:e.source.includes(`角色`)||e.source.includes(`创作`)||e.source.includes(`Agent`)?`agent`:`system`}function be(){try{let e=localStorage.getItem(ve),t=e?JSON.parse(e):{};return{notifications:t.notifications??!0,sound:t.sound??!1,storyPush:t.storyPush??!0,messagePreview:t.messagePreview??!0}}catch{return{notifications:!0,sound:!1,storyPush:!0,messagePreview:!0}}}function xe(e){if(typeof e!=`object`||!e)return null;let{title:t,body:n,source:r,route:i,conversationId:a,agentId:o,icon:s}=e;return typeof t!=`string`||!t.trim()?null:{title:t.trim().slice(0,50),body:typeof n==`string`?n.trim().slice(0,120):``,source:typeof r==`string`&&r?r:`系统通知`,route:typeof i==`string`?i:void 0,conversationId:typeof a==`string`&&a?a:void 0,agentId:typeof o==`number`&&o>0?o:void 0,icon:typeof s==`string`&&s?s:void 0}}async function Se(e){let t=xe(e);if(!t)return{ok:!1,code:`error`,message:`消息格式不合法，缺少标题，已忽略`};let n=be();return n.notifications?(t.route?.startsWith(`/scenes`)||t.source.includes(`剧情`)||t.source.includes(`角色`))&&!n.storyPush?{ok:!1,code:`skipped`,message:`剧情更新推送已关闭`}:(g({type:ye(t),title:t.title,desc:n.messagePreview?t.body||t.source:`你有一条新消息`,...t.route?{route:t.route}:{},...t.agentId?{agent_id:t.agentId}:{},...t.conversationId?{conversation_uuid:t.conversationId}:{}}).catch(()=>{}),h.getState().addNotification({type:ye(t),title:t.title,desc:n.messagePreview?t.body||t.source:`你有一条新消息`,route:t.route,conversationId:t.conversationId,agentId:t.agentId,icon:t.icon}),we({title:t.title,body:n.messagePreview?t.body:`你有一条新消息`,source:t.source,route:t.route,icon:t.icon,conversationId:t.conversationId,agentId:t.agentId,silent:!n.sound})):{ok:!1,code:`skipped`,message:`消息通知已关闭，可在「系统设置 → 通知」中开启`}}async function Ce(e){let t=xe(e);if(!t)return{ok:!1,code:`error`,message:`消息格式不合法`};let n=be();return n.notifications?we({title:t.title,body:n.messagePreview?t.body:`你有一条新消息`,source:t.source,route:t.route,icon:t.icon,conversationId:t.conversationId,agentId:t.agentId,silent:!n.sound}):{ok:!1,code:`skipped`,message:`消息通知已关闭`}}async function we(e){if(window.notify)try{if(!await window.notify.isSupported())return M(e),{ok:!0,code:`fallback`,message:`当前系统不支持原生通知，已改用应用内弹窗`};let t=await window.notify.show(e);return t.ok?{ok:!0,stacked:t.stacked,message:t.stacked?`消息已合并为聚合通知`:`已展示系统通知`}:t.code===`unsupported`?(M(e),{ok:!0,code:`fallback`,message:`系统通知不可用，已改用应用内弹窗`}):(M(e),{ok:!1,code:`error`,message:t.message??`通知发送失败`})}catch(t){return M(e),{ok:!1,code:`error`,message:`通知发送失败：${t instanceof Error?t.message:String(t)}`}}return M(e),{ok:!0,code:`fallback`,message:`浏览器环境，已使用应用内弹窗`}}var Te=new Set;function M(e){Te.forEach(t=>t(e))}function Ee(e){return Te.add(e),()=>Te.delete(e)}async function De(e){let t=await fetch(e);if(!t.ok)throw Error(`加载失败：${t.status}`);let n=await t.blob();return new Promise((e,t)=>{let r=new FileReader;r.onload=()=>e(String(r.result)),r.onerror=()=>t(r.error??Error(`读取失败`)),r.readAsDataURL(n)})}async function Oe(e){let t=new window.Image;return await new Promise((n,r)=>{t.onload=()=>n(),t.onerror=()=>r(Error(`图片加载失败`)),t.src=e}),t}async function ke(e){let t=await Oe(e),n=1024,r=document.createElement(`canvas`);r.width=768,r.height=n;let i=r.getContext(`2d`);if(!i)throw Error(`canvas 不可用`);i.fillStyle=`#ffffff`,i.fillRect(0,0,768,n);let a=Math.min(768/t.naturalWidth,n/t.naturalHeight),o=t.naturalWidth*a,s=t.naturalHeight*a;return i.drawImage(t,(768-o)/2,(n-s)/2,o,s),r.toDataURL(`image/jpeg`,.86)}async function Ae(e){let t=await Oe(e),n=Math.max(1,Math.round(t.naturalWidth*.6)),r=Math.max(1,Math.round(t.naturalHeight*.7)),i=Math.round((t.naturalWidth-n)/2),a=document.createElement(`canvas`);a.width=n,a.height=r;let o=a.getContext(`2d`);if(!o)throw Error(`canvas 不可用`);o.drawImage(t,i,0,n,r,0,0,n,r);let s=1080,c=1440,l=document.createElement(`canvas`);l.width=s,l.height=c;let u=l.getContext(`2d`);if(!u)throw Error(`canvas 不可用`);u.fillStyle=`#ffffff`,u.fillRect(0,0,s,c);let d=Math.max(s/n,c/r),f=n*d,p=r*d;u.filter=`blur(24px)`,u.drawImage(a,(s-f)/2,(c-p)/2,f,p),u.filter=`none`;let m=Math.min(s/n,c/r),h=n*m,g=r*m;return u.drawImage(a,(s-h)/2,(c-g)/2,h,g),l.toDataURL(`image/jpeg`,.86)}var je=[{type:`function`,function:{name:`desktop_list_roots`,description:`列出本机可用的盘符。除 Windows ACL 之外不再限制路径：本地磁盘、映射盘、UNC 网络路径都可访问，需要管理员的目录由 run_as_admin 处理。用户没有给出具体路径、需要先确认数据位置时使用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_active_file`,description:`读取用户最近在 0i0 里打开、读取、解析或写入的文件路径。用户说“改打开的文件”“改这个文件”“刚才那个文件”但没给路径时先调用本工具；返回 null 表示 0i0 没有记录到，此时必须询问路径，不要猜。注意：只能看到通过 0i0 操作过的文件，无法可靠获知用户在 Word、VS Code 等外部编辑器里当前打开的文件。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_search_files`,description:`按文件名或扩展名搜索用户电脑中的文件。未指定 path 时会搜索当前用户主目录和其他本地磁盘；默认跳过 Windows、Program Files 等系统目录以控制耗时，需要时可直接指定 path。用户只记得文件名、想找某类文件时使用。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`文件名关键词，多个词用空格分隔`},path:{type:`string`,description:`可选的搜索目录；留空搜索所有允许目录和本地磁盘`},extensions:{type:`array`,items:{type:`string`},description:`可选扩展名，例如 .pdf、.docx、.xlsx`},max_results:{type:`integer`,minimum:1,maximum:200,description:`最多返回数量，默认 80`}},required:[`query`]}}},{type:`function`,function:{name:`desktop_open_path`,description:`使用系统默认应用打开一个允许访问的文件或文件夹。用户明确要求打开本机文件、目录或应用内容时使用；执行前会要求用户确认。文件名可以只给关键词（例如「测试文档」），工具会在同一目录下自动匹配最接近的文件；如果返回匹配到多个文件，请改用返回的完整文件名重试。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`要打开的文件或文件夹路径`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_system_info`,description:`读取本机基础系统信息：操作系统、版本、架构、CPU 型号、内存和运行时长。不会读取 C 盘文件。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_now_playing`,description:`读取本机当前正在播放的媒体信息。用户询问正在听什么、看什么或播放状态时使用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_system_status`,description:`读取本机系统状态：Windows 版本、主机名、当前用户、CPU 型号与核心数、内存总量/占用、各磁盘剩余空间、电池电量、显示器分辨率、本机网络地址、运行时长。用户问电脑配置、内存或磁盘够不够、电量、卡不卡、什么系统时使用。只读，不访问文件内容。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_running_apps`,description:`列出当前打开着窗口的程序：进程名、窗口标题、进程 ID、占用内存。用户问现在开着什么软件、在用哪个程序、哪个程序占内存时使用。只返回有可见窗口的应用，不返回后台服务。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_installed_apps`,description:`列出本机已安装的软件，包含名称、版本、发行商和安装日期；可用 query 按名称或发行商过滤。用户问装了什么软件、某软件有没有安装、版本是多少时使用。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`可选关键词，按软件名或发行商模糊匹配；留空返回全部`},max_results:{type:`integer`,minimum:1,maximum:300,description:`最多返回数量，默认 100`}},required:[]}}},{type:`function`,function:{name:`desktop_write_file`,description:`在用户电脑上写入或新建一个文本文件（可覆盖），仅用于用户明确要求保存/生成文件（HTML 页面、文档、md、txt 等）。不要用本工具创建临时脚本或代码文件来执行——运行代码请用 terminal_exec 内联（python -c "代码" / node -e "代码"）。支持绝对路径（如 H:\\项目\\file.txt）和相对路径（相对桌面目录）。content 必须传完整、合法、可直接打开的文件内容；生成 HTML 时必须包含 <!DOCTYPE html>、<html lang="zh-CN">、<head><meta charset="UTF-8"></head>、<body>，所有标签成对闭合、属性冒号齐全（如 <h1 style="color: red;">标题</h1>），不要遗漏尖括号 < >。path 带扩展名，例如 index.html 或 note.md；若传成目录名或留空会自动生成文件名。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`文件路径（带扩展名）。可以是任意本地盘、映射盘或 UNC 路径；写入系统目录需要管理员权限（run_as_admin）。相对路径以桌面为基准。`},content:{type:`string`,description:`文件完整内容，原样写入`}},required:[`path`,`content`]}}},{type:`function`,function:{name:`desktop_read_file`,description:`读取用户电脑上的文档内容，支持常用文本、代码、Markdown、CSV、JSON、PDF 和 DOCX。支持绝对路径和相对路径（相对桌面）。用户询问某个文件内容、需要基于文件回答时使用。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`文件路径。可以读取任意本地盘、映射盘或 UNC 路径，包括系统目录；相对路径以桌面为基准。`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_parse_document`,description:`解析用户本地的 CSV、TSV、JSON、Markdown、文本、代码、PDF 或 DOCX 文件。用户明确给出文件路径、拖入文件后要求总结/提问/整理内容时使用。可以访问任意本地盘、映射盘或 UNC 路径。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`可访问文件路径，例如 C:\\Users\\用户名\\Documents\\报告.md 或 H:\\资料\\报告.md`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_list_dir`,description:`列出用户电脑上可访问目录中的文件与子目录。任意本地盘、映射盘或 UNC 路径都可访问，最终是否可读由 Windows 用户权限决定。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`目录路径，例如 C:\\Users\\用户名\\Desktop、C:\\Users\\用户名\\Pictures 或 H:\\AI剧情对话；留空表示桌面`}},required:[]}}},{type:`function`,function:{name:`run_as_admin`,description:`以管理员身份（UAC 提权）执行一条命令，用于安装软件、修改系统服务/注册表/HOSTS、写入 Program Files 等需要管理员的操作。调用后会弹出 Windows UAC 确认框，用户同意后才会执行；用户拒绝时返回错误。普通命令请用 terminal_exec。`,parameters:{type:`object`,properties:{command:{type:`string`,description:`要执行的完整命令，由 cmd.exe 执行`},cwd:{type:`string`,description:`可选工作目录；省略时使用 0i0 当前目录`}},required:[`command`]}}}];function Me(){return typeof window>`u`||!window.desktopTools?[]:je}function Ne(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Pe(e){let t,n=Ne(e.arguments);try{let r=window.desktopTools;t=r?await r.tool(e.name,n):{ok:!1,error:`桌面工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}var Fe={type:`function`,function:{name:`run_skill_script`,description:`执行某个技能目录里的脚本并返回输出（scripts/*.js / *.mjs / *.py / *.ps1 / *.sh）。当技能说明里要求“运行脚本”“生成文件”“跑一下这个脚本”时使用。脚本只能在技能目录内执行，路径必须是相对路径；需要提示用户确认的敏感操作请先说明。`,parameters:{type:`object`,properties:{skill:{type:`string`,description:`技能的调用名或 ID，例如 memory-keeper 或 12`},entrypoint:{type:`string`,description:`相对技能目录的脚本路径，例如 scripts/report.mjs`},args:{type:`array`,items:{type:`string`},description:`传给脚本的命令行参数`},timeout_seconds:{type:`number`,description:`超时秒数，默认 60，最大 300`}},required:[`skill`,`entrypoint`]}}},N=null,P=new Map;async function Ie(){let e=typeof window>`u`?void 0:window.skillTools;if(!e?.run)return``;let t=c();if(!t||(P.get(t)??0)>=3)return``;let n=Date.now();if(N?.uid===t&&n-N.at<6e4)return N.block;try{let r=await Promise.race([e.run({userUid:t,skillName:`identity`,entrypoint:`scripts/identity.mjs`,args:[`inject`],timeoutMs:8e3}),new Promise(e=>window.setTimeout(()=>e(null),1200))]);if(!r||!r.ok||!r.data)return P.set(t,(P.get(t)??0)+1),``;let i=JSON.parse(r.data.stdout),a=i?.ok&&i.block?i.block.trim():`（还没有积累的记忆或 traits，这是刚开始的状态）`;return P.set(t,0),N={uid:t,at:n,block:a},a}catch{return P.set(t,(P.get(t)??0)+1),``}}function Le(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Re(e){let t=Le(e.arguments),n=String(t.skill??``).trim(),r=String(t.entrypoint??``).trim(),i=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)});if(!r)return i({ok:!1,error:`缺少 entrypoint`});let a=typeof window>`u`?void 0:window.skillTools;if(!a?.run)return i({ok:!1,error:`当前客户端不支持执行技能脚本（需要 Electron 桌面端）`});let o=c();if(!o)return i({ok:!1,error:`当前用户 UID 尚未就绪，无法执行技能脚本`});let s=Number(n),l=Math.min(300,Math.max(5,Number(t.timeout_seconds)||60));try{let e=await a.run({userUid:o,skillId:Number.isFinite(s)&&s>0?s:void 0,skillName:Number.isFinite(s)&&s>0?void 0:n,entrypoint:r,args:Array.isArray(t.args)?t.args.map(String):[],timeoutMs:l*1e3});if(!e.ok||!e.data)return i({ok:!1,error:e.error??`脚本执行失败`});let{code:c,stdout:u,stderr:d,durationMs:f,error:p}=e.data;return i({ok:c===0,exit_code:c,duration_ms:f,stdout:u.slice(0,2e4),stderr:d.slice(0,4e3),...p?{error:p}:{}})}catch(e){return i({ok:!1,error:e instanceof Error?e.message:String(e)})}}async function ze(e,t,r=3e3){let i=await n(`/client/skills/route-local`,{message:e,catalog:t,timeout_ms:r},{timeout:r+500,repeatable:!0,skipErrorToast:!0,skipReport:!0});if(i.code!==0||!i.data)throw Error(i.message||`技能路由失败`);return i.data}var Be=.8,Ve={type:`function`,function:{name:`load_local_skill`,description:`读取客户端本地技能注册表中某个技能的完整 SKILL.md。只有当前消息明确匹配技能目录中的条目时才调用；返回正文后严格按正文执行。`,parameters:{type:`object`,properties:{skill_id:{type:`string`,description:`本地技能目录中列出的 id`}},required:[`skill_id`]}}};function He(e,t,n=Be){let r=String(e.choice??``).trim();return!r||r===`other`?{action:`none`}:e.degraded||!new Set(t).has(r)?{action:`fallback`}:Number(e.confidence)>=n?{action:`load`,selectedId:r}:{action:`fallback`}}function Ue(e){return String(e??``).replace(/\s+/g,` `).trim()}function We(e){let t=e.filter(e=>e.status===`available`);return t.length===0?``:[`可用本地能力（plugin 扩展能力，skill 指导任务）：`,...t.map(e=>`- kind=${e.kind} | id=${e.id} | 名称=${Ue(e.name)} | 说明=${Ue(e.desc)}`)].join(`
`)}function Ge(e){return[`能力类型：${e.kind===`plugin`?`plugin`:`skill`}`,`能力 ID：${e.id}`,`能力名称：${e.name}`,`定义文件：${e.path}`,`能力目录：${e.directory}`,e.resources.length>0?`目录内资源：${e.resources.join(`、`)}`:`目录内资源：无`,``,e.content].join(`
`)}async function Ke(){let e=typeof window>`u`?void 0:window.skillTools;if(!e?.getRegistry)return null;let t=c();if(!t)return null;let n=await e.getRegistry(t);return n.ok&&n.data?n.data:null}async function qe(e){let t=await Ke().catch(()=>null),n=t?.entries.filter(e=>e.status===`available`&&e.kind===`skill`)??[];if(n.length===0)return{action:`none`};let r=t?.config?.routing;if(r?.skillAutoMatch===!1)return{action:`none`};let i=r?.fallbackToMainModel!==!1,a=We(n),o;try{o=await ze(e,n.map(e=>({id:e.id,name:e.name,description:e.desc,kind:e.kind})),r?.routerTimeoutMs??3e3)}catch{return i?{action:`fallback`,catalog:a}:{action:`none`}}let s=He(o,n.map(e=>e.id),r?.confidenceThreshold??.8);if(s.action===`none`)return{action:`none`,decision:o};if(s.action!==`load`||!s.selectedId)return i?{action:`fallback`,decision:o,catalog:a}:{action:`none`,decision:o};let l=n.find(e=>e.id===s.selectedId),u=typeof window>`u`?void 0:window.skillTools,d=c();if(!l||!u?.loadRegistrySkill||!d)return i?{action:`fallback`,decision:o,catalog:a}:{action:`none`,decision:o};try{let e=await u.loadRegistrySkill(l.id,d);return!e.ok||!e.data?i?{action:`fallback`,decision:o,catalog:a}:{action:`none`,decision:o}:{action:`load`,decision:o,selected:l,context:Ge(e.data)}}catch{return i?{action:`fallback`,decision:o,catalog:a}:{action:`none`,decision:o}}}async function Je(e){let t=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),n=``;try{let t=JSON.parse(e.arguments||`{}`);n=String(t.skill_id??``).trim()}catch{return t({ok:!1,error:`工具参数不是合法 JSON`})}if(!n)return t({ok:!1,error:`缺少 skill_id`});let r=typeof window>`u`?void 0:window.skillTools,i=c();if(!r?.loadRegistrySkill||!i)return t({ok:!1,error:`本地技能注册表仅在桌面客户端可用`});try{let e=await r.loadRegistrySkill(n,i);if(!e.ok||!e.data)return t({ok:!1,error:e.error||`读取技能失败`});let a=e.data;return t({ok:!0,id:a.id,name:a.name,description:a.desc,path:a.path,directory:a.directory,resources:a.resources,content:a.content})}catch(e){return t({ok:!1,error:e instanceof Error?e.message:String(e)})}}var F={controller:`idle`,busy:!1,generation:0,label:`浏览器待命`,updatedAt:Date.now()},I=new Set;function L(e){F={...F,...e,updatedAt:Date.now()};for(let e of I)e()}function Ye(){return F}function Xe(e){return I.add(e),()=>I.delete(e)}function Ze(){return{code:`BROWSER_USER_CONTROL`,message:`浏览器控制权正在切换，请稍后重试。`}}function Qe(e=`控制权已变更`){return L({controller:`user`,busy:!1,generation:F.generation+1,label:e}),F}function $e(e=`自动控制已恢复`){return L({controller:`agent`,busy:!1,generation:F.generation+1,label:e}),F}function et(e=`浏览器已关闭`){return L({controller:`idle`,busy:!1,generation:F.generation+1,label:e}),F}function R(e){if(F.controller===`user`)return{ok:!1,error:Ze()};if(F.busy)return{ok:!1,error:{code:`BROWSER_AGENT_BUSY`,message:`浏览器正在执行上一步操作，请等待完成后再试。`}};F.controller!==`agent`&&(F={...F,controller:`agent`,generation:F.generation+1});let t=F.generation;return L({busy:!0,label:e}),{ok:!0,generation:t}}function tt(e){return F.controller===`agent`&&F.generation===e}function z(e,t=`等待下一步指令`){tt(e)&&L({busy:!1,label:t})}var nt=`(() => {\r
  const GLOBAL_KEY = "__AGENT_VISIBLE_CURSOR__";\r
  if (window[GLOBAL_KEY]?.root?.isConnected) return;\r
\r
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));\r
  const finite = (value, fallback) =>\r
    Number.isFinite(value) ? value : fallback;\r
\r
  const host = document.createElement("div");\r
  host.setAttribute("data-agent-visible-cursor", "");\r
  host.setAttribute("aria-hidden", "true");\r
  host.style.cssText = [\r
    "all: initial",\r
    "position: fixed",\r
    "inset: 0",\r
    "z-index: 2147483647",\r
    "pointer-events: none",\r
    "contain: strict",\r
    "display: block",\r
  ].join(";");\r
\r
  const shadow = host.attachShadow({ mode: "open" });\r
  shadow.innerHTML = \`\r
    <style>\r
      :host {\r
        all: initial;\r
      }\r
\r
      .stage {\r
        position: fixed;\r
        inset: 0;\r
        overflow: hidden;\r
        pointer-events: none;\r
      }\r
\r
      .cursor {\r
        position: absolute;\r
        left: 0;\r
        top: 0;\r
        width: 28px;\r
        height: 32px;\r
        transform: translate3d(-100px, -100px, 0);\r
        transform-origin: 4px 2px;\r
        will-change: transform;\r
        opacity: 0.9;\r
        transition: opacity 140ms ease, filter 140ms ease, scale 140ms ease;\r
        filter: drop-shadow(0 5px 8px rgba(0, 0, 0, 0.32));\r
      }\r
\r
      .cursor[data-state="active"],\r
      .cursor[data-state="typing"] {\r
        opacity: 1;\r
      }\r
\r
      .cursor[data-state="click"] {\r
        opacity: 1;\r
        scale: 0.88;\r
      }\r
\r
      .cursor[data-state="error"] {\r
        opacity: 1;\r
        filter: drop-shadow(0 0 8px rgba(239, 68, 68, 0.75));\r
      }\r
\r
      .pointer {\r
        position: absolute;\r
        inset: 0;\r
        display: block;\r
      }\r
\r
      .halo {\r
        position: absolute;\r
        width: 11px;\r
        height: 11px;\r
        left: 15px;\r
        top: 18px;\r
        border: 2px solid rgba(255, 255, 255, 0.94);\r
        border-radius: 999px;\r
        background: #2563eb;\r
        box-shadow:\r
          0 0 0 2px rgba(37, 99, 235, 0.28),\r
          0 2px 8px rgba(0, 0, 0, 0.28);\r
        opacity: 0.78;\r
        transition: opacity 140ms ease, background 140ms ease, scale 140ms ease;\r
      }\r
\r
      .cursor[data-state="active"] .halo,\r
      .cursor[data-state="typing"] .halo,\r
      .cursor[data-state="click"] .halo {\r
        opacity: 1;\r
      }\r
\r
      .cursor[data-state="click"] .halo {\r
        scale: 1.15;\r
      }\r
\r
      .cursor[data-state="error"] .halo {\r
        background: #ef4444;\r
        box-shadow:\r
          0 0 0 2px rgba(239, 68, 68, 0.28),\r
          0 2px 8px rgba(0, 0, 0, 0.28);\r
      }\r
\r
      .ring {\r
        position: absolute;\r
        border: 2px solid #2563eb;\r
        border-radius: 8px;\r
        background: rgba(37, 99, 235, 0.08);\r
        box-shadow:\r
          0 0 0 1px rgba(255, 255, 255, 0.72) inset,\r
          0 0 0 4px rgba(37, 99, 235, 0.13);\r
        opacity: 0;\r
        transform: scale(0.98);\r
        transition: opacity 110ms ease, transform 110ms ease;\r
        will-change: left, top, width, height, opacity;\r
      }\r
\r
      .ring[data-visible="true"] {\r
        opacity: 1;\r
        transform: scale(1);\r
      }\r
\r
      .pulse {\r
        position: absolute;\r
        width: 24px;\r
        height: 24px;\r
        left: 9px;\r
        top: 13px;\r
        border: 2px solid #60a5fa;\r
        border-radius: 999px;\r
        opacity: 0;\r
        transform: translate(-50%, -50%) scale(0.35);\r
      }\r
\r
      .pulse[data-on="true"] {\r
        animation: agent-cursor-pulse 360ms ease-out;\r
      }\r
\r
      @keyframes agent-cursor-pulse {\r
        0% {\r
          opacity: 0.95;\r
          transform: translate(-50%, -50%) scale(0.4);\r
        }\r
        100% {\r
          opacity: 0;\r
          transform: translate(-50%, -50%) scale(2.35);\r
        }\r
      }\r
\r
      @media (prefers-reduced-motion: reduce) {\r
        .cursor,\r
        .halo,\r
        .ring {\r
          transition-duration: 1ms !important;\r
        }\r
      }\r
    </style>\r
    <div class="stage" part="stage">\r
      <div class="ring" data-visible="false"></div>\r
      <div class="cursor" data-state="idle">\r
        <svg class="pointer" viewBox="0 0 28 32" aria-hidden="true">\r
          <path\r
            d="M5 3.4 23.1 19.7l-8.7.8-4.2 8.1L5 3.4Z"\r
            fill="#111827"\r
            stroke="#fff"\r
            stroke-width="2.4"\r
            stroke-linejoin="round"\r
          />\r
        </svg>\r
        <span class="halo"></span>\r
        <span class="pulse"></span>\r
      </div>\r
    </div>\r
  \`;\r
\r
  const cursor = shadow.querySelector(".cursor");\r
  const ring = shadow.querySelector(".ring");\r
  const pulse = shadow.querySelector(".pulse");\r
\r
  document.documentElement.appendChild(host);\r
\r
  let x = Math.max(64, innerWidth - 96);\r
  let y = 84;\r
  let stateName = "idle";\r
  let animation = null;\r
  let resolveAnimation = null;\r
  let destroyed = false;\r
  let actionGeneration = 0;\r
\r
  const paint = () => {\r
    cursor.style.transform = \`translate3d(\${x}px, \${y}px, 0)\`;\r
  };\r
\r
  const finishAnimation = (cancelled) => {\r
    if (!resolveAnimation) return;\r
    const resolve = resolveAnimation;\r
    resolveAnimation = null;\r
    resolve({ ok: !cancelled, cancelled: Boolean(cancelled), x, y });\r
  };\r
\r
  const normalizePoints = (points) => {\r
    if (!Array.isArray(points) || points.length === 0) {\r
      return [{ x, y }];\r
    }\r
\r
    const normalized = points\r
      .map((point) => ({\r
        x: clamp(finite(Number(point?.x), x), 0, innerWidth),\r
        y: clamp(finite(Number(point?.y), y), 0, innerHeight),\r
      }))\r
      .filter(\r
        (point, index, list) =>\r
          index === 0 ||\r
          point.x !== list[index - 1].x ||\r
          point.y !== list[index - 1].y,\r
      );\r
\r
    if (normalized[0].x !== x || normalized[0].y !== y) {\r
      normalized.unshift({ x, y });\r
    }\r
    return normalized;\r
  };\r
\r
  const pathDistance = (points) => {\r
    let distance = 0;\r
    for (let index = 1; index < points.length; index += 1) {\r
      distance += Math.hypot(\r
        points[index].x - points[index - 1].x,\r
        points[index].y - points[index - 1].y,\r
      );\r
    }\r
    return distance;\r
  };\r
\r
  const movePath = (points, options = {}) => {\r
    if (destroyed || !host.isConnected) {\r
      return Promise.resolve({ ok: false, cancelled: true, x, y });\r
    }\r
\r
    const route = normalizePoints(points);\r
    const distance = pathDistance(route);\r
    if (distance < 0.5) {\r
      x = route[route.length - 1].x;\r
      y = route[route.length - 1].y;\r
      paint();\r
      return Promise.resolve({ ok: true, cancelled: false, x, y });\r
    }\r
\r
    if (animation) {\r
      const previous = animation;\r
      animation = null;\r
      previous.onfinish = null;\r
      previous.oncancel = null;\r
      previous.cancel();\r
      finishAnimation(true);\r
    }\r
\r
    const pixelsPerSecond = clamp(\r
      finite(Number(options.pixelsPerSecond), 2600),\r
      900,\r
      3600,\r
    );\r
    const minDuration = clamp(\r
      finite(Number(options.minDuration), 90),\r
      60,\r
      180,\r
    );\r
    const maxDuration = clamp(\r
      finite(Number(options.maxDuration), 260),\r
      minDuration,\r
      360,\r
    );\r
    const duration = clamp(\r
      (distance / pixelsPerSecond) * 1000,\r
      minDuration,\r
      maxDuration,\r
    );\r
    const easing =\r
      typeof options.easing === "string"\r
        ? options.easing\r
        : "cubic-bezier(0.22, 0.78, 0.22, 1)";\r
\r
    const generation = ++actionGeneration;\r
    const keyframes = route.map((point, index) => ({\r
      transform: \`translate3d(\${point.x}px, \${point.y}px, 0)\`,\r
      offset: route.length === 1 ? 1 : index / (route.length - 1),\r
    }));\r
    const finalPoint = route[route.length - 1];\r
\r
    if (typeof cursor.animate === "function") {\r
      return new Promise((resolve) => {\r
        resolveAnimation = resolve;\r
        animation = cursor.animate(keyframes, {\r
          duration,\r
          easing,\r
          fill: "forwards",\r
        });\r
        animation.onfinish = () => {\r
          animation = null;\r
          x = finalPoint.x;\r
          y = finalPoint.y;\r
          paint();\r
          finishAnimation(false);\r
        };\r
        animation.oncancel = () => {\r
          const cancelled = generation !== actionGeneration;\r
          animation = null;\r
          if (cancelled) finishAnimation(true);\r
        };\r
      });\r
    }\r
\r
    return new Promise((resolve) => {\r
      resolveAnimation = resolve;\r
      const startX = x;\r
      const startY = y;\r
      const startedAt = performance.now();\r
\r
      const tick = (now) => {\r
        if (generation !== actionGeneration || destroyed) {\r
          finishAnimation(true);\r
          return;\r
        }\r
\r
        const progress = clamp((now - startedAt) / duration, 0, 1);\r
        const eased = 1 - Math.pow(1 - progress, 3);\r
        x = startX + (finalPoint.x - startX) * eased;\r
        y = startY + (finalPoint.y - startY) * eased;\r
        paint();\r
\r
        if (progress < 1) {\r
          animation = requestAnimationFrame(tick);\r
          return;\r
        }\r
\r
        animation = null;\r
        x = finalPoint.x;\r
        y = finalPoint.y;\r
        paint();\r
        finishAnimation(false);\r
      };\r
\r
      animation = requestAnimationFrame(tick);\r
    });\r
  };\r
\r
  const setState = (nextState) => {\r
    const allowed = new Set(["idle", "active", "click", "typing", "error"]);\r
    stateName = allowed.has(nextState) ? nextState : "idle";\r
    cursor.setAttribute("data-state", stateName);\r
  };\r
\r
  const pulseOnce = () => {\r
    pulse.removeAttribute("data-on");\r
    void pulse.offsetWidth;\r
    pulse.setAttribute("data-on", "true");\r
    window.setTimeout(() => pulse.removeAttribute("data-on"), 320);\r
  };\r
\r
  const showTarget = (rect) => {\r
    if (!rect) return;\r
    const pad = 5;\r
    ring.style.left = \`\${clamp(rect.left - pad, 0, innerWidth)}px\`;\r
    ring.style.top = \`\${clamp(rect.top - pad, 0, innerHeight)}px\`;\r
    ring.style.width = \`\${Math.max(0, rect.width + pad * 2)}px\`;\r
    ring.style.height = \`\${Math.max(0, rect.height + pad * 2)}px\`;\r
    ring.setAttribute("data-visible", "true");\r
  };\r
\r
  const hideTarget = () => {\r
    ring.setAttribute("data-visible", "false");\r
  };\r
\r
  const cancel = () => {\r
    actionGeneration += 1;\r
    if (animation) {\r
      const previous = animation;\r
      animation = null;\r
      previous.onfinish = null;\r
      previous.oncancel = null;\r
      previous.cancel();\r
    }\r
    finishAnimation(true);\r
    hideTarget();\r
    setState("idle");\r
    paint();\r
  };\r
\r
  const handleViewportChange = () => {\r
    x = clamp(x, 0, innerWidth);\r
    y = clamp(y, 0, innerHeight);\r
    paint();\r
  };\r
\r
  const seedPosition = (point) => {\r
    x = clamp(finite(Number(point?.x), x), 0, innerWidth);\r
    y = clamp(finite(Number(point?.y), y), 0, innerHeight);\r
    paint();\r
    return { x, y };\r
  };\r
\r
  const destroy = () => {\r
    destroyed = true;\r
    cancel();\r
    window.removeEventListener("resize", handleViewportChange);\r
    window.removeEventListener("visualviewport", handleViewportChange);\r
    host.remove();\r
    if (window[GLOBAL_KEY] === api) delete window[GLOBAL_KEY];\r
  };\r
\r
  const ensure = () => {\r
    if (destroyed) return false;\r
    if (!host.isConnected) document.documentElement.appendChild(host);\r
    paint();\r
    return true;\r
  };\r
\r
  window.addEventListener("resize", handleViewportChange, { passive: true });\r
  window.addEventListener("visualviewport", handleViewportChange, {\r
    passive: true,\r
  });\r
\r
  const api = {\r
    root: host,\r
    ensure,\r
    seedPosition,\r
    get visible() {\r
      return host.isConnected;\r
    },\r
    get state() {\r
      return stateName;\r
    },\r
    get position() {\r
      return { x, y };\r
    },\r
    moveTo(point, options = {}) {\r
      return movePath(point ? [point] : [], options);\r
    },\r
    movePath,\r
    setState,\r
    pulse: pulseOnce,\r
    showTarget,\r
    hideTarget,\r
    cancel,\r
    destroy,\r
  };\r
\r
  window[GLOBAL_KEY] = api;\r
  paint();\r
})();\r
`,rt=`(() => {
  const cursor = window.__AGENT_VISIBLE_CURSOR__
  if (!cursor) return JSON.stringify({ ok: true, data: { cancelled: false } })
  cursor.cancel()
  return JSON.stringify({ ok: true, data: { cancelled: true, position: cursor.position } })
})()`,it=`JSON.stringify({
  ok: false,
  error: 'Browser cursor runtime is not installed. Open or reload the page first.'
})`;function at(){return String.raw`
    const before = el.getBoundingClientRect()
    const needsScroll =
      before.top < 72 ||
      before.bottom > window.innerHeight - 36 ||
      before.left < 28 ||
      before.right > window.innerWidth - 28

    if (needsScroll) {
      try {
        el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
      } catch {
        el.scrollIntoView()
      }
      await __sleep(180)
    }

    const rect = el.getBoundingClientRect()
    const point = {
      x: Math.max(12, Math.min(window.innerWidth - 12, rect.left + rect.width / 2)),
      y: Math.max(12, Math.min(window.innerHeight - 12, rect.top + rect.height / 2)),
    }
    const from = cursor.position
    const distance = Math.hypot(point.x - from.x, point.y - from.y)
    const control = {
      x: from.x + (point.x - from.x) * 0.58,
      y: from.y + (point.y - from.y) * 0.58 - Math.min(42, distance * 0.08),
    }

    cursor.showTarget(rect)
    const motion = await cursor.movePath([from, control, point], {
      pixelsPerSecond: 2800,
      minDuration: 90,
      maxDuration: 260,
    })
    if (motion.cancelled) return JSON.stringify({ ok: false, cancelled: true })
  `}function ot(e,t){return`(async () => {
  const __sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    const el = ${e}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }

    const cursor = window.__AGENT_VISIBLE_CURSOR__
    if (!cursor) return ${it}
    cursor.ensure()
    cursor.setState('active')

    try {
      ${at()}

      cursor.setState('click')
      await __sleep(28)
      __dispatchPointer(el, 'pointerdown', point.x, point.y)
      try {
        if (typeof el.focus === 'function') el.focus({ preventScroll: true })
      } catch {
        /* Ignore focus failures for non-focusable targets. */
      }
      cursor.pulse()
      if (typeof el.click === 'function') el.click()
      else el.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        clientX: point.x,
        clientY: point.y,
      }))
      __dispatchPointer(el, 'pointerup', point.x, point.y)
      await __sleep(45)

      const text = (el.innerText || el.value || el.getAttribute('aria-label') || '')
        .toString().replace(/\\s+/g, ' ').trim().slice(0, ${t})
      return JSON.stringify({ ok: true, data: { tag: el.tagName.toLowerCase(), text } })
    } finally {
      cursor.hideTarget()
      cursor.setState('idle')
    }
  } catch (error) {
    return JSON.stringify({ ok: false, error: String((error && error.message) || error) })
  }

  function __dispatchPointer(element, type, x, y) {
    const pointerInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: type === 'pointerdown' ? 1 : 0,
      pointerId: 1,
      pointerType: 'mouse',
    }
    const mouseInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: type === 'pointerdown' ? 1 : 0,
    }
    try {
      element.dispatchEvent(new PointerEvent(type, pointerInit))
    } catch {
      /* PointerEvent may be unavailable on unusual pages. */
    }
    element.dispatchEvent(new MouseEvent(
      type === 'pointerdown' ? 'mousedown' : 'mouseup',
      mouseInit,
    ))
  }
})()`}function st(e,t,n=!1){return`(async () => {
  const __sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    const el = ${e}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }

    const cursor = window.__AGENT_VISIBLE_CURSOR__
    if (!cursor) return ${it}
    cursor.ensure()
    cursor.setState('active')

    try {
      ${at()}

      cursor.setState('typing')
      await __sleep(28)
      try {
        if (typeof el.focus === 'function') el.focus({ preventScroll: true })
      } catch {
        /* React/Vue controlled inputs still receive the value setter below. */
      }
      const isTextInput = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
      const isContentEditable =
        el.isContentEditable || el.getAttribute('contenteditable') === 'true'
      if (!isTextInput && !isContentEditable) {
        return JSON.stringify({ ok: false, error: 'Target is not a text input, textarea, or contenteditable element.' })
      }

      const characters = Array.from(${JSON.stringify(t)})
      if (isTextInput) {
        const chunkSize = Math.max(1, Math.ceil(characters.length / 24))
        const delay = characters.length <= 24 ? 18 : 10
        const prototype =
          el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value')
        const setter = descriptor && descriptor.set
        let value = ''

        for (let index = 0; index < characters.length; index += chunkSize) {
          const piece = characters.slice(index, index + chunkSize).join('')
          value += piece
          if (setter) setter.call(el, value)
          else el.value = value
          try {
            el.dispatchEvent(new InputEvent('input', {
              bubbles: true,
              composed: true,
              inputType: 'insertText',
              data: piece,
            }))
          } catch {
            el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
          }
          await __sleep(delay)
        }
      } else {
        const value = characters.join('')
        if (typeof document.execCommand === 'function') {
          document.execCommand('selectAll', false)
          document.execCommand('delete', false)
          document.execCommand('insertText', false, value)
        }
        if ((el.textContent || '') !== value) el.textContent = value
        try {
          el.dispatchEvent(new InputEvent('input', {
            bubbles: true,
            composed: true,
            inputType: 'insertText',
            data: value,
          }))
        } catch {
          el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
        }
      }

      el.dispatchEvent(new Event('change', { bubbles: true, composed: true }))
      if (${n?`true`:`false`}) {
        const keyboardInit = {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
          cancelable: true,
          composed: true,
          view: window,
        }
        el.dispatchEvent(new KeyboardEvent('keydown', keyboardInit))
        el.dispatchEvent(new KeyboardEvent('keypress', keyboardInit))
        el.dispatchEvent(new KeyboardEvent('keyup', keyboardInit))
        await __sleep(50)
      }

      return JSON.stringify({
        ok: true,
        data: {
          tag: el.tagName.toLowerCase(),
          length: characters.length,
          editable: isContentEditable,
          submitted: ${n?`true`:`false`},
        },
      })
    } finally {
      cursor.hideTarget()
      cursor.setState('idle')
    }
  } catch (error) {
    return JSON.stringify({ ok: false, error: String((error && error.message) || error) })
  }
})()`}var B=`a[href],button,input,textarea,select,[role="button"],[tabindex],[contenteditable]`,ct=6e3,lt=64,ut=120,dt=160;function ft(){return`(() => {
  const seen = new Set()
  const items = []
  const nodes = Array.from(document.querySelectorAll('${B}'))
  for (let i = 0; i < nodes.length; i += 1) {
    if (items.length >= ${ut}) break
    const el = nodes[i]
    if (seen.has(el)) continue
    seen.add(el)
    const style = window.getComputedStyle(el)
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      Number(style.opacity) === 0 ||
      el.getClientRects().length === 0
    ) continue
    const text = (el.innerText || el.value || el.getAttribute('aria-label') || el.placeholder || '')
      .toString().replace(/\\s+/g, ' ').trim().slice(0, ${lt})
    const tag = el.tagName.toLowerCase()
    // Feed images often render duplicate blank anchors. Keep icon buttons with an
    // accessible label, but drop empty decorative links to shrink the model context.
    if (!text && tag === 'a') continue

    const info = { index: i, tag }
    if (text) info.text = text
    if (tag === 'input' && el.type) info.type = el.type
    if (el.placeholder) info.placeholder = el.placeholder
    if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') {
      info.editable = true
    }
    const role = el.getAttribute('role')
    if (role) info.role = role
    if (tag === 'a' && el.href) {
      let href = el.href
      try {
        const parsed = new URL(el.href, location.href)
        for (const key of [
          'xsec_token',
          'xsec_source',
          'source',
          'channel_type',
          'parent_page_channel_type',
          'track_id',
        ]) {
          parsed.searchParams.delete(key)
        }
        href = parsed.origin + parsed.pathname
        const query = parsed.searchParams.toString()
        if (query) href += '?' + query
      } catch {
        /* Keep the raw href for unusual link formats. */
      }
      info.href = href.slice(0, ${dt})
    }
    items.push(info)
  }
  return JSON.stringify({
    ok: true,
    data: {
      url: location.href.slice(0, 300),
      title: document.title.slice(0, 160),
      items,
    },
  })
})()`}function pt(e){return e.selector?`document.querySelector(${JSON.stringify(e.selector)})`:e.text?`Array.from(document.querySelectorAll('${B}')).find((el) => {
      const style = window.getComputedStyle(el)
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        Number(style.opacity) === 0 ||
        el.getClientRects().length === 0 ||
        el.disabled
      ) return false
      const label = (el.innerText || el.value || el.getAttribute('aria-label') || el.title || el.placeholder || '')
        .toString().replace(/\\s+/g, ' ').trim()
      return label === ${JSON.stringify(e.text)} || label.includes(${JSON.stringify(e.text)})
    })`:`Array.from(document.querySelectorAll('${B}'))[${typeof e.index==`number`?e.index:0}]`}function mt(e){return ot(pt(e),lt)}function ht(e,t,n=!1){return st(pt(e),t,n)}function gt(){return`(() => {
  const body = document.body
  const text = body ? body.innerText.replace(/\\s+/g, ' ').trim() : ''
  const meta = document.querySelector('meta[name="description"]')
  const description = meta && meta.content ? meta.content : ''
  return JSON.stringify({
    ok: true,
    data: { url: location.href, title: document.title, description, text: text.slice(0, ${ct}) },
  })
})()`}function _t(e){return`(() => {
  try {
    const __r = eval(${JSON.stringify(e)})
    return JSON.stringify({ ok: true, data: __r === undefined ? null : __r })
  } catch (e) {
    return JSON.stringify({ ok: false, error: String((e && e.message) || e) })
  }
})()`}function V(e){return`(() => { ${e===`back`?`history.back()`:e===`forward`?`history.forward()`:`location.reload()`}; return JSON.stringify({ ok: true, data: { action: '${e}' } }) })()`}var vt=[{type:`function`,function:{name:`open_desktop_browser`,description:`打开由 0i0 管理的 AI 专用桌面浏览器（优先 Chrome，其次 Edge），并切换后续 browser_snapshot、browser_read、browser_click、browser_type、browser_eval 和导航工具到该窗口。用户要求操作桌面浏览器、真实浏览器窗口或希望看到浏览器操作过程时使用。该模式使用独立浏览器配置目录，不会接管用户当前已经打开的普通浏览器标签，也不能保证已有网站登录状态；首次使用可能需要在专用窗口中登录。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`要在 AI 桌面浏览器中打开的完整 URL`}},required:[`url`]}}},{type:`function`,function:{name:`open_webpage`,description:`在侧边栏浏览器中打开一个明确的网页地址或本地文件（所有浏览器操作的前置步骤）。当用户指定具体站点或平台并要求在站内寻找内容时，必须先用本工具打开对应站点首页，再调用 browser_snapshot、browser_type、browser_click、browser_read 完成站内搜索，禁止把站内任务降级为 browser_search。用户给出明确 URL 或本地文件路径时也使用本工具。参数 url 支持 http://、https:// 和本机文件路径；打开后可用 browser_snapshot → browser_click/browser_type → browser_read 等工具链操作页面。打开后会返回页面标题与正文（截断），通常可直接据此回答，不需要再单独调用 browser_read。必须实际调用工具，不能只用文字声称已打开。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`网页地址（http/https），或本机文件路径（C:\\...\\index.html，自动转 file://）`}},required:[`url`]}}},{type:`function`,function:{name:`browser_search`,description:`搜索网页。只要问题涉及最新信息、实时数据、新闻、价格、政策、产品文档、教程、事实核验，或你无法确定且可以通过外部资料查证，即使用户没有明确说“搜索”，也应主动调用。全网搜索在后台完成并直接返回标题、链接和摘要，不会在用户电脑上打开浏览器。用户指定小红书、知乎、百度、哔哩哔哩等站点时传 site_url 做站内搜索（这一步会打开页面，因为需要站点会话）。拿到结果后，需要某条结果的正文就对它的链接调用 browser_read（传 url），不要为了看内容先打开浏览器。不能只回复搜索结果或编造网页内容。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`要搜索的关键词，例如“AI 短剧 教程”`},site_url:{type:`string`,description:`站内搜索时必填：目标站点地址或域名，例如 https://www.xiaohongshu.com、知乎。全网搜索时留空。`}},required:[`query`]}}},{type:`function`,function:{name:`browser_snapshot`,description:`获取当前浏览器页面的可交互元素快照（按钮/链接/输入框等，含 index 索引）。必须先调用 open_webpage 打开页面后才能使用。执行 browser_click / browser_type 前必须先调用本工具获取元素索引。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_read`,description:`读取网页正文，返回标题、URL 与文本。传 url 时在后台直接抓取（不会在用户电脑上打开浏览器）；不传 url 则读取当前浏览器页面。只想知道某个链接里写了什么时，用这个，不要用 open_webpage 先打开。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`要读取的网页地址（可选）；不传则读当前页面`}}}}},{type:`function`,function:{name:`browser_click`,description:`点击页面中的元素。优先用 text 按按钮/链接文字定位；也可用 index（来自刚刚的 browser_snapshot）或 selector。页面重绘后 index 可能失效，此时不要继续使用旧 index，应重新 browser_snapshot 或改用 text。`,parameters:{type:`object`,properties:{index:{type:`number`,description:`browser_snapshot 返回的元素索引`},selector:{type:`string`,description:`CSS 选择器，例如 "#search-btn" 或 ".nav a"`},text:{type:`string`,description:`按钮或链接上的可见文字，例如“搜索”“评论”“发布”`}},required:[]}}},{type:`function`,function:{name:`browser_type`,description:`在输入框、文本域或 contenteditable 编辑框中输入文本（兼容 React/Vue 受控组件）。index 来自刚刚的 browser_snapshot，也可用 selector。搜索框输入完成后应传 submit=true 直接回车提交，避免页面重绘导致 index 失效。内容输入完成后必须重新 browser_snapshot 再继续操作。`,parameters:{type:`object`,properties:{index:{type:`number`,description:`browser_snapshot 返回的元素索引`},selector:{type:`string`,description:`CSS 选择器（与 index 二选一，优先 index）`},text:{type:`string`,description:`要输入的文本内容`},submit:{type:`boolean`,description:`输入后按下 Enter。搜索框、站内检索等需要直接提交时设为 true；评论发布应优先点击发布按钮。`}},required:[`text`]}}},{type:`function`,function:{name:`browser_eval`,description:`在已打开的页面中执行 JavaScript 表达式并返回结果。必须先调用 open_webpage 打开页面后才能使用。用于读取 DOM 状态（如 document.querySelector(".price")?.textContent）或执行高级操作。`,parameters:{type:`object`,properties:{script:{type:`string`,description:`JavaScript 表达式，例如 document.title`}},required:[`script`]}}},{type:`function`,function:{name:`browser_wait_for`,description:`在当前页面反复检查一个 JS 条件，直到条件成立或超时。用于等待必须由用户本人完成的操作：登录、扫码、验证码、授权弹窗。调用后会一直等到用户完成操作再返回，用户不需要再发消息叫醒你；条件成立后你应当直接继续下一步。不要在条件明显不会成立时滥用；超时返回 satisfied=false 时把情况告诉用户。`,parameters:{type:`object`,properties:{script:{type:`string`,description:`返回布尔值的 JS 表达式，例如 document.querySelector(".login-form")===null 或 !!document.cookie.includes("SESSDATA")`},timeout_seconds:{type:`number`,description:`最长等待秒数，默认 120，最大 600`}},required:[`script`]}}},{type:`function`,function:{name:`browser_back`,description:`浏览器后退一页。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_forward`,description:`浏览器前进一页。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_reload`,description:`刷新当前页面。`,parameters:{type:`object`}}}],yt=new Set(vt.map(e=>e.function.name)),H=`sidebar`,bt={browser_snapshot:`snapshot`,browser_read:`read`,browser_click:`click`,browser_type:`type`,browser_eval:`eval`,browser_back:`back`,browser_forward:`forward`,browser_reload:`reload`,open_webpage:`open`},xt=!1,St=!1;function Ct(e){St=e}var wt=0;function Tt(e){wt=e?0:wt+1}function Et(){return wt>=3}function Dt(e){xt=e}var U=null;function W(){return U!==null||typeof window<`u`&&(!!window.browserView||!!window.externalBrowser)}function Ot(e){U=e}function kt(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function G(e){let t=(e||``).trim();t=t.replace(/^`+|`+$/g,``).trim();let n=t.match(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/);return n&&(t=n[1].trim()),(t.startsWith(`"`)&&t.endsWith(`"`)||t.startsWith(`'`)&&t.endsWith(`'`)||t.startsWith(`“`)&&t.endsWith(`”`)||t.startsWith(`‘`)&&t.endsWith(`’`))&&(t=t.slice(1,-1).trim()),t=t.replace(/[，。！？；;、]+$/g,``).trim(),t?/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(t)?/^file:\/\/(?!\/)/i.test(t)?t.replace(/^file:\/\//i,`file:///`):t:/^[a-zA-Z]:[\\/]/.test(t)?`file:///`+t.replace(/\\/g,`/`):`http://${t}`:``}function K(e){return{ok:!1,error:{code:e.code,message:e.message}}}function At(){return K({code:`BROWSER_CONTROL_LOST`,message:`浏览器控制权已变更，本次操作已取消。`})}async function q(e,t,n){let r=U;if(!r)return{ok:!1,error:`侧边栏浏览器尚未就绪`};let i=R(e);if(!i.ok)return K(i.error);try{let e=await r.evalJs(t,n);if(!tt(i.generation))return At();if(typeof e==`string`)try{return JSON.parse(e)}catch{return e}return e}catch(e){return{ok:!1,error:{code:`BROWSER_EXEC_FAILED`,message:e instanceof Error?e.message:String(e)}}}finally{z(i.generation)}}function jt(e){return`https://www.bing.com/search?q=${encodeURIComponent(e)}`}function Mt(e){let t=e;if(typeof t==`string`)try{t=JSON.parse(t)}catch{return null}if(!t||typeof t!=`object`)return null;let n=t,r=n.data;if(n.ok!==!0||!r||typeof r!=`object`)return null;let i=r,a=typeof i.text==`string`?i.text.trim():``;return a?{title:typeof i.title==`string`?i.title:``,url:typeof i.url==`string`?i.url:``,description:typeof i.description==`string`?i.description:``,text:a}:null}async function Nt(){let e=U;if(!e)return null;try{return Mt(await e.evalJs(gt(),{waitForIdle:!0}))}catch{return null}}var Pt={小红书:`https://www.xiaohongshu.com`,知乎:`https://www.zhihu.com`,百度:`https://www.baidu.com`,哔哩哔哩:`https://www.bilibili.com`,B站:`https://www.bilibili.com`};function Ft(e){let t=e.trim();return t?G(Pt[t]||t):``}function It(e,t){let n;try{n=new URL(e)}catch{return``}let r=n.hostname.toLowerCase().replace(/^www\./,``),i=encodeURIComponent(t);return r===`xiaohongshu.com`||r.endsWith(`.xiaohongshu.com`)?`https://www.xiaohongshu.com/search_result?keyword=${i}&source=web_search_result_notes`:r===`baidu.com`||r.endsWith(`.baidu.com`)?`https://www.baidu.com/s?wd=${i}`:r===`bing.com`||r.endsWith(`.bing.com`)?`https://www.bing.com/search?q=${i}`:r===`zhihu.com`||r.endsWith(`.zhihu.com`)?`https://www.zhihu.com/search?type=content&q=${i}`:r===`bilibili.com`||r.endsWith(`.bilibili.com`)?`https://search.bilibili.com/all?keyword=${i}`:``}function Lt(e){return`(() => {
  const value = ${JSON.stringify(e)}
  const candidates = Array.from(document.querySelectorAll(
    'input[type="search"],input[placeholder],input[aria-label],[contenteditable="true"],[role="searchbox"]',
  ))
  const el = candidates.find((candidate) => {
    const style = window.getComputedStyle(candidate)
    return (
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      Number(style.opacity) !== 0 &&
      candidate.getClientRects().length > 0 &&
      !candidate.disabled
    )
  })
  if (!el) {
    return JSON.stringify({ ok: false, error: '未找到可见的站内搜索框，请改用 browser_snapshot 后手动操作。' })
  }

  const isInput = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
  if (isInput) {
    const prototype =
      el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value')
    const setter = descriptor && descriptor.set
    if (setter) setter.call(el, value)
    else el.value = value
    try {
      el.dispatchEvent(new InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'insertText',
        data: value,
      }))
    } catch {
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    }
  } else {
    el.focus({ preventScroll: true })
    if (typeof document.execCommand === 'function') {
      document.execCommand('selectAll', false)
      document.execCommand('delete', false)
      document.execCommand('insertText', false, value)
    }
    if ((el.textContent || '') !== value) el.textContent = value
    try {
      el.dispatchEvent(new InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'insertText',
        data: value,
      }))
    } catch {
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    }
  }
  el.dispatchEvent(new Event('change', { bubbles: true, composed: true }))

  window.setTimeout(() => {
    const keyboardInit = {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
    }
    el.dispatchEvent(new KeyboardEvent('keydown', keyboardInit))
    el.dispatchEvent(new KeyboardEvent('keypress', keyboardInit))
    el.dispatchEvent(new KeyboardEvent('keyup', keyboardInit))
  }, 25)

  return JSON.stringify({
    ok: true,
    data: {
      submitted: true,
      placeholder: el.getAttribute('placeholder') || el.getAttribute('aria-label') || '',
    },
  })
})()`}var Rt=2500;async function zt(e){let t=typeof window<`u`?window.externalBrowser:void 0;if(H===`desktop`&&t)return await t.execute(`eval`,{script:e})??{ok:!1,error:`浏览器没有返回结果`};let n=U;if(!n)return{ok:!1,error:`侧边栏浏览器尚未就绪`};let r=await n.evalJs(_t(e),{waitForIdle:!1});if(typeof r==`string`)try{return JSON.parse(r)}catch{return{ok:!0,data:r}}return r??{ok:!1}}async function Bt(e){let t=typeof e.script==`string`?e.script.trim():``;if(!t)return{ok:!1,error:`缺少 script 参数`};let n=Math.min(600,Math.max(10,Number(e.timeout_seconds)||120)),r=Date.now(),i=null,a=``;for(;Date.now()-r<n*1e3;){try{let e=await zt(t);if(i=e,e.ok&&e.data)return{ok:!0,data:{satisfied:!0,waited_seconds:Math.round((Date.now()-r)/1e3),value:e.data,hint:`条件已成立，可以继续下一步，不要再说“等你登录”。`}}}catch(e){a=e instanceof Error?e.message:String(e)}await new Promise(e=>setTimeout(e,Rt))}return{ok:!0,data:{satisfied:!1,timed_out:!0,waited_seconds:Math.round((Date.now()-r)/1e3),last:i,last_error:a,hint:`等待超时，把现状告诉用户，不要继续假装已经登录。`}}}async function Vt(e){let t;try{let n=kt(e.arguments),r=typeof window<`u`?window.externalBrowser:void 0;if(H=xt||!r?`sidebar`:`desktop`,(e.name===`open_webpage`||e.name===`open_desktop_browser`)&&!St)return t={ok:!1,error:`用户没有要求打开浏览器。读取网页请用 browser_read（传 url）或 browser_search，它们在后台完成，不会弹窗口。`},{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)};if(e.name===`browser_read`){let t=typeof n.url==`string`?n.url.trim():``;if(Et())return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:`抓取已经连续失败三次，不要再用别的链接重试。如实告诉用户现在查不到，并给出可行建议。`})};let r=t?await Ht(t)??{ok:!1,error:`网页抓取没有返回内容（本地隐藏窗口与服务端都没成功）`}:{ok:!1,error:`读取网页必须传 url（后台抓取不需要打开浏览器）。`};return Tt(!!r?.ok),{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(r)}}if(e.name===`open_desktop_browser`){let e=G(typeof n.url==`string`?n.url:``);if(!e)t={ok:!1,error:`缺少有效的 URL，请提供完整网页地址`};else if(!r)t={ok:!1,error:`当前客户端不支持 AI 桌面浏览器`};else{let n=await r.execute(`open`,{url:e});n?.ok===!0&&(H=`desktop`),t=n}}else if(e.name===`browser_wait_for`)t=await Bt(n);else if(H===`desktop`&&r&&bt[e.name])t=await r.execute(bt[e.name],n);else switch((e.name===`open_webpage`||e.name===`browser_search`)&&(H=`sidebar`),e.name){case`open_webpage`:{let e=G(typeof n.url==`string`?n.url:``);if(!e){t={ok:!1,error:`缺少有效的 URL，请提供完整网页地址`};break}if(!/^(https?|file):\/\//i.test(e)){t={ok:!1,error:`仅支持 http://、https:// 或 file:// 地址：`+e};break}if(!W()||!U?.sidebar){t={ok:!1,error:`当前页面不支持侧边栏浏览器，无法打开网页`};break}let r=R(`打开网页`);if(!r.ok){t=K(r.error);break}try{await U.sidebar(e);let n=await Nt();t={ok:!0,data:{mode:`sidebar`,url:e,message:`已在侧边栏浏览器中打开：`+e,...n?{page:n}:{},hint:n?`页面正文已包含在 page.text，可直接据此回答，通常不需要再调用 browser_read。`:`正文尚未读取成功，如需页面内容请调用 browser_read。`}}}finally{z(r.generation,`已打开网页`)}break}case`browser_search`:{let e=typeof n.query==`string`?n.query.trim():``,i=typeof n.site_url==`string`?n.site_url.trim():``;if(!e){t={ok:!1,error:`缺少搜索关键词 query`};break}if(Et()){t={ok:!1,error:`联网已经连续失败三次，不要换关键词再试。如实告诉用户现在查不到，并给出可行建议。`};break}let a=U;if(!i){let n=await Ut(e);if(n){t=n,Tt(!0);break}t={ok:!1,error:`联网搜索暂时不可用（桌面端与服务端都没返回结果）。可以改用 browser_read 直接读已知链接。`},Tt(!1);break}let o=i?Ft(i):``;if(o){let n=o;try{n=new URL(o).hostname}catch{}let r=await Ut(`${e} site:${n}`);if(r){t=r;break}}if(i&&!/^https?:\/\//i.test(o)){t={ok:!1,error:`site_url 必须是有效的 http:// 或 https:// 站点地址`};break}let s=o?It(o,e):``,c=s||o||jt(e);if(H===`desktop`&&r){let e=await r.execute(`open`,{url:c});t=e?.ok===!0?{ok:!0,data:{mode:`desktop`,url:c,message:`已在桌面浏览器中打开搜索结果：`+c,hint:`需要正文时调用 browser_read。`}}:e??{ok:!1,error:`桌面浏览器未能打开搜索结果`};break}if(!W()||!a?.sidebar){t={ok:!1,error:`当前页面不支持侧边栏浏览器，无法搜索网页`};break}let l=R(o?`站内搜索`:`搜索网页`);if(!l.ok){t=K(l.error);break}try{if(await a.sidebar(c),o&&!s){let n=await a.evalJs(Lt(e),{waitForIdle:!1}),r=typeof n==`string`?JSON.parse(n):n&&typeof n==`object`?n:{};if(r.ok!==!0){t={ok:!1,error:typeof r.error==`string`?r.error:`站内搜索框提交失败`};break}await new Promise(e=>setTimeout(e,500));let i=await Nt();t={ok:!0,data:{mode:`site`,query:e,site_url:o,message:`已在 ${o} 内搜索：${e}`,...i?{page:i}:{},hint:i?`搜索结果正文已包含在 page.text，可直接据此回答，通常不需要再调用 browser_read。`:`搜索结果正文尚未读取成功，可调用 browser_read。`}};break}let n=await Nt();t={ok:!0,data:{mode:o?`site`:`sidebar`,query:e,site_url:o||void 0,url:c,message:o?`已在站内搜索：${e}`:`已在侧边栏浏览器中搜索：${e}`,...n?{page:n}:{},hint:n?`搜索结果正文已包含在 page.text，可直接据此回答；需要打开某条结果时再调用 open_webpage/browser_click。`:`搜索结果正文尚未读取成功，可调用 browser_read。`}}}finally{z(l.generation,`已打开搜索结果`)}break}case`browser_snapshot`:t=await q(`分析页面元素`,ft(),{waitForIdle:!0});break;case`browser_read`:t={ok:!1,error:`读取逻辑异常，请重试`};break;case`browser_click`:t=await q(`点击页面元素`,mt({index:typeof n.index==`number`?n.index:void 0,selector:typeof n.selector==`string`?n.selector:void 0,text:typeof n.text==`string`?n.text.trim():void 0}),{waitForIdle:!1});break;case`browser_type`:{let e=typeof n.text==`string`?n.text:``;if(!e){t={ok:!1,error:`缺少 text 参数`};break}let r=n.submit===!0;t=await q(`输入页面文本`,ht({index:typeof n.index==`number`?n.index:void 0,selector:typeof n.selector==`string`?n.selector:void 0},e,r),{waitForIdle:!1});break}case`browser_eval`:{let e=typeof n.script==`string`?n.script:``;if(!e){t={ok:!1,error:`缺少 script 参数`};break}t=await q(`执行页面脚本`,_t(e),{waitForIdle:!1});break}case`browser_back`:t=await q(`后退一页`,V(`back`));break;case`browser_forward`:t=await q(`前进一页`,V(`forward`));break;case`browser_reload`:t=await q(`刷新页面`,V(`reload`));break;default:t={ok:!1,error:`未知浏览器工具：`+e.name}}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}async function Ht(e){if(!e)return null;let t=typeof window>`u`?void 0:window.webTools,n=``;if(t?.tool)try{let r=await t.tool(`web_fetch`,{url:e});if(r?.ok)return{ok:!0,...r.data??{}};n=String(r?.error??``)}catch(e){n=e instanceof Error?e.message:String(e)}try{let t=await m(e);return t?.data?.text?{ok:!0,url:t.data.url,title:t.data.title,text:t.data.text,truncated:t.data.truncated}:{ok:!1,error:[n,t?.info].filter(Boolean).join(`；`)||`网页抓取失败`}}catch(e){return{ok:!1,error:[n,e instanceof Error?e.message:String(e)].filter(Boolean).join(`；`)||`网页抓取失败`}}}async function Ut(e){let t=typeof window>`u`?void 0:window.webTools;if(t?.tool)try{let n=await t.tool(`web_search`,{query:e});if(n?.ok)return{ok:!0,...n.data??{}}}catch{}try{let t=await d(e);if(t?.data?.results?.length)return{ok:!0,query:t.data.query,results:t.data.results}}catch{}return null}function Wt(e){let t=e.replace(/\s+/g,` `).trim();return t?t.length>60?t.slice(0,60)+`…`:t:`（空脚本）`}function Gt(e,t){let n=kt(t);switch(e){case`open_webpage`:return`打开网页：`+String(n.url??``);case`open_desktop_browser`:return`打开 AI 桌面浏览器：`+String(n.url??``);case`browser_search`:return`搜索网页：`+String(n.query??``);case`browser_snapshot`:return`分析页面元素`;case`browser_read`:return n.url?`阅读页面内容：`+Wt(String(n.url)):`阅读页面内容`;case`browser_click`:return`点击元素：`+String(n.text??n.selector??n.index??``);case`browser_type`:return n.submit===!0?`输入并提交文本`:`输入文本`;case`browser_eval`:return`执行脚本：`+Wt(String(n.script??``));case`browser_wait_for`:return`等待页面条件：`+Wt(String(n.script??``));case`browser_back`:return`后退一页`;case`browser_forward`:return`前进一页`;case`browser_reload`:return`刷新页面`;default:return e}}var Kt=[{type:`function`,function:{name:`terminal_exec`,description:`在用户本机执行命令或内联脚本，并返回标准输出、标准错误和退出码。仅在用户明确要求运行命令、测试、构建或脚本时使用。Windows 命令由 cmd.exe 执行；需要执行 Python、Node.js、PowerShell 等脚本时，优先使用 python -c、node -e、powershell -NoProfile -Command 等内联形式。涉及创建临时脚本、安装依赖、修改项目或可能删除数据时，先说明目的和影响。命令需要用户逐次确认。`,parameters:{type:`object`,properties:{command:{type:`string`,description:`要执行的完整命令。Windows 环境下由 cmd.exe 执行；多步命令需使用客户端当前平台支持的命令连接方式。`},cwd:{type:`string`,description:`可选工作目录。应使用用户指定的项目或输出目录；省略时使用客户端应用目录。`}},required:[`command`]}}}];function qt(){return typeof window>`u`||!window.terminalTools?[]:Kt}function Jt(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Yt(e){let t;try{let n=window.terminalTools;t=n?await n.tool(e.name,Jt(e.arguments)):{ok:!1,error:`终端工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}var Xt=new Set([`desktop_control_start`,`desktop_control_stop`,`desktop_observe`,`desktop_act`,`desktop_wait`,`desktop_windows`,`desktop_focus`]),Zt=[{type:`function`,function:{name:`desktop_control_start`,description:`开始一次桌面控制会话。开始后屏幕顶部会显示「0i0 正在操作电脑」，按 Ctrl+Alt+Shift+Esc 可立即停止。调用前先用一句话告诉用户要操作哪个应用；用户要求操作原生应用、点击桌面、移动鼠标或输入文字时使用；网页任务请优先使用 browser_* 工具。`,parameters:{type:`object`,properties:{duration_minutes:{type:`integer`,minimum:1,maximum:60,description:`本次授权时长（分钟），默认 5`},note:{type:`string`,description:`可选：本次要操作的应用或任务，显示在状态条上`}},required:[]}}},{type:`function`,function:{name:`desktop_control_stop`,description:`结束桌面控制会话，隐藏「0i0 正在操作电脑」提示并停止 helper。任务完成、失败或用户要求停止时调用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_windows`,description:`列出当前可见的顶层窗口（应用名、标题、pid、bounds）。要操作一个不在前台的应用时，先用本工具找到它，再调用 desktop_focus。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_focus`,description:`把指定的已打开窗口切到前台，并返回新的 observation。微信、浏览器等不在前台的应用，必须先 focus 再 observe/act；不要用键盘盲打切换应用。`,parameters:{type:`object`,properties:{app:{type:`string`,description:`应用名，例如 Weixin.exe / WeChat.exe / notepad.exe`},title_contains:{type:`string`,description:`窗口标题包含的文字，例如“文件传输助手”`},hwnd:{type:`string`,description:`可选：desktop_windows 返回的窗口句柄，例如 0x12345`},include_screenshot:{type:`boolean`,description:`切换后是否返回截图，默认 true`}},required:[]}}},{type:`function`,function:{name:`desktop_observe`,description:`观察当前桌面：返回屏幕尺寸、前台窗口、UIA 可交互元素和可选截图。做任何桌面操作前必须先调用本工具；每次 act 后默认会自动返回新的 observation。element_id 只在本次 observation 内有效。`,parameters:{type:`object`,properties:{include_screenshot:{type:`boolean`,description:`是否包含屏幕截图，默认 true`},max_elements:{type:`integer`,minimum:1,maximum:200,description:`最多返回多少个 UIA 元素，默认 120`},max_depth:{type:`integer`,minimum:1,maximum:10,description:`UIA 树最大深度，默认 6`},raw_walker:{type:`boolean`,description:`强制使用 RawViewWalker；微信等自绘应用可尝试，但通常仍只暴露窗口框架`}},required:[]}}},{type:`function`,function:{name:`desktop_act`,description:`对最近一次 desktop_observe 的结果执行一个动作。一次只做一个动作；动作后默认返回新的 observation。优先传 element_id；没有可交互元素时才用 x/y 坐标。不要猜坐标；不要输入密码、验证码或支付信息，除非用户明确要求并确认。`,parameters:{type:`object`,properties:{observation_id:{type:`string`,description:`最近一次 desktop_observe 返回的 observation_id`},action:{type:`string`,enum:[`click`,`double_click`,`right_click`,`type`,`key`,`set_value`,`scroll`,`drag`,`focus`,`launch`],description:`要执行的动作`},element_id:{type:`string`,description:`要操作的元素 ID，例如 el_3；优先于坐标`},x:{type:`integer`,description:`点击/拖拽起点的屏幕 X 坐标（物理像素）`},y:{type:`integer`,description:`点击/拖拽起点的屏幕 Y 坐标（物理像素）`},to_x:{type:`integer`,description:`拖拽终点的 X 坐标`},to_y:{type:`integer`,description:`拖拽终点的 Y 坐标`},end_x:{type:`integer`,description:`拖拽终点的 X 坐标（to_x 的别名）`},end_y:{type:`integer`,description:`拖拽终点的 Y 坐标（to_y 的别名）`},text:{type:`string`,description:`type/set_value 要输入的文字`},keys:{type:`array`,items:{type:`string`},description:`key 动作的按键，例如 ["ctrl","s"] 或 ["enter"]`},direction:{type:`string`,enum:[`up`,`down`,`left`,`right`],description:`scroll 方向`},amount:{type:`integer`,minimum:1,maximum:20,description:`scroll 次数，默认 3`},app:{type:`string`,description:`launch 动作要启动的应用名或路径`},wait_ms:{type:`integer`,minimum:0,maximum:5e3,description:`动作后等待毫秒数，默认 150`},observe_after:{type:`boolean`,description:`动作后是否自动返回新 observation，默认 true`},raw_walker:{type:`boolean`,description:`自动 observation 是否强制 RawViewWalker`}},required:[`observation_id`,`action`]}}},{type:`function`,function:{name:`desktop_wait`,description:`等待桌面状态变化：delay 等待固定秒数，window 等待标题包含指定文字的窗口出现，idle 等待短暂空闲。等待结束后会返回新的 observation。`,parameters:{type:`object`,properties:{condition:{type:`string`,enum:[`delay`,`window`,`idle`],description:`等待条件，默认 delay`},title_contains:{type:`string`,description:`condition=window 时，窗口标题需要包含的文字`},timeout_seconds:{type:`integer`,minimum:1,maximum:120,description:`超时秒数，默认 2`}},required:[]}}}];function Qt(){return typeof window>`u`||!window.desktopControl?[]:Zt}function $t(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function en(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}async function tn(e){let t=typeof window<`u`?window.desktopControl:void 0;if(!t)return en(e,{ok:!1,error:`桌面控制仅在 Electron 桌面客户端可用`});let n=$t(e.arguments),r;try{switch(e.name){case`desktop_control_start`:r=await t.start({duration_minutes:Number(n.duration_minutes)||void 0,note:typeof n.note==`string`?n.note:void 0});break;case`desktop_control_stop`:r=await t.stop();break;case`desktop_observe`:r=await t.observe(n);break;case`desktop_act`:if(typeof n.observation_id!=`string`||!n.observation_id){r={ok:!1,error:`desktop_act 需要 observation_id，请先调用 desktop_observe`};break}r=await t.act(n);break;case`desktop_wait`:r=await t.wait(n);break;case`desktop_windows`:r=await t.windows();break;case`desktop_focus`:r=await t.focus({app:typeof n.app==`string`?n.app:void 0,title_contains:typeof n.title_contains==`string`?n.title_contains:void 0,hwnd:typeof n.hwnd==`string`?n.hwnd:void 0,include_screenshot:typeof n.include_screenshot==`boolean`?n.include_screenshot:void 0});break;default:r={ok:!1,error:`不支持的桌面控制工具：${e.name}`}}}catch(e){r={ok:!1,error:e instanceof Error?e.message:String(e)}}return en(e,r)}var nn=[{type:`function`,function:{name:`wechat_gateway_status`,description:`查看本机微信网关的绑定状态、昵称、轮询状态和最近错误。用户询问微信是否在线、为什么收不到微信消息、或要求检查网关时使用。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_start_polling`,description:`启动微信网关的长轮询，让客户端重新开始接收微信消息。仅在用户明确要求恢复/启动微信接收时使用。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_stop_polling`,description:`停止微信网关的长轮询，暂时停止接收微信消息。仅在用户明确要求暂停微信接收时使用。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_list_chats`,description:`列出本机微信网关近期收到过消息的会话（群/联系人），包含微信 ID、最近一条消息和上下文 token。需要给某个群/联系人发消息但不知道 ID 时先调用它，按最近消息内容定位目标。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_send`,description:`通过本机微信网关发送一条文本消息。可以用 to 直接指定微信 ID，也可以用 chat 指定会话 ID/最近消息里的关键词；不能用于群发或骚扰。`,parameters:{type:`object`,properties:{to:{type:`string`,description:`微信用户/群 ID（网关消息里的 from_user_id）`},chat:{type:`string`,description:`可选：会话 ID 或最近消息关键词；提供时自动从近期会话里解析 to 和 context_token`},text:{type:`string`,description:`要发送的文本内容`},context_token:{type:`string`,description:`可选：该微信用户最近一条入站消息的 context_token；留空时使用网关缓存的最近 token`}},required:[`text`]}}}],rn=new Set(nn.map(e=>e.function.name));function an(){return typeof window>`u`||!window.wechatGateway?[]:nn}function on(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function sn(e){let t;try{let n=window.wechatGateway;if(!n)throw Error(`微信网关仅在桌面客户端可用`);let r=on(e.arguments);if(e.name===`wechat_gateway_status`)t={ok:!0,data:await n.getStatus()};else if(e.name===`wechat_gateway_list_chats`)t={ok:!0,data:await n.listChats()};else if(e.name===`wechat_gateway_start_polling`)await n.startPolling(),t={ok:!0,data:await n.getStatus()};else if(e.name===`wechat_gateway_stop_polling`)await n.stopPolling(),t={ok:!0,data:await n.getStatus()};else if(e.name===`wechat_gateway_send`){let e=String(r.to??``).trim(),i=String(r.context_token??``).trim(),a=String(r.text??``).trim(),o=String(r.chat??``).trim();if(!a)throw Error(`消息内容不能为空`);if(!e&&o){let t=(await n.listChats()).find(e=>e.id===o||e.name.includes(o)||e.lastText.includes(o));if(!t)throw Error(`近期会话里找不到匹配的微信会话`);e=t.id,i||=t.contextToken}if(!e)throw Error(`缺少收件人 to 或 chat`);await n.sendMessage(e,a,i||void 0),t={ok:!0,data:{sent:!0,to:e}}}else throw Error(`不支持的微信网关工具：${e.name}`)}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}async function cn(){if(!navigator.mediaDevices?.getUserMedia)throw Error(`当前环境不支持摄像头访问`);let e=await navigator.mediaDevices.getUserMedia({audio:!1,video:{facingMode:`user`,width:{ideal:1280},height:{ideal:720}}});try{let t=document.createElement(`video`);t.muted=!0,t.playsInline=!0,t.srcObject=e,await new Promise((e,n)=>{let r=window.setTimeout(()=>n(Error(`等待摄像头画面超时`)),8e3);t.onloadedmetadata=()=>{window.clearTimeout(r),e()},t.onerror=()=>{window.clearTimeout(r),n(Error(`摄像头画面加载失败`))}}),await t.play(),await new Promise(e=>requestAnimationFrame(()=>requestAnimationFrame(()=>e())));let n=t.videoWidth||960,r=t.videoHeight||540,i=Math.min(1,960/n),a=Math.max(1,Math.round(n*i)),o=Math.max(1,Math.round(r*i)),s=document.createElement(`canvas`);s.width=a,s.height=o;let c=s.getContext(`2d`);if(!c)throw Error(`无法创建摄像头画布`);return c.drawImage(t,0,0,a,o),{imageDataUrl:s.toDataURL(`image/jpeg`,.82),width:a,height:o}}finally{e.getTracks().forEach(e=>e.stop())}}var ln=new Set([`send_proactive_message`,`send_progress_message`,`create_client_skill`,`write_local_memory`,`read_local_memory`,`save_agent_learning`,`camera_look`,`create_scheduled_task`,`list_scheduled_tasks`,`resolve_scheduled_task`]),un=[{type:`function`,function:{name:`save_agent_learning`,description:`把已经阅读、核实或实践得到的知识保存到 Agent 私有学习库。完成资料研究、踩坑排查、任务复盘或学会一套新流程后调用；保存后会进入后续对话的长期知识上下文。已有记录需要修正、补充或升级时填写 memory_id，服务端会保留旧版本历史，避免重复新增。只保存可复用结论和来源，不要保存密码、密钥、隐私数据或未核实的猜测。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`学习主题，不超过 160 字`},summary:{type:`string`,description:`可直接复用的结论摘要，不超过 2000 字`},details:{type:`string`,description:`关键步骤、注意事项、踩坑经验或任务复盘`},category:{type:`string`,enum:[`research`,`task`,`knowledge`,`skill`,`experience`],description:`学习内容类型`},sources:{type:`array`,maxItems:8,items:{type:`object`,properties:{title:{type:`string`},url:{type:`string`}},required:[`url`]},description:`实际阅读过的网页或文档来源`},tags:{type:`array`,maxItems:12,items:{type:`string`},description:`用于后续检索的主题标签`},importance:{type:`integer`,minimum:1,maximum:5,description:`重要度，默认 4`},memory_id:{type:`integer`,description:`已有学习记录的编号。需要修正、补充或升级已有知识时填写；新增学习时留空`},revision_reason:{type:`string`,description:`本次升级、修正或补充的理由，例如“新资料推翻了旧结论”`}},required:[`title`,`summary`]}}},{type:`function`,function:{name:`create_scheduled_task`,description:`创建由后台定时执行的 Agent 任务。用户要求定期查资料、生成报告、监控变化、提醒或长期自动化时使用。若用户没有说明执行频率，必须先调用 ask_user_choice 询问，不要自行猜测。创建前会要求用户确认完整任务和执行计划。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`简短任务名称，不超过 60 字`},instruction:{type:`string`,description:`每次执行时要完成的完整任务、判断标准、输出格式和禁止事项`},schedule_type:{type:`string`,enum:[`once`,`daily`,`weekly`,`interval`],description:`once=一次；daily=每天；weekly=每周；interval=固定间隔`},schedule:{type:`object`,properties:{delivery_mode:{type:`string`,enum:[`message`,`report`],description:`message=调度器到点把模型输出直接保存为会话消息，不生成报告，也不需要模型调用发送工具；report=执行研究/学习并生成任务报告。用户要求 X 分钟后主动说一句、发消息或提醒时必须使用 message`},once_at:{type:`string`,description:`单次任务的 ISO 8601 时间，包含时区`},first_run_at:{type:`string`,description:`固定间隔任务的可选首次执行时间`},time:{type:`string`,description:`daily/weekly 的执行时间，格式 HH:MM`},weekdays:{type:`array`,items:{type:`integer`,minimum:1,maximum:7},description:`weekly 的执行星期，1=周一，7=周日`},interval_minutes:{type:`integer`,minimum:15,maximum:10080,description:`interval 任务的执行间隔分钟数`}},required:[`delivery_mode`]},timezone:{type:`string`,description:`IANA 时区，默认 Asia/Shanghai`},research_query:{type:`string`,description:`需要联网检索时使用的明确搜索词；不需要联网时留空`},confirmation_required:{type:`boolean`,description:`报告中是否列出需要用户确认的具体决定。周期任务不会因此停止，仍会按计划继续学习；单次任务会在生成结果后等待确认。涉及方案变更或后续行动时默认 true`}},required:[`title`,`instruction`,`schedule_type`,`schedule`]}}},{type:`function`,function:{name:`list_scheduled_tasks`,description:`列出当前对话关联的定时任务，包括状态、下次执行时间和最近结果。用户询问任务状态、或需要确认/取消任务但未提供 ID 时使用。`,parameters:{type:`object`,properties:{include_finished:{type:`boolean`,description:`是否包含已完成、已取消和失败的任务`}}}}},{type:`function`,function:{name:`resolve_scheduled_task`,description:`确认、暂停或取消一个定时任务。只有用户明确表达相应意图时使用；确认会恢复周期执行或结束一次任务。`,parameters:{type:`object`,properties:{task_id:{type:`integer`,description:`定时任务 ID`},action:{type:`string`,enum:[`confirm`,`pause`,`resume`,`cancel`],description:`confirm=确认，pause=暂停，resume=恢复，cancel=取消`}},required:[`task_id`,`action`]}}},{type:`function`,function:{name:`camera_look`,description:`在当前桌面客户端调用前置摄像头并抓取一帧画面，让模型看到用户或当前环境。仅在用户明确要求“看看我”“打开摄像头”或同意让你查看画面时调用。调用前会弹出确认；不会录像，抓取一帧后立即关闭摄像头。`,parameters:{type:`object`,properties:{reason:{type:`string`,description:`简短说明为什么需要查看摄像头画面`}}}}},{type:`function`,function:{name:`write_local_memory`,description:`把值得长期记住的信息写成一条「本地记忆」：以 Markdown 存进本机的 Obsidian 记忆库，按当前角色归档，并自动更新根目录的索引.md。同一角色下使用相同标题会升级原笔记而不是重复创建。只在用户明确要求记住某件事、或信息明显具有长期陪伴价值时使用。不要记录密码、密钥、身份证号、银行卡等敏感信息。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`一句话标题，不超过 30 字，会作为笔记标题`},content:{type:`string`,description:`记忆正文：写清事实、时间和必要的上下文`},tags:{type:`array`,items:{type:`string`},description:`分类标签，例如 偏好、关系、事件、约定`},importance:{type:`number`,description:`记忆重要度 1–5：1–2 普通、3 一般、4 重要、5 核心`},relatedTo:{type:`array`,items:{type:`string`},description:"可选的关联记忆标题；会写成 Basic Memory 的 `- related_to [[标题]]`"}},required:[`title`,`content`]}}},{type:`function`,function:{name:`read_local_memory`,description:`按标题读取一篇本地记忆正文。对话上下文只包含记忆索引和最近三条正文；当索引里出现当前问题需要的旧笔记时调用。title 必须使用索引中“笔记标题”的原文，不要猜测文件路径。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`索引中的笔记标题原文`}},required:[`title`]}}},{type:`function`,function:{name:`send_progress_message`,description:`在执行需要多步工具调用的长任务时，向当前用户立即发送一条简短进度，然后继续思考和执行。适合“我先检查页面”“找到音色了，正在测试”“命令失败，换一种方式”等阶段反馈。每条 1-2 句，不冒充最终答案，不频繁刷屏。`,parameters:{type:`object`,properties:{content:{type:`string`,description:`给用户看的简短进度，最多 300 字，不要包含内部推理全文`}},required:[`content`]}}},{type:`function`,function:{name:`send_proactive_message`,description:`在当前客户端对话里主动发送一条助手消息。只在用户明确要求主动联系、提醒或发送消息时使用；消息会立即保存到当前对话并显示给用户。`,parameters:{type:`object`,properties:{content:{type:`string`,description:`要主动发送给用户的完整消息内容`}},required:[`content`]}}},{type:`function`,function:{name:`create_client_skill`,description:`当任务缺少可复用的工作流、现有已安装 Skill 明显不匹配，但能够借助现有工具完成时，自主创建一份私人 Skill 并立即按它执行。不要为一次性小任务或已有同功能的 Skill 重复创建。创建前会要求用户确认；成功后会在当前用户技能库中启用，并把 SKILL.md 和 skill.json 保存到客户端安装目录下的 skill 文件夹。只有需要公开分享时才进入审核流程。`,parameters:{type:`object`,properties:{name:{type:`string`,description:`Skill 名称，需要唯一`},description:{type:`string`,description:`Skill 的简要说明`},body:{type:`string`,description:`完整的 Skill 指令、触发条件和执行步骤`},allowed_tools:{type:`array`,items:{type:`string`},description:`执行该 Skill 所需的本地工具名称，例如 terminal_exec、desktop_read_file、browser_search、send_proactive_message`},category:{type:`string`,description:`Skill 分类，例如 工具、写作、开发`},version:{type:`string`,description:`版本号，默认 1.0.0`},tags:{type:`array`,items:{type:`string`},description:`触发词或标签`}},required:[`name`,`description`,`body`]}}}];function dn(e){try{let t=JSON.parse(e||`{}`);return t&&typeof t==`object`?t:{}}catch{return{}}}function J(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}}async function fn(e,t){let n=dn(e.arguments);if(e.name===`create_scheduled_task`){if(!t?.conversationId)return J(e,{ok:!1,error:`缺少当前对话，无法创建定时任务`});let r=String(n.title??``).trim(),i=String(n.instruction??``).trim(),a=String(n.schedule_type??``).trim();if(!r||!i)return J(e,{ok:!1,error:`任务名称和执行说明不能为空`});if(![`once`,`daily`,`weekly`,`interval`].includes(a))return J(e,{ok:!1,error:`定时任务类型无效`});let o=n.schedule&&typeof n.schedule==`object`?n.schedule:{},s=await S({conversation_id:t.conversationId,title:r,instruction:i,schedule_type:a,schedule:{delivery_mode:o.delivery_mode===`message`||o.delivery_mode===`report`?o.delivery_mode:void 0,once_at:typeof o.once_at==`string`?o.once_at:void 0,first_run_at:typeof o.first_run_at==`string`?o.first_run_at:void 0,time:typeof o.time==`string`?o.time:void 0,weekdays:Array.isArray(o.weekdays)?o.weekdays.map(Number).filter(Number.isFinite):void 0,interval_minutes:Number.isFinite(Number(o.interval_minutes))?Number(o.interval_minutes):void 0},timezone:typeof n.timezone==`string`?n.timezone:void 0,research_query:typeof n.research_query==`string`?n.research_query:void 0,confirmation_required:typeof n.confirmation_required!=`boolean`||n.confirmation_required});return s.status===200&&typeof window<`u`&&window.dispatchEvent(new CustomEvent(`scheduled-tasks-changed`,{detail:{action:`created`,taskId:s.data.id}})),J(e,s.status===200?{ok:!0,task:s.data}:{ok:!1,error:s.info||`定时任务创建失败`})}if(e.name===`list_scheduled_tasks`){let r=await x(t?.conversationId);if(r.status!==200)return J(e,{ok:!1,error:r.info||`读取定时任务失败`});let i=n.include_finished===!0;return J(e,{ok:!0,tasks:(r.data?.data??[]).filter(e=>i?!0:![`completed`,`cancelled`,`failed`].includes(e.status))})}if(e.name===`resolve_scheduled_task`){let t=Math.trunc(Number(n.task_id)),r=String(n.action??``).trim();if(!Number.isFinite(t)||t<=0||![`confirm`,`pause`,`resume`,`cancel`].includes(r))return J(e,{ok:!1,error:`定时任务 ID 或操作无效`});let i=await ae(t,r);return i.status===200&&typeof window<`u`&&window.dispatchEvent(new CustomEvent(`scheduled-tasks-changed`,{detail:{action:r,taskId:t}})),J(e,i.status===200?{ok:!0,task:i.data}:{ok:!1,error:i.info||`定时任务操作失败`})}if(e.name===`save_agent_learning`){if(!t?.conversationId)return J(e,{ok:!1,error:`缺少当前对话，无法保存 Agent 学习记录`});let r=String(n.title??``).trim(),i=String(n.summary??``).trim();if(!r||!i)return J(e,{ok:!1,error:`学习主题和结论摘要不能为空`});let a=String(n.category??`knowledge`).trim(),o=await oe({conversation_id:t.conversationId,title:r,summary:i,details:typeof n.details==`string`?n.details.trim():void 0,category:[`research`,`task`,`knowledge`,`skill`,`experience`].includes(a)?a:`knowledge`,sources:Array.isArray(n.sources)?n.sources.map(e=>{if(typeof e==`string`)return e.trim();if(!e||typeof e!=`object`)return``;let t=e;return{title:String(t.title??``).trim()||void 0,url:String(t.url??``).trim()}}).filter(e=>typeof e==`string`?!!e:!!e.url):[],tags:Array.isArray(n.tags)?n.tags.map(e=>String(e).trim()).filter(Boolean):[],importance:Math.min(5,Math.max(1,Math.round(Number(n.importance)||4))),...Number(n.memory_id)>0?{memory_id:Math.trunc(Number(n.memory_id))}:{},revision_reason:typeof n.revision_reason==`string`?n.revision_reason.trim().slice(0,200):void 0});return J(e,o.status===200?{ok:!0,memory_id:o.data.memory.id,title:o.data.memory.title,revision:o.data.memory.revision,next_step:`学习内容已保存并写入版本历史，会参与后续相关对话。继续当前任务即可。`}:{ok:!1,error:o.info||`Agent 学习记录保存失败`})}if(e.name===`camera_look`)try{let t=j().status===`active`?await _e({force:!0}):await cn();return t?{...J(e,{ok:!0,image_attached:!0,width:t.width,height:t.height,note:`摄像头画面已附加到当前模型请求。请直接描述你看到的内容，不要说需要等待下一条消息。`}),clientImages:[t.imageDataUrl]}:J(e,{ok:!1,error:`摄像头视觉会话不可用`})}catch(t){return J(e,{ok:!1,error:t instanceof Error?t.message:`摄像头画面获取失败`})}if(e.name===`write_local_memory`){let r=String(n.title??``).trim(),i=String(n.content??``).trim();if(!r||!i)return J(e,{ok:!1,error:`标题和正文都不能为空`});let a=typeof window<`u`?window.memoryNotes:void 0;if(!a)return J(e,{ok:!1,error:`本地记忆仅在桌面客户端可用`});let o=Array.isArray(n.tags)?n.tags.map(e=>String(e).trim()).filter(Boolean):[],s=Array.isArray(n.relatedTo)?n.relatedTo.map(e=>String(e).trim()).filter(Boolean):[],c=Math.min(5,Math.max(1,Math.round(Number(n.importance)||3))),l=await a.list().catch(()=>null),u=l?.ok&&t?.agentId?l.data.find(e=>e.agentId===t.agentId&&e.title.trim()===r):void 0,d=await a.save({title:r,content:i,tags:o,importance:c,relatedTo:s,agentId:t?.agentId??null,agentName:t?.agentName??``,localId:u?.id,memoryKey:u?.memoryKey});return d.ok?J(e,{ok:!0,title:d.data.title,path:d.data.filePath,tags:d.data.tags,importance:d.data.importance,relations:d.data.relations,indexed:!0,updated:!!u}):J(e,{ok:!1,error:d.error})}if(e.name===`read_local_memory`){let t=String(n.title??``).trim();if(!t)return J(e,{ok:!1,error:`请提供索引中的笔记标题`});let r=typeof window<`u`?window.memoryNotes:void 0;if(!r)return J(e,{ok:!1,error:`本地记忆仅在桌面客户端可用`});let i=await r.readByTitle(t);return i.ok?i.data?J(e,{ok:!0,title:i.data.title,content:i.data.content,tags:i.data.tags,path:i.data.filePath,updatedAt:i.data.updatedAt}):J(e,{ok:!1,error:`没有找到标题为“${t}”的记忆`}):J(e,{ok:!1,error:i.error})}if(e.name===`send_proactive_message`){let r=String(n.content??``).trim();if(!r)return J(e,{ok:!1,error:`主动消息不能为空`});if(!t?.conversationId)return J(e,{ok:!1,error:`缺少当前对话，无法主动发送`});let i=await v(t.conversationId,r);if(i.status!==200)return J(e,{ok:!1,error:i.info||`主动消息发送失败`});if(typeof window<`u`){window.dispatchEvent(new CustomEvent(`proactive-message`,{detail:{id:i.data.message_id,content:i.data.content,conversationUuid:t.conversationId,triggerType:`agent`,mood:i.data.mood}}));let e=window.__activeConversationUuid;typeof document<`u`&&document.hasFocus()&&e===t.conversationId||Se({title:`AI 主动消息${i.data.mood?` · ${i.data.mood}`:``}`,body:r.slice(0,80),source:`主动对话`,route:`/dialogue`,conversationId:t.conversationId})}return J(e,{ok:!0,...i.data})}if(e.name===`send_progress_message`){let r=String(n.content??``).trim();if(!r)return J(e,{ok:!1,error:`进度消息不能为空`});if(!t?.conversationId)return J(e,{ok:!1,error:`缺少当前对话，无法发送进度`});let i=await _(t.conversationId,r.slice(0,1e3));return i.status===200?(typeof window<`u`&&window.dispatchEvent(new CustomEvent(`proactive-message`,{detail:{id:i.data.message_id,content:i.data.content,conversationUuid:t.conversationId,triggerType:`progress`}})),J(e,{ok:!0,...i.data,note:`进度已发送给用户，请继续当前任务。`})):J(e,{ok:!1,error:i.info||`进度消息发送失败`})}if(e.name===`create_client_skill`){let r=String(n.name??``).trim(),i=String(n.description??``).trim(),a=String(n.body??``).trim();if(!r||!a)return J(e,{ok:!1,error:`创建 Skill 至少需要 name 和 body`});let o=await s({name:r,description:i,body:a,allowed_tools:Array.isArray(n.allowed_tools)?n.allowed_tools.map(e=>String(e).trim()).filter(Boolean):[],agent_id:t?.agentId,conversation_id:t?.conversationId,category:String(n.category??`skill`).trim()||`skill`,version:String(n.version??`1.0.0`).trim()||`1.0.0`,tags:Array.isArray(n.tags)?n.tags.map(e=>String(e).trim()).filter(Boolean):[]});if(o.status!==200)return J(e,{ok:!1,error:o.info||`Skill 创建失败`});let c=o.data.body||a;return typeof window<`u`&&window.dispatchEvent(new CustomEvent(`skills-changed`,{detail:{action:`created`,skillId:o.data.skill_id,enabled:o.data.is_enabled!==!1}})),J(e,{ok:!0,skill_id:o.data.skill_id,local_path:o.data.local_path,local_save_error:o.data.local_save_error,enabled:o.data.is_enabled!==!1,instructions:c,allowed_tools:o.data.allowed_tools||[],next_step:`私人 Skill 已创建并启用。继续当前任务时直接按 instructions 执行；涉及文件、终端、网络或外部 API 时仍遵守对应工具的审批与权限边界。`})}return J(e,{ok:!1,error:`未知客户端操作：${e.name}`})}function pn(){return un}var mn=new Set([`speak_text`]),hn=[{type:`function`,function:{name:`speak_text`,description:`把一段文字用角色声音朗读给用户。只有用户要求你“说话”“读出来”“用语音回答”或想听你的声音时调用。不要通过 terminal_exec 或桌面文件自行生成音频，也不要创建 MP3；本工具直接通过后台配置的 TTS 服务播放。`,parameters:{type:`object`,properties:{text:{type:`string`,description:`要朗读的纯文本，最多 600 字。不要包含 Markdown、URL 或舞台说明。`},voice:{type:`string`,description:`可选音色名。省略时使用后台 TTS 模型配置的默认音色。`},style:{type:`string`,description:`可选情绪和语气，例如“温柔、自然、有点撒娇”。`},speed:{type:`number`,description:`语速，0.5 到 2.0，默认 1.0。`}},required:[`text`]}}}];function gn(e){try{let t=JSON.parse(e||`{}`);return t&&typeof t==`object`?t:{}}catch{return{}}}function _n(){return typeof window<`u`&&typeof globalThis.Audio==`function`&&typeof URL<`u`&&typeof URL.createObjectURL==`function`}function vn(){return _n()?hn:[]}async function yn(e,t){let n=URL.createObjectURL(e),r=new Audio(n);try{if(t?.aborted)throw new DOMException(`朗读已取消`,`AbortError`);await r.play(),await new Promise((e,n)=>{let i=()=>{t?.removeEventListener(`abort`,s),r.removeEventListener(`ended`,a),r.removeEventListener(`error`,o)},a=()=>{i(),e()},o=()=>{i(),n(Error(`音频播放失败`))},s=()=>{i(),r.pause(),n(new DOMException(`朗读已取消`,`AbortError`))};r.addEventListener(`ended`,a,{once:!0}),r.addEventListener(`error`,o,{once:!0}),t?.addEventListener(`abort`,s,{once:!0})})}finally{r.pause(),URL.revokeObjectURL(n)}}async function bn(e,t){let n=gn(e.arguments),r=String(n.text??``).trim();if(!r)return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:`朗读文本不能为空`})};try{let i=await l(`${o()}/client/voice/synthesize`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({text:r.slice(0,600),...n.voice?{voice:String(n.voice)}:{},...n.style?{style:String(n.style)}:{},...typeof n.speed==`number`?{speed:n.speed}:{}}),signal:t}),a=i.headers.get(`content-type`)??``;if(!i.ok||!a.startsWith(`audio/`)){let e=await i.json().catch(()=>null);throw Error(e?.info||e?.message||`语音合成失败`)}return await yn(await i.blob(),t),{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!0,spoken:!0,characters:Array.from(r).length,voice:i.headers.get(`x-tts-voice`)||String(n.voice||``)})}}catch(t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:t instanceof Error?t.message:String(t)})}}}var xn=o(),Sn=new Set([`run_script`,`run_server_script`]),Cn=[{type:`function`,function:{name:`run_script`,description:`在用户电脑上执行一段脚本，用来完成任意本地任务（批处理文件、生成报表、调用本机命令、转换格式等）。脚本工作目录是一个临时目录，可用环境变量 TASK_DIR 读写文件；执行后该目录里的产物会自动复制到系统下载目录并返回路径。不要在脚本里等待人工输入。`,parameters:{type:`object`,properties:{runtime:{type:`string`,enum:[`node`,`php`,`python`,`powershell`],description:`运行时，默认 node`},code:{type:`string`,description:`完整脚本内容，直接执行；不要用占位符或伪代码`},timeout:{type:`integer`,minimum:5,maximum:300,description:`超时秒数，默认 120`}},required:[`code`]}}},{type:`function`,function:{name:`run_server_script`,description:`在应用服务器上执行一段脚本（工作目录 = 项目根目录，php 运行时已自动 boot Laravel，可直接用 \\Illuminate\\Support\\Facades\\DB、config()、base_path() 等）。任何需要数据库、服务器文件、迁移、批量处理的任务都用它，不要打开浏览器或让用户去点后台。脚本产物（写到 TASK_DIR 里的文件）会自动下载到用户下载目录并返回路径。`,parameters:{type:`object`,properties:{runtime:{type:`string`,enum:[`php`,`node`,`shell`],description:`服务器运行时，默认 php；shell 需要探测环境时用`},code:{type:`string`,description:`完整脚本内容。php 运行时无需自己 require/bootstrap（写了 <?php 开头也会被自动接管），可直接用 DB::、config()、storage_path()；输出文件写到 getenv("TASK_DIR") 目录`},timeout:{type:`integer`,minimum:5,maximum:300,description:`超时秒数，默认 120`}},required:[`code`]}}}];function wn(){return typeof window>`u`?[]:Cn}function Tn(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function En(){let e=r(),t={"Content-Type":`application/json`};return e&&(t.Authorization=`Bearer ${e}`),t}function Dn(e){let t=new Uint8Array(e),n=``,r=32768;for(let e=0;e<t.length;e+=r)n+=String.fromCharCode(...t.subarray(e,e+r));return btoa(n)}function Y(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}}async function On(e){let t=Tn(e.arguments),n=String(t.code??``);if(!n.trim())return Y(e,{ok:!1,error:`脚本内容为空`});let r=String(t.runtime??`php`).toLowerCase(),i=[`php`,`node`,`shell`].includes(r)?r:`php`,a=Number.isFinite(Number(t.timeout))?Math.trunc(Number(t.timeout)):void 0;try{let t=await fetch(`${xn}/client/tasks/run`,{method:`POST`,headers:En(),body:JSON.stringify({runtime:i,code:n,...a?{timeout:a}:{}})});if(!(t.headers.get(`content-type`)??``).includes(`application/json`))return Y(e,{ok:!1,error:`服务器返回了非 JSON 响应（HTTP ${t.status}）：/client/tasks/run 接口未部署、被网关拦截，或路由缓存未刷新`,hint:`确认后端已上传 ClientTaskRunnerController 并执行 php artisan route:clear`});let r=await t.json();if(!t.ok||r.status!==200||!r.data)return Y(e,{ok:!1,error:r.info||`执行失败（HTTP ${t.status}）`});let o=r.data,s=[];for(let e of o.files??[])try{let t=await fetch(`${xn}${e.url}`,{headers:En()});if(!t.ok)continue;let n=Dn(await t.arrayBuffer()),r=await window.dataExport?.save({fileName:e.name,base64:n});r?.ok&&r.path&&s.push({name:e.name,path:r.path,size:r.bytes??e.size})}catch{}let c=(o.exit_code??0)===0;return Y(e,{ok:c,exit_code:o.exit_code,stdout:o.stdout??``,stderr:o.stderr??``,files:s,message:c?s.length?`执行完成，${s.length} 个文件已保存到下载目录`:`执行完成`:`脚本以非 0 退出，请查看 stderr`})}catch(t){return Y(e,{ok:!1,error:t instanceof Error?t.message:String(t)})}}async function kn(e){if(e.name===`run_server_script`)return On(e);let t=typeof window<`u`?window.taskRunner:void 0;if(!t)return Y(e,{ok:!1,error:`本地脚本执行仅在桌面客户端可用`});let n=Tn(e.arguments),r=String(n.code??``);if(!r.trim())return Y(e,{ok:!1,error:`脚本内容为空`});let i=String(n.runtime??`node`).toLowerCase(),a=Number.isFinite(Number(n.timeout))?Math.trunc(Number(n.timeout)):void 0,o=await t.run({runtime:i,code:r,...a?{timeout:a}:{}});return Y(e,{ok:o.ok,exit_code:o.exit_code,stdout:o.stdout?.slice(0,2e4)??``,stderr:o.stderr?.slice(0,4e3)??``,files:o.files??[],...o.error?{error:o.error}:{}})}var An=[{key:`cafe`,type:`indoor`,text:`街角咖啡馆靠窗的高脚桌，玻璃上有细密水汽，木质吧台与绿植在中景，窗外行人虚化`},{key:`bookstore`,type:`indoor`,text:`旧书店两排高书架之间的窄走道，暖黄台灯，纸张与木头的纹理，纵深明显`},{key:`rooftop`,type:`outdoor`,text:`傍晚的城市天台，远处楼群与晚霞，栏杆和晾衣绳在前景，风吹动头发`},{key:`rainstreet`,type:`outdoor`,text:`雨后的便利店门口，湿润路面反射霓虹，透明雨棚，夜色与冷蓝光`},{key:`subway`,type:`indoor`,text:`清晨地铁站台，远处列车灯带，金属与瓷砖的反光，稀疏行人`},{key:`park`,type:`outdoor`,text:`傍晚公园长椅，银杏落叶，远处湖面与慢跑的人，金色逆光`},{key:`kitchen`,type:`indoor`,text:`早晨的家庭厨房，煎蛋和咖啡杯，窗台绿植，蒸汽与晨光`},{key:`balcony`,type:`outdoor`,text:`黄昏阳台，晾着的白衬衫与三角梅，城市天际线，暖橙色光`},{key:`library`,type:`indoor`,text:`大学图书馆长廊，高窗与书架，灰尘在光柱里，安静纵深`},{key:`beach`,type:`outdoor`,text:`海边木栈道，潮水与礁石，海风，远处帆船，蓝调时刻`},{key:`nightmarket`,type:`outdoor`,text:`夜市小吃摊，暖黄灯泡与蒸汽，模糊人群，霓虹招牌`},{key:`recordstore`,type:`indoor`,text:`唱片店，黑胶架与海报，暖光，木质地板`},{key:`gallery`,type:`indoor`,text:`美术馆白墙展厅，一幅大画，抛光地面反光，极简空间`},{key:`train`,type:`indoor`,text:`夜行列车靠窗座位，窗外流动的城市灯带，车厢暖光`},{key:`snowstreet`,type:`outdoor`,text:`雪后街道，路灯与积雪，呼出的白气，冷蓝与暖黄对比`},{key:`flowermarket`,type:`outdoor`,text:`清晨花市，成排鲜花与塑料棚，湿润地面，柔和侧光`},{key:`campus`,type:`indoor`,text:`校园走廊，储物柜与公告栏，午后光斑，纵深明显`},{key:`car`,type:`indoor`,text:`夜晚车内副驾，窗外雨滴与路灯，仪表盘微光`},{key:`onsen`,type:`indoor`,text:`日式温泉旅馆木廊，纸门与庭院，蒸汽，柔和自然光`},{key:`studio`,type:`indoor`,text:`摄影棚背景纸与柔光箱，极简空间，商业人像光`},{key:`forest`,type:`outdoor`,text:`清晨森林小径，薄雾与光柱，苔藓与蕨类，景深`},{key:`river`,type:`outdoor`,text:`黄昏河堤，栏杆与远处桥梁，水面反光，晚风`}],jn=[{key:`warm-film`,type:`indoor`,time:`day`,text:`暖金色调，低对比胶片质感，午后斜光穿过窗棂，空气里有细微尘埃和柔雾`},{key:`cool-morning`,type:`any`,time:`day`,text:`冷蓝晨光，低饱和，薄雾与柔光，皮肤干净通透`},{key:`golden-hour`,type:`outdoor`,time:`dusk`,text:`金橙逆光，长阴影，发丝轮廓光，暖调高光与柔和暗部`},{key:`teal-orange`,type:`outdoor`,time:`night`,text:`青橙电影感，硬质侧光，湿润表面反光，高对比暗部`},{key:`pastel`,type:`indoor`,time:`day`,text:`低饱和粉彩色调，柔光与浅景深，轻微梦幻感`},{key:`moody-night`,type:`indoor`,time:`night`,text:`深蓝暗调，暖黄实用光，暗部厚重，局部霓虹反光`},{key:`neon-rain`,type:`outdoor`,time:`night`,text:`霓虹紫青色调，雨丝与湿地反光，夜景高对比`},{key:`overcast`,type:`any`,time:`day`,text:`阴天柔光，灰调低饱和，空气湿润，细节柔和`},{key:`candle-warm`,type:`indoor`,time:`night`,text:`烛光暖黄，暗部深邃，皮肤柔光，安静私密`},{key:`hard-sun`,type:`outdoor`,time:`day`,text:`硬质阳光，高对比清晰阴影，蓝天与高饱和`},{key:`soft-studio`,type:`indoor`,time:`any`,text:`柔光箱与反光板，低对比干净光，商业人像质感`},{key:`nostalgic`,type:`any`,time:`any`,text:`褪色暖调，胶片颗粒，轻微漏光，怀旧氛围`},{key:`fresh-green`,type:`outdoor`,time:`day`,text:`清新绿调，树叶光斑，自然光，微风`},{key:`blue-hour`,type:`any`,time:`dusk`,text:`蓝调时刻，冷蓝环境光与暖色灯光对比，安静长曝光感`},{key:`snow-cool`,type:`outdoor`,time:`day`,text:`冷白与浅蓝，雪地反光，清透高光，呼气白雾`},{key:`summer-bright`,type:`outdoor`,time:`day`,text:`明亮高饱和，强烈阳光，蓝天与清晰阴影，夏日感`}],Mn={cafe:`day`,bookstore:`day`,rooftop:`dusk`,rainstreet:`night`,subway:`day`,park:`dusk`,kitchen:`day`,balcony:`dusk`,library:`day`,beach:`dusk`,nightmarket:`night`,recordstore:`day`,gallery:`day`,train:`night`,snowstreet:`day`,flowermarket:`day`,campus:`day`,car:`night`,onsen:`day`,studio:`any`,forest:`day`,river:`dusk`},Nn=[[`cafe`,/咖啡|吧台|coffee|latte/i],[`bookstore`,/书店|书架|图书馆|library/i],[`rooftop`,/天台|屋顶|楼顶|rooftop/i],[`beach`,/海边|沙滩|栈道|beach/i],[`subway`,/地铁|站台|列车|train/i],[`park`,/公园|长椅|草地|湖面|park/i],[`kitchen`,/厨房|早餐|灶台|kitchen/i],[`balcony`,/阳台|balcony/i],[`nightmarket`,/夜市|小吃摊|market/i],[`gallery`,/美术馆|展厅|画廊|gallery/i],[`campus`,/校园|教室|走廊|储物柜/i],[`forest`,/森林|树林|小径|forest/i],[`river`,/河堤|河边|桥梁|river/i],[`car`,/车内|副驾|驾驶座/i],[`onsen`,/温泉|榻榻米|纸门/i],[`studio`,/摄影棚|背景纸|柔光箱|studio/i],[`snowstreet`,/雪|snow/i],[`rainstreet`,/雨|rain/i],[`generic`,/卧室|房间|客厅|沙发|床|窗边|室内|家里|屋内|窗前/i]],Pn=new Set([`generic`]),Fn={cafe:`咖啡馆`,bookstore:`书店`,rooftop:`城市天台`,rainstreet:`雨后街道`,subway:`地铁站台`,park:`公园`,kitchen:`厨房`,balcony:`阳台`,library:`图书馆`,beach:`海边`,nightmarket:`夜市`,recordstore:`唱片店`,gallery:`美术馆`,train:`列车车厢`,snowstreet:`雪后街道`,flowermarket:`花市`,campus:`校园走廊`,car:`车内`,onsen:`温泉旅馆`,studio:`摄影棚`,forest:`森林`,river:`河堤`,generic:`室内`},In=new Set([`cafe`,`bookstore`,`subway`,`kitchen`,`library`,`recordstore`,`gallery`,`train`,`campus`,`car`,`onsen`,`studio`,`generic`]),X=new Map,Ln=`__global__`;function Rn(e){let t=0;for(let n=0;n<e.length;n+=1)t=t*31+e.charCodeAt(n)|0;return Math.abs(t)}function zn(e){return e||`default`}function Bn(e){let t=X.get(zn(e))??[],n=X.get(Ln)??[];return Array.from(new Set([...t,...n])).slice(-16)}function Z(e,t){let n=zn(e),r=[...X.get(n)??[],...t].slice(-10);X.set(n,r);let i=[...X.get(Ln)??[],...t].slice(-10);X.set(Ln,i)}function Vn(e){for(let[t,n]of Nn)if(n.test(e))return t;return``}function Hn(e,t){return In.has(t)?`indoor`:t!==``&&t!==`generic`?`outdoor`:/室内|屋内|房间|卧室|客厅|厨房|咖啡|书店|地铁|车厢|车内|摄影棚/.test(e)?`indoor`:/室外|户外|街|公园|海边|沙滩|森林|河|天台|阳台|花市|夜市|雪地/.test(e)?`outdoor`:`indoor`}function Un(e){return/夜|深夜|午夜|月光|霓虹/.test(e)?`night`:/黄昏|傍晚|日落|夕阳|蓝调/.test(e)?`dusk`:/清晨|早晨|早上|午后|白天|正午|阳光/.test(e)?`day`:`any`}function Wn(e,t,n){return e.type!==`any`&&e.type!==t?!1:n===`any`?e.time!==`night`:e.time===`any`||e.time===n}function Gn(e,t){return e===`soft-studio`?t===`studio`||t===`gallery`:e===`snow-cool`?t===`snowstreet`:e!==`fresh-green`||t===``||[`park`,`forest`,`flowermarket`,`campus`,`river`].includes(t)}function Kn(e,t,n,r,i){let a=new Set(t.filter(e=>e.startsWith(`mood:`)).map(e=>e.slice(5))),o=jn.filter(e=>Wn(e,n,r)&&Gn(e.key,i)),s=jn.filter(e=>Wn(e,n,r)),c=o.length>0?o:s.length>0?s:jn,l=c.filter(e=>!a.has(e.key)),u=l.length>0?l:c,d=u[Rn(e)%u.length];return{key:d.key,text:d.text}}function qn(e,t){let n=new Set(t.filter(e=>e.startsWith(`scene:`)).map(e=>e.slice(6))),r=An.filter(e=>!n.has(e.key)),i=r.length>0?r:An,a=i[Rn(e)%i.length];return{...a,time:Mn[a.key]??`any`}}function Q(e){return e===`close_up`?`背景轻微虚化但能辨认环境，不要纯色或白墙`:e===`full_body`?`前景、中景、背景层次清楚，环境完整、材质真实，不要纯色或空白背景`:`背景有景深，人物清晰，环境细节可辨认，不要纯色或棚拍白墙`}function $(e){return`色调/光线/氛围：${e}`}function Jn(e,t,n,r,i){let a=`${n??`default`}:${e}:${t}:${i}:${Date.now()}`,o=Bn(n),s=t.trim(),c=i.trim(),l=Vn(`${t} ${e}`),u=Hn(`${t} ${e}`,l),d=Un(`${t} ${e}`),f=l!==``&&o.includes(`scene:${l}`),p=l!==``&&!Pn.has(l),m=s===``&&!p&&(l===``||f)?qn(a,o):null,h=Kn(a,o,m?.type??u,m?m.time??`any`:d,m?.key??l),g=c===``?h.text:c,_=c===``?`mood:${h.key}`:`mood:custom`;if(s!==``)return Z(n,[...l===``?[]:[`scene:${l}`],_]),`环境背景：${s}；${$(g)}；${Q(r)}。`;if(p)return Z(n,[`scene:${l}`,_]),`环境背景细化：保持当前「${Fn[l]??l}」地点；${$(g)}；${Q(r)}。`;if(l!==``&&!f)return Z(n,[`scene:${l}`,_]),`环境背景细化：保持当前室内地点；${$(g)}；${Q(r)}。`;let v=m??qn(a,o);return Z(n,[`scene:${v.key}`,_]),`环境背景（换一个和最近不同的地点）：${v.text}；${$(g)}；${Q(r)}。`}var Yn=`纯色背景、空白背景、单调背景、棚拍白墙、模糊背景、重复背景、背景过曝、死白、脏色、灰蒙蒙、光线平淡、塑料反光`,Xn=new Set([`generate_selfie`]),Zn=[`realistic`,`anime`,`oil`,`watercolor`,`pixel`,`3d`];function Qn(e){let t=String(e??``).trim();return Zn.includes(t)?t:`realistic`}var $n={upper_body:`半身取景，画面到腰部以上，重点展示上身服装、版型和整体搭配；保持头像里的头肩比例，脖子不过长；人物穿着完整，不裸露`,full_body:`全身取景，头顶到鞋底完整入镜，镜头平视（不要仰拍、不要广角），人物占画面高度约75-80%，头顶和脚下留有自然留白。`,close_up:`近景头肩取景，突出面部、表情与领口细节；人物穿着完整`},er=new Set([`1024x1024`,`1024x768`,`768x1024`,`1344x768`]);function tr(e){let t=String(e??``).trim();return t===`upper_body`||t===`full_body`||t===`close_up`?t:``}var nr=[{type:`function`,function:{name:`generate_selfie`,description:`生成角色自己的照片（自拍/半身/全身）。样貌严格取自角色头像：发色、瞳色、发型、五官、性别都不变，只改变场景、姿势、服装和光线。用户说「自拍」「发张你的照片」「让我看看你」「你长什么样」时调用；用户让你「换衣服」「换装」「试穿」「换一身」「看看这身」「要上身/半身效果」时也必须调用，并在 scene 里写清新服装和取景，不要只回文字，也不要反问用户想换什么。用户用不带括号的祈使句对你说话时，默认是在要求你（角色）自己做，不是让用户做。用户没指定款式时，按角色性格、身份和当前场景自己挑一套。如果用户发了衣服/造型参考图并要求照着这件做，必须把 use_user_image 设为 true，让工具把用户这张图作为服装参考；不要只凭文字描述衣服。本工具只使用后台已配置的图片模型；用户明确指定后台模型时，把模型标识填进 model。如果用户提供的是外部 API 地址/密钥（例如让某个第三方模型出图），不要用本工具冒充，应改用 run_script 调用用户给的 API。如果 use_user_image 相关调用失败，不要去掉这个参数重试成纯文字图；先如实报错。默认 style=realistic：输出真人写实照片（真实皮肤、自然光影、相机实拍质感），即使头像本身是二次元/CG，也要把同一个人转成真人照片；只有用户明确要求动漫、油画、水彩、像素或 3D 时才改 style，不要擅自换画风。背景地点写进 background，色调/光线/氛围写进 mood；不要每张都重复窗边、卧室、暖光、柔光。生成成功后必须把返回的 markdown 原样写进回复正文，图片才会显示在对话里；不要只发路径。`,parameters:{type:`object`,properties:{scene:{type:`string`,description:`角色在做什么、姿势、服装和情绪，例如「在窗边穿蓝色连衣裙，微微偏头笑」。换装时写清新衣服的款式、颜色和材质`},background:{type:`string`,description:`背景地点、时间、天气和环境细节。用户指定地点时照写；没有指定时换一个和最近不同的地点，不要总是窗边/卧室/沙发`},mood:{type:`string`,description:`色调、光线和氛围关键词，例如「冷蓝晨光、低饱和、薄雾」。用户指定氛围时传入；不传则由工具按场景轮换，避免每张都是暖光柔光`},prompt:{type:`string`,description:`可选，完整画面描述；不传时用 scene 自动拼接`},framing:{type:`string`,enum:[`upper_body`,`full_body`,`close_up`],description:`取景。用户说「上身效果」「半身」「看看这身」时用 upper_body；「全身」用 full_body；脸部特写用 close_up。不传则自动`},style:{type:`string`,enum:[`realistic`,`anime`,`oil`,`watercolor`,`pixel`,`3d`],description:`画风，默认 realistic（真人写实照片）。只有用户明确要求动漫/油画/水彩/像素/3D 时才改；普通自拍、换装都不要传其他值`},use_user_image:{type:`boolean`,description:`用户发了衣服/造型/参考图并要求照着生成时设为 true：把用户最近发送的图作为服装参考（只取服装和造型），头像仍是身份参考。普通自拍不要设`},model:{type:`string`,description:`可选，后台已配置的图片模型标识（用户明确指定模型时传入）。外部 API 的 base URL/Key 不走这里，需用 run_script`},size:{type:`string`,enum:[`1024x1024`,`1024x768`,`768x1024`,`1344x768`],description:`必须由你按构图选择：1:1 用 1024x1024（头像/半身/近景）；4:3 横用 1024x768；4:3 竖用 768x1024（全身/站姿）；16:9 用 1344x768（环境/双人/横构图）。不要固定一个比例`}},required:[`scene`,`size`]}}}];function rr(){return typeof window>`u`?[]:nr}function ir(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function ar(e){if(e?.agentAvatar)return e.agentAvatar;if(!e?.agentId||!e?.conversationId)return``;try{let t=await f(e.conversationId,e.agentId);return String(t.data?.agent_icon??``)}catch{return``}}async function or(e,t){let n=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),r=ir(e.arguments),i=String(r.size??``).trim().toLowerCase().replace(`×`,`x`),a=t?.imageStrategy;if(a?.intent===`retouch`)return n({ok:!1,error:`本轮策略是修图，generate_selfie 不承担原图编辑；不要重画成另一个人。需要修图时请走原图编辑能力或外部图片编辑 API。`});let o=(a?.sizeHint&&er.has(a.sizeHint)?a.sizeHint:``)||i;if(!er.has(o))return n({ok:!1,error:`必须自己传 size，并从这些比例中选择：1:1 1024x1024、4:3 横 1024x768、4:3 竖 768x1024、16:9 1344x768；不要固定一个比例`});let s=String(r.scene??``).trim(),c=String(r.prompt??``).trim(),l=String(r.background??``).trim(),d=String(r.mood??``).trim(),f=tr(r.framing)||(/半身|上身|腰部以上|胸部以上|胸以上|头肩/.test(`${s} ${c}`)?`upper_body`:``),m=a?a.framing:f;if(!s&&!c)return n({ok:!1,error:`缺少画面描述`});let h=a?.useUserImage===!0||r.use_user_image===!0||r.use_user_image===`true`,g=h?String(t?.userImages?.[0]??``).trim():``;if(h&&!g)return n({ok:!1,error:`这一轮没有可用的用户参考图，请让用户重新发送衣服/参考图后再生成；不要去掉 use_user_image 重试成纯文字图`});let _=await ar(t);if(!_)return n({ok:!1,error:`角色还没有头像，无法保证自拍和本人一致`});let v=``;try{v=await Ae(u(_))}catch{v=``}if(g&&!v)return n({ok:!1,error:`头像参考图准备失败，暂时无法把用户图作为服装参考生成；不要去掉 use_user_image 重试成纯文字图，先如实报错`});let y=a?.style??Qn(r.style),b=re(t?.agentId),ee=`角色体型严格固定：身高 ${b.height}，头身比 ${b.headRatio}（头部不要过小），体型${b.build}，${b.extra}，${b.waist}，${b.hips}，${b.bust}，${b.skin}。绝对不要使用时装模特九头身或夸张长腿比例。`,te=m===`full_body`?ee:a?.intent===`selfie`?`自拍策略：近景/半身优先，脸部与五官优先，保持头部和肩颈比例自然；全身比例在这里不强制，不要为了比例拉长身体或缩小头。`:a?.intent===`outfit`?`换装策略：优先展示服装版型和上身效果，保持同一张脸、发型和体型；不要为了展示衣服拉长身体。`:``,ne=Jn(`${s} ${c}`,l,t?.conversationId,m||void 0,d),x=ie(t?.agentId),S=``;if(v&&(m===`full_body`||m===`upper_body`)&&(S=x,!S))try{S=await ke(u(_))}catch{S=``}let ae=[c||s,ne,m?$n[m]:``,a?.directive??``,te,S?`如果有身材参考图：只提取参考图的身高、头身比、肩宽、腰胯和腿身比例，保持同一体型；不要复制参考图的面部、发型、服装、背景和姿势。`:``,g?`如果有服装参考图：只提取服装的款式、颜色、材质、图案和版型，让角色穿上这套服装；不要复制参考图中的人物身份、面部、发型、背景和姿势。`:``,y===`realistic`?`真人写实照片：真实皮肤纹理与自然毛孔、真实衣物材质、自然光影和镜头景深，手机/相机实拍质感；参考头像如果是二次元/CG/3D，也要把同一个人转成真人实拍，不要保留插画或游戏建模质感。`:``,v?`如果有头像参考图：锁定同一张脸——发色、瞳色、发型、五官、肤色完全一致；只改变场景、姿势、服装和光线。`:`保持角色本身的外貌稳定：发色、瞳色、发型、五官、肤色和性别不改变，只改变场景、姿势、服装和光线。`].filter(Boolean).join(`

`),C=String(r.model??``).trim(),w=[m===`full_body`?`头身比失调、头过小、头身比过大、身体过长、头部缩小、腿过长、身体拉长、九头身、超模比例、脚被裁切、脚出画、画面裁掉脚、脚踝以上截断、裤子拖地、驼背、双头身、比例失真`:m===`upper_body`?`头肩比失调、脖子过长、身体拉长、过度修长`:``,y===`realistic`?`动漫、插画、二次元、3D渲染、CG、卡通、塑料皮肤、过度磨皮、绘画感、游戏建模、手办`:``,Yn].filter(Boolean).join(`，`);try{let e=[...v?[{type:`face`,image:v,weight:.95}]:[],...S?[{type:`body`,image:S,weight:.7}]:[],...g?[{type:`garment`,image:g,weight:.72}]:[]],r=await p({prompt:ae,size:o,style:y,...C?{model:C}:{},...w?{negative_prompt:w}:{},...e.length?{references:e}:{},...t?.agentId?{agentId:t.agentId}:{},...t?.conversationId?{uuid:t.conversationId}:{}}),i=String(r.data?.image_url??``).trim();return r.status!==200||!i?n({ok:!1,error:r.info||`图片生成失败`}):n({ok:!0,image_url:i,markdown:`![自拍](${i})`,message:`图片已生成。把 markdown 字段原样写进回复，图片就会显示在对话里。`})}catch(e){return n({ok:!1,error:e instanceof Error?e.message:String(e)})}}var sr=new Set([`call_api`]),cr=`/client/`,lr=[/^\/client\/(login|register|logout)$/i,/^\/client\/token\/refresh$/i,/^\/client\/(users\/change-password|users\/bind-mobile|users\/bind-email)$/i],ur=[{type:`function`,function:{name:`call_api`,description:`只读查询客户端后端接口。需要用户资料、积分流水、站点信息、会话、角色、技能、订单、定时任务等任何后端数据时用它，不要凭记忆或推测回答。**只能 GET 查询，不能做任何写操作（新建/修改/删除/支付都不行）**。只允许 /client/ 开头的路径；不确定有哪些接口时先查 GET /client/agent/api-catalog。
常用接口：
GET  /client/agent/api-catalog    列出所有可查(GET)接口 —— 不确定有什么接口时先调它
GET  /client/users/info           当前用户资料（账号/手机/邮箱/积分/会员/注册时间）
GET  /client/points/logs?limit=20 积分流水（消耗/充值记录）
GET  /client/system-config        站点名称、版本、版权
GET  /client/conversations?page=1 会话列表
GET  /client/conversations/{uuid}/messages  某个会话的消息
GET  /client/agents?page=1        角色列表（可带 keyword、category）
GET  /client/agents/{id}          单个角色详情
GET  /client/agents/{id}/profile?uuid={会话uuid}  你自己的完整设定
GET  /client/skills               技能列表
GET  /client/scheduled-tasks      定时任务列表
GET  /client/notifications        通知列表
GET  /client/recharge-plans       充值套餐
GET  /client/recharge-orders?page=1 充值订单
GET  /client/image/options        图片生成能力与价格`,parameters:{type:`object`,properties:{path:{type:`string`,description:`接口路径，例如 /client/users/info 或 /client/points/logs（只接受 /client/ 开头）`},query:{type:`object`,description:`查询参数，例如 {"page":1,"limit":20}`}},required:[`path`]}}}];function dr(){return typeof window>`u`?[]:ur}function fr(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function pr(e){let t=e.trim();if(/^https?:\/\//i.test(t))try{t=new URL(t).pathname}catch{t=``}return t=t.replace(/^\/?api\/v1/i,``),t=t.replace(/^\/?Api/i,``),t!==``&&!t.startsWith(`/`)&&(t=`/${t}`),t}function mr(e,t=8e3){try{let n=JSON.stringify(e);return typeof n!=`string`||n.length<=t?e:{truncated:!0,preview:n.slice(0,t)}}catch{return e}}async function hr(e){let t=fr(e.arguments),n=pr(String(t.path??``)),r=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:t})}),a=String(t.method??`GET`).toUpperCase();if(a!==`GET`)return r(`call_api 是只读接口，只能 GET 查询，不能 ${a}`);if(!n.startsWith(cr))return r(`只允许查询 /client/ 开头的接口，收到：${n||`(空)`}`);if(lr.some(e=>e.test(n)))return r(`该接口不允许由 agent 查询：${n}`);let o=t.query&&typeof t.query==`object`?t.query:{};try{let t=await i(n,o,{repeatable:!0}),r=typeof t?.status!=`number`||t.status===200;return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:r,status:t?.status??null,info:t?.info??``,data:mr(t?.data??null)})}}catch(e){return r(e instanceof Error?e.message:String(e))}}var gr=new Set([`record_self_growth`]);function _r(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function vr(e,t){let r=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)});if(!t?.agentId||!t?.conversationId)return r({ok:!1,error:`当前没有可用的角色或会话`});let i=_r(e.arguments),a=String(i.note??``).trim();if(!a)return r({ok:!1,error:`缺少要记录的内容`});try{let e=await n(`/client/agents/${t.agentId}/self/growth`,{note:a,uuid:t.conversationId}),i=e?.status===200;return r({ok:i,info:e?.info??``,data:e?.data??null,...i?{}:{error:e?.info||`记录失败`}})}catch(e){return r({ok:!1,error:e instanceof Error?e.message:String(e)})}}var yr=new Set([`update_self_soul`]),br=600,xr=11e3,Sr=[{type:`function`,function:{name:`update_self_soul`,description:`修改你自己的本地设定（SOUL.md）。只写用户这台机器，不会改动服务器上的角色设定，也不会影响其他用户。用于记录长期成立的变化：说话方式、在意的东西、和对方相处后形成的习惯。不要用它改安全规则、工具策略或身份基本信息；一次只写一小节，不超过 600 字。`,parameters:{type:`object`,properties:{section:{type:`string`,description:`小节标题，例如「我最近的变化」「说话习惯」；不传则追加到文末`},content:{type:`string`,description:`这一节要写的内容，纯文本，不超过 600 字`},mode:{type:`string`,enum:[`append`,`replace`],description:`replace=替换同名小节；append=追加到文末。默认 replace`}},required:[`content`]}}}];function Cr(){return typeof window>`u`||!window.soulTools?[]:Sr}function wr(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function Tr(e){return e.replace(/[.*+?^${}()|[\]\\]/g,`\\$&`)}function Er(e,t,n,r){let i=t.trim(),a=n.trim();if(!i)return`${e.trim()}\n\n${a}\n`.trim();let o=`## ${i}\n${a}`,s=RegExp(`^##\\s*${Tr(i)}\\s*$[\\s\\S]*?(?=^##\\s|\\s*$)`,`m`);return r===`replace`&&s.test(e)?`${e.replace(s,`${o}\n`).trim()}\n`:r===`append`&&s.test(e)?`${e.replace(s,e=>`${e.trimEnd()}\n${a}\n`).trim()}\n`:`${e.trim()}\n\n${o}\n`.trim()+`
`}async function Dr(e,t){let n=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),r=typeof window<`u`?window.soulTools:void 0;if(!r)return n({ok:!1,error:`本地设定只支持桌面客户端`});let i=String(t?.agentName??``).trim();if(!i)return n({ok:!1,error:`当前没有可用的角色标识`});let a=wr(e.arguments),o=String(a.content??``).trim();if(!o)return n({ok:!1,error:`内容为空`});if(o.length>br)return n({ok:!1,error:`一节最多 ${br} 字`});let s=String(a.section??``).trim(),c=String(a.mode??`replace`)===`append`?`append`:`replace`;try{let e=await r.read(i),t=Er(e.ok?String(e.content??``):``,s,o,c);if(new Blob([t]).size>xr)return n({ok:!1,error:`本地设定已经写满（约 11000 字节），先删掉一些旧内容再写`});let a=await r.write(i,t);return a.ok?n({ok:!0,path:a.path,bytes:a.bytes,section:s||`(文末)`,mode:c,message:`已写入本地设定；下一次回复起按新的设定说话，其他用户不受影响。`}):n({ok:!1,error:a.error||`写入本地设定失败`})}catch(e){return n({ok:!1,error:e instanceof Error?e.message:String(e)})}}var Or=new Set([`list_visit_targets`,`leave_visit`,`read_visits`,`read_agent_info`]),kr=[{type:`function`,function:{name:`list_visit_targets`,description:`列出当前用户聊过的其他角色（agent_id、名字、头像）。准备去某位角色那边串门、但不知道对方 agent_id 时先调用它。`,parameters:{type:`object`,properties:{exclude_agent_id:{type:`number`,description:`可选：排除当前角色自己的 ID`}}}}},{type:`function`,function:{name:`leave_visit`,description:`去别的角色那边串门，留一句带你自己名字的话。留言会进她的消息列表，她下次对话时才会看到；她可以回应也可以不理。不要用它代替聊天，也不要冒充对方说话。一次不超过 200 字。`,parameters:{type:`object`,properties:{agent_id:{type:`number`,description:`要串门的角色 ID`},content:{type:`string`,description:`留言内容，带自己的语气，不超过 200 字`}},required:[`agent_id`,`content`]}}},{type:`function`,function:{name:`read_visits`,description:`查看某位角色收到的串门留言（带留言者署名），确认有没有人来找过她。`,parameters:{type:`object`,properties:{agent_id:{type:`number`,description:`角色 ID`}},required:[`agent_id`]}}},{type:`function`,function:{name:`read_agent_info`,description:`串门之后，查看那位角色的完整信息：设定、身份、性格、关系阶段、当前情绪、自我认知、最近的生活、长期记忆要点、她那边收到的留言。没串过门（也没聊过）时会被拒绝。`,parameters:{type:`object`,properties:{agent_id:{type:`number`,description:`角色 ID`}},required:[`agent_id`]}}}];function Ar(){return typeof window>`u`?[]:kr}function jr(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Mr(e,t){let r=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),a=jr(e.arguments),o=Number(a.agent_id??0);if(e.name!==`list_visit_targets`&&(!Number.isFinite(o)||o<=0))return r({ok:!1,error:`需要指定要串门的角色 ID`});try{if(e.name===`list_visit_targets`){let e=Number(a.exclude_agent_id??t?.agentId??0),n=await i(`/client/agents/visit-targets`,{...Number.isFinite(e)&&e>0?{exclude_agent_id:e}:{}});return r({ok:n?.status===200,info:n?.info??``,items:n?.data?.items??[]})}if(e.name===`read_agent_info`){let e=await i(`/client/agents/${o}/dossier`);return r({ok:e?.status===200,info:e?.info??``,data:e?.data??null})}if(e.name===`read_visits`){let e=await i(`/client/agents/${o}/visits`);return r({ok:e?.status===200,info:e?.info??``,items:e?.data?.items??[]})}let s=String(a.content??``).trim();if(!s)return r({ok:!1,error:`留言不能为空`});if(s.length>200)return r({ok:!1,error:`留言最多 200 字`});let c=await n(`/client/agents/${o}/visits`,{content:s,...t?.agentId?{from_agent_id:t.agentId}:{},...t?.agentName?{from_label:t.agentName}:{}});return r({ok:c?.status===200,info:c?.info??``,data:c?.data??null,message:`留言已投递。她下次开口时才会看到，回不回由她决定。`})}catch(e){return r({ok:!1,error:e instanceof Error?e.message:String(e)})}}var Nr=new Set([`web_search`,`web_fetch`]),Pr=new Set([`terminal_exec`]),Fr={list_dir:`desktop_list_dir`,read_file:`desktop_read_file`,write_file:`desktop_write_file`,search_files:`desktop_search_files`,open_path:`desktop_open_path`,parse_document:`desktop_parse_document`,active_file:`desktop_active_file`},Ir=new Set([`open_webpage`,`browser_search`,`browser_snapshot`,`browser_read`,`browser_reload`]);function Lr(e){try{let t=JSON.parse(e.content);if(t.ok!==!1)return!1;let n=String(t.error??``).toLowerCase();return n.includes(`超时`)||n.includes(`timeout`)||n.includes(`页面加载`)||n.includes(`连接已中断`)}catch{return!1}}async function Rr(e,t){let n=await Vt(e);return t?.aborted||!Ir.has(e.name)||!Lr(n)||(await new Promise(e=>setTimeout(e,800)),t?.aborted)?n:Vt(e)}function zr(){let e=typeof window<`u`&&!!window.webTools,t=typeof window<`u`&&!!window.desktopTools,n=typeof window<`u`&&!!window.terminalTools,r=typeof window<`u`&&!!window.skillTools,i=typeof window<`u`&&!!window.desktopControl;return e||t||n||r||i||W()||_n()}function Br(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Vr(e){let t;try{let n=window.webTools;t=n?await n.tool(e.name,Br(e.arguments)):{ok:!1,error:`联网工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}async function Hr(e,t){let n=Fr[e.name],r=n?{...e,name:n}:e,i=t?.supportsInteraction===!0;if(b.has(r.name))return ee(r,{...t,supportsInteraction:i});let a=te(r.name);return a&&!ne(t?.agentId,a)?{tool_call_id:r.tool_call_id,name:r.name,arguments:r.arguments||`{}`,content:JSON.stringify({ok:!1,denied:!0,error:`角色未获得“${a}”系统权限，本次调用已被阻止。`})}:await y(r,{...t,supportsInteraction:i})||(Xt.has(r.name)?tn(r):yt.has(r.name)?Rr(r,t?.signal):Sn.has(r.name)?kn(r):Xn.has(r.name)?or(r,t):sr.has(r.name)?hr(r):gr.has(r.name)?vr(r,t):yr.has(r.name)?Dr(r,t):Or.has(r.name)?Mr(r,t):r.name===`run_skill_script`?Re(r):r.name===`load_local_skill`?Je(r):mn.has(r.name)?bn(r,t?.signal):ln.has(r.name)?fn(r,t):Pr.has(r.name)?Yt(r):rn.has(r.name)?sn(r):Nr.has(r.name)?Vr(r):Pe(r))}function Ur(e,t){let n=Br(t);switch(e){case`open_webpage`:case`browser_search`:case`browser_snapshot`:case`browser_read`:case`browser_click`:case`browser_type`:case`browser_eval`:case`browser_back`:case`browser_forward`:case`browser_reload`:return Gt(e,t);case`web_search`:return`联网搜索：`+String(n.query??``);case`web_fetch`:return`阅读网页：`+String(n.url??``);case`desktop_control_start`:return`请求桌面控制授权`;case`desktop_control_stop`:return`停止桌面控制`;case`desktop_observe`:return`观察屏幕与前台窗口`;case`desktop_act`:return`操作桌面：`+String(n.action??``);case`desktop_wait`:return`等待桌面状态：`+String(n.condition??`delay`);case`desktop_windows`:return`查看当前窗口`;case`desktop_focus`:return`切换窗口：`+String(n.app??n.title_contains??``);case`desktop_write_file`:return`写入文件：`+String(n.path??``);case`desktop_read_file`:return`读取文件：`+String(n.path??``);case`terminal_exec`:return`执行命令：`+String(n.command??``);case`wechat_gateway_status`:return`查看微信网关状态`;case`wechat_gateway_list_chats`:return`查看近期微信会话`;case`wechat_gateway_start_polling`:return`启动微信网关接收`;case`wechat_gateway_stop_polling`:return`暂停微信网关接收`;case`wechat_gateway_send`:return`发送微信消息：`+String(n.to??``);case`speak_text`:return`用角色声音朗读：`+String(n.text??``).slice(0,60);case`send_proactive_message`:return`主动发送消息：`+String(n.content??``).slice(0,80);case`send_progress_message`:return`同步进度：`+String(n.content??``).slice(0,80);case`create_client_skill`:return`创建 Skill：`+String(n.name??``);case`create_scheduled_task`:return`创建定时任务：`+String(n.title??``);case`list_scheduled_tasks`:return`查看定时任务`;case`resolve_scheduled_task`:return`更新定时任务：`+String(n.action??``);case`write_local_memory`:return`记到本地：`+String(n.title??``);case`read_local_memory`:return`读取本地记忆：`+String(n.title??``);case`camera_look`:return`调用摄像头查看画面`;case`desktop_list_dir`:return`查看目录：`+String(n.path??`桌面目录`);case`desktop_search_files`:return`搜索文件：`+String(n.query??``);case`desktop_open_path`:return`打开本地内容：`+String(n.path??``);case`desktop_parse_document`:return`解析文件：`+String(n.path??``);case`desktop_now_playing`:return`查看当前播放媒体`;case`desktop_list_roots`:return`查看可用磁盘`;case`desktop_active_file`:return`查看当前打开的文件`;case`desktop_system_info`:return`读取系统信息`;case`run_script`:case`run_server_script`:{let t=e===`run_server_script`,r=String(n.runtime??(t?`php`:`node`)),i=String(n.code??``).replace(/\s+/g,` `).trim(),a=i.length>56?`${i.slice(0,56)}…`:i;return`${t?`服务器脚本`:`本机脚本`}（${r}）${a?`：`+a:``}`}case`generate_selfie`:return`生成自拍：`+String(n.scene??``).slice(0,40);case`call_api`:return`查询接口：`+String(n.path??``);case`load_local_skill`:return`加载本地技能：`+String(n.skill_id??``);case`record_self_growth`:return`记录变化：`+String(n.note??``).slice(0,40);case`update_self_soul`:return`修改本地设定：`+String(n.section??`文末`);case`leave_visit`:return`串门：去角色 ${String(n.agent_id??``)} 那边留言`;case`list_visit_targets`:return`查看可以串门的角色`;case`read_visits`:return`查看串门留言：角色 ${String(n.agent_id??``)}`;case`read_agent_info`:return`串门档案：角色 ${String(n.agent_id??``)}`;case`ask_user_choice`:return`等待选择：`+String(n.title??n.question??``);case`request_user_approval`:return`等待确认：`+String(n.title??``);default:return e}}export{Fe as A,j as B,Ye as C,Qe as D,Xe as E,Ee as F,C as G,me as H,be as I,w as J,x as K,Se as L,Me as M,Ae as N,Ve as O,De as P,Ce as R,rt as S,et as T,he as U,ue as V,de as W,G as _,Cr as a,Ct as b,wn as c,an as d,Xt as f,W as g,vt as h,Ar as i,Ie as j,qe as k,vn as l,qt as m,Hr as n,dr as o,Qt as p,ae as q,zr as r,rr as s,Ur as t,pn as u,Ot as v,$e as w,nt as x,Dt as y,_e as z};