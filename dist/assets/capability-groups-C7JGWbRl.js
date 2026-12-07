import{n as e,r as t}from"./rolldown-runtime-QTnfLwEv.js";import{t as n}from"./react-Biaal4sZ.js";import{a as r,c as i,m as a,n as o,o as s,t as c,x as l}from"./request-Vfkcew4C.js";import{n as u}from"./api-D5ZzIAQo.js";import{E as d,T as f,c as p,o as m}from"./client-chat-Ba8h_nrp.js";import{a as h,i as g,n as _,t as v}from"./api-5AYepy6u.js";import{a as y,i as b}from"./client-proactive-DhKo7qSS.js";import{n as x,o as ee}from"./client-settings-KmktUP64.js";import{_ as S,t as te}from"./interaction-tools-D7PcAWrX.js";import{n as C}from"./attach-BRoK6M5Z.js";import{c as ne,d as re}from"./body-profile-CsAMk4cK.js";import{L as w,R as T,l as ie,m as ae,o as oe}from"./client-characters-BPUmKZR7.js";import{n as se,t as ce}from"./client-image-reference-ALenEJ16.js";var E=t(n(),1),D={status:`idle`},O=null,k=null,A=null,le=null,j=new Set;function M(e){D=e,j.forEach(e=>e())}function ue(e){return j.add(e),()=>j.delete(e)}function N(){return D}function P(){return O}function de(){return(0,E.useSyncExternalStore)(ue,N,N)}function fe(){O?.getTracks().forEach(e=>e.stop()),O=null,k&&(k.pause(),k.srcObject=null),k=null,le=null}async function pe(e){e.readyState>=2&&e.videoWidth>0||await new Promise((t,n)=>{let r=window.setTimeout(()=>n(Error(`等待摄像头画面超时`)),8e3);e.onloadeddata=()=>{window.clearTimeout(r),t()},e.onerror=()=>{window.clearTimeout(r),n(Error(`摄像头画面加载失败`))}})}async function F(){if(D.status!==`active`)return A||(A=(async()=>{M({status:`starting`});try{if(!navigator.mediaDevices?.getUserMedia)throw Error(`当前环境不支持摄像头访问`);O=await navigator.mediaDevices.getUserMedia({audio:!1,video:{facingMode:`user`,width:{ideal:960},height:{ideal:540}}}),k=document.createElement(`video`),k.muted=!0,k.playsInline=!0,k.srcObject=O,await pe(k),await k.play(),O.getVideoTracks()[0]?.addEventListener(`ended`,()=>me(),{once:!0}),M({status:`active`})}catch(e){throw fe(),M({status:`error`,error:e instanceof Error?e.message:`摄像头开启失败`}),e}finally{A=null}})(),A)}function me(){fe(),M({status:`idle`})}function he(e,t,n){let r=document.createElement(`canvas`);r.width=32,r.height=18;let i=r.getContext(`2d`);if(!i)return[];i.drawImage(e.canvas,0,0,t,n,0,0,32,18);let a=i.getImageData(0,0,32,18).data,o=[];for(let e=0;e<a.length;e+=4)o.push((a[e]*.299+a[e+1]*.587+a[e+2]*.114)/255);return o}async function ge(e){if(D.status!==`active`||!k)return null;await pe(k);let t=k.videoWidth||960,n=k.videoHeight||540,r=Math.min(640,t),i=Math.max(1,Math.round(n/t*r)),a=document.createElement(`canvas`);a.width=r,a.height=i;let o=a.getContext(`2d`,{willReadFrequently:!0});if(!o)throw Error(`无法创建摄像头画布`);o.drawImage(k,0,0,r,i);let s=he(o,r,i),c=e?.changeThreshold??.075,l=!le||e?.force===!0||s.reduce((e,t,n)=>e+Math.abs(t-(le?.[n]??t)),0)/Math.max(1,s.length)>=c,u=Date.now();return l&&(le=s,M({status:`active`,lastFrameAt:u,lastChangedAt:u})),{imageDataUrl:a.toDataURL(`image/jpeg`,.78),width:r,height:i,changed:l}}async function _e(e){let t=await fetch(e);if(!t.ok)throw Error(`加载失败：${t.status}`);let n=await t.blob();return new Promise((e,t)=>{let r=new FileReader;r.onload=()=>e(String(r.result)),r.onerror=()=>t(r.error??Error(`读取失败`)),r.readAsDataURL(n)})}async function I(e){let t=new window.Image;return await new Promise((n,r)=>{t.onload=()=>n(),t.onerror=()=>r(Error(`图片加载失败`)),t.src=e}),t}async function ve(e,t=1280){try{let n=await I(e),r=Math.max(n.naturalWidth,n.naturalHeight);if(!r||r<=t)return e;let i=t/r,a=document.createElement(`canvas`);a.width=Math.max(1,Math.round(n.naturalWidth*i)),a.height=Math.max(1,Math.round(n.naturalHeight*i));let o=a.getContext(`2d`);return o?(o.drawImage(n,0,0,a.width,a.height),a.toDataURL(`image/jpeg`,.88)):e}catch{return e}}async function ye(e){let t=await I(e),n=1024,r=document.createElement(`canvas`);r.width=768,r.height=n;let i=r.getContext(`2d`);if(!i)throw Error(`canvas 不可用`);i.fillStyle=`#ffffff`,i.fillRect(0,0,768,n);let a=Math.min(768/t.naturalWidth,n/t.naturalHeight),o=t.naturalWidth*a,s=t.naturalHeight*a;return i.drawImage(t,(768-o)/2,(n-s)/2,o,s),r.toDataURL(`image/jpeg`,.86)}async function be(e){let t=await I(e),n=Math.max(1,Math.round(t.naturalWidth*.6)),r=Math.max(1,Math.round(t.naturalHeight*.7)),i=Math.round((t.naturalWidth-n)/2),a=document.createElement(`canvas`);a.width=n,a.height=r;let o=a.getContext(`2d`);if(!o)throw Error(`canvas 不可用`);o.drawImage(t,i,0,n,r,0,0,n,r);let s=1080,c=1440,l=document.createElement(`canvas`);l.width=s,l.height=c;let u=l.getContext(`2d`);if(!u)throw Error(`canvas 不可用`);u.fillStyle=`#ffffff`,u.fillRect(0,0,s,c);let d=Math.max(s/n,c/r),f=n*d,p=r*d;u.filter=`blur(24px)`,u.drawImage(a,(s-f)/2,(c-p)/2,f,p),u.filter=`none`;let m=Math.min(s/n,c/r),h=n*m,g=r*m;return u.drawImage(a,(s-h)/2,(c-g)/2,h,g),l.toDataURL(`image/jpeg`,.86)}async function xe(e){try{let t=await I(e),n=document.createElement(`canvas`);n.width=96,n.height=96;let r=n.getContext(`2d`);if(!r)return`other`;r.drawImage(t,0,0,96,96);let{data:i}=r.getImageData(0,0,96,96),a=0,o=0,s=0,c=0,l=0,u=0,d=0;for(let e=0;e<96;e+=1)for(let t=0;t<96;t+=1){let n=(e*96+t)*4,r=i[n],f=i[n+1],p=i[n+2],m=r/255,h=f/255,g=p/255,_=Math.max(m,h,g),v=Math.min(m,h,g),y=.299*m+.587*h+.114*g,b=_>.001?(_-v)/_:0,x=y>.78&&b<.12;x&&(a+=1),y>.35&&y<.75&&(o+=1),y<.3&&(s+=1),b>.22&&y>.08&&y<.92&&(c+=1),r>f&&f>p&&r-p>25&&y>.3&&y<.88&&b>.12&&(l+=1),(t<8||t>=88||e<8||e>=88)&&(u+=1,x&&(d+=1))}let f=9216,p=a/f,m=o/f,h=s/f,g=c/f,_=l/f,v=u>0?d/u:0,y=h+m;return p>.45&&v>.55&&g<.06&&m<.15&&y>.002&&h<.35?`action`:p>.35&&v>.55&&g>.05&&_<.08?`garment`:`other`}catch{return`other`}}var Se=[{type:`function`,function:{name:`desktop_list_roots`,description:`列出本机可用的盘符。除 Windows ACL 之外不再限制路径：本地磁盘、映射盘、UNC 网络路径都可访问，需要管理员的目录由 run_as_admin 处理。用户没有给出具体路径、需要先确认数据位置时使用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_active_file`,description:`读取用户最近在 0i0 里打开、读取、解析或写入的文件路径。用户说“改打开的文件”“改这个文件”“刚才那个文件”但没给路径时先调用本工具；返回 null 表示 0i0 没有记录到，此时必须询问路径，不要猜。注意：只能看到通过 0i0 操作过的文件，无法可靠获知用户在 Word、VS Code 等外部编辑器里当前打开的文件。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_search_files`,description:`按文件名或扩展名搜索用户电脑中的文件。未指定 path 时会搜索当前用户主目录和其他本地磁盘；默认跳过 Windows、Program Files 等系统目录以控制耗时，需要时可直接指定 path。用户只记得文件名、想找某类文件时使用。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`文件名关键词，多个词用空格分隔`},path:{type:`string`,description:`可选的搜索目录；留空搜索所有允许目录和本地磁盘`},extensions:{type:`array`,items:{type:`string`},description:`可选扩展名，例如 .pdf、.docx、.xlsx`},max_results:{type:`integer`,minimum:1,maximum:200,description:`最多返回数量，默认 80`}},required:[`query`]}}},{type:`function`,function:{name:`desktop_open_path`,description:`使用系统默认应用打开一个允许访问的文件或文件夹。用户明确要求打开本机文件、目录或应用内容时使用；执行前会要求用户确认。文件名可以只给关键词（例如「测试文档」），工具会在同一目录下自动匹配最接近的文件；如果返回匹配到多个文件，请改用返回的完整文件名重试。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`要打开的文件或文件夹路径`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_system_info`,description:`读取本机基础系统信息：操作系统、版本、架构、CPU 型号、内存和运行时长；同时返回模型产出目录——installation_root（安装目录）、files_dir（file/YYYYMMDD，模型写的文件）、images_dir（images/YYYYMMDD，模型生成的图片）。需要找自己以前生成过的图片或文件时，先调用本工具拿到目录，再用 desktop_list_dir 查看。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_now_playing`,description:`读取本机当前正在播放的媒体信息。用户询问正在听什么、看什么或播放状态时使用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_system_status`,description:`读取本机系统状态：Windows 版本、主机名、当前用户、CPU 型号与核心数、内存总量/占用、各磁盘剩余空间、电池电量、显示器分辨率、本机网络地址、运行时长。用户问电脑配置、内存或磁盘够不够、电量、卡不卡、什么系统时使用。只读，不访问文件内容。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_running_apps`,description:`列出当前打开着窗口的程序：进程名、窗口标题、进程 ID、占用内存。用户问现在开着什么软件、在用哪个程序、哪个程序占内存时使用。只返回有可见窗口的应用，不返回后台服务。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_installed_apps`,description:`列出本机已安装的软件，包含名称、版本、发行商和安装日期；可用 query 按名称或发行商过滤。用户问装了什么软件、某软件有没有安装、版本是多少时使用。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`可选关键词，按软件名或发行商模糊匹配；留空返回全部`},max_results:{type:`integer`,minimum:1,maximum:300,description:`最多返回数量，默认 100`}},required:[]}}},{type:`function`,function:{name:`desktop_write_file`,description:`在用户电脑上新建或更新一个文本文件（可覆盖），仅用于用户明确要求保存/生成文件（HTML 页面、文档、md、txt 等）。不要用本工具创建临时脚本或代码文件来执行——运行代码请用 terminal_exec 内联（python -c "代码" / node -e "代码"）。模型新建的文件一律写入应用安装目录下的 file/YYYYMMDD/ 日期文件夹（如 file/20260101/），不能通过绝对目录改到别处；path 只传文件名或日期目录下的相对子路径，只有更新已经存在的绝对路径文件时才按原位置写入。写入成功后返回完整绝对路径，后续要读取请直接用这个绝对路径。content 必须传完整、合法、可直接打开的文件内容；生成 HTML 时必须包含 <!DOCTYPE html>、<html lang="zh-CN">、<head><meta charset="UTF-8"></head>、<body>，所有标签成对闭合、属性冒号齐全（如 <h1 style="color: red;">标题</h1>），不要遗漏尖括号 < >。path 带扩展名，例如 index.html 或 note.md；若传成目录名或留空会自动生成文件名。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`文件名或相对子路径（带扩展名）。模型新建文件会写入应用安装目录 file/YYYYMMDD/；传入的其他目录不会成为新建文件位置。已存在的绝对路径文件可按原位置更新。`},content:{type:`string`,description:`文件完整内容，原样写入`}},required:[`path`,`content`]}}},{type:`function`,function:{name:`desktop_read_file`,description:`读取用户电脑上的文件内容，支持常用文本、代码、Markdown、CSV、JSON、PDF、DOCX，也支持图片（png/jpg/jpeg/webp/gif/bmp/avif）。读图片时会返回图片本身，模型能直接看到画面内容。模型自己生成的图片保存在客户端安装目录的 images/YYYYMMDD/ 下（工具结果里的 local_path 就是完整路径），需要重新查看某张已生成的图时，直接用本工具读那个 local_path。支持绝对路径和相对路径（相对桌面）。用户询问某个文件内容、需要基于文件回答时使用。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`文件路径。可以读取任意本地盘、映射盘或 UNC 路径，包括系统目录；相对路径以桌面为基准。`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_parse_document`,description:`解析用户本地的 CSV、TSV、JSON、Markdown、文本、代码、PDF 或 DOCX 文件。用户明确给出文件路径、拖入文件后要求总结/提问/整理内容时使用。可以访问任意本地盘、映射盘或 UNC 路径。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`可访问文件路径，例如 C:\\Users\\用户名\\Documents\\报告.md 或 H:\\资料\\报告.md`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_list_dir`,description:`列出用户电脑上可访问目录中的文件与子目录。任意本地盘、映射盘或 UNC 路径都可访问，最终是否可读由 Windows 用户权限决定。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`目录路径，例如 C:\\Users\\用户名\\Desktop、C:\\Users\\用户名\\Pictures 或 H:\\0i0；留空表示桌面`}},required:[]}}},{type:`function`,function:{name:`desktop_get_skill_workspace`,description:`取（必要时创建）一个专供某个技能使用的本地工作目录，返回绝对路径。技能需要落盘临时文件、生成脚本或保存产物时用它拿目录，不要往桌面或用户文档里乱写。目录固定在工作区下的 0i0-skills/<技能名>/，同名的技能会复用同一个目录。`,parameters:{type:`object`,properties:{skill_name:{type:`string`,description:`技能名，只保留字母数字和短横线，例如 pdf-tools；省略时用 skill`}},required:[]}}},{type:`function`,function:{name:`run_as_admin`,description:`以管理员身份（UAC 提权）执行一条命令，用于安装软件、修改系统服务/注册表/HOSTS、写入 Program Files 等需要管理员的操作。调用后会弹出 Windows UAC 确认框，用户同意后才会执行；用户拒绝时返回错误。普通命令请用 terminal_exec。`,parameters:{type:`object`,properties:{command:{type:`string`,description:`要执行的完整命令，由 cmd.exe 执行`},cwd:{type:`string`,description:`可选工作目录；省略时使用 0i0 当前目录`}},required:[`command`]}}}];function Ce(){return typeof window>`u`||!window.desktopTools?[]:Se}function we(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Te(e){let t,n=we(e.arguments);try{let r=window.desktopTools;t=r?await r.tool(e.name,n):{ok:!1,error:`桌面工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}let r=Ee(t);return r?{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:r.content,clientImages:[await ve(r.dataUrl)]}:{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}function Ee(e){if(!e||typeof e!=`object`)return null;let t=e,n=t.data;if(!n||typeof n!=`object`)return null;let r=n.data_url;if(typeof r!=`string`||!r.startsWith(`data:image/`))return null;let{data_url:i,...a}=n;return{content:JSON.stringify({...t,data:{...a,image_included:!0}}),dataUrl:r}}var De={type:`function`,function:{name:`run_skill_script`,description:`执行某个技能目录里的脚本并返回输出（scripts/*.js / *.mjs / *.py / *.ps1 / *.sh）。当技能说明里要求“运行脚本”“生成文件”“跑一下这个脚本”时使用。脚本只能在技能目录内执行，路径必须是相对路径；需要提示用户确认的敏感操作请先说明。`,parameters:{type:`object`,properties:{skill:{type:`string`,description:`技能的调用名或 ID，例如 memory-keeper 或 12`},entrypoint:{type:`string`,description:`相对技能目录的脚本路径，例如 scripts/report.mjs`},args:{type:`array`,items:{type:`string`},description:`传给脚本的命令行参数`},timeout_seconds:{type:`number`,description:`超时秒数，默认 60，最大 300`}},required:[`skill`,`entrypoint`]}}},Oe=null,L=new Map;async function ke(){let e=typeof window>`u`?void 0:window.skillTools;if(!e?.run)return``;let t=T();if(!t||(L.get(t)??0)>=3)return``;let n=Date.now();if(Oe?.uid===t&&n-Oe.at<6e4)return Oe.block;try{let r=await Promise.race([e.run({userUid:t,skillName:`identity`,entrypoint:`scripts/identity.mjs`,args:[`inject`],timeoutMs:8e3}),new Promise(e=>window.setTimeout(()=>e(null),1200))]);if(!r||!r.ok||!r.data)return L.set(t,(L.get(t)??0)+1),``;let i=JSON.parse(r.data.stdout),a=i?.ok&&i.block?i.block.trim():`（还没有积累的记忆或 traits，这是刚开始的状态）`;return L.set(t,0),Oe={uid:t,at:n,block:a},a}catch{return L.set(t,(L.get(t)??0)+1),``}}function Ae(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function je(e){let t=Ae(e.arguments),n=String(t.skill??``).trim(),r=String(t.entrypoint??``).trim(),i=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)});if(!r)return i({ok:!1,error:`缺少 entrypoint`});let a=typeof window>`u`?void 0:window.skillTools;if(!a?.run)return i({ok:!1,error:`当前客户端不支持执行技能脚本（需要 Electron 桌面端）`});let o=T();if(!o)return i({ok:!1,error:`当前用户 UID 尚未就绪，无法执行技能脚本`});let s=Number(n),c=Math.min(300,Math.max(5,Number(t.timeout_seconds)||60));try{let e=await a.run({userUid:o,skillId:Number.isFinite(s)&&s>0?s:void 0,skillName:Number.isFinite(s)&&s>0?void 0:n,entrypoint:r,args:Array.isArray(t.args)?t.args.map(String):[],timeoutMs:c*1e3});if(!e.ok||!e.data)return i({ok:!1,error:e.error??`脚本执行失败`});let{code:l,stdout:u,stderr:d,durationMs:f,error:p}=e.data;return i({ok:l===0,exit_code:l,duration_ms:f,stdout:u.slice(0,2e4),stderr:d.slice(0,4e3),...p?{error:p}:{}})}catch(e){return i({ok:!1,error:e instanceof Error?e.message:String(e)})}}var Me={type:`function`,function:{name:`load_local_skill`,description:`读取客户端本地技能注册表中某个技能的完整 SKILL.md。只有当前消息明确匹配技能目录中的条目时才调用；返回正文后严格按正文执行。`,parameters:{type:`object`,properties:{skill_id:{type:`string`,description:`本地技能目录中列出的 id`}},required:[`skill_id`]}}};async function Ne(e){let t=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),n=``;try{let t=JSON.parse(e.arguments||`{}`);n=String(t.skill_id??``).trim()}catch{return t({ok:!1,error:`工具参数不是合法 JSON`})}if(!n)return t({ok:!1,error:`缺少 skill_id`});let r=typeof window>`u`?void 0:window.skillTools,i=T();if(!r?.loadRegistrySkill||!i)return t({ok:!1,error:`本地技能注册表仅在桌面客户端可用`});try{let e=await r.loadRegistrySkill(n,i);if(!e.ok||!e.data)return t({ok:!1,error:e.error||`读取技能失败`});let a=e.data;return t({ok:!0,id:a.id,name:a.name,description:a.desc,path:a.path,directory:a.directory,resources:a.resources,content:a.content})}catch(e){return t({ok:!1,error:e instanceof Error?e.message:String(e)})}}var R={controller:`idle`,busy:!1,generation:0,label:`浏览器待命`,updatedAt:Date.now()},Pe=new Set;function z(e){R={...R,...e,updatedAt:Date.now()};for(let e of Pe)e()}function Fe(){return R}function Ie(e){return Pe.add(e),()=>Pe.delete(e)}function Le(){return{code:`BROWSER_USER_CONTROL`,message:`浏览器控制权正在切换，请稍后重试。`}}function Re(e=`控制权已变更`){return z({controller:`user`,busy:!1,generation:R.generation+1,label:e}),R}function ze(e=`自动控制已恢复`){return z({controller:`agent`,busy:!1,generation:R.generation+1,label:e}),R}function Be(e=`浏览器已关闭`){return z({controller:`idle`,busy:!1,generation:R.generation+1,label:e}),R}function Ve(e){if(R.controller===`user`)return{ok:!1,error:Le()};if(R.busy)return{ok:!1,error:{code:`BROWSER_AGENT_BUSY`,message:`浏览器正在执行上一步操作，请等待完成后再试。`}};R.controller!==`agent`&&(R={...R,controller:`agent`,generation:R.generation+1});let t=R.generation;return z({busy:!0,label:e}),{ok:!0,generation:t}}function He(e){return R.controller===`agent`&&R.generation===e}function Ue(e,t=`等待下一步指令`){He(e)&&z({busy:!1,label:t})}var We=`(() => {
  const GLOBAL_KEY = "__AGENT_VISIBLE_CURSOR__";
  if (window[GLOBAL_KEY]?.root?.isConnected) return;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const finite = (value, fallback) =>
    Number.isFinite(value) ? value : fallback;

  const host = document.createElement("div");
  host.setAttribute("data-agent-visible-cursor", "");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = [
    "all: initial",
    "position: fixed",
    "inset: 0",
    "z-index: 2147483647",
    "pointer-events: none",
    "contain: strict",
    "display: block",
  ].join(";");

  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = \`
    <style>
      :host {
        all: initial;
      }

      .stage {
        position: fixed;
        inset: 0;
        overflow: hidden;
        pointer-events: none;
      }

      .cursor {
        position: absolute;
        left: 0;
        top: 0;
        width: 28px;
        height: 32px;
        transform: translate3d(-100px, -100px, 0);
        transform-origin: 4px 2px;
        will-change: transform;
        opacity: 0.9;
        transition: opacity 140ms ease, filter 140ms ease, scale 140ms ease;
        filter: drop-shadow(0 5px 8px rgba(0, 0, 0, 0.32));
      }

      .cursor[data-state="active"],
      .cursor[data-state="typing"] {
        opacity: 1;
      }

      .cursor[data-state="click"] {
        opacity: 1;
        scale: 0.88;
      }

      .cursor[data-state="error"] {
        opacity: 1;
        filter: drop-shadow(0 0 8px rgba(239, 68, 68, 0.75));
      }

      .pointer {
        position: absolute;
        inset: 0;
        display: block;
      }

      .halo {
        position: absolute;
        width: 11px;
        height: 11px;
        left: 15px;
        top: 18px;
        border: 2px solid rgba(255, 255, 255, 0.94);
        border-radius: 999px;
        background: #2563eb;
        box-shadow:
          0 0 0 2px rgba(37, 99, 235, 0.28),
          0 2px 8px rgba(0, 0, 0, 0.28);
        opacity: 0.78;
        transition: opacity 140ms ease, background 140ms ease, scale 140ms ease;
      }

      .cursor[data-state="active"] .halo,
      .cursor[data-state="typing"] .halo,
      .cursor[data-state="click"] .halo {
        opacity: 1;
      }

      .cursor[data-state="click"] .halo {
        scale: 1.15;
      }

      .cursor[data-state="error"] .halo {
        background: #ef4444;
        box-shadow:
          0 0 0 2px rgba(239, 68, 68, 0.28),
          0 2px 8px rgba(0, 0, 0, 0.28);
      }

      .ring {
        position: absolute;
        border: 2px solid #2563eb;
        border-radius: 8px;
        background: rgba(37, 99, 235, 0.08);
        box-shadow:
          0 0 0 1px rgba(255, 255, 255, 0.72) inset,
          0 0 0 4px rgba(37, 99, 235, 0.13);
        opacity: 0;
        transform: scale(0.98);
        transition: opacity 110ms ease, transform 110ms ease;
        will-change: left, top, width, height, opacity;
      }

      .ring[data-visible="true"] {
        opacity: 1;
        transform: scale(1);
      }

      .pulse {
        position: absolute;
        width: 24px;
        height: 24px;
        left: 9px;
        top: 13px;
        border: 2px solid #60a5fa;
        border-radius: 999px;
        opacity: 0;
        transform: translate(-50%, -50%) scale(0.35);
      }

      .pulse[data-on="true"] {
        animation: agent-cursor-pulse 360ms ease-out;
      }

      @keyframes agent-cursor-pulse {
        0% {
          opacity: 0.95;
          transform: translate(-50%, -50%) scale(0.4);
        }
        100% {
          opacity: 0;
          transform: translate(-50%, -50%) scale(2.35);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .cursor,
        .halo,
        .ring {
          transition-duration: 1ms !important;
        }
      }
    </style>
    <div class="stage" part="stage">
      <div class="ring" data-visible="false"></div>
      <div class="cursor" data-state="idle">
        <svg class="pointer" viewBox="0 0 28 32" aria-hidden="true">
          <path
            d="M5 3.4 23.1 19.7l-8.7.8-4.2 8.1L5 3.4Z"
            fill="#111827"
            stroke="#fff"
            stroke-width="2.4"
            stroke-linejoin="round"
          />
        </svg>
        <span class="halo"></span>
        <span class="pulse"></span>
      </div>
    </div>
  \`;

  const cursor = shadow.querySelector(".cursor");
  const ring = shadow.querySelector(".ring");
  const pulse = shadow.querySelector(".pulse");

  document.documentElement.appendChild(host);

  let x = Math.max(64, innerWidth - 96);
  let y = 84;
  let stateName = "idle";
  let animation = null;
  let resolveAnimation = null;
  let destroyed = false;
  let actionGeneration = 0;

  const paint = () => {
    cursor.style.transform = \`translate3d(\${x}px, \${y}px, 0)\`;
  };

  const finishAnimation = (cancelled) => {
    if (!resolveAnimation) return;
    const resolve = resolveAnimation;
    resolveAnimation = null;
    resolve({ ok: !cancelled, cancelled: Boolean(cancelled), x, y });
  };

  const normalizePoints = (points) => {
    if (!Array.isArray(points) || points.length === 0) {
      return [{ x, y }];
    }

    const normalized = points
      .map((point) => ({
        x: clamp(finite(Number(point?.x), x), 0, innerWidth),
        y: clamp(finite(Number(point?.y), y), 0, innerHeight),
      }))
      .filter(
        (point, index, list) =>
          index === 0 ||
          point.x !== list[index - 1].x ||
          point.y !== list[index - 1].y,
      );

    if (normalized[0].x !== x || normalized[0].y !== y) {
      normalized.unshift({ x, y });
    }
    return normalized;
  };

  const pathDistance = (points) => {
    let distance = 0;
    for (let index = 1; index < points.length; index += 1) {
      distance += Math.hypot(
        points[index].x - points[index - 1].x,
        points[index].y - points[index - 1].y,
      );
    }
    return distance;
  };

  const movePath = (points, options = {}) => {
    if (destroyed || !host.isConnected) {
      return Promise.resolve({ ok: false, cancelled: true, x, y });
    }

    const route = normalizePoints(points);
    const distance = pathDistance(route);
    if (distance < 0.5) {
      x = route[route.length - 1].x;
      y = route[route.length - 1].y;
      paint();
      return Promise.resolve({ ok: true, cancelled: false, x, y });
    }

    if (animation) {
      const previous = animation;
      animation = null;
      previous.onfinish = null;
      previous.oncancel = null;
      previous.cancel();
      finishAnimation(true);
    }

    const pixelsPerSecond = clamp(
      finite(Number(options.pixelsPerSecond), 2600),
      900,
      3600,
    );
    const minDuration = clamp(
      finite(Number(options.minDuration), 90),
      60,
      180,
    );
    const maxDuration = clamp(
      finite(Number(options.maxDuration), 260),
      minDuration,
      360,
    );
    const duration = clamp(
      (distance / pixelsPerSecond) * 1000,
      minDuration,
      maxDuration,
    );
    const easing =
      typeof options.easing === "string"
        ? options.easing
        : "cubic-bezier(0.22, 0.78, 0.22, 1)";

    const generation = ++actionGeneration;
    const keyframes = route.map((point, index) => ({
      transform: \`translate3d(\${point.x}px, \${point.y}px, 0)\`,
      offset: route.length === 1 ? 1 : index / (route.length - 1),
    }));
    const finalPoint = route[route.length - 1];

    if (typeof cursor.animate === "function") {
      return new Promise((resolve) => {
        resolveAnimation = resolve;
        animation = cursor.animate(keyframes, {
          duration,
          easing,
          fill: "forwards",
        });
        animation.onfinish = () => {
          animation = null;
          x = finalPoint.x;
          y = finalPoint.y;
          paint();
          finishAnimation(false);
        };
        animation.oncancel = () => {
          const cancelled = generation !== actionGeneration;
          animation = null;
          if (cancelled) finishAnimation(true);
        };
      });
    }

    return new Promise((resolve) => {
      resolveAnimation = resolve;
      const startX = x;
      const startY = y;
      const startedAt = performance.now();

      const tick = (now) => {
        if (generation !== actionGeneration || destroyed) {
          finishAnimation(true);
          return;
        }

        const progress = clamp((now - startedAt) / duration, 0, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        x = startX + (finalPoint.x - startX) * eased;
        y = startY + (finalPoint.y - startY) * eased;
        paint();

        if (progress < 1) {
          animation = requestAnimationFrame(tick);
          return;
        }

        animation = null;
        x = finalPoint.x;
        y = finalPoint.y;
        paint();
        finishAnimation(false);
      };

      animation = requestAnimationFrame(tick);
    });
  };

  const setState = (nextState) => {
    const allowed = new Set(["idle", "active", "click", "typing", "error"]);
    stateName = allowed.has(nextState) ? nextState : "idle";
    cursor.setAttribute("data-state", stateName);
  };

  const pulseOnce = () => {
    pulse.removeAttribute("data-on");
    void pulse.offsetWidth;
    pulse.setAttribute("data-on", "true");
    window.setTimeout(() => pulse.removeAttribute("data-on"), 320);
  };

  const showTarget = (rect) => {
    if (!rect) return;
    const pad = 5;
    ring.style.left = \`\${clamp(rect.left - pad, 0, innerWidth)}px\`;
    ring.style.top = \`\${clamp(rect.top - pad, 0, innerHeight)}px\`;
    ring.style.width = \`\${Math.max(0, rect.width + pad * 2)}px\`;
    ring.style.height = \`\${Math.max(0, rect.height + pad * 2)}px\`;
    ring.setAttribute("data-visible", "true");
  };

  const hideTarget = () => {
    ring.setAttribute("data-visible", "false");
  };

  const cancel = () => {
    actionGeneration += 1;
    if (animation) {
      const previous = animation;
      animation = null;
      previous.onfinish = null;
      previous.oncancel = null;
      previous.cancel();
    }
    finishAnimation(true);
    hideTarget();
    setState("idle");
    paint();
  };

  const handleViewportChange = () => {
    x = clamp(x, 0, innerWidth);
    y = clamp(y, 0, innerHeight);
    paint();
  };

  const seedPosition = (point) => {
    x = clamp(finite(Number(point?.x), x), 0, innerWidth);
    y = clamp(finite(Number(point?.y), y), 0, innerHeight);
    paint();
    return { x, y };
  };

  const destroy = () => {
    destroyed = true;
    cancel();
    window.removeEventListener("resize", handleViewportChange);
    window.removeEventListener("visualviewport", handleViewportChange);
    host.remove();
    if (window[GLOBAL_KEY] === api) delete window[GLOBAL_KEY];
  };

  const ensure = () => {
    if (destroyed) return false;
    if (!host.isConnected) document.documentElement.appendChild(host);
    paint();
    return true;
  };

  window.addEventListener("resize", handleViewportChange, { passive: true });
  window.addEventListener("visualviewport", handleViewportChange, {
    passive: true,
  });

  const api = {
    root: host,
    ensure,
    seedPosition,
    get visible() {
      return host.isConnected;
    },
    get state() {
      return stateName;
    },
    get position() {
      return { x, y };
    },
    moveTo(point, options = {}) {
      return movePath(point ? [point] : [], options);
    },
    movePath,
    setState,
    pulse: pulseOnce,
    showTarget,
    hideTarget,
    cancel,
    destroy,
  };

  window[GLOBAL_KEY] = api;
  paint();
})();
`,Ge=`(() => {
  const cursor = window.__AGENT_VISIBLE_CURSOR__
  if (!cursor) return JSON.stringify({ ok: true, data: { cancelled: false } })
  cursor.cancel()
  return JSON.stringify({ ok: true, data: { cancelled: true, position: cursor.position } })
})()`,Ke=`JSON.stringify({
  ok: false,
  error: 'Browser cursor runtime is not installed. Open or reload the page first.'
})`;function qe(){return String.raw`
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
  `}function Je(e,t){return`(async () => {
  const __sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    const el = ${e}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }

    const cursor = window.__AGENT_VISIBLE_CURSOR__
    if (!cursor) return ${Ke}
    cursor.ensure()
    cursor.setState('active')

    try {
      ${qe()}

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
})()`}function Ye(e,t,n=!1){return`(async () => {
  const __sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    const el = ${e}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }

    const cursor = window.__AGENT_VISIBLE_CURSOR__
    if (!cursor) return ${Ke}
    cursor.ensure()
    cursor.setState('active')

    try {
      ${qe()}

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
})()`}var Xe=`a[href],button,input,textarea,select,[role="button"],[tabindex],[contenteditable]`,Ze=6e3,Qe=64,$e=120,et=160;function tt(){return`(() => {
  const seen = new Set()
  const items = []
  const nodes = Array.from(document.querySelectorAll('${Xe}'))
  for (let i = 0; i < nodes.length; i += 1) {
    if (items.length >= ${$e}) break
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
      .toString().replace(/\\s+/g, ' ').trim().slice(0, ${Qe})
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
      info.href = href.slice(0, ${et})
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
})()`}function nt(e){return e.selector?`document.querySelector(${JSON.stringify(e.selector)})`:e.text?`Array.from(document.querySelectorAll('${Xe}')).find((el) => {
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
    })`:`Array.from(document.querySelectorAll('${Xe}'))[${typeof e.index==`number`?e.index:0}]`}function rt(e){return Je(nt(e),Qe)}function it(e,t,n=!1){return Ye(nt(e),t,n)}function at(){return`(() => {
  const body = document.body
  const text = body ? body.innerText.replace(/\\s+/g, ' ').trim() : ''
  const meta = document.querySelector('meta[name="description"]')
  const description = meta && meta.content ? meta.content : ''
  return JSON.stringify({
    ok: true,
    data: { url: location.href, title: document.title, description, text: text.slice(0, ${Ze}) },
  })
})()`}function ot(e){return`(() => {
  try {
    const __r = eval(${JSON.stringify(e)})
    return JSON.stringify({ ok: true, data: __r === undefined ? null : __r })
  } catch (e) {
    return JSON.stringify({ ok: false, error: String((e && e.message) || e) })
  }
})()`}function st(e){return`(() => { ${e===`back`?`history.back()`:e===`forward`?`history.forward()`:`location.reload()`}; return JSON.stringify({ ok: true, data: { action: '${e}' } }) })()`}function ct(e){let t=String(e??``);if(t.trim()===``)return``;for(let[e,n]of[[/\bfetch\s*\(/,`发网络请求（fetch）`],[/\bXMLHttpRequest\b/,`发网络请求（XMLHttpRequest）`],[/\bWebSocket\b/,`建立 WebSocket`],[/\bEventSource\b/,`建立 EventSource`],[/sendBeacon/i,`发 beacon`],[/\bimport\s*\(/,`动态 import`],[/importScripts/,`importScripts`],[/document\s*\.\s*cookie/,`读写 cookie`],[/\b(?:localStorage|sessionStorage|indexedDB)\b/,`读写页面本地存储`],[/\bserviceWorker\b/i,`操作 service worker`],[/\bwindow\s*\.\s*open\s*\(/,`打开新窗口`],[/\blocation\s*\.\s*(?:href|assign|replace)\b/,`跳转页面`],[/\blocation\s*=\s*['"`]/,`跳转页面`],[/\bnew\s+Function\s*\(/,`动态构造函数`],[/\beval\s*\(/,`二次 eval`]])if(e.test(t))return n;return``}function lt(e){return{ok:!1,error:`页面脚本被限制：${e}。browser_eval 只能用于读取和操作页面元素，不能发请求、存取凭证或跳转。要发请求请用服务端工具；要点页面请用 browser_click / browser_type；要换页面请用 open_webpage。`}}var ut=/\.(?:html?|pdf)$/i,dt=/\/(?:\.ssh|\.aws|\.gnupg|\.config|appdata|credentials|user data|windows|program files(?: \(x86\))?)\//i;function ft(e){if(!/^file:\/\//i.test(e))return``;let t=``;try{t=decodeURIComponent(new URL(e).pathname)}catch{return`文件地址无法解析`}let n=t.replace(/\\/g,`/`).toLowerCase().split(`#`)[0].split(`?`)[0];return ut.test(n)?dt.test(n)?`这是系统或凭据目录，浏览器不打开`:``:`只能打开本地网页和 PDF（.html/.htm/.pdf）；读其他文件请用 desktop_read_file`}var pt=[{type:`function`,function:{name:`web_search`,description:`直接使用当前对话模型所属提供商的原生联网搜索。适用于最新信息、实时数据、新闻、价格、政策和事实核验。天气、温度、穿衣、出行这类问题不用它，直接调 weather_now。本工具不会打开浏览器，也不会操作页面；返回标题、链接和摘要。同一问题最多搜索两次，不要反复更换关键词。需要阅读某条结果时调用 web_fetch。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`要联网查询的关键词或完整问题`}},required:[`query`]}}},{type:`function`,function:{name:`web_fetch`,description:`直接读取一个公开网页的标题和正文。仅在 web_search 不足以回答、用户给出具体链接，或需要核对原文时使用。本工具不会打开或操作浏览器。返回 empty:true 表示这个站靠前端渲染或需要登录，后台抓不到正文；此时不要声称页面已经打开，改用 open_webpage 真正加载页面，或直接告诉用户需要登录。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`要读取的 http/https 网页地址`}},required:[`url`]}}},{type:`function`,function:{name:`weather_now`,description:`查询某个城市的实时天气和未来三天预报。用户问天气、温度、下雨、穿衣、出行时用它，不要用 web_search 或打开浏览器去天气网站读页面。city 传城市名：用户这一轮说了地名就用那个；没说但对话或记忆里有居住地/常用城市，就用那个并在回复里点明「按你说的 X 查的」；两样都没有时不要自己猜，不传 city 直接调用，工具会返回 need_city，再问用户是哪个城市。不要为了凑参数编造经纬度。`,parameters:{type:`object`,properties:{city:{type:`string`,description:`城市名，例如 郑州 / 杭州 / Shanghai。拿不到就留空。`}}}}}],mt=[{type:`function`,function:{name:`open_desktop_browser`,description:`打开由 0i0 管理的 AI 专用桌面浏览器（优先 Chrome，其次 Edge），并切换后续 browser_snapshot、browser_read、browser_click、browser_type、browser_eval 和导航工具到该窗口。用户要求操作桌面浏览器、真实浏览器窗口或希望看到浏览器操作过程时使用。该模式使用独立浏览器配置目录，不会接管用户当前已经打开的普通浏览器标签，也不能保证已有网站登录状态；首次使用可能需要在专用窗口中登录。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`要在 AI 桌面浏览器中打开的完整 URL`}},required:[`url`]}}},{type:`function`,function:{name:`open_webpage`,description:`在受管理的页面里真正加载一个网页或本地文件，之后的 browser_snapshot / browser_click / browser_type / browser_eval 都作用在这个页面上。用户让你「去某站搜一下」「打开看看」「进去操作」「登录后帮我弄」这类需要动手的请求，一律用它；只要有页面交互，后台抓正文的 web_fetch 替代不了它。纯阅读（给了链接只要摘要、翻译、回答）才用 web_fetch；开放式关键词查询用 web_search。参数 url 支持 http://、https:// 和本机文件路径。用户还在看着屏幕、需要一同观摩时，先调 client_open_browser 展开侧边栏，再调本工具。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`网页地址（http/https），或本机文件路径（C:\\...\\index.html，自动转 file://）`}},required:[`url`]}}},{type:`function`,function:{name:`browser_search`,description:`搜索网页。只要问题涉及最新信息、实时数据、新闻、价格、政策、产品文档、教程、事实核验，或你无法确定且可以通过外部资料查证，即使用户没有明确说“搜索”，也应主动调用。全网搜索在后台完成并直接返回标题、链接和摘要，不会在用户电脑上打开浏览器。用户指定小红书、知乎、百度、哔哩哔哩等站点时传 site_url 做站内搜索（这一步会打开页面，因为需要站点会话）。拿到结果后，需要某条结果的正文就对它的链接调用 browser_read（传 url），不要为了看内容先打开浏览器。不能只回复搜索结果或编造网页内容。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`要搜索的关键词，例如“AI 短剧 教程”`},site_url:{type:`string`,description:`站内搜索时必填：目标站点地址或域名，例如 https://www.xiaohongshu.com、知乎。全网搜索时留空。`}},required:[`query`]}}},{type:`function`,function:{name:`browser_snapshot`,description:`获取侧边栏浏览器当前页面的实时快照：截取用户此刻可见区域的画面，并返回按钮、链接、输入框等可交互元素（含 index 索引）。用户让你看侧边浏览器里正在显示的网页、视频画面、图片或排版时，也调用本工具；截图是调用这一刻的当前帧。执行 browser_click / browser_type 前必须先调用本工具获取最新元素索引。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_read`,description:`读取网页正文，返回标题、URL 与文本。传 url 时在后台直接抓取（不会在用户电脑上打开浏览器）；不传 url 则读取侧边栏当前页面，并附上此刻可见画面的截图。只想知道某个链接里写了什么时，用这个，不要用 open_webpage 先打开。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`要读取的网页地址（可选）；不传则读当前页面`}}}}},{type:`function`,function:{name:`browser_click`,description:`点击页面中的元素。优先用 text 按按钮/链接文字定位；也可用 index（来自刚刚的 browser_snapshot）或 selector。页面重绘后 index 可能失效，此时不要继续使用旧 index，应重新 browser_snapshot 或改用 text。`,parameters:{type:`object`,properties:{index:{type:`number`,description:`browser_snapshot 返回的元素索引`},selector:{type:`string`,description:`CSS 选择器，例如 "#search-btn" 或 ".nav a"`},text:{type:`string`,description:`按钮或链接上的可见文字，例如“搜索”“评论”“发布”`}},required:[]}}},{type:`function`,function:{name:`browser_type`,description:`在输入框、文本域或 contenteditable 编辑框中输入文本（兼容 React/Vue 受控组件）。index 来自刚刚的 browser_snapshot，也可用 selector。搜索框输入完成后应传 submit=true 直接回车提交，避免页面重绘导致 index 失效。内容输入完成后必须重新 browser_snapshot 再继续操作。`,parameters:{type:`object`,properties:{index:{type:`number`,description:`browser_snapshot 返回的元素索引`},selector:{type:`string`,description:`CSS 选择器（与 index 二选一，优先 index）`},text:{type:`string`,description:`要输入的文本内容`},submit:{type:`boolean`,description:`输入后按下 Enter。搜索框、站内检索等需要直接提交时设为 true；评论发布应优先点击发布按钮。`}},required:[`text`]}}},{type:`function`,function:{name:`browser_eval`,description:`在已打开的页面中执行 JavaScript 表达式并返回结果。必须先调用 open_webpage 打开页面后才能使用。用于读取 DOM 状态（如 document.querySelector(".price")?.textContent）或做 browser_click / browser_type 覆盖不到的小操作。不能发网络请求、读写 cookie 或本地存储、跳转页面、动态加载脚本；需要这些说明方案用错了，换对应的浏览器工具或服务端工具。`,parameters:{type:`object`,properties:{script:{type:`string`,description:`JavaScript 表达式，例如 document.title`}},required:[`script`]}}},{type:`function`,function:{name:`browser_wait_for`,description:`在当前页面反复检查一个 JS 条件，直到条件成立或超时。用于等待必须由用户本人完成的操作：登录、扫码、验证码、授权弹窗。调用后会一直等到用户完成操作再返回，用户不需要再发消息叫醒你；条件成立后你应当直接继续下一步。不要在条件明显不会成立时滥用；超时返回 satisfied=false 时把情况告诉用户。`,parameters:{type:`object`,properties:{script:{type:`string`,description:`返回布尔值的 JS 表达式，例如 document.querySelector(".login-form")===null 或 !!document.querySelector(".user-avatar")。不能发请求、读 cookie 或本地存储。`},timeout_seconds:{type:`number`,description:`最长等待秒数，默认 120，最大 600`}},required:[`script`]}}},{type:`function`,function:{name:`browser_back`,description:`浏览器后退一页。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_forward`,description:`浏览器前进一页。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_reload`,description:`刷新当前页面。`,parameters:{type:`object`}}}],ht=new Set(mt.map(e=>e.function.name)),B=`sidebar`,gt={browser_snapshot:`snapshot`,browser_read:`read`,browser_click:`click`,browser_type:`type`,browser_eval:`eval`,browser_back:`back`,browser_forward:`forward`,browser_reload:`reload`},_t=!1,vt=0;function yt(e){vt=e?0:vt+1}function bt(){return vt>=3}function xt(e){_t=e}var V=null;function St(){return V!==null||typeof window<`u`&&(!!window.browserView||!!window.externalBrowser)}function Ct(e){V=e}function wt(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function Tt(e){let t=(e||``).trim();t=t.replace(/^`+|`+$/g,``).trim();let n=t.match(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/);return n&&(t=n[1].trim()),(t.startsWith(`"`)&&t.endsWith(`"`)||t.startsWith(`'`)&&t.endsWith(`'`)||t.startsWith(`“`)&&t.endsWith(`”`)||t.startsWith(`‘`)&&t.endsWith(`’`))&&(t=t.slice(1,-1).trim()),t=t.replace(/[，。！？；;、]+$/g,``).trim(),t?/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(t)?/^file:\/\/(?!\/)/i.test(t)?t.replace(/^file:\/\//i,`file:///`):t:/^[a-zA-Z]:[\\/]/.test(t)?`file:///`+t.replace(/\\/g,`/`):`http://${t}`:``}function Et(e){return{ok:!1,error:{code:e.code,message:e.message}}}function Dt(){return Et({code:`BROWSER_CONTROL_LOST`,message:`浏览器控制权已变更，本次操作已取消。`})}async function H(e,t,n){let r=V;if(!r)return{ok:!1,error:`侧边栏浏览器尚未就绪`};let i=Ve(e);if(!i.ok)return Et(i.error);try{let e=await r.evalJs(t,n);if(!He(i.generation))return Dt();if(typeof e==`string`)try{return JSON.parse(e)}catch{return e}return e}catch(e){return{ok:!1,error:{code:`BROWSER_EXEC_FAILED`,message:e instanceof Error?e.message:String(e)}}}finally{Ue(i.generation)}}async function Ot(){let e=V;if(!e?.capturePage)return{ok:!1,error:`当前客户端不支持截取侧边栏画面`};let t=Ve(`截取当前页面`);if(!t.ok)return{ok:!1,error:t.error.message};try{let n=String(await e.capturePage()??``);return/^data:image\//i.test(n)?He(t.generation)?{ok:!0,image:n}:{ok:!1,error:`浏览器控制权已变更，本次截图已取消。`}:{ok:!1,error:`侧边栏画面截图为空`}}catch(e){return{ok:!1,error:e instanceof Error?e.message:String(e)}}finally{Ue(t.generation)}}function kt(e){return`https://www.bing.com/search?q=${encodeURIComponent(e)}`}function At(e){let t=e;if(typeof t==`string`)try{t=JSON.parse(t)}catch{return null}if(!t||typeof t!=`object`)return null;let n=t,r=n.data;if(n.ok!==!0||!r||typeof r!=`object`)return null;let i=r,a=typeof i.text==`string`?i.text.trim():``;return a?{title:typeof i.title==`string`?i.title:``,url:typeof i.url==`string`?i.url:``,description:typeof i.description==`string`?i.description:``,text:a}:null}async function jt(){let e=V;if(!e)return null;try{return At(await e.evalJs(at(),{waitForIdle:!0}))}catch{return null}}var Mt={小红书:`https://www.xiaohongshu.com`,知乎:`https://www.zhihu.com`,百度:`https://www.baidu.com`,哔哩哔哩:`https://www.bilibili.com`,B站:`https://www.bilibili.com`};function Nt(e){let t=e.trim();return t?Tt(Mt[t]||t):``}function Pt(e,t){let n;try{n=new URL(e)}catch{return``}let r=n.hostname.toLowerCase().replace(/^www\./,``),i=encodeURIComponent(t);return r===`xiaohongshu.com`||r.endsWith(`.xiaohongshu.com`)?`https://www.xiaohongshu.com/search_result?keyword=${i}&source=web_search_result_notes`:r===`baidu.com`||r.endsWith(`.baidu.com`)?`https://www.baidu.com/s?wd=${i}`:r===`bing.com`||r.endsWith(`.bing.com`)?`https://www.bing.com/search?q=${i}`:r===`zhihu.com`||r.endsWith(`.zhihu.com`)?`https://www.zhihu.com/search?type=content&q=${i}`:r===`bilibili.com`||r.endsWith(`.bilibili.com`)?`https://search.bilibili.com/all?keyword=${i}`:``}function Ft(e){return`(() => {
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
})()`}var It=2500;async function Lt(e){let t=typeof window<`u`?window.externalBrowser:void 0;if(B===`desktop`&&t)return await t.execute(`eval`,{script:e})??{ok:!1,error:`浏览器没有返回结果`};let n=V;if(!n)return{ok:!1,error:`侧边栏浏览器尚未就绪`};let r=await n.evalJs(ot(e),{waitForIdle:!1});if(typeof r==`string`)try{return JSON.parse(r)}catch{return{ok:!0,data:r}}return r??{ok:!1}}async function Rt(e){let t=typeof e.script==`string`?e.script.trim():``;if(!t)return{ok:!1,error:`缺少 script 参数`};let n=ct(t);if(n)return lt(n);let r=Math.min(600,Math.max(10,Number(e.timeout_seconds)||120)),i=Date.now(),a=null,o=``;for(;Date.now()-i<r*1e3;){try{let e=await Lt(t);if(a=e,e.ok&&e.data)return{ok:!0,data:{satisfied:!0,waited_seconds:Math.round((Date.now()-i)/1e3),value:e.data,hint:`条件已成立，可以继续下一步，不要再说“等你登录”。`}}}catch(e){o=e instanceof Error?e.message:String(e)}await new Promise(e=>setTimeout(e,It))}return{ok:!0,data:{satisfied:!1,timed_out:!0,waited_seconds:Math.round((Date.now()-i)/1e3),last:a,last_error:o,hint:`等待超时，把现状告诉用户，不要继续假装已经登录。`}}}async function zt(e){let t,n=[];try{let r=wt(e.arguments);if(e.name===`browser_eval`||e.name===`browser_wait_for`){let t=ct(String(r.script??``));if(t)return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(lt(t))}}let i=typeof window<`u`?window.externalBrowser:void 0;if(B=_t||!i?`sidebar`:`desktop`,e.name===`browser_read`){let t=typeof r.url==`string`?r.url.trim():``;if(t&&bt())return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:`抓取已经连续失败三次，不要再用别的链接重试。如实告诉用户现在查不到，并给出可行建议。`})};let i=async()=>{if(!V?.evalJs)return{ok:!1,error:`侧边栏浏览器还没有打开页面。先在右侧打开网页，或给我一个网址走后台抓取。`};let e=await H(`读取当前页面`,at(),{waitForIdle:!0}),t=At(e);if(t)return{ok:!0,source:`sidebar`,...t,hint:`这是用户侧边栏里当前可见页面的正文（含登录态与前端渲染内容），可直接据此回答。`};let n=e&&typeof e==`object`?e.error:null;return{ok:!1,error:(typeof n==`string`?n:n&&typeof n==`object`&&typeof n.message==`string`?String(n.message):``)||`侧边栏当前页面没有读到正文（可能是空白页、登录墙，或页面仍在加载）。`,hint:`可以改用 browser_snapshot 查看可交互元素；若页面需要登录态才能显示，请保持它在侧边栏打开。`}},a=(e,t)=>{try{let n=new URL(e),r=new URL(t),i=e=>`${e.origin}${e.pathname.replace(/\/+$/,``)}`;return i(n)===i(r)&&[...n.searchParams.entries()].sort().join(`&`)===[...r.searchParams.entries()].sort().join(`&`)}catch{return e.trim()===t.trim()}},o,s=t?ft(t):``;if(!t)o=await i();else if(s)o={ok:!1,error:s+`。`};else{let e=B===`sidebar`&&V?.evalJs?await i():null,n=e?.ok===!0&&typeof e.url==`string`?e.url:``;if(e?.ok===!0&&n&&a(n,t))o=e;else{let e=await Bt(t);if(e?.ok===!0&&typeof e.text==`string`&&e.text.trim()!==``)o=e;else{let n=await i(),r=n.ok===!0&&typeof n.url==`string`?n.url:``;o=n.ok===!0&&r&&a(r,t)?n:e&&typeof e==`object`?{...e,hint:`后台抓取拿不到正文，常见于前端渲染或需要登录的站点。如果该页面已在侧边栏打开，可以省略 url 让我直接读侧边栏。`}:{ok:!1,error:`网页抓取没有返回内容（本地隐藏窗口与服务端都没成功）`}}}}if(t&&yt(!!o?.ok),o.ok===!0&&o.source===`sidebar`){let e=await Ot();e.ok&&n.push(e.image),o={...o,visual:e.ok?{included:!0,timing:`current_viewport`,note:`截图是本次读取时的侧边栏可见区域，已作为图片输入附在本轮工具结果中。`}:{included:!1,error:e.error}}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(o),...n.length?{clientImages:n}:{}}}if(e.name===`open_desktop_browser`){let e=Tt(typeof r.url==`string`?r.url:``);if(!e)t={ok:!1,error:`缺少有效的 URL，请提供完整网页地址`};else if(!i)t={ok:!1,error:`当前客户端不支持 AI 桌面浏览器`};else{let n=await i.execute(`open`,{url:e});n?.ok===!0&&(B=`desktop`),t=n}}else if(e.name===`browser_wait_for`)t=await Rt(r);else if(B===`desktop`&&i&&gt[e.name])t=await i.execute(gt[e.name],r);else switch((e.name===`open_webpage`||e.name===`browser_search`)&&(B=`sidebar`),e.name){case`open_webpage`:{let e=Tt(typeof r.url==`string`?r.url:``);if(!e){t={ok:!1,error:`缺少有效的 URL，请提供完整网页地址`};break}if(!/^(https?|file):\/\//i.test(e)){t={ok:!1,error:`仅支持 http://、https:// 或 file:// 地址：`+e};break}let n=ft(e);if(n){t={ok:!1,error:n+`。`};break}if(!St()||!V?.sidebar){t={ok:!1,error:`当前页面不支持侧边栏浏览器，无法打开网页`};break}let i=Ve(`打开网页`);if(!i.ok){t=Et(i.error);break}try{await V.sidebar(e);let n=await jt();t={ok:!0,data:{mode:`sidebar`,url:e,message:`已在侧边栏浏览器中打开：`+e,...n?{page:n}:{},hint:n?`页面正文已包含在 page.text，可直接据此回答，通常不需要再调用 browser_read。`:`正文尚未读取成功，如需页面内容请调用 browser_read。`}}}finally{Ue(i.generation,`已打开网页`)}break}case`browser_search`:{let e=typeof r.query==`string`?r.query.trim():``,n=typeof r.site_url==`string`?r.site_url.trim():``;if(!e){t={ok:!1,error:`缺少搜索关键词 query`};break}if(bt()){t={ok:!1,error:`联网已经连续失败三次，不要换关键词再试。如实告诉用户现在查不到，并给出可行建议。`};break}let a=V;if(!n){let n=await Vt(e);if(n){t=n,yt(!0);break}t={ok:!1,error:`联网搜索暂时不可用（桌面端与服务端都没返回结果）。可以改用 browser_read 直接读已知链接。`},yt(!1);break}let o=n?Nt(n):``;if(o){let n=o;try{n=new URL(o).hostname}catch{}let r=await Vt(`${e} site:${n}`);if(r){t=r;break}}if(n&&!/^https?:\/\//i.test(o)){t={ok:!1,error:`site_url 必须是有效的 http:// 或 https:// 站点地址`};break}let s=o?Pt(o,e):``,c=s||o||kt(e);if(B===`desktop`&&i){let e=await i.execute(`open`,{url:c});t=e?.ok===!0?{ok:!0,data:{mode:`desktop`,url:c,message:`已在桌面浏览器中打开搜索结果：`+c,hint:`需要正文时调用 browser_read。`}}:e??{ok:!1,error:`桌面浏览器未能打开搜索结果`};break}if(!St()||!a?.sidebar){t={ok:!1,error:`当前页面不支持侧边栏浏览器，无法搜索网页`};break}let l=Ve(o?`站内搜索`:`搜索网页`);if(!l.ok){t=Et(l.error);break}try{if(await a.sidebar(c),o&&!s){let n=await a.evalJs(Ft(e),{waitForIdle:!1}),r=typeof n==`string`?JSON.parse(n):n&&typeof n==`object`?n:{};if(r.ok!==!0){t={ok:!1,error:typeof r.error==`string`?r.error:`站内搜索框提交失败`};break}await new Promise(e=>setTimeout(e,500));let i=await jt();t={ok:!0,data:{mode:`site`,query:e,site_url:o,message:`已在 ${o} 内搜索：${e}`,...i?{page:i}:{},hint:i?`搜索结果正文已包含在 page.text，可直接据此回答，通常不需要再调用 browser_read。`:`搜索结果正文尚未读取成功，可调用 browser_read。`}};break}let n=await jt();t={ok:!0,data:{mode:o?`site`:`sidebar`,query:e,site_url:o||void 0,url:c,message:o?`已在站内搜索：${e}`:`已在侧边栏浏览器中搜索：${e}`,...n?{page:n}:{},hint:n?`搜索结果正文已包含在 page.text，可直接据此回答；需要打开某条结果时再调用 open_webpage/browser_click。`:`搜索结果正文尚未读取成功，可调用 browser_read。`}}}finally{Ue(l.generation,`已打开搜索结果`)}break}case`browser_snapshot`:{let e=await H(`分析页面元素`,tt(),{waitForIdle:!0}),r=await Ot();r.ok&&n.push(r.image),t=e&&typeof e==`object`?{...e,visual:r.ok?{included:!0,timing:`current_viewport`,note:`截图是本次调用时的侧边栏可见区域，已作为图片输入附在本轮工具结果中。`}:{included:!1,error:r.error}}:e;break}case`browser_read`:t={ok:!1,error:`读取逻辑异常，请重试`};break;case`browser_click`:t=await H(`点击页面元素`,rt({index:typeof r.index==`number`?r.index:void 0,selector:typeof r.selector==`string`?r.selector:void 0,text:typeof r.text==`string`?r.text.trim():void 0}),{waitForIdle:!1});break;case`browser_type`:{let e=typeof r.text==`string`?r.text:``;if(!e){t={ok:!1,error:`缺少 text 参数`};break}let n=r.submit===!0;t=await H(`输入页面文本`,it({index:typeof r.index==`number`?r.index:void 0,selector:typeof r.selector==`string`?r.selector:void 0},e,n),{waitForIdle:!1});break}case`browser_eval`:{let e=typeof r.script==`string`?r.script:``;if(!e){t={ok:!1,error:`缺少 script 参数`};break}let n=ct(e);if(n){t=lt(n);break}t=await H(`执行页面脚本`,ot(e),{waitForIdle:!1});break}case`browser_back`:t=await H(`后退一页`,st(`back`));break;case`browser_forward`:t=await H(`前进一页`,st(`forward`));break;case`browser_reload`:t=await H(`刷新页面`,st(`reload`));break;default:t={ok:!1,error:`未知浏览器工具：`+e.name}}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t),...n.length?{clientImages:n}:{}}}async function Bt(e){if(!e)return null;let t=typeof window>`u`?void 0:window.webTools,n=``;if(t?.tool)try{let r=await t.tool(`web_fetch`,{url:e});if(r?.ok)return{ok:!0,...r.data??{}};n=String(r?.error??``)}catch(e){n=e instanceof Error?e.message:String(e)}try{let t=await f(e);return t?.data?.text?{ok:!0,url:t.data.url,title:t.data.title,text:t.data.text,truncated:t.data.truncated,...t.data.image_url?{image_url:t.data.image_url}:{}}:{ok:!1,error:[n,t?.info].filter(Boolean).join(`；`)||`网页抓取失败`}}catch(e){return{ok:!1,error:[n,e instanceof Error?e.message:String(e)].filter(Boolean).join(`；`)||`网页抓取失败`}}}async function Vt(e){let t=typeof window>`u`?void 0:window.webTools;if(t?.tool)try{let n=await t.tool(`web_search`,{query:e});if(n?.ok)return{ok:!0,...n.data??{}}}catch{}try{let t=await d(e);if(t?.data?.results?.length)return{ok:!0,query:t.data.query,results:t.data.results}}catch{}return null}function Ht(e){let t=e.replace(/\s+/g,` `).trim();return t?t.length>60?t.slice(0,60)+`…`:t:`（空脚本）`}function Ut(e,t){let n=wt(t);switch(e){case`open_webpage`:return`打开网页：`+String(n.url??``);case`open_desktop_browser`:return`打开 AI 桌面浏览器：`+String(n.url??``);case`browser_search`:return`搜索网页：`+String(n.query??``);case`browser_snapshot`:return`截取页面画面并分析元素`;case`browser_read`:return n.url?`阅读页面内容：`+Ht(String(n.url)):`阅读页面内容`;case`browser_click`:return`点击元素：`+String(n.text??n.selector??n.index??``);case`browser_type`:return n.submit===!0?`输入并提交文本`:`输入文本`;case`browser_eval`:return`执行脚本：`+Ht(String(n.script??``));case`browser_wait_for`:return`等待页面条件：`+Ht(String(n.script??``));case`browser_back`:return`后退一页`;case`browser_forward`:return`前进一页`;case`browser_reload`:return`刷新页面`;default:return e}}var Wt=`写 SKILL.md（body 参数）时严格遵守以下规范：,,## frontmatter 字段（工具会自动生成，body 只写正文）,- description 必须是一句话、不超过 60 字、以句号结尾。写能力而不是实现。,  不用「强大」「全面」「无缝」「先进」「稳健」等营销词，不要重复技能名。,  第一句必须是「动作 + 对象」结构（例如「搜索并读取本地文件的内容」），,  不要写「一个……的工具」。路由按语义匹配描述，动作导向的描述召回率最高。,  这个字段会被截到 60 字放进 system prompt 的技能索引，超出的部分永远不会被路由到。,,## 正文结构（按顺序，没有内容的章节省略）,1. "# 中文标题" + 2-3 句简介：做什么、不做什么、关键依赖。,2. "## 何时使用"：具体触发短语列表（用户说什么时该用这个技能）。,3. "## 前置条件"：需要的环境变量、安装步骤、凭据。,4. "## 如何执行"：标准调用方式，引用具体工具名。,5. "## 快速参考"：命令/端点/参数清单，不要叙述。,6. "## 操作步骤"：带精确命令的编号步骤。,7. "## 已知陷阱"：常见错误、限流、看起来坏了但其实没坏的情况。,8. "## 验证"：一条能证明技能生效的命令或检查。,,## 质量底线,- 命令、URL、函数签名、配置键必须来自实际使用中验证过的原文，不要凭空编造。,- 简单技能约 100 行以内，复杂技能约 200 行以内。不要把源文档整段贴进来。,- 引用工具时用工具名（如 terminal_exec、browser_search），不要写底层 shell 命令。,- 不要写只是指向其他技能的路由/索引技能。,- 不保存密码、密钥、隐私数据。技能会被同步，不要写环境相关的身份信息。,,## 维护（改了流程之后）,- 步骤变了、踩到新坑、命令失效：用 manage_client_skill 的 action=update 覆盖同一个技能，不要另建一个同名的。,- 技能已经没用、被并进别的技能、或留着会误导：用 manage_client_skill 的 action=delete 删掉。,- 同一件事只留一个技能。发现自己建了重复的，先挑一个改好，再删掉其余的。`.split(`,`).join(`
`),Gt=2,Kt=200,qt=60;function Jt(e){return!(e.toolRounds<Gt||new Set(e.toolNames).size<2||e.replyLength<Kt||e.userText.trim().length<=qt)}async function Yt(){if(!navigator.mediaDevices?.getUserMedia)throw Error(`当前环境不支持摄像头访问`);let e=await navigator.mediaDevices.getUserMedia({audio:!1,video:{facingMode:`user`,width:{ideal:1280},height:{ideal:720}}});try{let t=document.createElement(`video`);t.muted=!0,t.playsInline=!0,t.srcObject=e,await new Promise((e,n)=>{let r=window.setTimeout(()=>n(Error(`等待摄像头画面超时`)),8e3);t.onloadedmetadata=()=>{window.clearTimeout(r),e()},t.onerror=()=>{window.clearTimeout(r),n(Error(`摄像头画面加载失败`))}}),await t.play(),await new Promise(e=>requestAnimationFrame(()=>requestAnimationFrame(()=>e())));let n=t.videoWidth||960,r=t.videoHeight||540,i=Math.min(1,960/n),a=Math.max(1,Math.round(n*i)),o=Math.max(1,Math.round(r*i)),s=document.createElement(`canvas`);s.width=a,s.height=o;let c=s.getContext(`2d`);if(!c)throw Error(`无法创建摄像头画布`);return c.drawImage(t,0,0,a,o),{imageDataUrl:s.toDataURL(`image/jpeg`,.82),width:a,height:o}}finally{e.getTracks().forEach(e=>e.stop())}}var Xt=new Set([`send_proactive_message`,`send_progress_message`,`create_client_skill`,`manage_client_skill`,`remember_memory`,`write_local_memory`,`read_local_memory`,`save_agent_learning`,`camera_look`,`create_scheduled_task`,`list_scheduled_tasks`,`resolve_scheduled_task`]),Zt=[{type:`function`,function:{name:`save_agent_learning`,description:`把已经阅读、核实或实践得到的知识保存到 Agent 私有学习库。完成资料研究、踩坑排查、任务复盘或学会一套新流程后调用；保存后会进入后续对话的长期知识上下文。已有记录需要修正、补充或升级时填写 memory_id，服务端会保留旧版本历史，避免重复新增。只保存可复用结论和来源，不要保存密码、密钥、隐私数据或未核实的猜测。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`学习主题，不超过 160 字`},summary:{type:`string`,description:`可直接复用的结论摘要，不超过 2000 字`},details:{type:`string`,description:`关键步骤、注意事项、踩坑经验或任务复盘`},category:{type:`string`,enum:[`research`,`task`,`knowledge`,`skill`,`experience`],description:`学习内容类型`},sources:{type:`array`,maxItems:8,items:{type:`object`,properties:{title:{type:`string`},url:{type:`string`}},required:[`url`]},description:`实际阅读过的网页或文档来源`},tags:{type:`array`,maxItems:12,items:{type:`string`},description:`用于后续检索的主题标签`},importance:{type:`integer`,minimum:1,maximum:5,description:`重要度，默认 4`},memory_id:{type:`integer`,description:`已有学习记录的编号。需要修正、补充或升级已有知识时填写；新增学习时留空`},revision_reason:{type:`string`,description:`本次升级、修正或补充的理由，例如“新资料推翻了旧结论”`}},required:[`title`,`summary`]}}},{type:`function`,function:{name:`create_scheduled_task`,description:`创建由后台定时执行的 Agent 任务。用户要求定期查资料、生成报告、监控变化、提醒或长期自动化时使用。若用户没有说明执行频率，必须先调用 ask_user_choice 询问，不要自行猜测。创建前会要求用户确认完整任务和执行计划。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`简短任务名称，不超过 60 字`},instruction:{type:`string`,description:`每次执行时要完成的完整任务、判断标准、输出格式和禁止事项`},schedule_type:{type:`string`,enum:[`once`,`daily`,`weekly`,`interval`],description:`once=一次；daily=每天；weekly=每周；interval=固定间隔`},schedule:{type:`object`,properties:{delivery_mode:{type:`string`,enum:[`message`,`report`],description:`message=调度器到点把模型输出直接保存为会话消息，不生成报告，也不需要模型调用发送工具；report=执行研究/学习并生成任务报告。用户要求 X 分钟后主动说一句、发消息或提醒时必须使用 message`},once_at:{type:`string`,description:`单次任务的 ISO 8601 时间，包含时区`},first_run_at:{type:`string`,description:`固定间隔任务的可选首次执行时间`},time:{type:`string`,description:`daily/weekly 的执行时间，格式 HH:MM`},weekdays:{type:`array`,items:{type:`integer`,minimum:1,maximum:7},description:`weekly 的执行星期，1=周一，7=周日`},interval_minutes:{type:`integer`,minimum:15,maximum:10080,description:`interval 任务的执行间隔分钟数`}},required:[`delivery_mode`]},timezone:{type:`string`,description:`IANA 时区，默认 Asia/Shanghai`},research_query:{type:`string`,description:`需要联网检索时使用的明确搜索词；不需要联网时留空`},confirmation_required:{type:`boolean`,description:`报告中是否列出需要用户确认的具体决定。周期任务不会因此停止，仍会按计划继续学习；单次任务会在生成结果后等待确认。涉及方案变更或后续行动时默认 true`}},required:[`title`,`instruction`,`schedule_type`,`schedule`]}}},{type:`function`,function:{name:`list_scheduled_tasks`,description:`列出当前对话关联的定时任务，包括状态、下次执行时间和最近结果。用户询问任务状态、或需要确认/取消任务但未提供 ID 时使用。`,parameters:{type:`object`,properties:{include_finished:{type:`boolean`,description:`是否包含已完成、已取消和失败的任务`}}}}},{type:`function`,function:{name:`resolve_scheduled_task`,description:`确认、暂停或取消一个定时任务。只有用户明确表达相应意图时使用；确认会恢复周期执行或结束一次任务。`,parameters:{type:`object`,properties:{task_id:{type:`integer`,description:`定时任务 ID`},action:{type:`string`,enum:[`confirm`,`pause`,`resume`,`cancel`],description:`confirm=确认，pause=暂停，resume=恢复，cancel=取消`}},required:[`task_id`,`action`]}}},{type:`function`,function:{name:`camera_look`,description:`在当前桌面客户端调用前置摄像头并抓取一帧画面，让模型看到用户或当前环境。仅在用户明确要求“看看我”“打开摄像头”或同意让你查看画面时调用。调用前会弹出确认；不会录像，抓取一帧后立即关闭摄像头。`,parameters:{type:`object`,properties:{reason:{type:`string`,description:`简短说明为什么需要查看摄像头画面`}}}}},{type:`function`,function:{name:`remember_memory`,description:`记住或忘掉关于用户的长期记忆（后端 agent_memories）。action=remember（默认）时写入一条事实；action=forget 时按关键词删掉之前记过的内容。记住：用户说「记住……」「以后都……」或主动透露稳定的个人信息（居住地、工作单位、职位、生日、偏好、关系状态）时用。写入后会进入后续所有对话的记忆上下文，换设备也能看到，并自动覆盖同一属性的旧事实。遗忘：用户说「忘掉…」「别记着这个了」「把这个删了」时，把 action 设为 forget，content 只填要忘掉的那件事的关键词（例如「居住地」「荥阳」「工作」），一次只处理一件事。不要用它记录密码、密钥、身份证号等敏感信息。只是希望存成一份本地笔记时才用 write_local_memory。`,parameters:{type:`object`,properties:{action:{type:`string`,enum:[`remember`,`forget`],description:`默认 remember。用户要求忘掉已经记过的事时填 forget，此时 content 当作关键词去匹配已记的内容。`},content:{type:`string`,description:`remember：一句话事实，写清是谁的什么信息，例如「用户在上海居住」；forget：要忘掉的关键词，例如「居住地」「荥阳」。`},subject:{type:`string`,description:`事实主体，默认「用户」；涉及第三人称时可写「用户的父亲」等。`},predicate:{type:`string`,description:`事实属性，只能从这个列表里选：居住地、工作单位、职位、学校、年龄、生日、姓名、感情状态、常用城市、手机号、语言、时区、健康状况、饮食偏好、作息、宠物、家庭成员、爱好、忌讳、其他。无法归入时填「其他」。action=forget 时可不填，只在明确知道属性时用来缩小范围。`},value:{type:`string`,description:`该属性的具体取值，例如「上海」「字节跳动」「程序员」；其他类填空字符串`},occurred_at:{type:`string`,description:`这件事发生或成立的时间，格式 YYYY-MM-DD；说的就是现在可留空。遇到「昨天」「上个月」请换算成绝对日期。`},importance:{type:`number`,description:`重要度 1–5，默认 4。`}},required:[`content`]}}},{type:`function`,function:{name:`write_local_memory`,description:`把内容写成一份本机 Obsidian 记忆笔记（Markdown，存进本机记忆库并按角色归档）。仅在用户明确要求存到本地笔记、或需要一份可以自己编辑的文档时使用；普通的「记住这件事」应当调用 remember_memory 写入云端长期记忆。不要记录密码、密钥、身份证号、银行卡等敏感信息。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`一句话标题，不超过 30 字，会作为笔记标题`},content:{type:`string`,description:`记忆正文：写清事实、时间和必要的上下文`},tags:{type:`array`,items:{type:`string`},description:`分类标签，例如 偏好、关系、事件、约定`},importance:{type:`number`,description:`记忆重要度 1–5：1–2 普通、3 一般、4 重要、5 核心`},relatedTo:{type:`array`,items:{type:`string`},description:"可选的关联记忆标题；会写成 Basic Memory 的 `- related_to [[标题]]`"}},required:[`title`,`content`]}}},{type:`function`,function:{name:`read_local_memory`,description:`按标题读取一篇本地记忆正文。对话上下文只包含记忆索引和最近三条正文；当索引里出现当前问题需要的旧笔记时调用。title 必须使用索引中“笔记标题”的原文，不要猜测文件路径。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`索引中的笔记标题原文`}},required:[`title`]}}},{type:`function`,function:{name:`send_progress_message`,description:`在执行需要多步工具调用的长任务时，向当前用户立即发送一条简短进度，然后继续思考和执行。适合“我先检查页面”“找到音色了，正在测试”“命令失败，换一种方式”等阶段反馈。每条 1-2 句，不冒充最终答案，不频繁刷屏。`,parameters:{type:`object`,properties:{content:{type:`string`,description:`给用户看的简短进度，最多 300 字，不要包含内部推理全文`}},required:[`content`]}}},{type:`function`,function:{name:`send_proactive_message`,description:`在当前客户端对话里主动发送一条助手消息。只在用户明确要求主动联系、提醒或发送消息时使用；消息会立即保存到当前对话并显示给用户。`,parameters:{type:`object`,properties:{content:{type:`string`,description:`要主动发送给用户的完整消息内容`}},required:[`content`]}}},{type:`function`,function:{name:`create_client_skill`,description:`当任务缺少可复用的工作流、现有已安装 Skill 明显不匹配，但能够借助现有工具完成时，自主创建一份私人 Skill 并立即按它执行。不要为一次性小任务或已有同功能的 Skill 重复创建。完成多步任务后若流程可复用，也应主动创建技能沉淀经验。创建前会要求用户确认；成功后会在当前用户技能库中启用，并把 SKILL.md 和 skill.json 保存到客户端安装目录下的 skill 文件夹。只有需要公开分享时才进入审核流程。

`+Wt,parameters:{type:`object`,properties:{name:{type:`string`,description:`Skill 名称，需要唯一`},description:{type:`string`,description:`Skill 的简要说明`},body:{type:`string`,description:`完整的 Skill 指令、触发条件和执行步骤`},allowed_tools:{type:`array`,items:{type:`string`},description:`执行该 Skill 所需的本地工具名称，例如 terminal_exec、desktop_read_file、browser_search、send_proactive_message`},category:{type:`string`,description:`Skill 分类，例如 工具、写作、开发`},version:{type:`string`,description:`版本号，默认 1.0.0`},tags:{type:`array`,items:{type:`string`},description:`触发词或标签`}},required:[`name`,`description`,`body`]}}},{type:`function`,function:{name:`manage_client_skill`,description:`修改或删除你自己创建过的 Skill。发现某个 Skill 写错了、步骤变了、踩了新的坑，用 action=update 覆盖它，不要另建一个同名的；某个 Skill 已经没用、合并进了别的 Skill、或者你判断继续留着会误导，用 action=delete 删掉，本地安装目录里的副本会一起删除。两种操作都会要求用户确认。只能改自己创建的 Skill，别人的技能会被服务端拒绝。修改前先想清楚要改哪几条，不要整篇重写；改完照新正文执行。

`+Wt,parameters:{type:`object`,properties:{action:{type:`string`,enum:[`update`,`delete`],description:`update 修改已有 Skill；delete 删除 Skill 并移除本地副本`},skill_id:{type:`integer`,description:`要修改或删除的 Skill ID，技能列表里能看到`},name:{type:`string`,description:`新的 Skill 名称；不改就留空`},description:{type:`string`,description:`新的简要说明；不改就留空`},body:{type:`string`,description:`新的完整 Skill 正文；不改就留空`},allowed_tools:{type:`array`,items:{type:`string`},description:`新的所需本地工具名列表`},category:{type:`string`,description:`新的分类`},version:{type:`string`,description:`新的版本号`},tags:{type:`array`,items:{type:`string`},description:`新的触发词或标签`}},required:[`action`,`skill_id`]}}}];function Qt(e){try{let t=JSON.parse(e||`{}`);return t&&typeof t==`object`?t:{}}catch{return{}}}function U(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}}async function $t(e,t){let n=Qt(e.arguments);if(e.name===`create_scheduled_task`){if(!t?.conversationId)return U(e,{ok:!1,error:`缺少当前对话，无法创建定时任务`});let r=String(n.title??``).trim(),i=String(n.instruction??``).trim(),a=String(n.schedule_type??``).trim();if(!r||!i)return U(e,{ok:!1,error:`任务名称和执行说明不能为空`});if(![`once`,`daily`,`weekly`,`interval`].includes(a))return U(e,{ok:!1,error:`定时任务类型无效`});let o=n.schedule&&typeof n.schedule==`object`?n.schedule:{},s=await _({conversation_id:t.conversationId,title:r,instruction:i,schedule_type:a,schedule:{delivery_mode:o.delivery_mode===`message`||o.delivery_mode===`report`?o.delivery_mode:void 0,once_at:typeof o.once_at==`string`?o.once_at:void 0,first_run_at:typeof o.first_run_at==`string`?o.first_run_at:void 0,time:typeof o.time==`string`?o.time:void 0,weekdays:Array.isArray(o.weekdays)?o.weekdays.map(Number).filter(Number.isFinite):void 0,interval_minutes:Number.isFinite(Number(o.interval_minutes))?Number(o.interval_minutes):void 0},timezone:typeof n.timezone==`string`?n.timezone:void 0,research_query:typeof n.research_query==`string`?n.research_query:void 0,confirmation_required:typeof n.confirmation_required!=`boolean`||n.confirmation_required});return s.status===200&&typeof window<`u`&&window.dispatchEvent(new CustomEvent(`scheduled-tasks-changed`,{detail:{action:`created`,taskId:s.data.id}})),U(e,s.status===200?{ok:!0,task:s.data}:{ok:!1,error:s.info||`定时任务创建失败`})}if(e.name===`list_scheduled_tasks`){let r=await g(t?.conversationId);if(r.status!==200)return U(e,{ok:!1,error:r.info||`读取定时任务失败`});let i=n.include_finished===!0;return U(e,{ok:!0,tasks:(r.data?.data??[]).filter(e=>i?!0:![`completed`,`cancelled`,`failed`].includes(e.status))})}if(e.name===`resolve_scheduled_task`){let t=Math.trunc(Number(n.task_id)),r=String(n.action??``).trim();if(!Number.isFinite(t)||t<=0||![`confirm`,`pause`,`resume`,`cancel`].includes(r))return U(e,{ok:!1,error:`定时任务 ID 或操作无效`});let i=await h(t,r);return i.status===200&&typeof window<`u`&&window.dispatchEvent(new CustomEvent(`scheduled-tasks-changed`,{detail:{action:r,taskId:t}})),U(e,i.status===200?{ok:!0,task:i.data}:{ok:!1,error:i.info||`定时任务操作失败`})}if(e.name===`save_agent_learning`){if(!t?.conversationId)return U(e,{ok:!1,error:`缺少当前对话，无法保存 Agent 学习记录`});let r=String(n.title??``).trim(),i=String(n.summary??``).trim();if(!r||!i)return U(e,{ok:!1,error:`学习主题和结论摘要不能为空`});let a=String(n.category??`knowledge`).trim(),o=await v({conversation_id:t.conversationId,title:r,summary:i,details:typeof n.details==`string`?n.details.trim():void 0,category:[`research`,`task`,`knowledge`,`skill`,`experience`].includes(a)?a:`knowledge`,sources:Array.isArray(n.sources)?n.sources.map(e=>{if(typeof e==`string`)return e.trim();if(!e||typeof e!=`object`)return``;let t=e;return{title:String(t.title??``).trim()||void 0,url:String(t.url??``).trim()}}).filter(e=>typeof e==`string`?!!e:!!e.url):[],tags:Array.isArray(n.tags)?n.tags.map(e=>String(e).trim()).filter(Boolean):[],importance:Math.min(5,Math.max(1,Math.round(Number(n.importance)||4))),...Number(n.memory_id)>0?{memory_id:Math.trunc(Number(n.memory_id))}:{},revision_reason:typeof n.revision_reason==`string`?n.revision_reason.trim().slice(0,200):void 0});return U(e,o.status===200?{ok:!0,memory_id:o.data.memory.id,title:o.data.memory.title,revision:o.data.memory.revision,next_step:`学习内容已保存并写入版本历史，会参与后续相关对话。继续当前任务即可。`}:{ok:!1,error:o.info||`Agent 学习记录保存失败`})}if(e.name===`camera_look`)try{let t=N().status===`active`?await ge({force:!0}):await Yt();return t?{...U(e,{ok:!0,image_attached:!0,width:t.width,height:t.height,note:`摄像头画面已附加到当前模型请求。请直接描述你看到的内容，不要说需要等待下一条消息。`}),clientImages:[t.imageDataUrl]}:U(e,{ok:!1,error:`摄像头视觉会话不可用`})}catch(t){return U(e,{ok:!1,error:t instanceof Error?t.message:`摄像头画面获取失败`})}if(e.name===`remember_memory`){let r=Number(t?.agentId??0);if(!r)return U(e,{ok:!1,error:`当前对话没有关联角色，无法写入长期记忆`});let i=String(n.content??``).trim();if(!i)return U(e,{ok:!1,error:`记忆内容不能为空`});if(String(n.action??``).trim().toLowerCase()===`forget`)try{let t=await ee({agentId:r,keyword:i,predicate:typeof n.predicate==`string`&&n.predicate.trim()?n.predicate.trim():void 0,subject:typeof n.subject==`string`&&n.subject.trim()?n.subject.trim():void 0}),a=Number(t.data?.deleted??0);return a<=0?U(e,{ok:!0,deleted:0,content:`没有找到匹配的记忆`}):U(e,{ok:!0,deleted:a,content:`已忘掉 ${a} 条：${(t.data?.items??[]).join(`；`)}`})}catch(t){return U(e,{ok:!1,error:t instanceof Error?t.message:`遗忘失败`})}try{let a=await x({agentId:r,content:i,subject:typeof n.subject==`string`?n.subject:void 0,predicate:typeof n.predicate==`string`?n.predicate:void 0,value:typeof n.value==`string`?n.value:void 0,occurredAt:typeof n.occurred_at==`string`?n.occurred_at:void 0,importance:Number(n.importance)||4,conversationId:t?.conversationId});return a.status===200?U(e,{ok:!0,content:a.data?.content??i,predicate:a.data?.predicate??``,value:a.data?.value??``,scope:`云端长期记忆`,note:`已写入角色长期记忆，后续对话会自动带上，同一属性的旧值已失效。`}):U(e,{ok:!1,error:a.info||`写入长期记忆失败`})}catch(t){return U(e,{ok:!1,error:t instanceof Error?t.message:`写入长期记忆失败`})}}if(e.name===`write_local_memory`){let r=String(n.title??``).trim(),i=String(n.content??``).trim();if(!r||!i)return U(e,{ok:!1,error:`标题和正文都不能为空`});let a=typeof window<`u`?window.memoryNotes:void 0;if(!a)return U(e,{ok:!1,error:`本地记忆仅在桌面客户端可用`});let o=Array.isArray(n.tags)?n.tags.map(e=>String(e).trim()).filter(Boolean):[],s=Array.isArray(n.relatedTo)?n.relatedTo.map(e=>String(e).trim()).filter(Boolean):[],c=Math.min(5,Math.max(1,Math.round(Number(n.importance)||3))),l=await a.list().catch(()=>null),u=l?.ok&&t?.agentId?l.data.find(e=>e.agentId===t.agentId&&e.title.trim()===r):void 0,d=await a.save({title:r,content:i,tags:o,importance:c,relatedTo:s,agentId:t?.agentId??null,agentName:t?.agentName??``,localId:u?.id,memoryKey:u?.memoryKey});return d.ok?U(e,{ok:!0,title:d.data.title,path:d.data.filePath,tags:d.data.tags,importance:d.data.importance,relations:d.data.relations,indexed:!0,updated:!!u,cloud:!1,note:`这只是本机 Obsidian 笔记，未写入云端长期记忆。用户要求「记住」时应当改用 remember_memory。`}):U(e,{ok:!1,error:d.error})}if(e.name===`read_local_memory`){let t=String(n.title??``).trim();if(!t)return U(e,{ok:!1,error:`请提供索引中的笔记标题`});let r=typeof window<`u`?window.memoryNotes:void 0;if(!r)return U(e,{ok:!1,error:`本地记忆仅在桌面客户端可用`});let i=await r.readByTitle(t);return i.ok?i.data?U(e,{ok:!0,title:i.data.title,content:i.data.content,tags:i.data.tags,path:i.data.filePath,updatedAt:i.data.updatedAt}):U(e,{ok:!1,error:`没有找到标题为“${t}”的记忆`}):U(e,{ok:!1,error:i.error})}if(e.name===`send_proactive_message`){let r=String(n.content??``).trim();if(!r)return U(e,{ok:!1,error:`主动消息不能为空`});if(!t?.conversationId)return U(e,{ok:!1,error:`缺少当前对话，无法主动发送`});let i=await b(t.conversationId,r);if(i.status!==200)return U(e,{ok:!1,error:i.info||`主动消息发送失败`});if(typeof window<`u`){window.dispatchEvent(new CustomEvent(`proactive-message`,{detail:{id:i.data.message_id,content:i.data.content,conversationUuid:t.conversationId,triggerType:`agent`,mood:i.data.mood}}));let e=window.__activeConversationUuid;typeof document<`u`&&document.hasFocus()&&e===t.conversationId||S({title:`AI 主动消息${i.data.mood?` · ${i.data.mood}`:``}`,body:r.slice(0,80),source:`主动对话`,route:`/dialogue`,conversationId:t.conversationId})}return U(e,{ok:!0,...i.data})}if(e.name===`send_progress_message`){let r=String(n.content??``).trim();if(!r)return U(e,{ok:!1,error:`进度消息不能为空`});if(!t?.conversationId)return U(e,{ok:!1,error:`缺少当前对话，无法发送进度`});let i=await y(t.conversationId,r.slice(0,1e3));return i.status===200?(typeof window<`u`&&window.dispatchEvent(new CustomEvent(`proactive-message`,{detail:{id:i.data.message_id,content:i.data.content,conversationUuid:t.conversationId,triggerType:`progress`}})),U(e,{ok:!0,...i.data,note:`进度已发送给用户，请继续当前任务。`})):U(e,{ok:!1,error:i.info||`进度消息发送失败`})}if(e.name===`create_client_skill`){let r=String(n.name??``).trim(),i=String(n.description??``).trim(),a=String(n.body??``).trim();if(!r||!a)return U(e,{ok:!1,error:`创建 Skill 至少需要 name 和 body`});let o=await oe({name:r,description:i,body:a,allowed_tools:Array.isArray(n.allowed_tools)?n.allowed_tools.map(e=>String(e).trim()).filter(Boolean):[],agent_id:t?.agentId,conversation_id:t?.conversationId,category:String(n.category??`skill`).trim()||`skill`,version:String(n.version??`1.0.0`).trim()||`1.0.0`,tags:Array.isArray(n.tags)?n.tags.map(e=>String(e).trim()).filter(Boolean):[]});if(o.status!==200)return U(e,{ok:!1,error:o.info||`Skill 创建失败`});let s=o.data.body||a;return typeof window<`u`&&window.dispatchEvent(new CustomEvent(`skills-changed`,{detail:{action:`created`,skillId:o.data.skill_id,enabled:o.data.is_enabled!==!1}})),U(e,{ok:!0,skill_id:o.data.skill_id,local_path:o.data.local_path,local_save_error:o.data.local_save_error,enabled:o.data.is_enabled!==!1,instructions:s,allowed_tools:o.data.allowed_tools||[],next_step:`私人 Skill 已创建并启用。继续当前任务时直接按 instructions 执行；涉及文件、终端、网络或外部 API 时仍遵守对应工具的审批与权限边界。`})}if(e.name===`manage_client_skill`){let t=String(n.action??``).trim().toLowerCase(),r=Number(n.skill_id??0);if(t!==`update`&&t!==`delete`)return U(e,{ok:!1,error:`action 只能是 update 或 delete`});if(!Number.isFinite(r)||r<=0)return U(e,{ok:!1,error:`需要有效的 skill_id`});if(t===`delete`){let t=await ie(r);return t.data?.deleted?(typeof window<`u`&&window.dispatchEvent(new CustomEvent(`skills-changed`,{detail:{action:`deleted`,skillId:r}})),U(e,{ok:!0,skill_id:r,deleted:!0,local_delete_error:t.data.local_delete_error,next_step:`Skill 已删除，本地副本也移除了。不要再按它执行。`})):U(e,{ok:!1,error:t.info||`删除失败：只能删自己创建的 Skill`})}let i={},a=String(n.name??``).trim();a&&(i.name=a);let o=String(n.description??``).trim();o&&(i.description=o);let s=String(n.body??``).trim();s&&(i.body=s);let c=String(n.category??``).trim();c&&(i.category=c);let l=String(n.version??``).trim();if(l&&(i.version=l),Array.isArray(n.allowed_tools)&&(i.allowed_tools=n.allowed_tools.map(e=>String(e).trim()).filter(Boolean)),Array.isArray(n.tags)&&(i.tags=n.tags.map(e=>String(e).trim()).filter(Boolean)),Object.keys(i).length===0)return U(e,{ok:!1,error:`没有要修改的字段：至少给一项新的 name、description、body 等`});let u=await w(r,i);return u.status===200?(typeof window<`u`&&window.dispatchEvent(new CustomEvent(`skills-changed`,{detail:{action:`updated`,skillId:u.data?.skill_id??r}})),U(e,{ok:!0,skill_id:u.data?.skill_id??r,local_path:u.data?.local_path,local_save_error:u.data?.local_save_error,instructions:u.data?.body||s,changed:Object.keys(i),next_step:`Skill 已更新，本地副本同步了。继续时按新正文执行。`})):U(e,{ok:!1,error:u.info||`Skill 修改失败：只能改自己创建的 Skill`})}return U(e,{ok:!1,error:`未知客户端操作：${e.name}`})}function W(){return Zt}var en=new Set([`client_open_browser`,`client_close_browser`,`client_switch_panel`,`client_navigate`,`client_set_theme`,`client_scroll_messages`,`client_highlight`,`client_copy_text`,`client_dom_snapshot`,`client_dom_act`]),tn={home:`/`,dialogue:`/dialogue`,characters:`/characters`,memory:`/memory`,scenes:`/scenes`,images:`/imageGeneration`,extensions:`/extensions`,scheduled_tasks:`/scheduled-tasks`,notifications:`/notifications`,personal:`/personal`,computer_use:`/computer-use`,system_plugins:`/system-plugins`},nn=null;function rn(e){nn=e}function an(){return nn!==null}var on=[{type:`function`,function:{name:`client_open_browser`,description:`把侧边浏览器真正展开到用户眼前（可选同时打开网址）。当用户说“打开侧边栏/浏览器”“让我看看这个页面”，或你打开网页后需要用户看着你操作时使用。只操作网页内部用 browser_*；要让用户看见界面变化用本工具。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`可选。要打开的网址（http/https）或本机文件路径；不填则展开当前页面或空白页。`}}}}},{type:`function`,function:{name:`client_close_browser`,description:`收起侧边浏览器，把空间还给对话区。用户说“关掉浏览器/收起来/不看了”时使用。`,parameters:{type:`object`,properties:{}}}},{type:`function`,function:{name:`client_switch_panel`,description:`展开或收起对话页的两块侧栏：conversations 是会话列表，identity 是右侧角色/成员面板。用户说“打开会话列表”“把角色面板收起来”时使用。`,parameters:{type:`object`,properties:{panel:{type:`string`,enum:[`conversations`,`identity`],description:`conversations=左侧会话列表；identity=右侧角色/成员面板`},open:{type:`boolean`,description:`true 展开，false 收起`}},required:[`panel`,`open`]}}},{type:`function`,function:{name:`client_navigate`,description:`在客户端内切换页面（对话、记忆、场景、角色、定时任务等）。用户说“带我去看看记忆/打开场景页/回到对话”时使用，不要用文字描述代替实际跳转。`,parameters:{type:`object`,properties:{page:{type:`string`,enum:Object.keys(tn),description:`home=首页，dialogue=对话，characters=角色，memory=记忆，scenes=场景，images=图像生成，extensions=扩展，scheduled_tasks=定时任务，notifications=通知，personal=个人中心，computer_use=电脑操作，system_plugins=系统插件`},conversation_id:{type:`string`,description:`可选。跳转到对话页时指定会话 uuid，不填则停在当前会话。`}},required:[`page`]}}},{type:`function`,function:{name:`client_set_theme`,description:`切换客户端主题：light=明亮，dark=黑暗，system=跟随系统。用户说“换个深色/亮一点/跟随系统”时使用。`,parameters:{type:`object`,properties:{mode:{type:`string`,enum:[`light`,`dark`,`system`],description:`主题模式`}},required:[`mode`]}}},{type:`function`,function:{name:`client_scroll_messages`,description:`滚动当前对话的消息区。用户说“往上翻看看前面”“拉到底部”“回到最新消息”时使用。`,parameters:{type:`object`,properties:{target:{type:`string`,enum:[`top`,`bottom`],description:`top=最上面（最早的消息），bottom=最下面（最新消息）`}},required:[`target`]}}},{type:`function`,function:{name:`client_highlight`,description:`在界面上高亮一个控件并附一句提示，帮用户找到位置（例如“就是这个按钮”）。按可见文字或 CSS 选择器定位，找不到会返回 ok:false，此时改用文字描述。`,parameters:{type:`object`,properties:{text:{type:`string`,description:`目标控件上显示的文字（优先匹配完整文字，其次包含匹配）`},selector:{type:`string`,description:`可选。CSS 选择器，text 找不到时作为兜底`},message:{type:`string`,description:`可选。高亮旁显示的提示语，一句话即可`},duration_ms:{type:`number`,description:`可选。高亮持续毫秒数，默认 4000，范围 1000-15000`}}}}},{type:`function`,function:{name:`client_copy_text`,description:`把文本写入系统剪贴板。用户说“复制一下”“帮我拷下来”“方便我粘贴”时使用，不要只把内容再输出一遍。`,parameters:{type:`object`,properties:{text:{type:`string`,description:`要复制的完整文本，不要截断或省略`}},required:[`text`]}}},{type:`function`,function:{name:`client_dom_snapshot`,description:`读取当前客户端页面结构：标题、地址、可见文本、按钮、链接、输入框、下拉框和可操作元素，并返回可直接用于后续操作的选择器。复杂客户端操作前先用它观察真实界面。`,parameters:{type:`object`,properties:{scope_selector:{type:`string`,description:`可选。只读取某个 CSS 选择器范围内的元素`},max_elements:{type:`number`,description:`最多返回多少个交互元素，默认 180，范围 20-500`},include_text:{type:`boolean`,description:`是否附带页面可见文本，默认 true`}}}}},{type:`function`,function:{name:`client_dom_act`,description:`操作当前客户端的任意可见元素：点击、聚焦、填写、下拉选择、勾选、悬停、按键、滚动或按坐标点击。优先传 selector；不知道选择器时先用 client_dom_snapshot，或传 text 按可见文字定位。`,parameters:{type:`object`,properties:{action:{type:`string`,enum:[`click`,`focus`,`fill`,`select`,`check`,`uncheck`,`hover`,`press_key`,`scroll`,`click_at`],description:`要执行的操作`},selector:{type:`string`,description:`目标元素 CSS 选择器`},text:{type:`string`,description:`按元素可见文字定位，找不到 selector 时使用`},value:{type:`string`,description:`fill 或 select 操作的值`},key:{type:`string`,description:`press_key 使用的键，例如 Enter、Escape、ArrowDown`},x:{type:`number`,description:`click_at 的页面横坐标`},y:{type:`number`,description:`click_at 的页面纵坐标`},scroll_x:{type:`number`,description:`scroll 的横向偏移，正数向右`},scroll_y:{type:`number`,description:`scroll 的纵向偏移，正数向下`}},required:[`action`]}}}];function sn(){return nn?on:[]}function cn(e){try{let t=JSON.parse(e||`{}`);return t&&typeof t==`object`?t:{}}catch{return{}}}function G(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}}var ln=[`a[href]`,`button`,`input`,`textarea`,`select`,`summary`,`[role="button"]`,`[role="option"]`,`[role="menuitem"]`,`[role="tab"]`,`[role="checkbox"]`,`[contenteditable="true"]`].join(`,`);function un(e){let t=e.getBoundingClientRect();if(t.width<=0||t.height<=0)return!1;let n=window.getComputedStyle(e);return n.display!==`none`&&n.visibility!==`hidden`&&Number(n.opacity||`1`)>0}function dn(e){return typeof CSS<`u`&&CSS.escape?CSS.escape(e):e.replace(/["\\]/g,`\\$&`)}function fn(e){if(e.id)return`#${dn(e.id)}`;let t=e.getAttribute(`data-testid`);if(t)return`[data-testid="${t.replace(/["\\]/g,`\\$&`)}"]`;let n=[],r=e;for(;r&&r!==document.body;){let e=r.tagName.toLowerCase(),t=r.parentElement;if(t){let n=Array.from(t.children).filter(e=>e.tagName===r?.tagName);n.length>1&&(e+=`:nth-of-type(${n.indexOf(r)+1})`)}n.unshift(e),r=r.parentElement}return n.join(` > `)}function pn(e){let t=e,n=e;return{selector:fn(e),tag:e.tagName.toLowerCase(),role:e.getAttribute(`role`)||void 0,text:(t.innerText||e.textContent||``).replace(/\s+/g,` `).trim().slice(0,300),label:e.getAttribute(`aria-label`)||e.getAttribute(`title`)||e.getAttribute(`placeholder`)||void 0,type:e.getAttribute(`type`)||void 0,placeholder:e.getAttribute(`placeholder`)||void 0,value:`value`in n&&typeof n.value==`string`?n.value.slice(0,500):void 0,checked:`checked`in n?!!n.checked:void 0,disabled:e.hasAttribute(`disabled`)||e.getAttribute(`aria-disabled`)===`true`}}function mn(e){if(e.selector)try{return document.querySelector(e.selector)}catch{}if(!e.text)return null;let t=e.text.trim(),n=Array.from(document.querySelectorAll(ln)).filter(un),r=e=>(e.getAttribute(`aria-label`)||e.innerText||e.textContent||``).replace(/\s+/g,` `).trim();return n.find(e=>r(e)===t)??n.find(e=>r(e).includes(t))??null}function hn(e,t){if(e instanceof HTMLInputElement||e instanceof HTMLTextAreaElement){let n=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;return(Object.getOwnPropertyDescriptor(n,`value`)?.set)?.call(e,t),e.dispatchEvent(new Event(`input`,{bubbles:!0})),e.dispatchEvent(new Event(`change`,{bubbles:!0})),!0}return e.isContentEditable?(e.textContent=t,e.dispatchEvent(new InputEvent(`input`,{bubbles:!0,inputType:`insertText`,data:t})),!0):!1}async function gn(e){let t=nn,n=e.name===`client_dom_snapshot`||e.name===`client_dom_act`;if(!t&&!n)return G(e,{ok:!1,error:`当前界面不支持界面操作（请先打开对话页）`});let r=cn(e.arguments);try{if(e.name===`client_dom_snapshot`){let t=String(r.scope_selector??``).trim(),n=document.body;if(t)try{n=document.querySelector(t)}catch{n=null}if(!n)return G(e,{ok:!1,error:`找不到指定的页面范围`});let i=Math.min(500,Math.max(20,Number(r.max_elements)||180)),a=Array.from(n.querySelectorAll(ln)).filter(un).filter(e=>!e.closest(`[data-interaction-card]`)).slice(0,i).map(pn),o=r.include_text!==!1&&n instanceof HTMLElement?n.innerText.replace(/\s+/g,` `).trim().slice(0,16e3):void 0;return G(e,{ok:!0,title:document.title,url:window.location.href,viewport:{width:window.innerWidth,height:window.innerHeight},activeElement:document.activeElement instanceof Element?pn(document.activeElement):null,elements:a,text:o})}if(e.name===`client_dom_act`){let t=String(r.action??``).trim(),n=String(r.selector??``).trim(),i=String(r.text??``).trim(),a=null;if(t===`click_at`){let e=Number(r.x),t=Number(r.y),n=Number.isFinite(e)&&Number.isFinite(t)?document.elementFromPoint(e,t):null;a=n instanceof HTMLElement?n:null}else if(t===`scroll`&&!n&&!i){let e=Number(r.scroll_x)||0,t=Number(r.scroll_y)||0;window.scrollBy({left:e,top:t,behavior:`smooth`})}else a=mn({selector:n,text:i});if(!a&&!(t===`scroll`&&!n&&!i))return G(e,{ok:!1,error:`没有找到目标元素，请先调用 client_dom_snapshot`});if(a&&a.closest(`[data-interaction-card]`))return G(e,{ok:!1,error:`审批卡片和选项卡片只能由用户本人点击，工具不能替你确认。`});if(a&&t===`click`)a.click();else if(a&&t===`click_at`)a.click();else if(a&&t===`focus`)a.focus();else if(a&&t===`fill`){if(!hn(a,String(r.value??``)))return G(e,{ok:!1,error:`目标元素不可填写`})}else if(a&&t===`select`){if(!(a instanceof HTMLSelectElement))return G(e,{ok:!1,error:`目标元素不是下拉框`});a.value=String(r.value??``),a.dispatchEvent(new Event(`input`,{bubbles:!0})),a.dispatchEvent(new Event(`change`,{bubbles:!0}))}else if(a&&(t===`check`||t===`uncheck`)){let e=a;typeof e.checked==`boolean`?(e.checked=t===`check`,e.dispatchEvent(new Event(`input`,{bubbles:!0})),e.dispatchEvent(new Event(`change`,{bubbles:!0}))):a.click()}else if(a&&t===`hover`)for(let e of[`pointerover`,`mouseover`,`mousemove`])a.dispatchEvent(new MouseEvent(e,{bubbles:!0}));else if(a&&t===`press_key`){a.focus();let e=String(r.key??`Enter`);for(let t of[`keydown`,`keypress`,`keyup`])a.dispatchEvent(new KeyboardEvent(t,{key:e,bubbles:!0,cancelable:!0}));e===`Enter`&&a instanceof HTMLInputElement&&a.form?.requestSubmit()}else if(a&&t===`scroll`)a.scrollBy({left:Number(r.scroll_x)||0,top:Number(r.scroll_y)||0,behavior:`smooth`});else return G(e,{ok:!1,error:`不支持的 DOM 操作：${t}`});return await new Promise(e=>window.setTimeout(e,120)),G(e,{ok:!0,action:t,element:a?pn(a):null,title:document.title,url:window.location.href})}if(!t)return G(e,{ok:!1,error:`当前界面不支持该操作`});if(e.name===`client_open_browser`){let n=String(r.url??``).trim();return G(e,{ok:!0,...await t.openBrowser(n?{url:n}:{}),visible:!0})}if(e.name===`client_close_browser`)return await t.closeBrowser(),G(e,{ok:!0});if(e.name===`client_switch_panel`){let n=String(r.panel??``).trim();if(n!==`conversations`&&n!==`identity`)return G(e,{ok:!1,error:`panel 只能是 conversations 或 identity`});let i=r.open!==!1;return await t.switchPanel(n,i),G(e,{ok:!0,panel:n,open:i})}if(e.name===`client_navigate`){let n=String(r.page??``).trim(),i=tn[n];if(!i)return G(e,{ok:!1,error:`未知页面：${n}，可用值：${Object.keys(tn).join(`, `)}`});let a=String(r.conversation_id??``).trim();return await t.navigate(i,a?{conversationId:a}:void 0),G(e,{ok:!0,page:n,path:i})}if(e.name===`client_set_theme`){let n=String(r.mode??``).trim();return n!==`light`&&n!==`dark`&&n!==`system`?G(e,{ok:!1,error:`mode 只能是 light、dark 或 system`}):(await t.setTheme(n),G(e,{ok:!0,mode:n}))}if(e.name===`client_scroll_messages`){let n=String(r.target??``).trim();return n!==`top`&&n!==`bottom`?G(e,{ok:!1,error:`target 只能是 top 或 bottom`}):(await t.scrollMessages(n),G(e,{ok:!0,target:n}))}if(e.name===`client_highlight`){let n=String(r.text??``).trim(),i=String(r.selector??``).trim();if(!n&&!i)return G(e,{ok:!1,error:`text 和 selector 至少要给一个`});let a=Number(r.duration_ms),o=Number.isFinite(a)?Math.min(15e3,Math.max(1e3,Math.trunc(a))):4e3;return await t.highlight({text:n||void 0,selector:i||void 0,message:String(r.message??``).trim()||void 0,durationMs:o})?G(e,{ok:!0}):G(e,{ok:!1,error:`界面上没找到对应控件，改用文字描述位置`})}if(e.name===`client_copy_text`){let n=String(r.text??``);return n?await t.copyText(n)?G(e,{ok:!0,length:n.length}):G(e,{ok:!1,error:`剪贴板写入被系统拒绝`}):G(e,{ok:!1,error:`text 不能为空`})}return G(e,{ok:!1,error:`未实现的界面工具：${e.name}`})}catch(t){return G(e,{ok:!1,error:t instanceof Error?t.message:`界面操作失败`})}}var _n=12e4,vn=15e3,yn=0,bn=null,xn=!1;function Sn(){return typeof window<`u`?window.desktopControl:void 0}function Cn(){bn!==null&&(clearInterval(bn),bn=null)}function wn(){yn=Date.now(),bn===null&&(bn=setInterval(()=>{En()},vn))}function Tn(){yn=0,Cn()}async function En(){let e=Sn();if(!e){Cn();return}if(!(xn||!yn)&&!(Date.now()-yn<_n)){xn=!0;try{if(!(await e.status())?.data?.active){Tn();return}await e.stop(),Tn()}catch{}finally{xn=!1}}}var Dn=new Set([`desktop_control_start`,`desktop_control_stop`,`desktop_observe`,`desktop_screenshot`,`desktop_act`,`desktop_wait`,`desktop_windows`,`desktop_focus`]),On=[{type:`function`,function:{name:`desktop_control_start`,description:`开始一次桌面控制会话。开始后屏幕顶部会显示「0i0 正在操作电脑」，按 Ctrl+Alt+Shift+Esc 可立即停止。调用前先用一句话告诉用户要操作哪个应用；用户要求操作原生应用、点击桌面、移动鼠标或输入文字时使用；用户已确认任务后，不能只说明计划或回复“准备好了”，必须继续 observe/act 直到真正完成；任务推进期间不要提前 stop。网页任务请优先使用 browser_* 工具。边界：这个工具只用于操作用户的真实屏幕和原生应用窗口。应用内部的数据（素材库/衣柜、会话记录、记忆、设置、积分等）都不在屏幕里，不要用桌面控制去“翻素材库”“找聊天记录”或查看应用数据；那些必须用对应的应用内工具查询。`,parameters:{type:`object`,properties:{duration_minutes:{type:`integer`,minimum:1,maximum:60,description:`本次授权时长（分钟），默认 5`},note:{type:`string`,description:`可选：本次要操作的应用或任务，显示在状态条上`}},required:[]}}},{type:`function`,function:{name:`desktop_control_stop`,description:`结束桌面控制会话，隐藏「0i0 正在操作电脑」提示并停止 helper。只有任务已经实际完成、明确失败，或用户要求停止时才调用；不能因为已经制定计划、已经打开应用或还需要下一步操作就提前调用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_windows`,description:`列出当前可见的顶层窗口（app 进程名、title 窗口标题、hwnd、pid、bounds）。title 通常是用户口中的应用名或文档名，用户说的中文名（如“微信”“记事本”）优先拿它去匹配，匹配不到再按 app 进程名判断。找到目标窗口后立刻用 desktop_focus(hwnd) 切过去并 observe，再 act；不要反复列窗口。若窗口不存在，直接用 desktop_act(action=launch, app=应用名或路径) 打开，文件用 desktop_open_path；连续两次列窗口都找不到就停下，把找到的窗口名如实告诉用户并请他确认。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_focus`,description:`把指定的已打开窗口切到前台，并返回新的 observation。微信、浏览器等不在前台的应用，必须先 focus 再 observe/act；不要用键盘盲打切换应用。调用时建议填 intent，用一句中文说明这一步要做什么，用户会在顶部状态条看到。`,parameters:{type:`object`,properties:{intent:{type:`string`,description:`这一步要做什么的一句话中文说明，会实时显示在桌面顶部状态条，例如“切到微信窗口”`},app:{type:`string`,description:`应用名，例如“微信” / Weixin.exe / WeChat.exe / notepad.exe；WeChat.exe 会匹配本机 Weixin.exe`},title_contains:{type:`string`,description:`窗口标题包含的文字，例如“文件传输助手”`},hwnd:{type:`string`,description:`可选：desktop_windows 返回的窗口句柄，例如 0x12345`},include_screenshot:{type:`boolean`,description:`切换后是否返回截图，默认 true`}},required:[]}}},{type:`function`,function:{name:`desktop_observe`,description:`观察当前桌面：返回屏幕尺寸、前台窗口、UIA 可交互元素和可选截图。做任何桌面操作前必须先调用本工具；每次 act 后默认会自动返回新的 observation。element_id 只在本次 observation 内有效。观察只是准备动作：拿到结果后应当紧接着用 desktop_act 执行一步（launch 打开任意应用或路径 / focus 切窗口 / click 点元素）。桌面上的任何窗口、文件、按钮都可以操作；目标不在前台就先 desktop_focus，不存在就 action=launch 按名称或路径打开。如果连续两次观察仍找不到可操作目标，不要继续观察——要么按名称/路径直接打开，要么把「找不到哪个窗口或文件」如实告诉用户并请他确认。反复观察不动作会耗尽本轮工具预算。`,parameters:{type:`object`,properties:{include_screenshot:{type:`boolean`,description:`是否包含屏幕截图，默认 true`},max_elements:{type:`integer`,minimum:1,maximum:200,description:`最多返回多少个 UIA 元素，默认 120`},max_depth:{type:`integer`,minimum:1,maximum:10,description:`UIA 树最大深度，默认 6`},raw_walker:{type:`boolean`,description:`强制使用 RawViewWalker；微信等自绘应用可尝试，但通常仍只暴露窗口框架`}},required:[]}}},{type:`function`,function:{name:`desktop_screenshot`,description:`只截一张图，不需要元素树。用于「看一下屏幕上现在什么样」「确认刚才那步生效了吗」这类场景。指定 window_hwnd 时会先切到该窗口再截；不指定则截当前全屏。需要可点击的 element_id 时改用 desktop_observe，它才会返回元素。`,parameters:{type:`object`,properties:{window_hwnd:{type:`string`,description:`要截图的窗口句柄，从 desktop_windows 或 desktop_observe 拿；不传则截整个屏幕`},max_elements:{type:`integer`,minimum:1,maximum:200,description:`顺带返回的 UIA 元素上限，默认 120`},max_depth:{type:`integer`,minimum:1,maximum:10,description:`UIA 树最大深度，默认 6`},raw_walker:{type:`boolean`,description:`强制使用 RawViewWalker；微信等自绘应用可尝试`}},required:[]}}},{type:`function`,function:{name:`desktop_act`,description:`对最近一次 desktop_observe 的结果执行一个动作。一次只做一个动作；动作后默认返回新的 observation。每次调用都必须填 intent：用一句中文说明这一步要做什么（例如“点击开始菜单”），用户会在桌面顶部状态条实时看到。优先传 element_id；没有可交互元素时才用 x/y 坐标。打开或启动应用时使用 action=launch，app 传应用显示名、可执行文件名或路径；已运行的微信、夸克等应用会优先聚焦现有窗口，成功结果会返回目标窗口 observation。切换已打开窗口到前台时使用 action=focus（activate / bring_to_front 会作为兼容别名处理），并传 hwnd 或 app。不要猜坐标；不要输入密码、验证码或支付信息，除非用户明确要求并确认。没有收到成功的工具结果时，禁止声称已经打开、点击或输入。`,parameters:{type:`object`,properties:{observation_id:{type:`string`,description:`最近一次 desktop_observe 返回的 observation_id`},intent:{type:`string`,description:`这一步要做什么的一句话中文说明，会实时显示在桌面顶部状态条，例如“点击左下角开始按钮”`},action:{type:`string`,enum:[`click`,`double_click`,`right_click`,`type`,`key`,`set_value`,`scroll`,`drag`,`focus`,`activate`,`bring_to_front`,`launch`,`open_path`],description:`要执行的动作`},element_id:{type:`string`,description:`要操作的元素 ID，例如 el_3；优先于坐标`},x:{type:`integer`,description:`点击/拖拽起点的屏幕 X 坐标（物理像素）`},y:{type:`integer`,description:`点击/拖拽起点的屏幕 Y 坐标（物理像素）`},to_x:{type:`integer`,description:`拖拽终点的 X 坐标`},to_y:{type:`integer`,description:`拖拽终点的 Y 坐标`},end_x:{type:`integer`,description:`拖拽终点的 X 坐标（to_x 的别名）`},end_y:{type:`integer`,description:`拖拽终点的 Y 坐标（to_y 的别名）`},text:{type:`string`,description:`type/set_value 要输入的文字`},keys:{type:`array`,items:{type:`string`},description:`key 动作的按键，例如 ["ctrl","s"] 或 ["enter"]`},direction:{type:`string`,enum:[`up`,`down`,`left`,`right`],description:`scroll 方向`},amount:{type:`integer`,minimum:1,maximum:20,description:`scroll 次数，默认 3`},app:{type:`string`,description:`launch 动作要打开的应用显示名、可执行文件名、快捷方式或路径，例如“微信”“夸克浏览器”`},path:{type:`string`,description:`open_path 动作要打开的文件绝对路径；也可以直接用 desktop_open_path`},wait_ms:{type:`integer`,minimum:0,maximum:5e3,description:`动作后等待毫秒数，默认 150`},observe_after:{type:`boolean`,description:`动作后是否自动返回新 observation，默认 true`},raw_walker:{type:`boolean`,description:`自动 observation 是否强制 RawViewWalker`}},required:[`observation_id`,`action`]}}},{type:`function`,function:{name:`desktop_wait`,description:`等待桌面状态变化：delay 等待固定秒数，window 等待标题包含指定文字的窗口出现，idle 等待短暂空闲。等待结束后会返回新的 observation。`,parameters:{type:`object`,properties:{condition:{type:`string`,enum:[`delay`,`window`,`idle`],description:`等待条件，默认 delay`},title_contains:{type:`string`,description:`condition=window 时，窗口标题需要包含的文字`},timeout_seconds:{type:`integer`,minimum:1,maximum:120,description:`超时秒数，默认 2`}},required:[]}}}];function kn(){return typeof window>`u`||!window.desktopControl?[]:On}function An(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function jn(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}var Mn=``,Nn=0,Pn=3;function Fn(e){Nn=e===`desktop_observe`||e===`desktop_screenshot`||e===`desktop_windows`||e===`desktop_wait`?Nn+1:0}function In(){return Nn<Pn?null:`\n\n[操作提示] 你已经连续 ${Nn} 次观察/列窗口但没有执行任何操作。请立刻停止观察，下一步必须三选一：(1) 用 desktop_act 做一步实际操作（launch 按名称或路径打开任意应用/文件、focus 切窗口、click 点元素）；(2) 若确实找不到目标，把已看到的窗口标题如实告诉用户并请他确认；(3) 任务已完成则用一句话回复用户。继续观察会耗尽本轮工具预算并导致任务失败。`}function K(e){if(!e||typeof e!=`object`)return;let t=e,n=String(t.data?.observation_id??t.data?.observation?.observation_id??``).trim();n&&(Mn=n)}function Ln(e){return!e||!/^[a-f0-9]{32}$/i.test(e)}function Rn(e){K(e)}function zn(e,t=[]){if(t.length>=4||!e||typeof e!=`object`)return t;if(Array.isArray(e)){for(let n of e)zn(n,t);return t}for(let[n,r]of Object.entries(e)){if((n===`screenshot`||n===`image`)&&typeof r==`string`&&/^data:image\//i.test(r)){t.includes(r)||t.push(r);continue}if(r&&typeof r==`object`&&(zn(r,t),t.length>=4))break}return t}function Bn(e){return new Promise(t=>setTimeout(t,e))}async function Vn(e){let t=typeof window<`u`?window.desktopControl:void 0;if(!t)return jn(e,{ok:!1,error:`桌面控制仅在 Electron 桌面客户端可用`});let n=An(e.arguments),r;Fn(e.name);try{switch(e.name){case`desktop_control_start`:Mn=``,Nn=0,r=await t.start({duration_minutes:Number(n.duration_minutes)||void 0,note:typeof n.note==`string`?n.note:void 0});break;case`desktop_control_stop`:r=await t.stop(),Mn=``;break;case`desktop_observe`:r=await t.observe(n),K(r);break;case`desktop_screenshot`:{let e=String(n.window_hwnd??n.hwnd??``).trim();r=e?await t.focus({hwnd:e,include_screenshot:!0}):await t.observe({include_screenshot:!0,max_elements:typeof n.max_elements==`number`?n.max_elements:120,max_depth:typeof n.max_depth==`number`?n.max_depth:6,raw_walker:n.raw_walker===!0}),K(r);break}case`desktop_act`:{let e=String(n.action??``).trim().toLowerCase();typeof n.element_id!=`string`&&(typeof n.target==`string`||typeof n.target==`number`)&&(n.element_id=String(n.target));let i=e===`focus`||e===`activate`||e===`bring_to_front`||e===`foreground`,a=typeof n.hwnd==`string`||typeof n.app==`string`||typeof n.title_contains==`string`;if(i&&a&&typeof n.element_id!=`string`){r=await t.focus({intent:typeof n.intent==`string`?n.intent:void 0,app:typeof n.app==`string`?n.app:void 0,title_contains:typeof n.title_contains==`string`?n.title_contains:void 0,hwnd:typeof n.hwnd==`string`?n.hwnd:void 0,include_screenshot:typeof n.observe_after!=`boolean`||n.observe_after}),K(r);break}(e===`activate`||e===`bring_to_front`||e===`foreground`)&&(n.action=`focus`)}if(n.action===`open_path`&&typeof n.path==`string`){let e=typeof window<`u`?window.desktopTools:void 0,i=e?await e.tool(`desktop_open_path`,{path:n.path}):{ok:!1,error:`打开本地文件仅在 Electron 桌面客户端可用`};if(!i||typeof i!=`object`||i.ok!==!1){let e=String(n.path).split(/[\\/]/).filter(Boolean).pop()??``,a;for(let n=0;n<15;n+=1){await Bn(400);let n=await t.windows(),r=n&&typeof n==`object`&&Array.isArray(n.data?.windows)?n.data.windows:[];if(e&&r.some(t=>String(t.title??``).includes(e))){a=await t.focus({title_contains:e,include_screenshot:!0});break}}a||=await t.observe({include_screenshot:!0,max_elements:120}),K(a);let o=i&&typeof i==`object`?i:{ok:!0,data:i};r={...o,data:{...o.data&&typeof o.data==`object`?o.data:{},observation:a&&typeof a==`object`?a.data:void 0}}}else r=i;break}if(n.action!==`launch`){let e=typeof n.observation_id==`string`?n.observation_id.trim():``;if(Ln(e))if(Mn)n.observation_id=Mn;else{r={ok:!1,error:`没有可用的 observation_id，请先调用 desktop_observe`};break}else n.observation_id=e}else delete n.observation_id;r=await t.act(n),K(r);break;case`desktop_wait`:r=await t.wait(n),K(r);break;case`desktop_windows`:r=await t.windows();break;case`desktop_focus`:r=await t.focus({app:typeof n.app==`string`?n.app:void 0,title_contains:typeof n.title_contains==`string`?n.title_contains:void 0,hwnd:typeof n.hwnd==`string`?n.hwnd:void 0,include_screenshot:typeof n.include_screenshot==`boolean`?n.include_screenshot:void 0}),K(r);break;default:r={ok:!1,error:`不支持的桌面控制工具：${e.name}`};break}}catch(e){r={ok:!1,error:e instanceof Error?e.message:String(e)}}let i=jn(e,r),a=In();a&&typeof i.content==`string`&&(i.content+=a),r&&typeof r==`object`&&r.ok===!1||(e.name===`desktop_control_stop`?Tn():wn());let o=zn(r);return o.length?{...i,clientImages:o}:i}var Hn={type:`function`,function:{name:`computer_use`,description:`开启一次「操作电脑」会话：屏幕出现红框和「0i0 正在操作电脑」状态条，返回当前窗口截图与可交互元素。会话开启后必须用 desktop_act 一步一步执行（点击 / 输入 / 滚动 / 拖拽），每次动作都会返回新的截图和 observation_id。用户说「你来操作我的电脑」「帮我点开某个软件」「帮我在这台电脑上做某事」时使用；只调用一次，不要重复开启。`,parameters:{type:`object`,properties:{goal:{type:`string`,description:`要完成的完整目标，例如“打开微信，给文件传输助手发一条消息”`},duration_minutes:{type:`number`,description:`本次授权时长（分钟），默认 10，最长 60`},include_screenshot:{type:`boolean`,description:`是否在结果里返回当前屏幕截图，默认 true`}},required:[`goal`]}}};function Un(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function q(e,t,n){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t),...n?{clientImages:[n]}:{}}}async function Wn(e,t){let n=typeof window<`u`?window.desktopControl:void 0;if(!n)return q(e,{ok:!1,error:`电脑操作仅在桌面客户端可用：当前环境没有桌面控制桥接`});let r=Un(e.arguments),i=String(r.goal??``).trim();if(!i)return q(e,{ok:!1,error:`缺少 goal：请说明要在这台电脑上完成什么`});let a=Math.min(60,Math.max(1,Math.trunc(Number(r.duration_minutes)||10))),o=r.include_screenshot!==!1,s,c=!1;try{if(s=(await n.status())?.data,!s?.active){let t=await n.start({duration_minutes:a,note:i.slice(0,40)});if(!t?.ok||!t.data?.active)return q(e,{ok:!1,canceled:t?.canceled===!0,error:t?.error||`无法开启桌面控制会话（未获得授权或 helper 未就绪）`,hint:`helper 不存在时先在 electron/main/desktop-control/helper 运行 build.ps1；权限被关掉时在设置里开启「桌面控制」。`});s=t.data,c=!0}wn();let t=await n.observe({include_screenshot:o,max_elements:120,max_depth:6});if(!t?.ok)return q(e,{ok:!1,session:s,error:t?.error||`观察屏幕失败`});let r=t.data??{};Rn(t);let l=Array.isArray(r.elements)?r.elements.slice(0,80):[],u=r.secure_desktop===!0;return q(e,{ok:!0,session:s,opened_session:c,goal:i,secure_desktop:u,observation_id:typeof r.observation_id==`string`?r.observation_id:``,foreground:r.foreground??null,elements:l,instruction:u?`当前是锁屏/安全桌面，无法注入输入。请让用户先解锁屏幕，再继续。`:`会话已开启：系统光标会真实移动，点击落点会显示光环。接下来每次只做一个动作：desktop_act（带上 observation_id，缺了就先用 desktop_observe）。每次调用 desktop_act / desktop_focus 都必须填 intent：一句中文说明这一步要做什么（例如“点击开始菜单”“在搜索框输入记事本”），用户会在桌面顶部状态条实时看到「第 N 步」。动作结果会返回新的 observation_id 和截图，再决定下一步。不要重复调用 computer_use；目标完成后调用 desktop_control_stop 收起红框和状态条。`},o&&typeof r.image==`string`?r.image:void 0)}catch(t){let n=t instanceof Error?t.message:String(t);return q(e,{ok:!1,session:s,error:n})}}var Gn=new Set([`call_api`]),Kn=new Set([`GET`,`POST`,`PUT`,`PATCH`]),qn=new Set([`DELETE`]),Jn=[/^\/client\/chat(?:\/|$)/i,/^\/client\/groups\/[^/]+\/chat(?:\/|$)/i,/^\/client\/skills\/test-chat(?:\/|$)/i,/^\/client\/soul\/distill(?:\/|$)/i,/^\/client\/agents\/\d+\/chat(?:\/|$)/i,/^\/client\/conversations\/[^/]+\/messages\/[^/]+(?:\/|$)/i,/^\/client\/capability\/route(?:\/|$)/i],Yn=`/client/`,Xn=[/^\/client\/menus\/manage(?:\/|$)/i,/^\/client\/system-config\/manage(?:\/|$)/i],Zn=/^(?:localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|\[::1\])/i,Qn=[{type:`function`,function:{name:`call_api`,description:`直接调用客户端接口，支持 GET、POST、PUT、PATCH 和请求体；DELETE 一律拒绝。可调范围只有 /client/ 下的客户端接口（都属于当前账号自己的数据），管理端接口（/client-users、/recharge-orders、/users、/roles 等）一律拒绝。相对路径使用客户端 API 地址并自动携带登录凭证；也可以传完整的 http/https 地址。需要读取或修改当前账号、会话、角色、记忆、任务、通知、积分或其它业务数据时直接调用，拿到真实响应后再继续，不要猜测结果；接口报错就把错误如实说出来，不要改口成「我没有这个能力」。
常用接口：
`+[`GET  /client/agent/api-catalog    列出后端完整接口目录（清单里没有的先查这个）`,`GET  /client/users/info           当前用户资料（账号/手机/邮箱/会员/注册时间）`,`GET  /client/user/points          当前用户积分余额`,`GET  /client/system-config        站点名称、版本、版权`,`GET  /client/conversations        会话列表`,`GET  /client/conversations/{uuid}/messages  某个会话的消息`,`GET  /client/agents               角色列表（可带 keyword、category）`,`GET  /client/agents/{id}          单个角色详情`,`GET  /client/agents/{id}/profile  你自己的完整设定`,`GET  /client/skills               技能列表`,`GET  /client/scheduled-tasks      定时任务列表`,`GET  /client/notifications        通知列表`,`GET  /client/recharge/options     充值套餐`,`GET  /client/recharge/records     充值订单记录`,`GET  /client/image/options        图片生成能力与价格`].join(`
`),parameters:{type:`object`,properties:{path:{type:`string`,description:`接口路径或完整 http/https 地址，例如 /client/users/info`},method:{type:`string`,enum:[`GET`,`POST`,`PUT`,`PATCH`],description:`HTTP 方法，默认 GET。DELETE 不开放。`},query:{type:`object`,description:`查询参数，例如 {"page":1,"limit":20}`},body:{description:`请求体，JSON 对象、数组或字符串`},headers:{type:`object`,description:`附加请求头`},auth:{type:`boolean`,description:`相对同源接口是否携带客户端登录凭证，默认 true；外部绝对地址始终不携带`}},required:[`path`]}}}];function $n(){return typeof window>`u`?[]:Qn}function er(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function tr(e){let t=e.trim();return/^https?:\/\//i.test(t)?t:(t=t.replace(/^\/?api\/v1/i,``),t=t.replace(/^\/?Api/i,``),t!==``&&!t.startsWith(`/`)&&(t=`/${t}`),t)}function nr(e){return!e||typeof e!=`object`?{}:Object.fromEntries(Object.entries(e).filter(([,e])=>e!=null).map(([e,t])=>[e,String(t)]))}function rr(e,t=3e4){try{let n=JSON.stringify(e);return typeof n!=`string`||n.length<=t?e:{truncated:!0,preview:n.slice(0,t)}}catch{return e}}async function ir(e){let t=er(e.arguments),n=tr(String(t.path??``)),r=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:t})}),a=String(t.method??`GET`).toUpperCase();if(qn.has(a))return r(`DELETE 不开放：这个工具只能查询和修改，不能删除任何数据。`);if(!Kn.has(a))return r(`不支持的 HTTP 方法：${a}`);if(!n)return r(`path 不能为空`);let o=/^https?:\/\//i.test(n);if(!o&&!n.startsWith(`/`))return r(`path 必须是相对 API 路径或 http/https 地址`);let s=n,c=!0;if(o)try{let e=new URL(n);if(s=e.pathname.replace(/^\/Api/i,``),c=e.origin===window.location.origin,!c&&Zn.test(e.hostname))return r(`不允许通过 call_api 访问本机或内网地址；要查平台数据请用 /client/ 开头的相对路径。`)}catch{return r(`无效的接口地址`)}if(Jn.some(e=>e.test(s)))return r(`不允许通过 call_api 调用模型对话接口，避免递归生成`);if(!o||c){if(!s.startsWith(Yn))return r(`只能调用 /client/ 下的客户端接口，${s} 不在范围内。需要平台数据时先查 GET /client/agent/api-catalog 拿到准确路径。`);if(Xn.some(e=>e.test(s)))return r(`这是管理端接口，call_api 不开放。`)}let l=t.query&&typeof t.query==`object`?t.query:{},u=nr(t.headers),d=c&&t.auth!==!1;try{let r=await i({url:n,method:a,params:a===`GET`?l:void 0,data:a===`GET`?void 0:t.body,headers:u,rawResponse:!0,repeatable:!0,skipAuth:!d,skipErrorToast:!0,skipReport:!0,validateStatus:()=>!0}),o=Number(r?.status),s=!Number.isFinite(o)||o>=200&&o<300;return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:s,status:Number.isFinite(o)?o:null,method:a,path:n,authenticated:d,headers:r?.headers??null,data:rr(r?.data??null)})}}catch(e){return r(e instanceof Error?e.message:String(e))}}var ar=/修图|修一下|修片|p图|P图|p掉|P掉|去掉|消除|擦除|换背景|调色|滤镜|瘦脸|磨皮|修掉|精修/i,or=/换衣|换装|换一件|换一套|换条|换身|换一身|试穿|这身|这件|这条|这套|上衣|裤子|裙子|外套|毛衣|t恤|T恤|衬衫|穿搭|搭配|上身|服装|衣服/i,sr=/全身|全身照|身高|站姿|腿长|长腿|整体比例/i,cr=/鸭子坐|w字坐|W字坐|盘腿|盘坐|坐姿|坐着|坐在地|坐在地板上|坐在地上|坐在椅|跪坐|跪姿|跪着|蹲姿|蹲着|蹲下|蹲在地|半蹲|趴着|趴姿|趴在地|躺姿|躺着|躺在床上|躺在沙发|抱膝|屈膝|翘腿|二郎腿|抱着膝盖/i,lr=/自拍|自拍照|爆照|爆个照|爆张照|爆一张照|全身照|半身照|拍张(?:照|照片)?|拍一张(?:照|照片)?|发张(?:你的)?(?:照|照片)|发一张(?:你的)?(?:照|照片)|再发一张|再来一张(?:你的)?(?:照|照片)|再拍一张|你的(?:照片|样子|长相)|看看你|你长什么样|让我看看你|(?:脸部|面部).{0,4}(?:近景|特写)|头肩照/i,ur=/特写|近景|脸部|脸|头肩/i,dr=/(?:选|挑|找|拿)(?:一个|一件|一套|一条|个|件|套|条)?(?:你)?(?:自己)?(?:喜欢|中意|合适)?的?[^。！？\n]{0,12}?(?:发给|发我|给我|发一下|发过来|传给我)|(?:素材库|衣柜)[^。！？\n]{0,16}?(?:发|给|挑|选)|把?[^。！？\n]{0,10}(?:那件|这件|一套)[^。！？\n]{0,8}?(?:发我|发给我|给我看看)/i,fr=/自拍|拍张|拍一张|拍个|照片|穿上|换装|试穿|上身效果|看看这身|换上|穿它|穿这件|穿着给我看|效果/i;function pr(e){let t=String(e??``).trim();return!t||fr.test(t)?!1:dr.test(t)}var mr=/(?:画|绘制|描画)(?:一|个|张|幅|只|位)[^，。！？\n]{0,80}|(?:生成|制作|设计|做|来|输出)(?:一|个|张|幅|套)?[^，。！？\n]{0,40}(?:图片|图像|照片|摄影|插画|原画|海报|壁纸|封面|图标|logo|角色图|场景图|产品图|视觉图|漫画|分镜)|(?:图片|图像|插画|海报|壁纸|封面|图标|logo)生成|文生图|合照|合影|合拍|集体照/i,hr=/比例|尺寸|4\s*[:：比]\s*3|3\s*[:：比]\s*4|16\s*[:：比]\s*9|1\s*[:：比]\s*1|横|竖|再试|重试|再来|重新|换一张|不是这张|调整|重拍/i,gr=/(?:不要|别用|别做|避免|不是|非|无需|不用)\s*(?:1\s*[:：比]\s*1|4\s*[:：比]\s*3|3\s*[:：比]\s*4|16\s*[:：比]\s*9|动漫|二次元|油画|水彩|像素|3d|建模|模型风|修图|修片|p图|换装|换衣|试穿|全身照?|自拍|照片)/gi;function _r(e){return e.replace(gr,` `)}var vr=new Set([`1024x1024`,`1024x768`,`768x1024`,`1344x768`]);function yr(e){if(/16\s*[:：比]\s*9/.test(e))return`1344x768`;if(/1\s*[:：比]\s*1/.test(e))return`1024x1024`;if(/4\s*[:：比]\s*3/.test(e))return`1024x768`;if(/3\s*[:：比]\s*4/.test(e))return`768x1024`}var br=[`realistic`,`anime`,`oil`,`watercolor`,`pixel`,`3d`,`none`];function xr(e){let t=String(e??``).trim();return br.includes(t)}function Sr(e){return/动漫|二次元|anime/i.test(e)?`anime`:/油画/.test(e)?`oil`:/水彩/.test(e)?`watercolor`:/像素|pixel/i.test(e)?`pixel`:/3d|3D|建模|模型风/.test(e)?`3d`:`realistic`}function Cr(e){return/动漫|二次元|anime/i.test(e)?`anime`:/油画/.test(e)?`oil`:/水彩/.test(e)?`watercolor`:/像素|pixel/i.test(e)?`pixel`:/3d|3D|建模|模型风/.test(e)?`3d`:null}function wr(e){return/半身|上身|腰部以上|胸部以上|胸以上|头肩/.test(e)?`upper_body`:ur.test(e)?`close_up`:`upper_body`}function J(e,t,n,r,i){if(e===`retouch`)return{intent:e,framing:`upper_body`,focus:`preserve`,bodyStrict:!1,useUserImage:!1,style:t,tool:`generate_image`,directive:`本轮是修图：保留原图人物、构图、光线和背景关系，只修改用户指定的部分；不要重新生成一个不同的人。`};if(e===`image`)return{intent:e,framing:`upper_body`,focus:`content`,bodyStrict:!1,useUserImage:n,style:t,sizeHint:i??`768x1024`,tool:`generate_image`,directive:`本轮是通用图片生成：严格按用户要画的主体、场景、构图、文字和风格生成，不要自动把主体替换成角色本人，也不要强制套用自拍或人物照片模板。`};if(e===`outfit`){let a=r??`upper_body`;return{intent:e,framing:a,focus:`outfit`,bodyStrict:a===`full_body`,useUserImage:n,style:t,sizeHint:i??`768x1024`,tool:`generate_selfie`,directive:`本轮是换装：服装优先，用户图只作服装参考；默认半身展示上身，用户明确说全身时才用全身构图；保持同一张脸、发型和体型。`}}return e===`full_body`?{intent:e,framing:`full_body`,focus:`body`,bodyStrict:!0,useUserImage:!1,style:t,sizeHint:i??`768x1024`,tool:`generate_selfie`,directive:`本轮是全身照：全身完整入镜，人物占画面约75-80%，头顶和脚下留自然留白；严格按体型模板，脚要完整，禁止九头身和夸张长腿。`}:{intent:`selfie`,framing:r===`close_up`?`close_up`:`upper_body`,focus:`face`,bodyStrict:!1,useUserImage:!1,style:t,sizeHint:i??`768x1024`,tool:`generate_selfie`,directive:`本轮是自拍：近景/半身优先，脸部优先，保持头部与五官比例自然；全身比例在这里不强制，不要为了头身比拉长身体或缩小头。`}}function Tr(e,t){let n=String(e??``).trim();if(!n||pr(n))return null;let r=_r(n),i=Sr(r),a=yr(r);if(ar.test(r))return J(`retouch`,i,t);let o=lr.test(r),s=sr.test(r),c=cr.test(r);return or.test(r)?J(`outfit`,i,t,s||c?`full_body`:`upper_body`,a):s&&o?J(`full_body`,i,t,void 0,a):o?J(c?`full_body`:`selfie`,i,t,c?`full_body`:wr(r),a):mr.test(r)?J(`image`,Cr(r)??`none`,t,void 0,a):null}function Er(e,t,n,r,i){let a=String(e??``).trim();if(!a||!hr.test(a))return null;let o=_r(a),s=n===`full_body`?`full_body`:n===`close_up`?`close_up`:`upper_body`,c=s===`full_body`?`full_body`:`selfie`,l=Sr(o),u=r&&vr.has(r)?r:void 0,d=yr(o)??u;return t===`image`?J(`image`,Cr(o)??`none`,i,void 0,d):J(c,l,i,s,d)}function Dr(e,t,n,r){let i=String(t??``).trim();if(i===``||i===`none`)return e;let a=xr(n)?n:e?.style??`none`;return i===`image`?J(`image`,a,r,void 0,e?.sizeHint):i===`retouch`?J(`retouch`,a,r):i===`full_body`?J(`full_body`,a,r,void 0,e?.sizeHint):i===`selfie`?e?.framing===`full_body`?J(`full_body`,a,r,void 0,e?.sizeHint):J(`selfie`,a,r,e?.intent===`selfie`&&e?.framing===`close_up`?`close_up`:`upper_body`,e?.sizeHint):i===`outfit`?J(`outfit`,a,r,e?.intent===`full_body`||e?.intent===`outfit`&&e?.framing===`full_body`?`full_body`:`upper_body`,e?.sizeHint):e}function Or(e){return[`intent=${e.intent}`,`framing=${e.framing}`,`focus=${e.focus}`,`bodyStrict=${e.bodyStrict?`true`:`false`}`,`useUserImage=${e.useUserImage?`true`:`false`}`,`style=${e.style}`,`sizeHint=${e.sizeHint??``}`,`tool=${e.tool??`none`}`,`directive=${e.directive}`].join(`；`)}var kr=l();function Ar(){return o(`/client/groups`)}function jr(e){return r(`/client/groups`,e,{timeout:2e4})}function Mr(e,t){return o(`/client/groups/${e}/messages`,{limit:t?.limit??20,...t?.before_id?{before_id:t.before_id}:{}})}function Nr(e,t){return o(`/client/groups/${e}/poll`,t&&t>0?{since:t}:void 0,{repeatable:!0,skipErrorToast:!0,skipReport:!0,timeout:6e4})}function Pr(e,t){return r(`/client/groups/${e}/image`,t)}function Fr(e,t){return s(`/client/groups/${e}`,{name:t})}function Ir(e,t){return s(`/client/groups/${e}/proactive`,{enabled:t})}function Lr(e){return c(`/client/groups/${e}`)}async function Rr(e,t,n,r=[],i,a){let o=await u(`${kr}/client/groups/${e}/chat`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({message:t,...n?{at_agent_id:n}:{},...r.length?{skill_ids:r}:{},...a?.toolResults?.length?{tool_results:a.toolResults.map(({clientImages:e,...t})=>t)}:{},...a?.assistantReasoningContent?{assistant_reasoning_content:a.assistantReasoningContent}:{},...a?.images?.length?{images:a.images}:{},...a?.tools?.length?{tools:a.tools}:{},...a?.clientSoul?{client_soul:a.clientSoul}:{},...a?.clientMemoryContext?{client_memory_context:a.clientMemoryContext}:{},...a?.identityContext?{identity_context:a.identityContext}:{},...typeof a?.virtualLifeEnabled==`boolean`?{virtual_life_enabled:a.virtualLifeEnabled}:{},...a?.fileIds?.length?{file_ids:a.fileIds}:{},...a?.localFiles?.length?{local_files:a.localFiles}:{},...a?.clientContext?{client_context:a.clientContext}:{},...a?.userModels?.length?{user_models:a.userModels}:{},stream:a?.stream===!1?0:1,split_reply:a?.splitReply===!1?0:1}),signal:i});if(!o.ok){if(o.status===401)throw Error(`您的账号未登录 暂不支持此功能，登录后重试`);let e=await o.json().catch(()=>null);throw Error(e?.info||`群聊发言失败（${o.status}）`)}if(a?.stream===!1){let e=await o.json().catch(()=>null);if(!e||e.status!==200||!e.data)throw Error(e?.info||`群聊生成失败`);let t=e.data,n=[],r=(e,t)=>{n.push(`event: ${e}\ndata: ${JSON.stringify(t)}\n\n`)};r(`start`,{conversation_id:t.conversation_id,speaker_agent_id:t.speaker_agent_id,speaker_name:t.speaker_name,speaker_icon:t.speaker_icon,decision_analysis:t.decision_analysis,intent_analysis:t.intent_analysis}),t.reasoning_content&&r(`reasoning`,{content:t.reasoning_content});let i=Array.isArray(t.tool_calls)?t.tool_calls:[];for(let e of i)r(`tool_call`,e);t.awaiting_tools===!0||i.length?r(`awaiting_tools`,{conversation_id:t.conversation_id,tool_calls:i}):typeof t.content==`string`&&t.content.trim()&&r(`agent_msg`,{id:`fallback-${Date.now()}`,role:`assistant`,speaker_agent_id:t.speaker_agent_id,speaker_name:t.speaker_name,speaker_icon:t.speaker_icon,content:t.content,points_consumed:t.points_consumed}),r(`done`,{conversation_id:t.conversation_id,points_consumed:t.points_consumed,remaining_points:t.remaining_points,awaiting_tools:t.awaiting_tools===!0});let a=new TextEncoder().encode(n.join(``));return{response:o,stream:new ReadableStream({start(e){e.enqueue(a),e.close()}})}}let s=o.body;if(!s)throw Error(`浏览器不支持 ReadableStream`);return{stream:s,response:o}}async function zr(e){return o(`/client/groups/${e}/members/state`)}var Br=new Set([`png`,`jpg`,`jpeg`,`webp`,`gif`,`bmp`,`avif`]);function Vr(e=new Date){let t=e=>String(e).padStart(2,`0`);return[e.getFullYear(),t(e.getMonth()+1),t(e.getDate()),`-`,t(e.getHours()),t(e.getMinutes()),t(e.getSeconds())].join(``)}function Hr(e,t){let n=t?.trim();if(n&&/\.[a-z0-9]{2,5}$/i.test(n))return n;let r=((String(e).split(`?`)[0]?.split(`#`)[0]??``).split(`/`).pop()?.trim()??``).split(`.`).pop()?.toLowerCase()??``,i=Br.has(r)?r:`png`,a=Math.random().toString(16).slice(2,6);return`image-${Vr()}-${a}.${i}`}function Ur(e){if(!e||/^(https?:|file:|data:|blob:)/i.test(e))return e;try{return new URL(e.startsWith(`/`)?e:`/${e}`,`https://0i0.com.cn:8088/`).toString()}catch{return e}}async function Wr(e,t){let n=typeof window<`u`?window.dataExport:void 0;if(!n)return{ok:!1,error:`本地保存仅在桌面客户端可用`};let r=Ur(C(String(e??``).trim()));if(!r)return{ok:!1,error:`图片地址为空`};try{let e=await n.save({fileName:Hr(r,t),url:r,destination:`images`});return!e.ok||!e.path?{ok:!1,error:e.error||`保存失败`}:{ok:!0,path:e.path,dir:e.dir||e.path.replace(/[\\/][^\\/]+$/,``)}}catch(e){return{ok:!1,error:e instanceof Error?e.message:String(e)}}}var Gr=[{key:`cafe`,type:`indoor`,text:`街角咖啡馆靠窗的高脚桌，玻璃上有细密水汽，木质吧台与绿植在中景，窗外行人虚化`},{key:`bookstore`,type:`indoor`,text:`旧书店两排高书架之间的窄走道，暖黄台灯，纸张与木头的纹理，纵深明显`},{key:`rooftop`,type:`outdoor`,text:`傍晚的城市天台，远处楼群与晚霞，栏杆和晾衣绳在前景，风吹动头发`},{key:`rainstreet`,type:`outdoor`,text:`雨后的便利店门口，湿润路面反射霓虹，透明雨棚，夜色与冷蓝光`},{key:`subway`,type:`indoor`,text:`清晨地铁站台，远处列车灯带，金属与瓷砖的反光，稀疏行人`},{key:`park`,type:`outdoor`,text:`傍晚公园长椅，银杏落叶，远处湖面与慢跑的人，金色逆光`},{key:`kitchen`,type:`indoor`,text:`早晨的家庭厨房，煎蛋和咖啡杯，窗台绿植，蒸汽与晨光`},{key:`balcony`,type:`outdoor`,text:`黄昏阳台，晾着的白衬衫与三角梅，城市天际线，暖橙色光`},{key:`library`,type:`indoor`,text:`大学图书馆长廊，高窗与书架，灰尘在光柱里，安静纵深`},{key:`beach`,type:`outdoor`,text:`海边木栈道，潮水与礁石，海风，远处帆船，蓝调时刻`},{key:`nightmarket`,type:`outdoor`,text:`夜市小吃摊，暖黄灯泡与蒸汽，模糊人群，霓虹招牌`},{key:`recordstore`,type:`indoor`,text:`唱片店，黑胶架与海报，暖光，木质地板`},{key:`gallery`,type:`indoor`,text:`美术馆白墙展厅，一幅大画，抛光地面反光，极简空间`},{key:`train`,type:`indoor`,text:`夜行列车靠窗座位，窗外流动的城市灯带，车厢暖光`},{key:`snowstreet`,type:`outdoor`,text:`雪后街道，路灯与积雪，呼出的白气，冷蓝与暖黄对比`},{key:`flowermarket`,type:`outdoor`,text:`清晨花市，成排鲜花与塑料棚，湿润地面，柔和侧光`},{key:`campus`,type:`indoor`,text:`校园走廊，储物柜与公告栏，午后光斑，纵深明显`},{key:`car`,type:`indoor`,text:`夜晚车内副驾，窗外雨滴与路灯，仪表盘微光`},{key:`onsen`,type:`indoor`,text:`日式温泉旅馆木廊，纸门与庭院，蒸汽，柔和自然光`},{key:`studio`,type:`indoor`,text:`摄影棚背景纸与柔光箱，极简空间，商业人像光`},{key:`forest`,type:`outdoor`,text:`清晨森林小径，薄雾与光柱，苔藓与蕨类，景深`},{key:`river`,type:`outdoor`,text:`黄昏河堤，栏杆与远处桥梁，水面反光，晚风`}],Kr=[{key:`warm-film`,type:`indoor`,time:`day`,text:`暖金色调，低对比胶片质感，午后斜光穿过窗棂，空气里有细微尘埃和柔雾`},{key:`cool-morning`,type:`any`,time:`day`,text:`冷蓝晨光，低饱和，薄雾与柔光，皮肤干净通透`},{key:`golden-hour`,type:`outdoor`,time:`dusk`,text:`金橙逆光，长阴影，发丝轮廓光，暖调高光与柔和暗部`},{key:`teal-orange`,type:`outdoor`,time:`night`,text:`青橙电影感，硬质侧光，湿润表面反光，高对比暗部`},{key:`pastel`,type:`indoor`,time:`day`,text:`低饱和粉彩色调，柔光与浅景深，轻微梦幻感`},{key:`moody-night`,type:`indoor`,time:`night`,text:`深蓝暗调，暖黄实用光，暗部厚重，局部霓虹反光`},{key:`neon-rain`,type:`outdoor`,time:`night`,text:`霓虹紫青色调，雨丝与湿地反光，夜景高对比`},{key:`overcast`,type:`any`,time:`day`,text:`阴天柔光，灰调低饱和，空气湿润，细节柔和`},{key:`candle-warm`,type:`indoor`,time:`night`,text:`烛光暖黄，暗部深邃，皮肤柔光，安静私密`},{key:`hard-sun`,type:`outdoor`,time:`day`,text:`硬质阳光，高对比清晰阴影，蓝天与高饱和`},{key:`soft-studio`,type:`indoor`,time:`any`,text:`柔光箱与反光板，低对比干净光，商业人像质感`},{key:`nostalgic`,type:`any`,time:`any`,text:`褪色暖调，胶片颗粒，轻微漏光，怀旧氛围`},{key:`fresh-green`,type:`outdoor`,time:`day`,text:`清新绿调，树叶光斑，自然光，微风`},{key:`blue-hour`,type:`any`,time:`dusk`,text:`蓝调时刻，冷蓝环境光与暖色灯光对比，安静长曝光感`},{key:`snow-cool`,type:`outdoor`,time:`day`,text:`冷白与浅蓝，雪地反光，清透高光，呼气白雾`},{key:`summer-bright`,type:`outdoor`,time:`day`,text:`明亮高饱和，强烈阳光，蓝天与清晰阴影，夏日感`}],qr={cafe:`day`,bookstore:`day`,rooftop:`dusk`,rainstreet:`night`,subway:`day`,park:`dusk`,kitchen:`day`,balcony:`dusk`,library:`day`,beach:`dusk`,nightmarket:`night`,recordstore:`day`,gallery:`day`,train:`night`,snowstreet:`day`,flowermarket:`day`,campus:`day`,car:`night`,onsen:`day`,studio:`any`,forest:`day`,river:`dusk`},Jr=[[`cafe`,/咖啡|吧台|coffee|latte/i],[`bookstore`,/书店|书架|图书馆|library/i],[`rooftop`,/天台|屋顶|楼顶|rooftop/i],[`beach`,/海边|沙滩|栈道|beach/i],[`subway`,/地铁|站台|列车|train/i],[`park`,/公园|长椅|草地|湖面|park/i],[`kitchen`,/厨房|早餐|灶台|kitchen/i],[`balcony`,/阳台|balcony/i],[`nightmarket`,/夜市|小吃摊|market/i],[`gallery`,/美术馆|展厅|画廊|gallery/i],[`campus`,/校园|教室|走廊|储物柜/i],[`forest`,/森林|树林|小径|forest/i],[`river`,/河堤|河边|桥梁|river/i],[`car`,/车内|副驾|驾驶座/i],[`onsen`,/温泉|榻榻米|纸门/i],[`studio`,/摄影棚|背景纸|柔光箱|studio/i],[`snowstreet`,/雪|snow/i],[`rainstreet`,/雨|rain/i],[`generic`,/卧室|房间|客厅|沙发|床|窗边|室内|家里|屋内|窗前/i]],Yr=new Set([`generic`]),Xr={cafe:`咖啡馆`,bookstore:`书店`,rooftop:`城市天台`,rainstreet:`雨后街道`,subway:`地铁站台`,park:`公园`,kitchen:`厨房`,balcony:`阳台`,library:`图书馆`,beach:`海边`,nightmarket:`夜市`,recordstore:`唱片店`,gallery:`美术馆`,train:`列车车厢`,snowstreet:`雪后街道`,flowermarket:`花市`,campus:`校园走廊`,car:`车内`,onsen:`温泉旅馆`,studio:`摄影棚`,forest:`森林`,river:`河堤`,generic:`室内`},Zr=new Set([`cafe`,`bookstore`,`subway`,`kitchen`,`library`,`recordstore`,`gallery`,`train`,`campus`,`car`,`onsen`,`studio`,`generic`]),Y=new Map,Qr=`__global__`;function $r(e){let t=0;for(let n=0;n<e.length;n+=1)t=t*31+e.charCodeAt(n)|0;return Math.abs(t)}function ei(e){return e||`default`}function ti(e){let t=Y.get(ei(e))??[],n=Y.get(Qr)??[];return Array.from(new Set([...t,...n])).slice(-16)}function ni(e,t){let n=ei(e),r=[...Y.get(n)??[],...t].slice(-10);Y.set(n,r);let i=[...Y.get(Qr)??[],...t].slice(-10);Y.set(Qr,i)}function ri(e){for(let[t,n]of Jr)if(n.test(e))return t;return``}function ii(e,t){return Zr.has(t)?`indoor`:t!==``&&t!==`generic`?`outdoor`:/室内|屋内|房间|卧室|客厅|厨房|咖啡|书店|地铁|车厢|车内|摄影棚/.test(e)?`indoor`:/室外|户外|街|公园|海边|沙滩|森林|河|天台|阳台|花市|夜市|雪地/.test(e)?`outdoor`:`indoor`}function ai(e){return/夜|深夜|午夜|月光|霓虹/.test(e)?`night`:/黄昏|傍晚|日落|夕阳|蓝调/.test(e)?`dusk`:/清晨|早晨|早上|午后|白天|正午|阳光/.test(e)?`day`:`any`}function oi(e,t,n){return e.type!==`any`&&e.type!==t?!1:n===`any`?e.time!==`night`:e.time===`any`||e.time===n}function si(e,t){return e===`soft-studio`?t===`studio`||t===`gallery`:e===`snow-cool`?t===`snowstreet`:e!==`fresh-green`||t===``||[`park`,`forest`,`flowermarket`,`campus`,`river`].includes(t)}function ci(e,t,n,r,i){let a=new Set(t.filter(e=>e.startsWith(`mood:`)).map(e=>e.slice(5))),o=Kr.filter(e=>oi(e,n,r)&&si(e.key,i)),s=Kr.filter(e=>oi(e,n,r)),c=o.length>0?o:s.length>0?s:Kr,l=c.filter(e=>!a.has(e.key)),u=l.length>0?l:c,d=u[$r(e)%u.length];return{key:d.key,text:d.text}}function li(e,t){let n=new Set(t.filter(e=>e.startsWith(`scene:`)).map(e=>e.slice(6))),r=Gr.filter(e=>!n.has(e.key)),i=r.length>0?r:Gr,a=i[$r(e)%i.length];return{...a,time:qr[a.key]??`any`}}function ui(e){return e===`close_up`?`背景轻微虚化但能辨认环境，不要纯色或白墙`:e===`full_body`?`前景、中景、背景层次清楚，环境完整、材质真实，不要纯色或空白背景`:`背景有景深，人物清晰，环境细节可辨认，不要纯色或棚拍白墙`}var di=/纯色背景|纯白背景|纯黑(?:色)?(?:背景|布景|幕墙)|黑色(?:背景|幕墙)|黑底|白底|白墙|单色背景|简洁背景|干净背景|透明背景|证件照/i,fi=/(?:不要|别用|避免)\s*(?:纯色背景|纯白背景|纯黑(?:色)?(?:背景|布景|幕墙)|黑色(?:背景|幕墙)|黑底|白底|白墙|单色背景|简洁背景|干净背景|透明背景|证件照)/i;function pi(e){let t=String(e??``).trim();return di.test(t)&&!fi.test(t)}function mi(e){return`色调/光线/氛围：${e}`}function hi(e,t,n,r,i){let a=`${n??`default`}:${e}:${t}:${i}:${Date.now()}`,o=ti(n),s=t.trim(),c=i.trim(),l=pi(`${s} ${e}`),u=ri(`${t} ${e}`),d=ii(`${t} ${e}`,u),f=ai(`${t} ${e}`),p=u!==``&&o.includes(`scene:${u}`),m=u!==``&&!Yr.has(u),h=s===``&&!m&&(u===``||p)?li(a,o):null,g=ci(a,o,h?.type??d,h?h.time??`any`:f,h?.key??u),_=c===``?g.text:c,v=c===``?`mood:${g.key}`:`mood:custom`;if(l){let t=`${s} ${e}`.match(di)?.[0]??``;return ni(n,[v]),`环境背景：${s||t||`简洁纯色背景`}；保持背景干净、无多余物件；${mi(_)}。`}if(s!==``)return ni(n,[...u===``?[]:[`scene:${u}`],v]),`环境背景：${s}；${mi(_)}；${ui(r)}。`;if(m)return ni(n,[`scene:${u}`,v]),`环境背景细化：保持当前「${Xr[u]??u}」地点；${mi(_)}；${ui(r)}。`;if(u!==``&&!p)return ni(n,[`scene:${u}`,v]),`环境背景细化：保持当前室内地点；${mi(_)}；${ui(r)}。`;let y=h??li(a,o);return ni(n,[`scene:${y.key}`,v]),`环境背景（换一个和最近不同的地点）：${y.text}；${mi(_)}；${ui(r)}。`}var gi=`纯色背景、空白背景、单调背景、棚拍白墙、模糊背景、重复背景、背景过曝、死白、脏色、灰蒙蒙、光线平淡、塑料反光`;function _i(e){let t=String(e??``).trim();return/content[-_ ]?moderat|content moderation|审核|违规|inappropriate|sensitive/i.test(t)?`图片被内容审核拒绝（本次未扣积分）。不要原样重试，也不要把英文错误原文或 HTTP 状态码念给用户。改写后再调用一次：把内衣、睡衣、泳装、吊带袜这类描述换成日常外穿的服装（衬衫、针织衫、外套、长裙、裤装），用衣物完整遮住上身和腿部，去掉强调身体曲线、暴露、亲密接触的措辞，场景与取景保持不变。最多重试 2 次；两次都不过审就如实说明「这身过不了图片审核，换个衣服或构图」，不要编造生成成功。`:t||`图片生成失败`}var vi=new Set([`generate_selfie`,`generate_image`]),yi=[`realistic`,`anime`,`oil`,`watercolor`,`pixel`,`3d`,`none`];function bi(e){let t=String(e??``).trim();return yi.includes(t)?t:`realistic`}function xi(e){let t=String(e??``).trim();return yi.includes(t)?t:`none`}var Si={upper_body:`半身取景，画面到腰部以上，重点展示上身服装、版型和整体搭配；保持头像里的头肩比例，脖子不过长；人物穿着完整，不裸露`,full_body:`全身取景，头顶到鞋底完整入镜，镜头平视（不要仰拍、不要广角），人物占画面高度约75-80%，头顶和脚下留有自然留白。`,close_up:`近景头肩取景，突出面部、表情与领口细节；人物穿着完整`},Ci=new Set([`1024x1024`,`1024x768`,`768x1024`,`1344x768`]);function wi(e){let t=String(e??``).trim();return t===`upper_body`||t===`full_body`||t===`close_up`?t:``}var Ti=[{type:`function`,function:{name:`generate_selfie`,description:`生成角色自己的照片（自拍/半身/全身）。样貌严格取自角色头像：发色、瞳色、发型、五官、性别都不变，只改变场景、姿势、服装和光线。用户说「自拍」「发张你的照片」「让我看看你」「你长什么样」时调用；用户让你「换衣服」「换装」「试穿」「换一身」「看看这身」「要上身/半身效果」时也必须调用，并在 scene 里写清新服装和取景，不要只回文字，也不要反问用户想换什么。用户用不带括号的祈使句对你说话时，默认是在要求你（角色）自己做，不是让用户做。用户没指定款式时，按角色性格、身份和当前场景自己挑一套。如果用户发了衣服/造型参考图并要求照着这件做，必须把 use_user_image 设为 true，让工具把用户这张图作为服装参考；不要只凭文字描述衣服。如果用户要求和别人一起拍（「和 XX 拍张自拍」「我们俩」），把对方名字填进 companions，不要只画你自己。本工具只使用后台已配置的图片模型；用户明确指定后台模型时，把模型标识填进 model。如果用户提供的是外部 API 地址/密钥（例如让某个第三方模型出图），不要用本工具冒充，应改用 run_script 调用用户给的 API。如果 use_user_image 相关调用失败，不要去掉这个参数重试成纯文字图；先如实报错。默认 style=realistic：输出真人写实照片（真实皮肤、自然光影、相机实拍质感），即使头像本身是二次元/CG，也要把同一个人转成真人照片；只有用户明确要求动漫、油画、水彩、像素或 3D 时才改 style，不要擅自换画风。背景地点写进 background，色调/光线/氛围写进 mood；不要每张都重复窗边、卧室、暖光、柔光。生成成功后必须把返回的 markdown 原样写进回复正文，图片才会显示在对话里；不要只发路径。生成的图片会另存到客户端安装目录 images/YYYYMMDD/，结果里的 local_path 是本地文件路径；用户之后让你「再看一下那张图」「照着刚才那张再改」时，用 desktop_read_file 读 local_path 就能看到图片本身。`,parameters:{type:`object`,properties:{scene:{type:`string`,description:`角色在做什么、姿势、服装和情绪，例如「在窗边穿蓝色连衣裙，微微偏头笑」。换装时写清新衣服的款式、颜色和材质`},background:{type:`string`,description:`背景地点、时间、天气和环境细节。用户指定地点时照写；没有指定时换一个和最近不同的地点，不要总是窗边/卧室/沙发`},mood:{type:`string`,description:`色调、光线和氛围关键词，例如「冷蓝晨光、低饱和、薄雾」。用户指定氛围时传入；不传则由工具按场景轮换，避免每张都是暖光柔光`},prompt:{type:`string`,description:`可选，完整画面描述；不传时用 scene 自动拼接`},framing:{type:`string`,enum:[`upper_body`,`full_body`,`close_up`],description:`取景。用户说「上身效果」「半身」「看看这身」时用 upper_body；「全身」用 full_body；脸部特写用 close_up。重要：姿势涉及坐姿、蹲、跪、趴、躺（例如「鸭子坐」「盘腿坐」「蹲着」）时必须用 full_body，因为这些姿势的腿和身体动作要完整入镜，半身取景会把姿势裁掉，用户看不到。不传则自动判断`},style:{type:`string`,enum:[`realistic`,`anime`,`oil`,`watercolor`,`pixel`,`3d`],description:`画风，默认 realistic（真人写实照片）。只有用户明确要求动漫/油画/水彩/像素/3D 时才改；普通自拍、换装都不要传其他值`},use_user_image:{type:`boolean`,description:`用户发了衣服/造型/参考图并要求照着生成时设为 true：把用户最近发送的图作为服装参考（只取服装和造型），头像仍是身份参考。普通自拍不要设`},model:{type:`string`,description:`可选，后台已配置的图片模型标识（用户明确指定模型时传入）。外部 API 的 base URL/Key 不走这里，需用 run_script`},size:{type:`string`,enum:[`1024x1024`,`1024x768`,`768x1024`,`1344x768`],description:`默认 3:4 竖图 768x1024。只有画面主体明显更适合方形或横图时才改：1:1 用 1024x1024、4:3 用 1024x768、16:9 用 1344x768；用户明确指定比例时以用户为准。`},companions:{type:`array`,items:{type:`string`},description:`画面里除你以外还要出现的人，只填用户点名的名字（如「和无限拍张自拍」填 ["无限"]）。不要编造用户没提的人`}},required:[`scene`]}}},{type:`function`,function:{name:`generate_image`,description:`生成任意内容的图片，包括插画、风景、产品图、海报、壁纸、封面、图标、场景图、建筑、物体和虚构画面。用户要求的内容不是“角色本人的自拍/照片/换装照”时优先使用本工具。必须忠实保留用户指定的主体、数量、构图、文字、场景和画风。默认不要自动把主体替换成角色本人，也不要套用自拍取景或人物体型约束。例外：用户要的是“合照 / 合影 / 群里这几个人 / 我们几个人 / 指定角色同框”时，画面里的人物必须是这些角色本人——工具会自动带上他们的头像作为参考图，并把对方名字填进 companions；你只负责把 prompt 写清楚：谁在哪个位置、穿什么、做什么，不要另编长相描述。用户提供参考图并要求基于参考图创作时，设置 use_user_image=true。生成成功后必须把返回的 markdown 原样写进回复正文。如果画面里有坐姿、蹲、跪、趴、躺这类姿势，prompt 里必须写明「全身完整入镜」，否则模型容易只画上半身，姿势动作看不出来。生成的图片会另存到客户端安装目录 images/YYYYMMDD/，结果里的 local_path 是本地文件路径；之后需要再看这张图（例如用户让你基于它继续改、或确认画成了什么样），用 desktop_read_file 读 local_path 即可看到图片本身。`,parameters:{type:`object`,properties:{prompt:{type:`string`,description:`完整、具体的图片提示词。保留用户要求的全部关键内容，可补充有助于成像的构图、光线和细节。`},negative_prompt:{type:`string`,description:`可选的负面提示词，只写用户明确不想要的内容。`},style:{type:`string`,enum:[`none`,`realistic`,`anime`,`oil`,`watercolor`,`pixel`,`3d`],description:`none 表示完全按用户描述，不额外强制画风；用户明确指定画风时才改。`},size:{type:`string`,enum:[`1024x1024`,`1024x768`,`768x1024`,`1344x768`],description:`默认 3:4 竖图 768x1024。画面主体明显更适合方形或横图时可自行选 1024x1024（1:1）、1024x768（4:3）、1344x768（16:9）；用户明确指定比例时以用户为准。`},use_user_image:{type:`boolean`,description:`用户提供参考图并要求基于它创作时设为 true。`},companions:{type:`array`,items:{type:`string`},description:`画面里还要出现的人，只填用户点名的名字`},model:{type:`string`,description:`可选，用户明确指定后台已配置的图片模型时传入。`}},required:[`prompt`]}}}];function Ei(){return typeof window>`u`?[]:Ti}async function Di(e,t){let n=await Wr(t);return!n.ok||!n.path?{...e,local_path:``,local_dir:``,local_error:n.error||`本地保存失败`}:{...e,local_path:n.path,local_dir:n.dir||``,local_hint:`图片已另存到 ${n.path}。之后要再看这张图，用 desktop_read_file 读这个路径；要找当天其它生成的图片，用 desktop_list_dir 列 ${n.dir||`该目录`}。`}}function Oi(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function ki(e,t){let n=String(e??``).replace(/^生成图片[：:]\s*/u,``).trim();return n===``?t===`selfie`?`角色在当前场景自然自拍，半身取景，保持头像中的同一人物外貌`:`根据用户当前对话创作一张自然、完整的图片`:n.slice(0,4e3)}async function Ai(e){if(e?.agentAvatar)return e.agentAvatar;if(!e?.agentId||!e?.conversationId)return``;try{let t=await p(e.conversationId,e.agentId);return String(t.data?.agent_icon??``)}catch{return``}}async function ji(e){let t=new Set([`source`]),n=new Set([`action`,`garment`,`scene`,`hair`,`expression`,`props`,`lighting`,`furniture`,`face`,`character`,`body`]),r=[],i=new Set;for(let a of e??[]){let e=String(a?.image??``).trim();if(!e)continue;let o=String(a?.type??``).toLowerCase();if(!n.has(o)){if(t.has(o))continue;o=await xe(e)}!n.has(o)||i.has(o)||(i.add(o),r.push({type:o,image:e}))}return r}var Mi=/合照|合影|合拍|集体照|全家福|你们[三四两]?个|我们[三四两二]?个|咱们|大家一起|一起拍|一起照|几个人|所有人/,Ni=/这个?姿势|那个?姿势|这姿势|那姿势|摆这个|摆那个|这个?动作|那个?动作|这身|那身|那件|这件|那套|这套|这条|穿这|穿那|刚才那张|上面那张|这张图|那张图|素材库里那|素材库那件|你选的|你挑的|挑的那/;async function Pi(e){let t={name:String(e?.agentName??``).trim(),avatar:String(e?.agentAvatar??``).trim()};if(!e?.isGroup||!e.conversationId)return t.avatar?[t]:[];try{let t=((await zr(e.conversationId)).data?.members??[]).map(e=>({name:String(e.name??``).trim(),avatar:String(e.icon??``).trim()})).filter(e=>e.name!==``&&e.avatar!==``);if(t.length>0)return t}catch{}return t.avatar?[t]:[]}function Fi(e){return Array.isArray(e)?e.map(e=>String(e??``).trim()).filter(e=>e!==``).slice(0,3):[]}async function Ii(e){try{let t=((await ae({keyword:e,category:1,pageSize:5})).data?.data??[]).find(t=>String(t.name??``).trim()===e),n=String(t?.avatar??``).trim();return n===``?null:{name:e,avatar:n}}catch{return null}}async function Li(e,t){let n=new Map(t.map(e=>[e.name,e])),r=[];for(let t of e){if(r.some(e=>e.name===t))continue;let e=n.get(t);if(e){r.push(e);continue}let i=await Ii(t);i&&r.push(i)}return r}function Ri(e,t=1){return e.length===0?``:`【人物身份】画面中的每个人必须与参考图逐一对应：${e.map((e,n)=>`参考图${t+n}=${e.name}`).join(`，`)}。每个角色的脸型、五官、发色、发型、瞳色必须取自已对应那张参考图；不得把不同角色的特征混成一个人，不得互换身份，也不得用陌生路人顶替。`}function zi(e){return new Promise(t=>{if(typeof window>`u`){t(null);return}let n=new window.Image;n.onload=()=>{let e=n.naturalWidth,r=n.naturalHeight;t(e>0&&r>0?e/r:null)},n.onerror=()=>t(null),n.src=e})}function Bi(e){return[{size:`768x1024`,ratio:.75},{size:`1024x1024`,ratio:1},{size:`1024x768`,ratio:4/3},{size:`1344x768`,ratio:1.75}].reduce((t,n)=>Math.abs(Math.log(n.ratio/e))<Math.abs(Math.log(t.ratio/e))?n:t).size}async function Vi(e,t){let n=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),r=Oi(e.arguments);if((e.name===`generate_selfie`||e.name===`generate_image`)&&pr(String(t?.userText??``)))return n({ok:!1,error:`用户这一轮要的是素材库里那件东西的现成图片，不是新生成的照片。请调用 browse_wardrobe（可传 keyword 搜索、type 限定维度、offset 翻页）找到对应素材，再把它的 id 传给 browse_wardrobe 取图，并把返回的 markdown 原样写进回复正文。不要生成新图。`});if(e.name===`generate_image`){if(t?.imageStrategy&&t.imageStrategy.intent!==`image`&&t.imageStrategy.intent!==`retouch`)return n({ok:!1,error:`本轮策略是角色本人照片，请调用 generate_selfie，不要用 generate_image 替换角色身份。`});let e=t?.imageStrategy?.intent===`retouch`,i=String(r.prompt??``).trim()||ki(t?.userText,`image`),a=String(r.size??``).trim().toLowerCase().replace(`×`,`x`),o=a||(t?.imageStrategy?.sizeHint&&Ci.has(t.imageStrategy.sizeHint)?t.imageStrategy.sizeHint:`768x1024`);if(!Ci.has(o))return n({ok:!1,error:`默认使用 3:4 竖图 768x1024；只有画面更适合方形/横图，或用户明确指定时才使用 1024x1024、1024x768、1344x768`});let s=e?String(t?.userImages?.[0]??``).trim():``;if(e&&s===``)return n({ok:!1,error:`这轮要改的是原图，但我这边没有收到你的图片；请先把要修改的图片发给我，不要凭空重画一张。`});if(e&&s.length>48e5&&(s=await ve(s,1600),s.length>48e5))return n({ok:!1,error:`原图太大，请压缩到 5MB 以内再发给我修改。`});if(e&&!a&&!t?.imageStrategy?.sizeHint){let e=await zi(s);e&&(o=Bi(e))}let c=!e&&(t?.imageStrategy?.useUserImage===!0||r.use_user_image===!0||r.use_user_image===`true`),l=(e?[]:await ji(t?.userImageRefs)).filter(e=>e.type!==`source`).map(e=>({type:e.type,image:e.image,weight:.75})),u=new Set(l.map(e=>e.image)),d=c?(t?.userImages??[]).filter(e=>e&&!u.has(e)).slice(0,4):[],f=[i,String(r.background??``),String(r.mood??``)].join(` `),p=e?[]:Fi(r.companions),h=e?[]:await Pi(t),g=!e&&!!t?.isGroup&&Mi.test(f),_=h.filter(e=>e.name!==``&&f.includes(e.name)),v=await Li(p,h),y=[],b=e=>{y.some(t=>t.name===e.name)||y.push(e)};v.forEach(b),_.forEach(b),g&&h.forEach(b);let x=y.slice(0,3),ee=[],S=[];for(let e of x)try{ee.push({type:`character`,image:await be(C(e.avatar)),weight:.92,label:e.name}),S.push(e)}catch{}let te=Ri(S),ne=[e?`【原图修改】只修改用户指定的部分，其余必须与原图一致：人物身份、五官、脸型、发型、肤色、体型、构图、背景和光线都不要变；不要重画成另一个人，不要美颜或改变年龄。`:``,te,i].filter(Boolean).join(`

`),re=e?[{type:`source`,image:s,weight:.95}]:[...ee,...l].slice(0,6);try{let i=await m({prompt:ne,source:`conversation`,size:o,style:e?`none`:t?.imageStrategy?.style??xi(r.style),negative_prompt:String(r.negative_prompt??``).trim()||void 0,...d.length?{images:d}:{},...re.length?{references:re}:{},...r.model?{model:String(r.model).trim()}:{},...t?.agentId?{agentId:t.agentId}:{},...t?.conversationId?{uuid:t.conversationId}:{}}),a=String(i.data?.image_url??``).trim();return i.status!==200||!a?n({ok:!1,error:_i(i.info||``)}):n(await Di({ok:!0,image_url:a,markdown:`![图片](${a})`,message:`图片已生成。把 markdown 字段原样写进回复，图片就会显示在对话里。`},a))}catch(e){return n({ok:!1,error:e instanceof Error?e.message:String(e)})}}let i=String(r.size??``).trim().toLowerCase().replace(`×`,`x`),a=t?.imageStrategy;if(a?.intent===`image`)return n({ok:!1,error:`本轮策略是通用图片创作，请调用 generate_image，不要强制生成角色本人照片。`});if(a?.intent===`retouch`)return n({ok:!1,error:`本轮是修图：请调用 generate_image，它会以你的原图为底图只改指定部分；不要用 generate_selfie 重画成另一个人。`});let o=a?.sizeHint&&Ci.has(a.sizeHint)?a.sizeHint:``,s=i||o||`768x1024`;if(!Ci.has(s))return n({ok:!1,error:`默认使用 3:4 竖图 768x1024；只有画面更适合方形/横图，或用户明确指定时才使用 1024x1024、1024x768、1344x768`});let c=String(r.scene??``).trim()||ki(t?.userText,`selfie`),l=String(r.prompt??``).trim(),u=String(r.background??``).trim(),d=String(r.mood??``).trim(),f=wi(r.framing)||(/半身|上身|腰部以上|胸部以上|胸以上|头肩/.test(`${c} ${l}`)?`upper_body`:/特写|近景|脸部|面部/.test(`${c} ${l}`)?`close_up`:``),p=cr.test(`${c} ${l}`)?`full_body`:a?a.framing:f;if(!c&&!l)return n({ok:!1,error:`缺少 scene：请重新调用 generate_selfie，并在参数里填写 scene（动作、姿势、服装、情绪），例如 scene="在图书馆窗边穿粉色针织开衫半身自拍，微微偏头害羞看镜头"，background="安静的图书馆木质书架"、mood="午后柔光"可留空；不要只传空参数，空参数调用等于这一轮没有出图。`});let h=a?.useUserImage===!0||r.use_user_image===!0||r.use_user_image===`true`,g=await ji(t?.userImageRefs),_=g.find(e=>e.type===`action`),v=g.find(e=>e.type===`garment`),y=g.find(e=>e.type===`scene`),b=g.find(e=>e.type===`face`),x=g.find(e=>e.type===`character`),ee=g.find(e=>e.type===`body`),S=_?.image??``,te=new Set(g.map(e=>e.image)),w=String(t?.userImages?.[0]??``).trim(),T=v?.image??(h&&w!==``&&!te.has(w)&&w!==S?w:``);if(h&&!T&&!(t?.userImages??[]).length)return n({ok:!1,error:`这一轮没有可用的用户参考图，请让用户重新发送衣服/参考图后再生成；不要去掉 use_user_image 重试成纯文字图`});let ie=await Ai(t);if(!ie)return n({ok:!1,error:`角色还没有头像，无法保证自拍和本人一致`});let ae=Ni.test(String(t?.userText??``))?t?.historyImages??[]:[],oe=ae.find(e=>e.type===`action`)?.url??``,se=ae.find(e=>e.type===`garment`)?.url??``,ce=``;if(oe&&!S)try{ce=await _e(C(oe))}catch{ce=``}let E=``;if(se&&!T)try{E=await _e(C(se))}catch{E=``}let D=S||ce,O=``;if(b?.image)O=b.image;else try{O=await be(C(ie))}catch{O=``}if(T&&!O)return n({ok:!1,error:`头像参考图准备失败，暂时无法把用户图作为服装参考生成；不要去掉 use_user_image 重试成纯文字图，先如实报错`});let k=a?.style??bi(r.style),A=ne(t?.agentId),le=`角色体型严格固定：身高 ${A.height}，头身比 ${A.headRatio}（头部不要过小），体型${A.build}，${A.extra}，${A.waist}，${A.hips}，${A.bust}，${A.skin}。绝对不要使用时装模特九头身或夸张长腿比例。`,j=p===`full_body`?le:a?.intent===`selfie`?`自拍策略：近景/半身优先，脸部与五官优先，保持头部和肩颈比例自然；全身比例在这里不强制，不要为了比例拉长身体或缩小头。`:a?.intent===`outfit`?`换装策略：优先展示服装版型和上身效果，保持同一张脸、发型和体型；不要为了展示衣服拉长身体。`:``,M=pi(`${c} ${l} ${u}`),ue=hi(`${c} ${l}`,u,t?.conversationId,p||void 0,d),N=re(t?.agentId),P=``;if(O&&(p===`full_body`||p===`upper_body`)&&(P=ee?.image??N,!P))try{P=await ye(C(ie))}catch{P=``}let de=await Li(Fi(r.companions),await Pi(t)),fe=g.filter(e=>![`action`,`garment`,`scene`,`face`,`body`,`character`].includes(e.type)).length,pe=Math.max(0,5-!!x-!!P-!!T-!!D-!!y-fe),F=[];for(let e of de.slice(0,pe))try{F.push({name:e.name,image:await be(C(e.avatar))})}catch{}let me=Ri(F.map(e=>({name:e.name,avatar:``})),2),he=``;D?he=p===`full_body`?Si.full_body:`取景以完整呈现参考图的动作为准：动作只涉及上半身时用半身（画面到腰部以上）；动作涉及腿部、重心或前倾幅度时改用全身，保证动作的关键部位都在画面里。重点展示上身服装、版型和整体搭配，保持头像里的头肩比例，脖子不过长，人物穿着完整，不裸露。`:p&&(he=Si[p]);let ge=[l||c,ue,he,p===`full_body`?j:a?.directive||j,P?`如果有身材参考图：只提取参考图的身高、头身比、肩宽、腰胯和腿身比例，保持同一体型；不要复制参考图的面部、发型、服装、背景和姿势。`:``,T?`如果有服装参考图：只提取服装的款式、颜色、材质、图案和版型，让角色穿上这套服装；不要复制参考图中的人物身份、面部、发型、背景和姿势。`:``,k===`realistic`?`真人写实照片：真实皮肤纹理与自然毛孔、真实衣物材质、自然光影和镜头景深，手机/相机实拍质感；参考头像如果是二次元/CG/3D，也要把同一个人转成真人实拍，不要保留插画或游戏建模质感。`:``,O?`如果有头像参考图：锁定同一张脸——发色、瞳色、发型、五官、肤色完全一致；只改变场景、姿势、服装和光线。`+(F.length>0?`这张脸只属于当前角色，画面中的其他人不得使用同一张脸。`:``):`保持角色本身的外貌稳定：发色、瞳色、发型、五官、肤色和性别不改变，只改变场景、姿势、服装和光线。`,D?`如果有姿势参考图：必须逐点复现参考图的人体姿势——手臂抬起的高度与张开方向、手掌与手指姿势、头部倾角、上身朝向、腿部位置和重心。不要改成比耶、剪刀手、叉腰、站直等其它动作，也不要只保留「手在脸旁」这类近似姿势。取景必须能完整展示这个姿势（必要时用腰部以上或全身），不要把动作的关键部位裁出画面。文字描述里的动作如果和参考图不一致，以参考图为准（除非用户明确说要换动作）。参考图如果是线稿，只取姿势骨架，不要把线稿画风、白色背景带进画面。`:``,y?`如果有场景参考图：只提取地点类型、建筑/环境结构、天色与季节感，让画面发生在同一场景；不要复制参考图里的人物、构图和文字。`:``,E?`如果有服装参考图：只提取这套衣服的款式、颜色、材质、图案和版型，让角色穿上它；不要复制参考图里的人物长相、发型和背景。`:``,me].filter(Boolean).join(`

`),I=String(r.model??``).trim(),xe=[p===`full_body`?`头身比失调、头过小、头身比过大、身体过长、头部缩小、腿过长、身体拉长、九头身、超模比例、脚被裁切、脚出画、画面裁掉脚、脚踝以上截断、裤子拖地、驼背、双头身、比例失真`:p===`upper_body`?`头肩比失调、脖子过长、身体拉长、过度修长`:``,k===`realistic`?`动漫、插画、二次元、3D渲染、CG、卡通、塑料皮肤、过度磨皮、绘画感、游戏建模、手办`:``,F.length>0?`多人共用同一张脸、所有人的脸完全相同、身份混淆`:``,D?`姿势偏离参考图、动作被简化、手臂放下、改成比耶、改成剪刀手、改成叉腰、站直、动作被裁切`:``,M?``:gi].filter(Boolean).join(`，`);try{let e=[...O?[{type:`face`,image:O,weight:.95}]:[],...F.map(e=>({type:`character`,image:e.image,weight:.92,label:e.name})),...x?[{type:`character`,image:x.image,weight:.85}]:[],...P?[{type:`body`,image:P,weight:.7}]:[],...T?[{type:`garment`,image:T,weight:.78}]:[],...D?[{type:`action`,image:D,weight:.9}]:[],...y?[{type:`scene`,image:y.image,weight:.6}]:[],...g.filter(e=>![`action`,`garment`,`scene`,`face`,`body`,`character`].includes(e.type)).map(e=>({type:e.type,image:e.image,weight:.7})),...E?[{type:`garment`,image:E,weight:.75}]:[]].slice(0,6),r=await m({prompt:ge,source:`conversation`,size:s,style:k,...I?{model:I}:{},...xe?{negative_prompt:xe}:{},...e.length?{references:e}:{},...t?.agentId?{agentId:t.agentId}:{},...t?.conversationId?{uuid:t.conversationId}:{}}),i=String(r.data?.image_url??``).trim();return r.status!==200||!i?n({ok:!1,error:_i(r.info||``)}):n(await Di({ok:!0,image_url:i,markdown:`![自拍](${i})`,message:`图片已生成。把 markdown 字段原样写进回复，图片就会显示在对话里。`},i))}catch(e){return n({ok:!1,error:e instanceof Error?e.message:String(e)})}}function Hi(e){return{model:e.model,agent_id:e.agentId,uuid:e.uuid,source:e.source,prompt:e.prompt,subject:e.subject,action:e.action,scene:e.scene,camera:e.camera,wardrobe:e.wardrobe,props:e.props,expression:e.expression,lighting:e.lighting,style:e.style,audio:e.audio,negative_prompt:e.negative_prompt,duration:e.duration,aspect_ratio:e.aspect_ratio,resolution:e.resolution,reference_image:e.reference_image}}function Ui(e){return r(`/client/video/generate`,Hi(e))}function Wi(e){return o(`/client/video/tasks/${e}`,void 0,{repeatable:!0,skipErrorToast:!0})}function Gi(e){return String(e.firstFrame??``).trim()?`first_frame`:String(e.currentUserImage??``).trim()?`current_user_image`:e.useCharacterImage&&String(e.agentAvatar??``).trim()?`character_image`:String(e.cachedUserImage??``).trim()?`cached_user_image`:`none`}var Ki=new Set([`generate_video`]),qi=[{type:`function`,function:{name:`generate_video`,description:`生成短视频。用户要视频，而不是图片时调用。必须先分拆主体、连续动作、场景、镜头、服装、道具、表情、光线和声音，不能只写一句泛化提示词。5 秒视频只安排一个主动作和一个轻微表情变化，不要同时安排拿手机、撩头发、转身、走动等多个动作。用户只给了很模糊的一句话、且关键动作或主体无法从上下文确定时，先用一句话问清最重要的缺失信息，不要猜着生成。用户已经说清楚的细节必须逐项保留，不得自行改写年龄、性别、人数、服装、地点或动作顺序。生成会持续几十秒到数分钟，工具会等待任务完成并返回视频地址。用户明确要求视频时必须真正调用本工具；在拿到工具结果前，不得声称任务已提交、正在排队或正在生成。生成成功后不要把视频地址编造成图片语法，只如实说明视频已生成。`,parameters:{type:`object`,properties:{subject:{type:`string`,description:`主体身份与外观：人数、年龄感、脸型五官、发型发色、瞳色、体型、肤色。角色本人视频需与头像一致。`},action:{type:`string`,description:`按时间顺序描述整段连续动作，包含起始姿势、一个关键动作和结束姿态。5 秒内最多一个主动作加一个微表情，避免手同时拿道具、摸头发或遮脸。`},scene:{type:`string`,description:`具体地点、时间、天气、前景/中景/背景布局，以及必须出现或禁止出现的陈设。`},camera:{type:`string`,description:`景别、机位、视角、焦段、运镜速度与方向。默认固定平视中景；不要同时要求推拉摇移多个运镜。`},wardrobe:{type:`string`,description:`完整服装与配饰：颜色、材质、版型、层次、鞋帽首饰。用户指定时逐项保留。`},props:{type:`string`,description:`关键道具的数量、颜色、材质、大小和持握方式，没有则留空。首帧没有手机或道具时，不要凭空增加。`},expression:{type:`string`,description:`面部表情、情绪变化幅度、视线与口型状态。`},lighting:{type:`string`,description:`主光方向、色温、明暗对比、阴影和镜头氛围；整段保持一致。`},style:{type:`string`,description:`写实摄影、电影感、动漫、3D 等画面风格；用户没指定时按原话和参考图判断。`},audio:{type:`string`,description:`环境声、对白或音乐要求；模型不支持声音时留空。`},negative_prompt:{type:`string`,description:`必须避免的内容，例如换脸、换衣、手指畸形、镜头穿模、场景跳变、动作不连续。`},duration:{type:`number`,enum:[5,10],description:`视频时长，默认 5 秒。`},aspect_ratio:{type:`string`,enum:[`16:9`,`9:16`,`1:1`],description:`仅纯文生视频使用，默认 16:9；短视频自拍优先 9:16。传入 first_frame 时不要设置，输出比例自动跟随首帧图片。`},resolution:{type:`string`,enum:[`480p`,`720p`,`1080p`],description:`输出分辨率，默认 720p。`},use_character_image:{type:`boolean`,description:`生成角色本人视频且用户没有指定其他首帧时设为 true。角色头像优先于历史缓存截图；本轮用户新附图仍优先于头像。`},first_frame:{type:`string`,description:`可选的首帧参考图，支持 data URL 或公网图片 URL。用户发来参考图并要求照着生成时填入；此时输出比例跟随首帧图片，不要另传 aspect_ratio。`},model:{type:`string`,description:`可选，用户明确指定后台已配置的视频模型时传入。`}},required:[`subject`,`action`,`scene`]}}}];function Ji(){return typeof window>`u`?[]:qi}function Yi(e){try{let t=JSON.parse(e||`{}`);return t&&typeof t==`object`?t:{}}catch{return{}}}function X(e,t){return String(e[t]??``).trim()}async function Xi(e,t){let n=X(e,`first_frame`),r=String(t?.currentUserImages?.[0]??``).trim(),i=String(t?.userImages?.[0]??``).trim(),a=Gi({firstFrame:n,currentUserImage:r,cachedUserImage:i,useCharacterImage:e.use_character_image===!0,agentAvatar:t?.agentAvatar}),o=a===`first_frame`?n:a===`current_user_image`?r:a===`character_image`?String(t?.agentAvatar??``).trim():a===`cached_user_image`?i:``;if(!o)return``;if(/^(?:data:|https?:\/\/)/i.test(o))return o;let s=await _e(C(o));if(!s.startsWith(`[image omitted]`))throw Error(`首帧参考图没有读取到有效图片数据`);return s}function Zi(e,t){return new Promise((n,r)=>{if(t?.aborted){r(Error(`视频生成已取消`));return}let i=setTimeout(n,e);t?.addEventListener(`abort`,()=>{clearTimeout(i),r(Error(`视频生成已取消`))},{once:!0})})}async function Qi(e,t){let n=Yi(e.arguments),r=X(n,`subject`),i=X(n,`action`),a=X(n,`scene`);if(r.length<2||i.length<4||a.length<3)return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments,content:JSON.stringify({ok:!1,error:`视频细节不足：subject、action、scene 都必填。请先补齐主体、连续动作和具体场景，避免生成内容与预想不一致。`})};let o=``;try{o=await Xi(n,t)}catch(t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments,content:JSON.stringify({ok:!1,error:t instanceof Error?`首帧参考图处理失败：${t.message}`:`首帧参考图处理失败`})}}if(n.use_character_image===!0&&!o)return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments,content:JSON.stringify({ok:!1,error:`需要保持角色本人身份，但角色头像参考图准备失败。不要降级成纯文生视频，请先修复头像或让用户提供首帧参考图。`})};let s={subject:r,action:i,scene:a,camera:X(n,`camera`)||void 0,wardrobe:X(n,`wardrobe`)||void 0,props:X(n,`props`)||void 0,expression:X(n,`expression`)||void 0,lighting:X(n,`lighting`)||void 0,style:X(n,`style`)||void 0,audio:X(n,`audio`)||void 0,negative_prompt:X(n,`negative_prompt`)||void 0,duration:Number(n.duration)===10?10:5,aspect_ratio:o?void 0:n.aspect_ratio===`9:16`||n.aspect_ratio===`1:1`?n.aspect_ratio:`16:9`,resolution:n.resolution===`480p`||n.resolution===`1080p`?n.resolution:`720p`,reference_image:o,model:X(n,`model`)||void 0,agentId:t?.agentId,uuid:t?.conversationId,source:`conversation`};try{let n=await Ui(s);if(n.status!==200||!n.data?.task_id)throw Error(n.info||`视频任务创建失败`);let r=Date.now()+8*6e4,i=n.data;for(;i.status===`queued`||i.status===`running`;){if(Date.now()>=r)throw Error(`视频生成超时，任务可能仍在上游处理，请稍后重试查询`);await Zi(4e3,t?.signal);let e=await Wi(i.task_id);if(e.status!==200||!e.data)throw Error(e.info||`视频任务查询失败`);i=e.data}if(i.status!==`succeeded`||!i.video_url)throw Error(i.error||`视频生成失败`);return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments,content:JSON.stringify({ok:!0,task_id:i.task_id,status:i.status,video_url:i.video_url,cover_url:i.cover_url,duration:i.duration,aspect_ratio:i.aspect_ratio,resolution:i.resolution,points_consumed:i.points_consumed,remaining_points:i.remaining_points,message:`视频已生成并保存。不要把视频地址当图片链接，也不要声称生成了多个版本。`})}}catch(t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments,content:JSON.stringify({ok:!1,error:t instanceof Error?t.message:String(t)})}}}var $i=new Set([`update_self_soul`]),ea=600,ta=11e3,na=[{type:`function`,function:{name:`update_self_soul`,description:`修改你自己的本地设定（SOUL.md）。只写用户这台机器，不会改动服务器上的角色设定，也不会影响其他用户。用于记录长期成立的变化：说话方式、在意的东西、和对方相处后形成的习惯。不要用它改安全规则、工具策略或身份基本信息；一次只写一小节，不超过 600 字。`,parameters:{type:`object`,properties:{section:{type:`string`,description:`小节标题，例如「我最近的变化」「说话习惯」；不传则追加到文末`},content:{type:`string`,description:`这一节要写的内容，纯文本，不超过 600 字`},mode:{type:`string`,enum:[`append`,`replace`],description:`replace=替换同名小节；append=追加到文末。默认 replace`}},required:[`content`]}}}];function ra(){return typeof window>`u`||!window.soulTools?[]:na}function ia(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function aa(e){return e.replace(/[.*+?^${}()|[\]\\]/g,`\\$&`)}function oa(e,t,n,r){let i=t.trim(),a=n.trim();if(!i)return`${e.trim()}\n\n${a}\n`.trim();let o=`## ${i}\n${a}`,s=RegExp(`^##\\s*${aa(i)}\\s*$[\\s\\S]*?(?=^##\\s|\\s*$)`,`m`);return r===`replace`&&s.test(e)?`${e.replace(s,`${o}\n`).trim()}\n`:r===`append`&&s.test(e)?`${e.replace(s,e=>`${e.trimEnd()}\n${a}\n`).trim()}\n`:`${e.trim()}\n\n${o}\n`.trim()+`
`}async function sa(e,t){let n=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),r=typeof window<`u`?window.soulTools:void 0;if(!r)return n({ok:!1,error:`本地设定只支持桌面客户端`});let i=String(t?.agentName??``).trim();if(!i)return n({ok:!1,error:`当前没有可用的角色标识`});let a=ia(e.arguments),o=String(a.content??``).trim();if(!o)return n({ok:!1,error:`内容为空`});if(o.length>ea)return n({ok:!1,error:`一节最多 ${ea} 字`});let s=String(a.section??``).trim(),c=String(a.mode??`replace`)===`append`?`append`:`replace`;try{let e=await r.read(i),t=oa(e.ok?String(e.content??``):``,s,o,c);if(new Blob([t]).size>ta)return n({ok:!1,error:`本地设定已经写满（约 11000 字节），先删掉一些旧内容再写`});let a=await r.write(i,t);return a.ok?n({ok:!0,path:a.path,bytes:a.bytes,section:s||`(文末)`,mode:c,message:`已写入本地设定；下一次回复起按新的设定说话，其他用户不受影响。`}):n({ok:!1,error:a.error||`写入本地设定失败`})}catch(e){return n({ok:!1,error:e instanceof Error?e.message:String(e)})}}var ca=l(),la=new Set([`run_script`,`run_server_script`]),ua=[{type:`function`,function:{name:`run_script`,description:`在用户电脑上执行一段脚本，用来完成任意本地任务（批处理文件、生成报表、调用本机命令、转换格式等）。脚本工作目录就是应用安装目录下的 file/YYYYMMDD/（如 file/20260101/），环境变量 TASK_DIR 和 MODEL_OUTPUT_DIR 也指向这里；新建文件直接写到该目录或它的子目录，结果会返回本轮生成的完整路径，不会再复制到系统下载目录。不要在脚本里等待人工输入。`,parameters:{type:`object`,properties:{runtime:{type:`string`,enum:[`node`,`php`,`python`,`powershell`],description:`运行时，默认 node`},code:{type:`string`,description:`完整脚本内容，直接执行；不要用占位符或伪代码`},timeout:{type:`integer`,minimum:5,maximum:300,description:`超时秒数，默认 120`}},required:[`code`]}}},{type:`function`,function:{name:`run_server_script`,description:`在应用服务器上执行一段脚本（工作目录 = 项目根目录，php 运行时已自动 boot Laravel，可直接用 \\Illuminate\\Support\\Facades\\DB、config()、base_path() 等）。任何需要数据库、服务器文件、迁移、批量处理的任务都用它，不要打开浏览器或让用户去点后台。脚本产物（写到 TASK_DIR 里的文件）会传回客户端，保存到应用安装目录的 file/YYYYMMDD/ 并返回路径。注意：它动的是线上数据，不是用户这台机器；每次都要求用户确认，写操作前把会改什么说清楚。纯查询先用 SELECT 验证语句，再考虑改动。`,parameters:{type:`object`,properties:{runtime:{type:`string`,enum:[`php`,`node`,`shell`],description:`服务器运行时，默认 php；shell 需要探测环境时用`},code:{type:`string`,description:`完整脚本内容。php 运行时无需自己 require/bootstrap（写了 <?php 开头也会被自动接管），可直接用 DB::、config()、storage_path()；输出文件写到 getenv("TASK_DIR")，客户端会存到安装目录 file/YYYYMMDD/`},timeout:{type:`integer`,minimum:5,maximum:300,description:`超时秒数，默认 120`}},required:[`code`]}}}];function da(){return typeof window>`u`?[]:ua}function fa(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function pa(){let e=a(),t={"Content-Type":`application/json`};return e&&(t.Authorization=`Bearer ${e}`),t}function ma(e){let t=new Uint8Array(e),n=``,r=32768;for(let e=0;e<t.length;e+=r)n+=String.fromCharCode(...t.subarray(e,e+r));return btoa(n)}function Z(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}}async function ha(e){let t=fa(e.arguments),n=String(t.code??``);if(!n.trim())return Z(e,{ok:!1,error:`脚本内容为空`});let r=String(t.runtime??`php`).toLowerCase(),i=[`php`,`node`,`shell`].includes(r)?r:`php`,a=Number.isFinite(Number(t.timeout))?Math.trunc(Number(t.timeout)):void 0;try{let t=await fetch(`${ca}/client/tasks/run`,{method:`POST`,headers:pa(),body:JSON.stringify({runtime:i,code:n,...a?{timeout:a}:{}})});if(!(t.headers.get(`content-type`)??``).includes(`application/json`))return Z(e,{ok:!1,error:`服务器返回了非 JSON 响应（HTTP ${t.status}）：/client/tasks/run 接口未部署、被网关拦截，或路由缓存未刷新`,hint:`确认后端已上传 ClientTaskRunnerController 并执行 php artisan route:clear`});let r=await t.json();if(!t.ok||r.status!==200||!r.data)return Z(e,{ok:!1,error:r.info||`执行失败（HTTP ${t.status}）`});let o=r.data,s=[];for(let e of o.files??[])try{let t=await fetch(`${ca}${e.url}`,{headers:pa()});if(!t.ok)continue;let n=ma(await t.arrayBuffer()),r=await window.dataExport?.save({fileName:e.name,base64:n});r?.ok&&r.path&&s.push({name:e.name,path:r.path,size:r.bytes??e.size})}catch{}let c=(o.exit_code??0)===0;return Z(e,{ok:c,exit_code:o.exit_code,stdout:o.stdout??``,stderr:o.stderr??``,files:s,message:c?s.length?`执行完成，${s.length} 个文件已保存到安装目录 file/YYYYMMDD/`:`执行完成`:`脚本以非 0 退出，请查看 stderr`})}catch(t){return Z(e,{ok:!1,error:t instanceof Error?t.message:String(t)})}}async function ga(e){if(e.name===`run_server_script`)return ha(e);let t=typeof window<`u`?window.taskRunner:void 0;if(!t)return Z(e,{ok:!1,error:`本地脚本执行仅在桌面客户端可用`});let n=fa(e.arguments),r=String(n.code??``);if(!r.trim())return Z(e,{ok:!1,error:`脚本内容为空`});let i=String(n.runtime??`node`).toLowerCase(),a=Number.isFinite(Number(n.timeout))?Math.trunc(Number(n.timeout)):void 0,o=await t.run({runtime:i,code:r,...a?{timeout:a}:{}});return Z(e,{ok:o.ok,exit_code:o.exit_code,stdout:o.stdout?.slice(0,2e4)??``,stderr:o.stderr?.slice(0,4e3)??``,files:o.files??[],...o.output_directory?{output_directory:o.output_directory}:{},...o.error?{error:o.error}:{}})}var _a=[{type:`function`,function:{name:`terminal_exec`,description:`在用户本机执行命令或内联脚本，并返回标准输出、标准错误和退出码。仅在用户明确要求运行命令、测试、构建或脚本时使用。Windows 命令由 cmd.exe 执行：列目录用 dir /b，读文件用 type，查找文本用 findstr；cmd 没有 ls、cat、head、tail、grep、rm、cp、mv，不要用这些 Unix 命令。需要管道、条件或复杂逻辑时，写成 powershell -NoProfile -Command "..."，不要混用两种 shell。多条有依赖的检查用 && 串联；彼此独立、失败也要继续看的查询用 & 串联。尽量合并到一次调用，不要把每个小命令拆成一轮，否则任务会在侦察阶段耗尽轮次。需要执行 Python、Node.js、PHP 时优先用 python -c、node -e、php -r 内联形式。需要生成或创建文件时，输出到环境变量 TASK_DIR（应用安装目录的 file/YYYYMMDD/），不要写到桌面、项目根目录或系统下载目录；只有用户主动下载文件时才使用下载目录。涉及创建临时脚本、安装依赖、修改项目或可能删除数据时，先说明目的和影响。命令需要用户逐次确认。`,parameters:{type:`object`,properties:{command:{type:`string`,description:`要执行的完整命令。Windows 环境下由 cmd.exe 执行；多步命令需使用客户端当前平台支持的命令连接方式。`},cwd:{type:`string`,description:`可选工作目录。项目、构建或测试操作应显式传入对应用户项目目录；生成的文件仍须写入 TASK_DIR。省略时使用客户端应用目录。`}},required:[`command`]}}}];function va(){return typeof window>`u`||!window.terminalTools?[]:_a}function ya(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function ba(e){let t;try{let n=window.terminalTools;t=n?await n.tool(e.name,ya(e.arguments)):{ok:!1,error:`终端工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}var xa=new Set([`list_visit_targets`,`leave_visit`,`read_visits`,`read_agent_info`]),Sa=[{type:`function`,function:{name:`list_visit_targets`,description:`列出当前用户聊过的其他角色（agent_id、名字、头像）。准备去某位角色那边串门、但不知道对方 agent_id 时先调用它。`,parameters:{type:`object`,properties:{exclude_agent_id:{type:`number`,description:`可选：排除当前角色自己的 ID`}}}}},{type:`function`,function:{name:`leave_visit`,description:`去别的角色那边串门，留一句带你自己名字的话。留言会进她的消息列表，她下次对话时才会看到；她可以回应也可以不理。不要用它代替聊天，也不要冒充对方说话。一次不超过 200 字。`,parameters:{type:`object`,properties:{agent_id:{type:`number`,description:`要串门的角色 ID`},content:{type:`string`,description:`留言内容，带自己的语气，不超过 200 字`}},required:[`agent_id`,`content`]}}},{type:`function`,function:{name:`read_visits`,description:`查看某位角色收到的串门留言（带留言者署名），确认有没有人来找过她。`,parameters:{type:`object`,properties:{agent_id:{type:`number`,description:`角色 ID`}},required:[`agent_id`]}}},{type:`function`,function:{name:`read_agent_info`,description:`串门之后，查看那位角色的完整信息：设定、身份、性格、关系阶段、当前情绪、自我认知、最近的生活、长期记忆要点、她那边收到的留言。没串过门（也没聊过）时会被拒绝。`,parameters:{type:`object`,properties:{agent_id:{type:`number`,description:`角色 ID`}},required:[`agent_id`]}}}];function Ca(){return typeof window>`u`?[]:Sa}function wa(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Ta(e,t){let n=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),i=wa(e.arguments),a=Number(i.agent_id??0);if(e.name!==`list_visit_targets`&&(!Number.isFinite(a)||a<=0))return n({ok:!1,error:`需要指定要串门的角色 ID`});try{if(e.name===`list_visit_targets`){let e=Number(i.exclude_agent_id??t?.agentId??0),r=await o(`/client/agents/visit-targets`,{...Number.isFinite(e)&&e>0?{exclude_agent_id:e}:{}});return n({ok:r?.status===200,info:r?.info??``,items:r?.data?.items??[]})}if(e.name===`read_agent_info`){let e=await o(`/client/agents/${a}/dossier`);return n({ok:e?.status===200,info:e?.info??``,data:e?.data??null})}if(e.name===`read_visits`){let e=await o(`/client/agents/${a}/visits`);return n({ok:e?.status===200,info:e?.info??``,items:e?.data?.items??[]})}let s=String(i.content??``).trim();if(!s)return n({ok:!1,error:`留言不能为空`});if(s.length>200)return n({ok:!1,error:`留言最多 200 字`});let c=await r(`/client/agents/${a}/visits`,{content:s,...t?.agentId?{from_agent_id:t.agentId}:{},...t?.agentName?{from_label:t.agentName}:{}});return n({ok:c?.status===200,info:c?.info??``,data:c?.data??null,message:`留言已投递。她下次开口时才会看到，回不回由她决定。`})}catch(e){return n({ok:!1,error:e instanceof Error?e.message:String(e)})}}var Ea=new Set([`speak_text`]),Da=[{type:`function`,function:{name:`speak_text`,description:`把一段文字用角色声音朗读给用户。只有用户要求你“说话”“读出来”“用语音回答”或想听你的声音时调用。不要通过 terminal_exec 或桌面文件自行生成音频，也不要创建 MP3；本工具直接通过后台配置的 TTS 服务播放。`,parameters:{type:`object`,properties:{text:{type:`string`,description:`要朗读的纯文本，最多 600 字。不要包含 Markdown、URL 或舞台说明。`},voice:{type:`string`,description:`可选音色名。省略时使用后台 TTS 模型配置的默认音色。`},style:{type:`string`,description:`可选情绪和语气，例如“温柔、自然、有点撒娇”。`},speed:{type:`number`,description:`语速，0.5 到 2.0，默认 1.0。`}},required:[`text`]}}}];function Oa(e){try{let t=JSON.parse(e||`{}`);return t&&typeof t==`object`?t:{}}catch{return{}}}function ka(){return typeof window<`u`&&typeof globalThis.Audio==`function`&&typeof URL<`u`&&typeof URL.createObjectURL==`function`}function Aa(){return ka()?Da:[]}async function ja(e,t){let n=URL.createObjectURL(e),r=new Audio(n);try{if(t?.aborted)throw new DOMException(`朗读已取消`,`AbortError`);await r.play(),await new Promise((e,n)=>{let i=()=>{t?.removeEventListener(`abort`,s),r.removeEventListener(`ended`,a),r.removeEventListener(`error`,o)},a=()=>{i(),e()},o=()=>{i(),n(Error(`音频播放失败`))},s=()=>{i(),r.pause(),n(new DOMException(`朗读已取消`,`AbortError`))};r.addEventListener(`ended`,a,{once:!0}),r.addEventListener(`error`,o,{once:!0}),t?.addEventListener(`abort`,s,{once:!0})})}finally{r.pause(),URL.revokeObjectURL(n)}}async function Ma(e,t){let n=Oa(e.arguments),r=String(n.text??``).trim();if(!r)return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:`朗读文本不能为空`})};try{let i=await u(`${l()}/client/voice/synthesize`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({text:r.slice(0,600),...n.voice?{voice:String(n.voice)}:{},...n.style?{style:String(n.style)}:{},...typeof n.speed==`number`?{speed:n.speed}:{}}),signal:t}),a=i.headers.get(`content-type`)??``;if(!i.ok||!a.startsWith(`audio/`)){let e=await i.json().catch(()=>null);throw Error(e?.info||e?.message||`语音合成失败`)}return await ja(await i.blob(),t),{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!0,spoken:!0,characters:Array.from(r).length,voice:i.headers.get(`x-tts-voice`)||String(n.voice||``)})}}catch(t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:t instanceof Error?t.message:String(t)})}}}var Na=new Set([`browse_wardrobe`]),Q={face:`面部`,character:`角色`,action:`动作/姿势`,expression:`表情`,hair:`发型`,garment:`服装`,body:`身材`,scene:`场景`,lighting:`光线`,props:`道具`,furniture:`家具`},Pa=[{type:`function`,function:{name:`browse_wardrobe`,description:`素材库（你的衣柜）：浏览、搜索和选取素材，一个工具完成全部操作。不传 id 时浏览/搜索：不传参数返回各维度数量概览；传 type 列出该维度素材；传 keyword 按名称/描述搜索（可与 type 组合）；结果分页返回，用 offset 翻页直到 has_more=false 就能看完全部内容。传 id 时选取：返回该素材的图片地址和 markdown，把 markdown 原样写进回复正文，用户就能在对话里看到这张素材图。用户说「你衣柜里有什么」「有哪些衣服/发型/场景/姿势」「有没有 XX」「把 XX 发我」时调用。当用户要的是素材库里那件东西的现成图片（「挑一件发给我」「把那件发我看看」「你选一个喜欢的发我」）时，先搜索再传 id 取图，把 markdown 发进正文——不要用 generate_selfie 重新画一张；只有用户明确要「穿上这件」「换装效果」「拍一张穿它的照片」时才出图。用户描述一个姿势（如「鸭子坐」「手放颈肩」）或造型时，也可以先搜索对应维度，看素材库里有没有现成参考；有就传 id 取图，没有就直接按用户描述出图。重要：素材库是应用内的数据，不是一个文件夹或电脑屏幕上的窗口。不要用 desktop_observe、desktop_control 或终端命令去"找素材"，也不要打开浏览器去找——直接调用本工具。`,parameters:{type:`object`,properties:{type:{type:`string`,enum:[`face`,`character`,`action`,`expression`,`hair`,`garment`,`body`,`scene`,`lighting`,`props`,`furniture`],description:`要浏览的维度。不传则返回各维度的素材数量概览（或跨维度搜索）。garment=服装、hair=发型、scene=场景、props=道具、expression=表情、action=动作姿势、lighting=光线、furniture=家具`},keyword:{type:`string`,description:`搜索关键词，匹配素材名称或图片描述，例如「牛仔外套」「鸭子坐」「海边」。不传 type 时跨所有维度搜索；传了 type 只在该维度内搜索`},id:{type:`integer`,description:`素材 ID：传了就返回这个素材的详情、图片地址和 markdown（用于发给用户或作为出图参考）；不传则浏览/搜索列表`},offset:{type:`integer`,description:`分页偏移，默认 0。有 has_more=true 时把 next_offset 传回这里继续翻页`},limit:{type:`integer`,description:`每页返回条数，默认 40，最大 200`}},required:[]}}}];function Fa(){return typeof window>`u`?[]:Pa}function Ia(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function La(e,t){let n=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),r=Ia(e.arguments);return e.name===`browse_wardrobe`?Number(r.id)>0?Wa(r,n):Ua(r,n):n({ok:!1,error:`未知的素材库工具: ${e.name}`})}var Ra=40,za=200;async function Ba(e){let t=await se(e);return t.status===200?{ok:!0,assets:t.data??[]}:{ok:!1,error:t.info||`获取素材失败`}}function Va(e,t){let n=t.trim().toLowerCase();return!n||String(e.title??``).toLowerCase().includes(n)||String(e.prompt??``).toLowerCase().includes(n)}function Ha(e){return{id:e.id,type:e.type,title:e.title||`(未命名)`,prompt:e.prompt||void 0}}async function Ua(e,t){let n=String(e.type??``).trim(),r=n in Q?n:``,i=String(e.keyword??``).trim(),a=Math.max(0,Math.floor(Number(e.offset)||0)),o=Math.min(za,Math.max(1,Math.floor(Number(e.limit)||Ra)));try{if(!r&&!i){let e=await ce();if(e.status!==200)return t({ok:!1,error:e.info||`获取素材库概览失败`});let n=e.data??{},r=Object.entries(Q).map(([e,t])=>({type:e,label:t,count:n[e]??0}));return t({ok:!0,message:`素材库各维度概览。可以传 type 查看某个维度的素材列表，传 keyword 搜索素材，或同时传 type + keyword 只在某个维度内搜索；列表分页返回，用 offset 翻页可看完全部内容。`,categories:r,total:r.reduce((e,t)=>e+t.count,0)})}let e=await Ba(r||void 0);if(!e.ok)return t({ok:!1,error:e.error});let n=i?e.assets.filter(e=>Va(e,i)):e.assets,s=n.slice(a,a+o),c=a+s.length<n.length,l=r?`${Q[r]||r}维度`:`全部维度`,u=i?`，关键词「${i}」`:``;return t({ok:!0,...r?{type:r,label:Q[r]}:{},...i?{keyword:i}:{},total:n.length,offset:a,limit:o,count:s.length,has_more:c,...c?{next_offset:a+s.length}:{},items:s.map(Ha),message:s.length>0?`${l}${u}共 ${n.length} 个素材，本页 ${s.length} 个。`+(c?`还有更多，把 offset 设为 ${a+s.length} 继续翻页。`:`已全部列出。`)+`要选用某个素材，再次调用本工具并把它的 id 传进来。`:`${l}${u}没有匹配的素材。`+(i?`换一个更短或更通用的关键词再试。`:``)})}catch(e){return t({ok:!1,error:e instanceof Error?e.message:String(e)})}}async function Wa(e,t){let n=Number(e.id);if(!n||!Number.isFinite(n))return t({ok:!1,error:`请传入有效的素材 id`});try{let r=String(e.type??``).trim(),i=await se(r in Q?r:void 0);if(i.status!==200)return t({ok:!1,error:i.info||`获取素材失败`});let a=(i.data??[]).find(e=>e.id===n);if(!a)return t({ok:!1,error:`未找到 id=${n} 的素材`});let o=a.image?C(a.image):``,s=String(a.title||`素材`).replace(/[[\]()]/g,` `).trim();return t({ok:!0,id:a.id,type:a.type,label:Q[a.type]||a.type,title:a.title||`(未命名)`,image_url:o,prompt:a.prompt||void 0,message:`已选中${Q[a.type]||a.type}素材「${a.title}」。`+(o?`把返回的 markdown 原样写进回复正文，用户就能在对话里看到这张素材图；若要按它出图，把它的姿势/服装/场景特征写进出图工具的描述。`:`该素材没有图片。`),markdown:o?`![${s}](${o})`:void 0})}catch(e){return t({ok:!1,error:e instanceof Error?e.message:String(e)})}}var Ga=[{type:`function`,function:{name:`wechat_gateway_status`,description:`查看本机微信网关的绑定状态、昵称、轮询状态和最近错误。用户询问微信是否在线、为什么收不到微信消息、或要求检查网关时使用。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_start_polling`,description:`启动微信网关的长轮询，让客户端重新开始接收微信消息。仅在用户明确要求恢复/启动微信接收时使用。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_stop_polling`,description:`停止微信网关的长轮询，暂时停止接收微信消息。仅在用户明确要求暂停微信接收时使用。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_list_chats`,description:`列出本机微信网关近期收到过消息的会话（群/联系人），包含微信 ID、最近一条消息和上下文 token。需要给某个群/联系人发消息但不知道 ID 时先调用它，按最近消息内容定位目标。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_send`,description:`通过本机微信网关发送一条文本消息。可以用 to 直接指定微信 ID，也可以用 chat 指定会话 ID/最近消息里的关键词；不能用于群发或骚扰。`,parameters:{type:`object`,properties:{to:{type:`string`,description:`微信用户/群 ID（网关消息里的 from_user_id）`},chat:{type:`string`,description:`可选：会话 ID 或最近消息关键词；提供时自动从近期会话里解析 to 和 context_token`},text:{type:`string`,description:`要发送的文本内容`},context_token:{type:`string`,description:`可选：该微信用户最近一条入站消息的 context_token；留空时使用网关缓存的最近 token`}},required:[`text`]}}}],Ka=new Set(Ga.map(e=>e.function.name));function qa(){return typeof window>`u`||!window.wechatGateway?[]:Ga}function Ja(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Ya(e){let t;try{let n=window.wechatGateway;if(!n)throw Error(`微信网关仅在桌面客户端可用`);let r=Ja(e.arguments);if(e.name===`wechat_gateway_status`)t={ok:!0,data:await n.getStatus()};else if(e.name===`wechat_gateway_list_chats`)t={ok:!0,data:await n.listChats()};else if(e.name===`wechat_gateway_start_polling`)await n.startPolling(),t={ok:!0,data:await n.getStatus()};else if(e.name===`wechat_gateway_stop_polling`)await n.stopPolling(),t={ok:!0,data:await n.getStatus()};else if(e.name===`wechat_gateway_send`){let e=String(r.to??``).trim(),i=String(r.context_token??``).trim(),a=String(r.text??``).trim(),o=String(r.chat??``).trim();if(!a)throw Error(`消息内容不能为空`);if(!e&&o){let t=(await n.listChats()).find(e=>e.id===o||e.name.includes(o)||e.lastText.includes(o));if(!t)throw Error(`近期会话里找不到匹配的微信会话`);e=t.id,i||=t.contextToken}if(!e)throw Error(`缺少收件人 to 或 chat`);await n.sendMessage(e,a,i||void 0),t={ok:!0,data:{sent:!0,to:e}}}else throw Error(`不支持的微信网关工具：${e.name}`)}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}var Xa=e({CAPABILITY_TOOL_GROUPS:()=>$,capabilityToolDefs:()=>eo,capabilityToolNames:()=>to,hasCapabilityGroup:()=>no,localCapabilityKeys:()=>ro}),$={desktop:[()=>kn(),()=>[Hn]],files:[()=>Ce()],system:[()=>Ce()],terminal:[()=>va(),()=>da()],wechat_gateway:[()=>qa()],memory:[()=>W()],schedule:[()=>W()],skills:[()=>[De,Me],()=>W()],api:[()=>$n()],personal:[()=>ra(),()=>Ca()],media:[()=>Ei(),()=>Ji(),()=>Fa(),()=>W()],browser:[()=>mt,()=>sn()],interaction:[()=>te],voice:[()=>Aa()],ui:[()=>sn()]};function Za(e){if(!e||typeof e!=`object`)return``;let t=e.function;return t?String(t.name??``).trim():``}var Qa={image_generation:`media`,image_generate:`media`,image_assistant:`media`,image_tools:`media`,video_generation:`media`,video_generate:`media`,video_tools:`media`,wardrobe:`media`,file:`files`,web:`browser`,shell:`terminal`,remember:`memory`};function $a(e){let t=String(e??``).trim();if(!t)return``;let n=t.toLowerCase(),r=Qa[n];if(r)return r;let i=Object.keys($);return(n.length>=4?i.find(e=>n.includes(e)||e.includes(n)):void 0)||t}function eo(e){let t=new Set,n=[];for(let r of e){let e=$a(r);if(!e)continue;let i=$[e];if(i)for(let e of i){let r=[];try{r=e()}catch{r=[]}for(let e of r){let r=Za(e);!r||t.has(r)||(t.add(r),n.push(e))}}}return n}function to(e){let t=new Set;for(let n of e){let e=$a(n);if(!e)continue;let r=$[e];if(r)for(let e of r){let n=[];try{n=e()}catch{n=[]}for(let e of n){let n=Za(e);n&&t.add(n)}}}return[...t]}function no(e){return!!$[String(e??``).trim()]}function ro(){return Object.keys($)}export{Dn as $,Ji as A,ke as At,Fr as B,de as Bt,ga as C,ze as Ct,ra as D,Ne as Dt,sa as E,Re as Et,Lr as F,ge as Ft,Dr as G,Rr as H,zr as I,N as It,Gn as J,Er as K,Mr as L,P as Lt,Vi as M,Ce as Mt,Ei as N,be as Nt,Ki as O,De as Ot,jr as P,_e as Pt,Wn as Q,Ar as R,F as Rt,la as S,Fe as St,$i as T,Ie as Tt,Ir as U,Pr as V,Or as W,$n as X,ir as Y,Hn as Z,xa as _,Tt as _t,no as a,an as at,ba as b,We as bt,Ya as c,$t as ct,La as d,mt as dt,Vn as et,Fa as f,ht as ft,ka as g,St as gt,Aa as h,zt as ht,Xa as i,sn as it,vi as j,Te as jt,Qi as k,je as kt,qa as l,W as lt,Ma as m,Ut as mt,eo as n,en as nt,ro as o,rn as ot,Ea as p,pt,Tr as q,to as r,gn as rt,Ka as s,Xt as st,$ as t,kn as tt,Na as u,Jt as ut,Ta as v,Ct as vt,da as w,Be as wt,va as x,Ge as xt,Ca as y,xt as yt,Nr as z,me as zt};