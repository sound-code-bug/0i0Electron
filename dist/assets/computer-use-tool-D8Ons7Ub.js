import{r as e}from"./rolldown-runtime-QTnfLwEv.js";import{t}from"./react-Biaal4sZ.js";import{a as n,c as r,m as i,n as a,x as o}from"./request-BJPndjK4.js";import{n as s}from"./api-20U5mVtV.js";import{_ as c}from"./interaction-tools-gQkUN1VZ.js";import{n as l}from"./attach-BRoK6M5Z.js";import{c as u,d}from"./body-profile-CsAMk4cK.js";import{I as f,a as p,f as m}from"./client-characters-En3iZgB9.js";import{C as h,S as g,i as _,o as v}from"./client-chat-BSrqqWYR.js";import{a as y,i as b,n as x,t as S}from"./api-BnNWem0c.js";import{a as C,i as w}from"./client-proactive-B1xEganE.js";import{a as T,i as E}from"./desktop-control-tools-B9VuD-YK.js";import{r as D}from"./client-groups-DY8C5NEu.js";var ee=e(t(),1),O={status:`idle`},k=null,A=null,j=null,M=null,te=new Set;function N(e){O=e,te.forEach(e=>e())}function P(e){return te.add(e),()=>te.delete(e)}function F(){return O}function ne(){return k}function re(){return(0,ee.useSyncExternalStore)(P,F,F)}function ie(){k?.getTracks().forEach(e=>e.stop()),k=null,A&&(A.pause(),A.srcObject=null),A=null,M=null}async function ae(e){e.readyState>=2&&e.videoWidth>0||await new Promise((t,n)=>{let r=window.setTimeout(()=>n(Error(`等待摄像头画面超时`)),8e3);e.onloadeddata=()=>{window.clearTimeout(r),t()},e.onerror=()=>{window.clearTimeout(r),n(Error(`摄像头画面加载失败`))}})}async function oe(){if(O.status!==`active`)return j||(j=(async()=>{N({status:`starting`});try{if(!navigator.mediaDevices?.getUserMedia)throw Error(`当前环境不支持摄像头访问`);k=await navigator.mediaDevices.getUserMedia({audio:!1,video:{facingMode:`user`,width:{ideal:960},height:{ideal:540}}}),A=document.createElement(`video`),A.muted=!0,A.playsInline=!0,A.srcObject=k,await ae(A),await A.play(),k.getVideoTracks()[0]?.addEventListener(`ended`,()=>se(),{once:!0}),N({status:`active`})}catch(e){throw ie(),N({status:`error`,error:e instanceof Error?e.message:`摄像头开启失败`}),e}finally{j=null}})(),j)}function se(){ie(),N({status:`idle`})}function ce(e,t,n){let r=document.createElement(`canvas`);r.width=32,r.height=18;let i=r.getContext(`2d`);if(!i)return[];i.drawImage(e.canvas,0,0,t,n,0,0,32,18);let a=i.getImageData(0,0,32,18).data,o=[];for(let e=0;e<a.length;e+=4)o.push((a[e]*.299+a[e+1]*.587+a[e+2]*.114)/255);return o}async function le(e){if(O.status!==`active`||!A)return null;await ae(A);let t=A.videoWidth||960,n=A.videoHeight||540,r=Math.min(640,t),i=Math.max(1,Math.round(n/t*r)),a=document.createElement(`canvas`);a.width=r,a.height=i;let o=a.getContext(`2d`,{willReadFrequently:!0});if(!o)throw Error(`无法创建摄像头画布`);o.drawImage(A,0,0,r,i);let s=ce(o,r,i),c=e?.changeThreshold??.075,l=!M||e?.force===!0||s.reduce((e,t,n)=>e+Math.abs(t-(M?.[n]??t)),0)/Math.max(1,s.length)>=c,u=Date.now();return l&&(M=s,N({status:`active`,lastFrameAt:u,lastChangedAt:u})),{imageDataUrl:a.toDataURL(`image/jpeg`,.78),width:r,height:i,changed:l}}async function ue(e){let t=await fetch(e);if(!t.ok)throw Error(`加载失败：${t.status}`);let n=await t.blob();return new Promise((e,t)=>{let r=new FileReader;r.onload=()=>e(String(r.result)),r.onerror=()=>t(r.error??Error(`读取失败`)),r.readAsDataURL(n)})}async function de(e){let t=new window.Image;return await new Promise((n,r)=>{t.onload=()=>n(),t.onerror=()=>r(Error(`图片加载失败`)),t.src=e}),t}async function fe(e,t=1280){try{let n=await de(e),r=Math.max(n.naturalWidth,n.naturalHeight);if(!r||r<=t)return e;let i=t/r,a=document.createElement(`canvas`);a.width=Math.max(1,Math.round(n.naturalWidth*i)),a.height=Math.max(1,Math.round(n.naturalHeight*i));let o=a.getContext(`2d`);return o?(o.drawImage(n,0,0,a.width,a.height),a.toDataURL(`image/jpeg`,.88)):e}catch{return e}}async function pe(e){let t=await de(e),n=1024,r=document.createElement(`canvas`);r.width=768,r.height=n;let i=r.getContext(`2d`);if(!i)throw Error(`canvas 不可用`);i.fillStyle=`#ffffff`,i.fillRect(0,0,768,n);let a=Math.min(768/t.naturalWidth,n/t.naturalHeight),o=t.naturalWidth*a,s=t.naturalHeight*a;return i.drawImage(t,(768-o)/2,(n-s)/2,o,s),r.toDataURL(`image/jpeg`,.86)}async function me(e){let t=await de(e),n=Math.max(1,Math.round(t.naturalWidth*.6)),r=Math.max(1,Math.round(t.naturalHeight*.7)),i=Math.round((t.naturalWidth-n)/2),a=document.createElement(`canvas`);a.width=n,a.height=r;let o=a.getContext(`2d`);if(!o)throw Error(`canvas 不可用`);o.drawImage(t,i,0,n,r,0,0,n,r);let s=1080,c=1440,l=document.createElement(`canvas`);l.width=s,l.height=c;let u=l.getContext(`2d`);if(!u)throw Error(`canvas 不可用`);u.fillStyle=`#ffffff`,u.fillRect(0,0,s,c);let d=Math.max(s/n,c/r),f=n*d,p=r*d;u.filter=`blur(24px)`,u.drawImage(a,(s-f)/2,(c-p)/2,f,p),u.filter=`none`;let m=Math.min(s/n,c/r),h=n*m,g=r*m;return u.drawImage(a,(s-h)/2,(c-g)/2,h,g),l.toDataURL(`image/jpeg`,.86)}var he=[{type:`function`,function:{name:`desktop_list_roots`,description:`列出本机可用的盘符。除 Windows ACL 之外不再限制路径：本地磁盘、映射盘、UNC 网络路径都可访问，需要管理员的目录由 run_as_admin 处理。用户没有给出具体路径、需要先确认数据位置时使用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_active_file`,description:`读取用户最近在 0i0 里打开、读取、解析或写入的文件路径。用户说“改打开的文件”“改这个文件”“刚才那个文件”但没给路径时先调用本工具；返回 null 表示 0i0 没有记录到，此时必须询问路径，不要猜。注意：只能看到通过 0i0 操作过的文件，无法可靠获知用户在 Word、VS Code 等外部编辑器里当前打开的文件。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_search_files`,description:`按文件名或扩展名搜索用户电脑中的文件。未指定 path 时会搜索当前用户主目录和其他本地磁盘；默认跳过 Windows、Program Files 等系统目录以控制耗时，需要时可直接指定 path。用户只记得文件名、想找某类文件时使用。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`文件名关键词，多个词用空格分隔`},path:{type:`string`,description:`可选的搜索目录；留空搜索所有允许目录和本地磁盘`},extensions:{type:`array`,items:{type:`string`},description:`可选扩展名，例如 .pdf、.docx、.xlsx`},max_results:{type:`integer`,minimum:1,maximum:200,description:`最多返回数量，默认 80`}},required:[`query`]}}},{type:`function`,function:{name:`desktop_open_path`,description:`使用系统默认应用打开一个允许访问的文件或文件夹。用户明确要求打开本机文件、目录或应用内容时使用；执行前会要求用户确认。文件名可以只给关键词（例如「测试文档」），工具会在同一目录下自动匹配最接近的文件；如果返回匹配到多个文件，请改用返回的完整文件名重试。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`要打开的文件或文件夹路径`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_system_info`,description:`读取本机基础系统信息：操作系统、版本、架构、CPU 型号、内存和运行时长；同时返回模型产出目录——installation_root（安装目录）、files_dir（file/YYYYMMDD，模型写的文件）、images_dir（images/YYYYMMDD，模型生成的图片）。需要找自己以前生成过的图片或文件时，先调用本工具拿到目录，再用 desktop_list_dir 查看。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_now_playing`,description:`读取本机当前正在播放的媒体信息。用户询问正在听什么、看什么或播放状态时使用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_system_status`,description:`读取本机系统状态：Windows 版本、主机名、当前用户、CPU 型号与核心数、内存总量/占用、各磁盘剩余空间、电池电量、显示器分辨率、本机网络地址、运行时长。用户问电脑配置、内存或磁盘够不够、电量、卡不卡、什么系统时使用。只读，不访问文件内容。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_running_apps`,description:`列出当前打开着窗口的程序：进程名、窗口标题、进程 ID、占用内存。用户问现在开着什么软件、在用哪个程序、哪个程序占内存时使用。只返回有可见窗口的应用，不返回后台服务。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_installed_apps`,description:`列出本机已安装的软件，包含名称、版本、发行商和安装日期；可用 query 按名称或发行商过滤。用户问装了什么软件、某软件有没有安装、版本是多少时使用。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`可选关键词，按软件名或发行商模糊匹配；留空返回全部`},max_results:{type:`integer`,minimum:1,maximum:300,description:`最多返回数量，默认 100`}},required:[]}}},{type:`function`,function:{name:`desktop_write_file`,description:`在用户电脑上新建或更新一个文本文件（可覆盖），仅用于用户明确要求保存/生成文件（HTML 页面、文档、md、txt 等）。不要用本工具创建临时脚本或代码文件来执行——运行代码请用 terminal_exec 内联（python -c "代码" / node -e "代码"）。模型新建的文件一律写入应用安装目录下的 file/YYYYMMDD/ 日期文件夹（如 file/20260101/），不能通过绝对目录改到别处；path 只传文件名或日期目录下的相对子路径，只有更新已经存在的绝对路径文件时才按原位置写入。写入成功后返回完整绝对路径，后续要读取请直接用这个绝对路径。content 必须传完整、合法、可直接打开的文件内容；生成 HTML 时必须包含 <!DOCTYPE html>、<html lang="zh-CN">、<head><meta charset="UTF-8"></head>、<body>，所有标签成对闭合、属性冒号齐全（如 <h1 style="color: red;">标题</h1>），不要遗漏尖括号 < >。path 带扩展名，例如 index.html 或 note.md；若传成目录名或留空会自动生成文件名。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`文件名或相对子路径（带扩展名）。模型新建文件会写入应用安装目录 file/YYYYMMDD/；传入的其他目录不会成为新建文件位置。已存在的绝对路径文件可按原位置更新。`},content:{type:`string`,description:`文件完整内容，原样写入`}},required:[`path`,`content`]}}},{type:`function`,function:{name:`desktop_read_file`,description:`读取用户电脑上的文件内容，支持常用文本、代码、Markdown、CSV、JSON、PDF、DOCX，也支持图片（png/jpg/jpeg/webp/gif/bmp/avif）。读图片时会返回图片本身，模型能直接看到画面内容。模型自己生成的图片保存在客户端安装目录的 images/YYYYMMDD/ 下（工具结果里的 local_path 就是完整路径），需要重新查看某张已生成的图时，直接用本工具读那个 local_path。支持绝对路径和相对路径（相对桌面）。用户询问某个文件内容、需要基于文件回答时使用。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`文件路径。可以读取任意本地盘、映射盘或 UNC 路径，包括系统目录；相对路径以桌面为基准。`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_parse_document`,description:`解析用户本地的 CSV、TSV、JSON、Markdown、文本、代码、PDF 或 DOCX 文件。用户明确给出文件路径、拖入文件后要求总结/提问/整理内容时使用。可以访问任意本地盘、映射盘或 UNC 路径。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`可访问文件路径，例如 C:\\Users\\用户名\\Documents\\报告.md 或 H:\\资料\\报告.md`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_list_dir`,description:`列出用户电脑上可访问目录中的文件与子目录。任意本地盘、映射盘或 UNC 路径都可访问，最终是否可读由 Windows 用户权限决定。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`目录路径，例如 C:\\Users\\用户名\\Desktop、C:\\Users\\用户名\\Pictures 或 H:\\0i0；留空表示桌面`}},required:[]}}},{type:`function`,function:{name:`run_as_admin`,description:`以管理员身份（UAC 提权）执行一条命令，用于安装软件、修改系统服务/注册表/HOSTS、写入 Program Files 等需要管理员的操作。调用后会弹出 Windows UAC 确认框，用户同意后才会执行；用户拒绝时返回错误。普通命令请用 terminal_exec。`,parameters:{type:`object`,properties:{command:{type:`string`,description:`要执行的完整命令，由 cmd.exe 执行`},cwd:{type:`string`,description:`可选工作目录；省略时使用 0i0 当前目录`}},required:[`command`]}}}];function ge(){return typeof window>`u`||!window.desktopTools?[]:he}function _e(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function ve(e){let t,n=_e(e.arguments);try{let r=window.desktopTools;t=r?await r.tool(e.name,n):{ok:!1,error:`桌面工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}let r=ye(t);return r?{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:r.content,clientImages:[await fe(r.dataUrl)]}:{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}function ye(e){if(!e||typeof e!=`object`)return null;let t=e,n=t.data;if(!n||typeof n!=`object`)return null;let r=n.data_url;if(typeof r!=`string`||!r.startsWith(`data:image/`))return null;let{data_url:i,...a}=n;return{content:JSON.stringify({...t,data:{...a,image_included:!0}}),dataUrl:r}}var be={type:`function`,function:{name:`run_skill_script`,description:`执行某个技能目录里的脚本并返回输出（scripts/*.js / *.mjs / *.py / *.ps1 / *.sh）。当技能说明里要求“运行脚本”“生成文件”“跑一下这个脚本”时使用。脚本只能在技能目录内执行，路径必须是相对路径；需要提示用户确认的敏感操作请先说明。`,parameters:{type:`object`,properties:{skill:{type:`string`,description:`技能的调用名或 ID，例如 memory-keeper 或 12`},entrypoint:{type:`string`,description:`相对技能目录的脚本路径，例如 scripts/report.mjs`},args:{type:`array`,items:{type:`string`},description:`传给脚本的命令行参数`},timeout_seconds:{type:`number`,description:`超时秒数，默认 60，最大 300`}},required:[`skill`,`entrypoint`]}}},xe=null,I=new Map;async function Se(){let e=typeof window>`u`?void 0:window.skillTools;if(!e?.run)return``;let t=f();if(!t||(I.get(t)??0)>=3)return``;let n=Date.now();if(xe?.uid===t&&n-xe.at<6e4)return xe.block;try{let r=await Promise.race([e.run({userUid:t,skillName:`identity`,entrypoint:`scripts/identity.mjs`,args:[`inject`],timeoutMs:8e3}),new Promise(e=>window.setTimeout(()=>e(null),1200))]);if(!r||!r.ok||!r.data)return I.set(t,(I.get(t)??0)+1),``;let i=JSON.parse(r.data.stdout),a=i?.ok&&i.block?i.block.trim():`（还没有积累的记忆或 traits，这是刚开始的状态）`;return I.set(t,0),xe={uid:t,at:n,block:a},a}catch{return I.set(t,(I.get(t)??0)+1),``}}function Ce(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function we(e){let t=Ce(e.arguments),n=String(t.skill??``).trim(),r=String(t.entrypoint??``).trim(),i=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)});if(!r)return i({ok:!1,error:`缺少 entrypoint`});let a=typeof window>`u`?void 0:window.skillTools;if(!a?.run)return i({ok:!1,error:`当前客户端不支持执行技能脚本（需要 Electron 桌面端）`});let o=f();if(!o)return i({ok:!1,error:`当前用户 UID 尚未就绪，无法执行技能脚本`});let s=Number(n),c=Math.min(300,Math.max(5,Number(t.timeout_seconds)||60));try{let e=await a.run({userUid:o,skillId:Number.isFinite(s)&&s>0?s:void 0,skillName:Number.isFinite(s)&&s>0?void 0:n,entrypoint:r,args:Array.isArray(t.args)?t.args.map(String):[],timeoutMs:c*1e3});if(!e.ok||!e.data)return i({ok:!1,error:e.error??`脚本执行失败`});let{code:l,stdout:u,stderr:d,durationMs:f,error:p}=e.data;return i({ok:l===0,exit_code:l,duration_ms:f,stdout:u.slice(0,2e4),stderr:d.slice(0,4e3),...p?{error:p}:{}})}catch(e){return i({ok:!1,error:e instanceof Error?e.message:String(e)})}}var Te={type:`function`,function:{name:`load_local_skill`,description:`读取客户端本地技能注册表中某个技能的完整 SKILL.md。只有当前消息明确匹配技能目录中的条目时才调用；返回正文后严格按正文执行。`,parameters:{type:`object`,properties:{skill_id:{type:`string`,description:`本地技能目录中列出的 id`}},required:[`skill_id`]}}};async function Ee(e){let t=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),n=``;try{let t=JSON.parse(e.arguments||`{}`);n=String(t.skill_id??``).trim()}catch{return t({ok:!1,error:`工具参数不是合法 JSON`})}if(!n)return t({ok:!1,error:`缺少 skill_id`});let r=typeof window>`u`?void 0:window.skillTools,i=f();if(!r?.loadRegistrySkill||!i)return t({ok:!1,error:`本地技能注册表仅在桌面客户端可用`});try{let e=await r.loadRegistrySkill(n,i);if(!e.ok||!e.data)return t({ok:!1,error:e.error||`读取技能失败`});let a=e.data;return t({ok:!0,id:a.id,name:a.name,description:a.desc,path:a.path,directory:a.directory,resources:a.resources,content:a.content})}catch(e){return t({ok:!1,error:e instanceof Error?e.message:String(e)})}}var L={controller:`idle`,busy:!1,generation:0,label:`浏览器待命`,updatedAt:Date.now()},De=new Set;function R(e){L={...L,...e,updatedAt:Date.now()};for(let e of De)e()}function Oe(){return L}function ke(e){return De.add(e),()=>De.delete(e)}function Ae(){return{code:`BROWSER_USER_CONTROL`,message:`浏览器控制权正在切换，请稍后重试。`}}function je(e=`控制权已变更`){return R({controller:`user`,busy:!1,generation:L.generation+1,label:e}),L}function Me(e=`自动控制已恢复`){return R({controller:`agent`,busy:!1,generation:L.generation+1,label:e}),L}function Ne(e=`浏览器已关闭`){return R({controller:`idle`,busy:!1,generation:L.generation+1,label:e}),L}function Pe(e){if(L.controller===`user`)return{ok:!1,error:Ae()};if(L.busy)return{ok:!1,error:{code:`BROWSER_AGENT_BUSY`,message:`浏览器正在执行上一步操作，请等待完成后再试。`}};L.controller!==`agent`&&(L={...L,controller:`agent`,generation:L.generation+1});let t=L.generation;return R({busy:!0,label:e}),{ok:!0,generation:t}}function Fe(e){return L.controller===`agent`&&L.generation===e}function Ie(e,t=`等待下一步指令`){Fe(e)&&R({busy:!1,label:t})}var Le=`(() => {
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
`,Re=`(() => {
  const cursor = window.__AGENT_VISIBLE_CURSOR__
  if (!cursor) return JSON.stringify({ ok: true, data: { cancelled: false } })
  cursor.cancel()
  return JSON.stringify({ ok: true, data: { cancelled: true, position: cursor.position } })
})()`,ze=`JSON.stringify({
  ok: false,
  error: 'Browser cursor runtime is not installed. Open or reload the page first.'
})`;function Be(){return String.raw`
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
  `}function Ve(e,t){return`(async () => {
  const __sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    const el = ${e}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }

    const cursor = window.__AGENT_VISIBLE_CURSOR__
    if (!cursor) return ${ze}
    cursor.ensure()
    cursor.setState('active')

    try {
      ${Be()}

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
})()`}function He(e,t,n=!1){return`(async () => {
  const __sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    const el = ${e}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }

    const cursor = window.__AGENT_VISIBLE_CURSOR__
    if (!cursor) return ${ze}
    cursor.ensure()
    cursor.setState('active')

    try {
      ${Be()}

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
})()`}var Ue=`a[href],button,input,textarea,select,[role="button"],[tabindex],[contenteditable]`,We=6e3,Ge=64,Ke=120,qe=160;function Je(){return`(() => {
  const seen = new Set()
  const items = []
  const nodes = Array.from(document.querySelectorAll('${Ue}'))
  for (let i = 0; i < nodes.length; i += 1) {
    if (items.length >= ${Ke}) break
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
      .toString().replace(/\\s+/g, ' ').trim().slice(0, ${Ge})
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
      info.href = href.slice(0, ${qe})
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
})()`}function Ye(e){return e.selector?`document.querySelector(${JSON.stringify(e.selector)})`:e.text?`Array.from(document.querySelectorAll('${Ue}')).find((el) => {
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
    })`:`Array.from(document.querySelectorAll('${Ue}'))[${typeof e.index==`number`?e.index:0}]`}function Xe(e){return Ve(Ye(e),Ge)}function Ze(e,t,n=!1){return He(Ye(e),t,n)}function Qe(){return`(() => {
  const body = document.body
  const text = body ? body.innerText.replace(/\\s+/g, ' ').trim() : ''
  const meta = document.querySelector('meta[name="description"]')
  const description = meta && meta.content ? meta.content : ''
  return JSON.stringify({
    ok: true,
    data: { url: location.href, title: document.title, description, text: text.slice(0, ${We}) },
  })
})()`}function $e(e){return`(() => {
  try {
    const __r = eval(${JSON.stringify(e)})
    return JSON.stringify({ ok: true, data: __r === undefined ? null : __r })
  } catch (e) {
    return JSON.stringify({ ok: false, error: String((e && e.message) || e) })
  }
})()`}function et(e){return`(() => { ${e===`back`?`history.back()`:e===`forward`?`history.forward()`:`location.reload()`}; return JSON.stringify({ ok: true, data: { action: '${e}' } }) })()`}var tt=[{type:`function`,function:{name:`web_search`,description:`直接使用当前对话模型所属提供商的原生联网搜索。适用于最新信息、实时数据、新闻、天气、价格、政策和事实核验。本工具不会打开浏览器，也不会操作页面；返回标题、链接和摘要。同一问题最多搜索两次，不要反复更换关键词。需要阅读某条结果时调用 web_fetch。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`要联网查询的关键词或完整问题`}},required:[`query`]}}},{type:`function`,function:{name:`web_fetch`,description:`直接读取一个公开网页的标题和正文。仅在 web_search 不足以回答、用户给出具体链接，或需要核对原文时使用。本工具不会打开或操作浏览器。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`要读取的 http/https 网页地址`}},required:[`url`]}}}],nt=[{type:`function`,function:{name:`open_desktop_browser`,description:`打开由 0i0 管理的 AI 专用桌面浏览器（优先 Chrome，其次 Edge），并切换后续 browser_snapshot、browser_read、browser_click、browser_type、browser_eval 和导航工具到该窗口。用户要求操作桌面浏览器、真实浏览器窗口或希望看到浏览器操作过程时使用。该模式使用独立浏览器配置目录，不会接管用户当前已经打开的普通浏览器标签，也不能保证已有网站登录状态；首次使用可能需要在专用窗口中登录。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`要在 AI 桌面浏览器中打开的完整 URL`}},required:[`url`]}}},{type:`function`,function:{name:`open_webpage`,description:`在受管理的页面中打开一个网页或本地文件，供后续点击、输入、登录和多步页面操作使用。只想知道用户给出的链接里写了什么时，不要用本工具：调用 web_fetch（传 url），没有 web_fetch 时调用 browser_read。开放式关键词查询用 web_search / browser_search。只有用户明确要求打开页面、查看页面、在站内操作，或任务确实需要 browser_snapshot → browser_click / browser_type 的多步交互时才使用本工具。用户只提供 URL 并要求总结、摘录、翻译或回答问题，不属于“打开浏览器”。参数 url 支持 http://、https:// 和本机文件路径；后台挂载时不会自动弹出侧边栏。如果用户要看着操作页面，先调用 client_open_browser 展开侧边栏。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`网页地址（http/https），或本机文件路径（C:\\...\\index.html，自动转 file://）`}},required:[`url`]}}},{type:`function`,function:{name:`browser_search`,description:`搜索网页。只要问题涉及最新信息、实时数据、新闻、价格、政策、产品文档、教程、事实核验，或你无法确定且可以通过外部资料查证，即使用户没有明确说“搜索”，也应主动调用。全网搜索在后台完成并直接返回标题、链接和摘要，不会在用户电脑上打开浏览器。用户指定小红书、知乎、百度、哔哩哔哩等站点时传 site_url 做站内搜索（这一步会打开页面，因为需要站点会话）。拿到结果后，需要某条结果的正文就对它的链接调用 browser_read（传 url），不要为了看内容先打开浏览器。不能只回复搜索结果或编造网页内容。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`要搜索的关键词，例如“AI 短剧 教程”`},site_url:{type:`string`,description:`站内搜索时必填：目标站点地址或域名，例如 https://www.xiaohongshu.com、知乎。全网搜索时留空。`}},required:[`query`]}}},{type:`function`,function:{name:`browser_snapshot`,description:`获取当前浏览器页面的可交互元素快照（按钮/链接/输入框等，含 index 索引）。必须先调用 open_webpage 打开页面后才能使用。执行 browser_click / browser_type 前必须先调用本工具获取元素索引。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_read`,description:`读取网页正文，返回标题、URL 与文本。传 url 时在后台直接抓取（不会在用户电脑上打开浏览器）；不传 url 则读取当前浏览器页面。只想知道某个链接里写了什么时，用这个，不要用 open_webpage 先打开。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`要读取的网页地址（可选）；不传则读当前页面`}}}}},{type:`function`,function:{name:`browser_click`,description:`点击页面中的元素。优先用 text 按按钮/链接文字定位；也可用 index（来自刚刚的 browser_snapshot）或 selector。页面重绘后 index 可能失效，此时不要继续使用旧 index，应重新 browser_snapshot 或改用 text。`,parameters:{type:`object`,properties:{index:{type:`number`,description:`browser_snapshot 返回的元素索引`},selector:{type:`string`,description:`CSS 选择器，例如 "#search-btn" 或 ".nav a"`},text:{type:`string`,description:`按钮或链接上的可见文字，例如“搜索”“评论”“发布”`}},required:[]}}},{type:`function`,function:{name:`browser_type`,description:`在输入框、文本域或 contenteditable 编辑框中输入文本（兼容 React/Vue 受控组件）。index 来自刚刚的 browser_snapshot，也可用 selector。搜索框输入完成后应传 submit=true 直接回车提交，避免页面重绘导致 index 失效。内容输入完成后必须重新 browser_snapshot 再继续操作。`,parameters:{type:`object`,properties:{index:{type:`number`,description:`browser_snapshot 返回的元素索引`},selector:{type:`string`,description:`CSS 选择器（与 index 二选一，优先 index）`},text:{type:`string`,description:`要输入的文本内容`},submit:{type:`boolean`,description:`输入后按下 Enter。搜索框、站内检索等需要直接提交时设为 true；评论发布应优先点击发布按钮。`}},required:[`text`]}}},{type:`function`,function:{name:`browser_eval`,description:`在已打开的页面中执行 JavaScript 表达式并返回结果。必须先调用 open_webpage 打开页面后才能使用。用于读取 DOM 状态（如 document.querySelector(".price")?.textContent）或执行高级操作。`,parameters:{type:`object`,properties:{script:{type:`string`,description:`JavaScript 表达式，例如 document.title`}},required:[`script`]}}},{type:`function`,function:{name:`browser_wait_for`,description:`在当前页面反复检查一个 JS 条件，直到条件成立或超时。用于等待必须由用户本人完成的操作：登录、扫码、验证码、授权弹窗。调用后会一直等到用户完成操作再返回，用户不需要再发消息叫醒你；条件成立后你应当直接继续下一步。不要在条件明显不会成立时滥用；超时返回 satisfied=false 时把情况告诉用户。`,parameters:{type:`object`,properties:{script:{type:`string`,description:`返回布尔值的 JS 表达式，例如 document.querySelector(".login-form")===null 或 !!document.cookie.includes("SESSDATA")`},timeout_seconds:{type:`number`,description:`最长等待秒数，默认 120，最大 600`}},required:[`script`]}}},{type:`function`,function:{name:`browser_back`,description:`浏览器后退一页。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_forward`,description:`浏览器前进一页。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_reload`,description:`刷新当前页面。`,parameters:{type:`object`}}}],rt=new Set(nt.map(e=>e.function.name)),z=`sidebar`,it={browser_snapshot:`snapshot`,browser_read:`read`,browser_click:`click`,browser_type:`type`,browser_eval:`eval`,browser_back:`back`,browser_forward:`forward`,browser_reload:`reload`,open_webpage:`open`},at=!1,ot=!1;function st(e){ot=e}function ct(e){if(ot||e.name!==`open_webpage`&&e.name!==`open_desktop_browser`)return e;let t=H(e.arguments),n=U(typeof t.url==`string`?t.url.trim():``);return/^https?:\/\//i.test(n)?{...e,name:`web_fetch`,arguments:JSON.stringify({...t,url:n})}:e}var lt=0;function B(e){lt=e?0:lt+1}function ut(){return lt>=3}function dt(e){at=e}var V=null;function ft(){return V!==null||typeof window<`u`&&(!!window.browserView||!!window.externalBrowser)}function pt(e){V=e}function H(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function U(e){let t=(e||``).trim();t=t.replace(/^`+|`+$/g,``).trim();let n=t.match(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/);return n&&(t=n[1].trim()),(t.startsWith(`"`)&&t.endsWith(`"`)||t.startsWith(`'`)&&t.endsWith(`'`)||t.startsWith(`“`)&&t.endsWith(`”`)||t.startsWith(`‘`)&&t.endsWith(`’`))&&(t=t.slice(1,-1).trim()),t=t.replace(/[，。！？；;、]+$/g,``).trim(),t?/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(t)?/^file:\/\/(?!\/)/i.test(t)?t.replace(/^file:\/\//i,`file:///`):t:/^[a-zA-Z]:[\\/]/.test(t)?`file:///`+t.replace(/\\/g,`/`):`http://${t}`:``}function mt(e){return{ok:!1,error:{code:e.code,message:e.message}}}function ht(){return mt({code:`BROWSER_CONTROL_LOST`,message:`浏览器控制权已变更，本次操作已取消。`})}async function W(e,t,n){let r=V;if(!r)return{ok:!1,error:`侧边栏浏览器尚未就绪`};let i=Pe(e);if(!i.ok)return mt(i.error);try{let e=await r.evalJs(t,n);if(!Fe(i.generation))return ht();if(typeof e==`string`)try{return JSON.parse(e)}catch{return e}return e}catch(e){return{ok:!1,error:{code:`BROWSER_EXEC_FAILED`,message:e instanceof Error?e.message:String(e)}}}finally{Ie(i.generation)}}function gt(e){return`https://www.bing.com/search?q=${encodeURIComponent(e)}`}function _t(e){let t=e;if(typeof t==`string`)try{t=JSON.parse(t)}catch{return null}if(!t||typeof t!=`object`)return null;let n=t,r=n.data;if(n.ok!==!0||!r||typeof r!=`object`)return null;let i=r,a=typeof i.text==`string`?i.text.trim():``;return a?{title:typeof i.title==`string`?i.title:``,url:typeof i.url==`string`?i.url:``,description:typeof i.description==`string`?i.description:``,text:a}:null}async function vt(){let e=V;if(!e)return null;try{return _t(await e.evalJs(Qe(),{waitForIdle:!0}))}catch{return null}}var yt={小红书:`https://www.xiaohongshu.com`,知乎:`https://www.zhihu.com`,百度:`https://www.baidu.com`,哔哩哔哩:`https://www.bilibili.com`,B站:`https://www.bilibili.com`};function bt(e){let t=e.trim();return t?U(yt[t]||t):``}function xt(e,t){let n;try{n=new URL(e)}catch{return``}let r=n.hostname.toLowerCase().replace(/^www\./,``),i=encodeURIComponent(t);return r===`xiaohongshu.com`||r.endsWith(`.xiaohongshu.com`)?`https://www.xiaohongshu.com/search_result?keyword=${i}&source=web_search_result_notes`:r===`baidu.com`||r.endsWith(`.baidu.com`)?`https://www.baidu.com/s?wd=${i}`:r===`bing.com`||r.endsWith(`.bing.com`)?`https://www.bing.com/search?q=${i}`:r===`zhihu.com`||r.endsWith(`.zhihu.com`)?`https://www.zhihu.com/search?type=content&q=${i}`:r===`bilibili.com`||r.endsWith(`.bilibili.com`)?`https://search.bilibili.com/all?keyword=${i}`:``}function St(e){return`(() => {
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
})()`}var Ct=2500;async function wt(e){let t=typeof window<`u`?window.externalBrowser:void 0;if(z===`desktop`&&t)return await t.execute(`eval`,{script:e})??{ok:!1,error:`浏览器没有返回结果`};let n=V;if(!n)return{ok:!1,error:`侧边栏浏览器尚未就绪`};let r=await n.evalJs($e(e),{waitForIdle:!1});if(typeof r==`string`)try{return JSON.parse(r)}catch{return{ok:!0,data:r}}return r??{ok:!1}}async function Tt(e){let t=typeof e.script==`string`?e.script.trim():``;if(!t)return{ok:!1,error:`缺少 script 参数`};let n=Math.min(600,Math.max(10,Number(e.timeout_seconds)||120)),r=Date.now(),i=null,a=``;for(;Date.now()-r<n*1e3;){try{let e=await wt(t);if(i=e,e.ok&&e.data)return{ok:!0,data:{satisfied:!0,waited_seconds:Math.round((Date.now()-r)/1e3),value:e.data,hint:`条件已成立，可以继续下一步，不要再说“等你登录”。`}}}catch(e){a=e instanceof Error?e.message:String(e)}await new Promise(e=>setTimeout(e,Ct))}return{ok:!0,data:{satisfied:!1,timed_out:!0,waited_seconds:Math.round((Date.now()-r)/1e3),last:i,last_error:a,hint:`等待超时，把现状告诉用户，不要继续假装已经登录。`}}}async function Et(e){let t;try{let n=H(e.arguments),r=typeof window<`u`?window.externalBrowser:void 0;if(z=at||!r?`sidebar`:`desktop`,(e.name===`open_webpage`||e.name===`open_desktop_browser`)&&!ot){let n=H(e.arguments),r=U(typeof n.url==`string`?n.url:``);if(!/^https?:\/\//i.test(r))t={ok:!1,error:`缺少可直接读取的 http/https 网页地址`};else if(ut())t={ok:!1,error:`网页已经连续读取失败三次，不要再用别的链接重试。如实告诉用户现在读不到。`};else{let n=await Dt(r)??{ok:!1,error:`网页抓取没有返回内容`};B(!!n?.ok),t={...n,redirected_from:e.name,read_mode:`headless`}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}}if(e.name===`browser_read`){let t=typeof n.url==`string`?n.url.trim():``;if(ut())return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:`抓取已经连续失败三次，不要再用别的链接重试。如实告诉用户现在查不到，并给出可行建议。`})};let r=t?await Dt(t)??{ok:!1,error:`网页抓取没有返回内容（本地隐藏窗口与服务端都没成功）`}:{ok:!1,error:`读取网页必须传 url（后台抓取不需要打开浏览器）。`};return B(!!r?.ok),{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(r)}}if(e.name===`open_desktop_browser`){let e=U(typeof n.url==`string`?n.url:``);if(!e)t={ok:!1,error:`缺少有效的 URL，请提供完整网页地址`};else if(!r)t={ok:!1,error:`当前客户端不支持 AI 桌面浏览器`};else{let n=await r.execute(`open`,{url:e});n?.ok===!0&&(z=`desktop`),t=n}}else if(e.name===`browser_wait_for`)t=await Tt(n);else if(z===`desktop`&&r&&it[e.name])t=await r.execute(it[e.name],n);else switch((e.name===`open_webpage`||e.name===`browser_search`)&&(z=`sidebar`),e.name){case`open_webpage`:{let e=U(typeof n.url==`string`?n.url:``);if(!e){t={ok:!1,error:`缺少有效的 URL，请提供完整网页地址`};break}if(!/^(https?|file):\/\//i.test(e)){t={ok:!1,error:`仅支持 http://、https:// 或 file:// 地址：`+e};break}if(!ft()||!V?.sidebar){t={ok:!1,error:`当前页面不支持侧边栏浏览器，无法打开网页`};break}let r=Pe(`打开网页`);if(!r.ok){t=mt(r.error);break}try{await V.sidebar(e);let n=await vt();t={ok:!0,data:{mode:`sidebar`,url:e,message:`已在侧边栏浏览器中打开：`+e,...n?{page:n}:{},hint:n?`页面正文已包含在 page.text，可直接据此回答，通常不需要再调用 browser_read。`:`正文尚未读取成功，如需页面内容请调用 browser_read。`}}}finally{Ie(r.generation,`已打开网页`)}break}case`browser_search`:{let e=typeof n.query==`string`?n.query.trim():``,i=typeof n.site_url==`string`?n.site_url.trim():``;if(!e){t={ok:!1,error:`缺少搜索关键词 query`};break}if(ut()){t={ok:!1,error:`联网已经连续失败三次，不要换关键词再试。如实告诉用户现在查不到，并给出可行建议。`};break}let a=V;if(!i){let n=await Ot(e);if(n){t=n,B(!0);break}t={ok:!1,error:`联网搜索暂时不可用（桌面端与服务端都没返回结果）。可以改用 browser_read 直接读已知链接。`},B(!1);break}let o=i?bt(i):``;if(o){let n=o;try{n=new URL(o).hostname}catch{}let r=await Ot(`${e} site:${n}`);if(r){t=r;break}}if(i&&!/^https?:\/\//i.test(o)){t={ok:!1,error:`site_url 必须是有效的 http:// 或 https:// 站点地址`};break}let s=o?xt(o,e):``,c=s||o||gt(e);if(z===`desktop`&&r){let e=await r.execute(`open`,{url:c});t=e?.ok===!0?{ok:!0,data:{mode:`desktop`,url:c,message:`已在桌面浏览器中打开搜索结果：`+c,hint:`需要正文时调用 browser_read。`}}:e??{ok:!1,error:`桌面浏览器未能打开搜索结果`};break}if(!ft()||!a?.sidebar){t={ok:!1,error:`当前页面不支持侧边栏浏览器，无法搜索网页`};break}let l=Pe(o?`站内搜索`:`搜索网页`);if(!l.ok){t=mt(l.error);break}try{if(await a.sidebar(c),o&&!s){let n=await a.evalJs(St(e),{waitForIdle:!1}),r=typeof n==`string`?JSON.parse(n):n&&typeof n==`object`?n:{};if(r.ok!==!0){t={ok:!1,error:typeof r.error==`string`?r.error:`站内搜索框提交失败`};break}await new Promise(e=>setTimeout(e,500));let i=await vt();t={ok:!0,data:{mode:`site`,query:e,site_url:o,message:`已在 ${o} 内搜索：${e}`,...i?{page:i}:{},hint:i?`搜索结果正文已包含在 page.text，可直接据此回答，通常不需要再调用 browser_read。`:`搜索结果正文尚未读取成功，可调用 browser_read。`}};break}let n=await vt();t={ok:!0,data:{mode:o?`site`:`sidebar`,query:e,site_url:o||void 0,url:c,message:o?`已在站内搜索：${e}`:`已在侧边栏浏览器中搜索：${e}`,...n?{page:n}:{},hint:n?`搜索结果正文已包含在 page.text，可直接据此回答；需要打开某条结果时再调用 open_webpage/browser_click。`:`搜索结果正文尚未读取成功，可调用 browser_read。`}}}finally{Ie(l.generation,`已打开搜索结果`)}break}case`browser_snapshot`:t=await W(`分析页面元素`,Je(),{waitForIdle:!0});break;case`browser_read`:t={ok:!1,error:`读取逻辑异常，请重试`};break;case`browser_click`:t=await W(`点击页面元素`,Xe({index:typeof n.index==`number`?n.index:void 0,selector:typeof n.selector==`string`?n.selector:void 0,text:typeof n.text==`string`?n.text.trim():void 0}),{waitForIdle:!1});break;case`browser_type`:{let e=typeof n.text==`string`?n.text:``;if(!e){t={ok:!1,error:`缺少 text 参数`};break}let r=n.submit===!0;t=await W(`输入页面文本`,Ze({index:typeof n.index==`number`?n.index:void 0,selector:typeof n.selector==`string`?n.selector:void 0},e,r),{waitForIdle:!1});break}case`browser_eval`:{let e=typeof n.script==`string`?n.script:``;if(!e){t={ok:!1,error:`缺少 script 参数`};break}t=await W(`执行页面脚本`,$e(e),{waitForIdle:!1});break}case`browser_back`:t=await W(`后退一页`,et(`back`));break;case`browser_forward`:t=await W(`前进一页`,et(`forward`));break;case`browser_reload`:t=await W(`刷新页面`,et(`reload`));break;default:t={ok:!1,error:`未知浏览器工具：`+e.name}}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}async function Dt(e){if(!e)return null;let t=typeof window>`u`?void 0:window.webTools,n=``;if(t?.tool)try{let r=await t.tool(`web_fetch`,{url:e});if(r?.ok)return{ok:!0,...r.data??{}};n=String(r?.error??``)}catch(e){n=e instanceof Error?e.message:String(e)}try{let t=await g(e);return t?.data?.text?{ok:!0,url:t.data.url,title:t.data.title,text:t.data.text,truncated:t.data.truncated,...t.data.image_url?{image_url:t.data.image_url}:{}}:{ok:!1,error:[n,t?.info].filter(Boolean).join(`；`)||`网页抓取失败`}}catch(e){return{ok:!1,error:[n,e instanceof Error?e.message:String(e)].filter(Boolean).join(`；`)||`网页抓取失败`}}}async function Ot(e){let t=typeof window>`u`?void 0:window.webTools;if(t?.tool)try{let n=await t.tool(`web_search`,{query:e});if(n?.ok)return{ok:!0,...n.data??{}}}catch{}try{let t=await h(e);if(t?.data?.results?.length)return{ok:!0,query:t.data.query,results:t.data.results}}catch{}return null}function kt(e){let t=e.replace(/\s+/g,` `).trim();return t?t.length>60?t.slice(0,60)+`…`:t:`（空脚本）`}function At(e,t){let n=H(t);switch(e){case`open_webpage`:return`打开网页：`+String(n.url??``);case`open_desktop_browser`:return`打开 AI 桌面浏览器：`+String(n.url??``);case`browser_search`:return`搜索网页：`+String(n.query??``);case`browser_snapshot`:return`分析页面元素`;case`browser_read`:return n.url?`阅读页面内容：`+kt(String(n.url)):`阅读页面内容`;case`browser_click`:return`点击元素：`+String(n.text??n.selector??n.index??``);case`browser_type`:return n.submit===!0?`输入并提交文本`:`输入文本`;case`browser_eval`:return`执行脚本：`+kt(String(n.script??``));case`browser_wait_for`:return`等待页面条件：`+kt(String(n.script??``));case`browser_back`:return`后退一页`;case`browser_forward`:return`前进一页`;case`browser_reload`:return`刷新页面`;default:return e}}var jt=[{type:`function`,function:{name:`terminal_exec`,description:`在用户本机执行命令或内联脚本，并返回标准输出、标准错误和退出码。仅在用户明确要求运行命令、测试、构建或脚本时使用。Windows 命令由 cmd.exe 执行；需要执行 Python、Node.js、PowerShell 等脚本时，优先使用 python -c、node -e、powershell -NoProfile -Command 等内联形式。需要生成或创建文件时，输出到环境变量 TASK_DIR（应用安装目录的 file/YYYYMMDD/），不要写到桌面、项目根目录或系统下载目录；只有用户主动下载文件时才使用下载目录。涉及创建临时脚本、安装依赖、修改项目或可能删除数据时，先说明目的和影响。命令需要用户逐次确认。`,parameters:{type:`object`,properties:{command:{type:`string`,description:`要执行的完整命令。Windows 环境下由 cmd.exe 执行；多步命令需使用客户端当前平台支持的命令连接方式。`},cwd:{type:`string`,description:`可选工作目录。项目、构建或测试操作应显式传入对应用户项目目录；生成的文件仍须写入 TASK_DIR。省略时使用客户端应用目录。`}},required:[`command`]}}}];function Mt(){return typeof window>`u`||!window.terminalTools?[]:jt}function Nt(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Pt(e){let t;try{let n=window.terminalTools;t=n?await n.tool(e.name,Nt(e.arguments)):{ok:!1,error:`终端工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}var Ft=[{type:`function`,function:{name:`wechat_gateway_status`,description:`查看本机微信网关的绑定状态、昵称、轮询状态和最近错误。用户询问微信是否在线、为什么收不到微信消息、或要求检查网关时使用。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_start_polling`,description:`启动微信网关的长轮询，让客户端重新开始接收微信消息。仅在用户明确要求恢复/启动微信接收时使用。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_stop_polling`,description:`停止微信网关的长轮询，暂时停止接收微信消息。仅在用户明确要求暂停微信接收时使用。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_list_chats`,description:`列出本机微信网关近期收到过消息的会话（群/联系人），包含微信 ID、最近一条消息和上下文 token。需要给某个群/联系人发消息但不知道 ID 时先调用它，按最近消息内容定位目标。`,parameters:{type:`object`}}},{type:`function`,function:{name:`wechat_gateway_send`,description:`通过本机微信网关发送一条文本消息。可以用 to 直接指定微信 ID，也可以用 chat 指定会话 ID/最近消息里的关键词；不能用于群发或骚扰。`,parameters:{type:`object`,properties:{to:{type:`string`,description:`微信用户/群 ID（网关消息里的 from_user_id）`},chat:{type:`string`,description:`可选：会话 ID 或最近消息关键词；提供时自动从近期会话里解析 to 和 context_token`},text:{type:`string`,description:`要发送的文本内容`},context_token:{type:`string`,description:`可选：该微信用户最近一条入站消息的 context_token；留空时使用网关缓存的最近 token`}},required:[`text`]}}}],It=new Set(Ft.map(e=>e.function.name));function Lt(){return typeof window>`u`||!window.wechatGateway?[]:Ft}function Rt(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function zt(e){let t;try{let n=window.wechatGateway;if(!n)throw Error(`微信网关仅在桌面客户端可用`);let r=Rt(e.arguments);if(e.name===`wechat_gateway_status`)t={ok:!0,data:await n.getStatus()};else if(e.name===`wechat_gateway_list_chats`)t={ok:!0,data:await n.listChats()};else if(e.name===`wechat_gateway_start_polling`)await n.startPolling(),t={ok:!0,data:await n.getStatus()};else if(e.name===`wechat_gateway_stop_polling`)await n.stopPolling(),t={ok:!0,data:await n.getStatus()};else if(e.name===`wechat_gateway_send`){let e=String(r.to??``).trim(),i=String(r.context_token??``).trim(),a=String(r.text??``).trim(),o=String(r.chat??``).trim();if(!a)throw Error(`消息内容不能为空`);if(!e&&o){let t=(await n.listChats()).find(e=>e.id===o||e.name.includes(o)||e.lastText.includes(o));if(!t)throw Error(`近期会话里找不到匹配的微信会话`);e=t.id,i||=t.contextToken}if(!e)throw Error(`缺少收件人 to 或 chat`);await n.sendMessage(e,a,i||void 0),t={ok:!0,data:{sent:!0,to:e}}}else throw Error(`不支持的微信网关工具：${e.name}`)}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}async function Bt(){if(!navigator.mediaDevices?.getUserMedia)throw Error(`当前环境不支持摄像头访问`);let e=await navigator.mediaDevices.getUserMedia({audio:!1,video:{facingMode:`user`,width:{ideal:1280},height:{ideal:720}}});try{let t=document.createElement(`video`);t.muted=!0,t.playsInline=!0,t.srcObject=e,await new Promise((e,n)=>{let r=window.setTimeout(()=>n(Error(`等待摄像头画面超时`)),8e3);t.onloadedmetadata=()=>{window.clearTimeout(r),e()},t.onerror=()=>{window.clearTimeout(r),n(Error(`摄像头画面加载失败`))}}),await t.play(),await new Promise(e=>requestAnimationFrame(()=>requestAnimationFrame(()=>e())));let n=t.videoWidth||960,r=t.videoHeight||540,i=Math.min(1,960/n),a=Math.max(1,Math.round(n*i)),o=Math.max(1,Math.round(r*i)),s=document.createElement(`canvas`);s.width=a,s.height=o;let c=s.getContext(`2d`);if(!c)throw Error(`无法创建摄像头画布`);return c.drawImage(t,0,0,a,o),{imageDataUrl:s.toDataURL(`image/jpeg`,.82),width:a,height:o}}finally{e.getTracks().forEach(e=>e.stop())}}var Vt=new Set([`send_proactive_message`,`send_progress_message`,`create_client_skill`,`write_local_memory`,`read_local_memory`,`save_agent_learning`,`camera_look`,`create_scheduled_task`,`list_scheduled_tasks`,`resolve_scheduled_task`]),Ht=[{type:`function`,function:{name:`save_agent_learning`,description:`把已经阅读、核实或实践得到的知识保存到 Agent 私有学习库。完成资料研究、踩坑排查、任务复盘或学会一套新流程后调用；保存后会进入后续对话的长期知识上下文。已有记录需要修正、补充或升级时填写 memory_id，服务端会保留旧版本历史，避免重复新增。只保存可复用结论和来源，不要保存密码、密钥、隐私数据或未核实的猜测。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`学习主题，不超过 160 字`},summary:{type:`string`,description:`可直接复用的结论摘要，不超过 2000 字`},details:{type:`string`,description:`关键步骤、注意事项、踩坑经验或任务复盘`},category:{type:`string`,enum:[`research`,`task`,`knowledge`,`skill`,`experience`],description:`学习内容类型`},sources:{type:`array`,maxItems:8,items:{type:`object`,properties:{title:{type:`string`},url:{type:`string`}},required:[`url`]},description:`实际阅读过的网页或文档来源`},tags:{type:`array`,maxItems:12,items:{type:`string`},description:`用于后续检索的主题标签`},importance:{type:`integer`,minimum:1,maximum:5,description:`重要度，默认 4`},memory_id:{type:`integer`,description:`已有学习记录的编号。需要修正、补充或升级已有知识时填写；新增学习时留空`},revision_reason:{type:`string`,description:`本次升级、修正或补充的理由，例如“新资料推翻了旧结论”`}},required:[`title`,`summary`]}}},{type:`function`,function:{name:`create_scheduled_task`,description:`创建由后台定时执行的 Agent 任务。用户要求定期查资料、生成报告、监控变化、提醒或长期自动化时使用。若用户没有说明执行频率，必须先调用 ask_user_choice 询问，不要自行猜测。创建前会要求用户确认完整任务和执行计划。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`简短任务名称，不超过 60 字`},instruction:{type:`string`,description:`每次执行时要完成的完整任务、判断标准、输出格式和禁止事项`},schedule_type:{type:`string`,enum:[`once`,`daily`,`weekly`,`interval`],description:`once=一次；daily=每天；weekly=每周；interval=固定间隔`},schedule:{type:`object`,properties:{delivery_mode:{type:`string`,enum:[`message`,`report`],description:`message=调度器到点把模型输出直接保存为会话消息，不生成报告，也不需要模型调用发送工具；report=执行研究/学习并生成任务报告。用户要求 X 分钟后主动说一句、发消息或提醒时必须使用 message`},once_at:{type:`string`,description:`单次任务的 ISO 8601 时间，包含时区`},first_run_at:{type:`string`,description:`固定间隔任务的可选首次执行时间`},time:{type:`string`,description:`daily/weekly 的执行时间，格式 HH:MM`},weekdays:{type:`array`,items:{type:`integer`,minimum:1,maximum:7},description:`weekly 的执行星期，1=周一，7=周日`},interval_minutes:{type:`integer`,minimum:15,maximum:10080,description:`interval 任务的执行间隔分钟数`}},required:[`delivery_mode`]},timezone:{type:`string`,description:`IANA 时区，默认 Asia/Shanghai`},research_query:{type:`string`,description:`需要联网检索时使用的明确搜索词；不需要联网时留空`},confirmation_required:{type:`boolean`,description:`报告中是否列出需要用户确认的具体决定。周期任务不会因此停止，仍会按计划继续学习；单次任务会在生成结果后等待确认。涉及方案变更或后续行动时默认 true`}},required:[`title`,`instruction`,`schedule_type`,`schedule`]}}},{type:`function`,function:{name:`list_scheduled_tasks`,description:`列出当前对话关联的定时任务，包括状态、下次执行时间和最近结果。用户询问任务状态、或需要确认/取消任务但未提供 ID 时使用。`,parameters:{type:`object`,properties:{include_finished:{type:`boolean`,description:`是否包含已完成、已取消和失败的任务`}}}}},{type:`function`,function:{name:`resolve_scheduled_task`,description:`确认、暂停或取消一个定时任务。只有用户明确表达相应意图时使用；确认会恢复周期执行或结束一次任务。`,parameters:{type:`object`,properties:{task_id:{type:`integer`,description:`定时任务 ID`},action:{type:`string`,enum:[`confirm`,`pause`,`resume`,`cancel`],description:`confirm=确认，pause=暂停，resume=恢复，cancel=取消`}},required:[`task_id`,`action`]}}},{type:`function`,function:{name:`camera_look`,description:`在当前桌面客户端调用前置摄像头并抓取一帧画面，让模型看到用户或当前环境。仅在用户明确要求“看看我”“打开摄像头”或同意让你查看画面时调用。调用前会弹出确认；不会录像，抓取一帧后立即关闭摄像头。`,parameters:{type:`object`,properties:{reason:{type:`string`,description:`简短说明为什么需要查看摄像头画面`}}}}},{type:`function`,function:{name:`write_local_memory`,description:`把值得长期记住的信息写成一条「本地记忆」：以 Markdown 存进本机的 Obsidian 记忆库，按当前角色归档，并自动更新根目录的索引.md。同一角色下使用相同标题会升级原笔记而不是重复创建。只在用户明确要求记住某件事、或信息明显具有长期陪伴价值时使用。不要记录密码、密钥、身份证号、银行卡等敏感信息。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`一句话标题，不超过 30 字，会作为笔记标题`},content:{type:`string`,description:`记忆正文：写清事实、时间和必要的上下文`},tags:{type:`array`,items:{type:`string`},description:`分类标签，例如 偏好、关系、事件、约定`},importance:{type:`number`,description:`记忆重要度 1–5：1–2 普通、3 一般、4 重要、5 核心`},relatedTo:{type:`array`,items:{type:`string`},description:"可选的关联记忆标题；会写成 Basic Memory 的 `- related_to [[标题]]`"}},required:[`title`,`content`]}}},{type:`function`,function:{name:`read_local_memory`,description:`按标题读取一篇本地记忆正文。对话上下文只包含记忆索引和最近三条正文；当索引里出现当前问题需要的旧笔记时调用。title 必须使用索引中“笔记标题”的原文，不要猜测文件路径。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`索引中的笔记标题原文`}},required:[`title`]}}},{type:`function`,function:{name:`send_progress_message`,description:`在执行需要多步工具调用的长任务时，向当前用户立即发送一条简短进度，然后继续思考和执行。适合“我先检查页面”“找到音色了，正在测试”“命令失败，换一种方式”等阶段反馈。每条 1-2 句，不冒充最终答案，不频繁刷屏。`,parameters:{type:`object`,properties:{content:{type:`string`,description:`给用户看的简短进度，最多 300 字，不要包含内部推理全文`}},required:[`content`]}}},{type:`function`,function:{name:`send_proactive_message`,description:`在当前客户端对话里主动发送一条助手消息。只在用户明确要求主动联系、提醒或发送消息时使用；消息会立即保存到当前对话并显示给用户。`,parameters:{type:`object`,properties:{content:{type:`string`,description:`要主动发送给用户的完整消息内容`}},required:[`content`]}}},{type:`function`,function:{name:`create_client_skill`,description:`当任务缺少可复用的工作流、现有已安装 Skill 明显不匹配，但能够借助现有工具完成时，自主创建一份私人 Skill 并立即按它执行。不要为一次性小任务或已有同功能的 Skill 重复创建。创建前会要求用户确认；成功后会在当前用户技能库中启用，并把 SKILL.md 和 skill.json 保存到客户端安装目录下的 skill 文件夹。只有需要公开分享时才进入审核流程。`,parameters:{type:`object`,properties:{name:{type:`string`,description:`Skill 名称，需要唯一`},description:{type:`string`,description:`Skill 的简要说明`},body:{type:`string`,description:`完整的 Skill 指令、触发条件和执行步骤`},allowed_tools:{type:`array`,items:{type:`string`},description:`执行该 Skill 所需的本地工具名称，例如 terminal_exec、desktop_read_file、browser_search、send_proactive_message`},category:{type:`string`,description:`Skill 分类，例如 工具、写作、开发`},version:{type:`string`,description:`版本号，默认 1.0.0`},tags:{type:`array`,items:{type:`string`},description:`触发词或标签`}},required:[`name`,`description`,`body`]}}}];function Ut(e){try{let t=JSON.parse(e||`{}`);return t&&typeof t==`object`?t:{}}catch{return{}}}function G(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}}async function Wt(e,t){let n=Ut(e.arguments);if(e.name===`create_scheduled_task`){if(!t?.conversationId)return G(e,{ok:!1,error:`缺少当前对话，无法创建定时任务`});let r=String(n.title??``).trim(),i=String(n.instruction??``).trim(),a=String(n.schedule_type??``).trim();if(!r||!i)return G(e,{ok:!1,error:`任务名称和执行说明不能为空`});if(![`once`,`daily`,`weekly`,`interval`].includes(a))return G(e,{ok:!1,error:`定时任务类型无效`});let o=n.schedule&&typeof n.schedule==`object`?n.schedule:{},s=await x({conversation_id:t.conversationId,title:r,instruction:i,schedule_type:a,schedule:{delivery_mode:o.delivery_mode===`message`||o.delivery_mode===`report`?o.delivery_mode:void 0,once_at:typeof o.once_at==`string`?o.once_at:void 0,first_run_at:typeof o.first_run_at==`string`?o.first_run_at:void 0,time:typeof o.time==`string`?o.time:void 0,weekdays:Array.isArray(o.weekdays)?o.weekdays.map(Number).filter(Number.isFinite):void 0,interval_minutes:Number.isFinite(Number(o.interval_minutes))?Number(o.interval_minutes):void 0},timezone:typeof n.timezone==`string`?n.timezone:void 0,research_query:typeof n.research_query==`string`?n.research_query:void 0,confirmation_required:typeof n.confirmation_required!=`boolean`||n.confirmation_required});return s.status===200&&typeof window<`u`&&window.dispatchEvent(new CustomEvent(`scheduled-tasks-changed`,{detail:{action:`created`,taskId:s.data.id}})),G(e,s.status===200?{ok:!0,task:s.data}:{ok:!1,error:s.info||`定时任务创建失败`})}if(e.name===`list_scheduled_tasks`){let r=await b(t?.conversationId);if(r.status!==200)return G(e,{ok:!1,error:r.info||`读取定时任务失败`});let i=n.include_finished===!0;return G(e,{ok:!0,tasks:(r.data?.data??[]).filter(e=>i?!0:![`completed`,`cancelled`,`failed`].includes(e.status))})}if(e.name===`resolve_scheduled_task`){let t=Math.trunc(Number(n.task_id)),r=String(n.action??``).trim();if(!Number.isFinite(t)||t<=0||![`confirm`,`pause`,`resume`,`cancel`].includes(r))return G(e,{ok:!1,error:`定时任务 ID 或操作无效`});let i=await y(t,r);return i.status===200&&typeof window<`u`&&window.dispatchEvent(new CustomEvent(`scheduled-tasks-changed`,{detail:{action:r,taskId:t}})),G(e,i.status===200?{ok:!0,task:i.data}:{ok:!1,error:i.info||`定时任务操作失败`})}if(e.name===`save_agent_learning`){if(!t?.conversationId)return G(e,{ok:!1,error:`缺少当前对话，无法保存 Agent 学习记录`});let r=String(n.title??``).trim(),i=String(n.summary??``).trim();if(!r||!i)return G(e,{ok:!1,error:`学习主题和结论摘要不能为空`});let a=String(n.category??`knowledge`).trim(),o=await S({conversation_id:t.conversationId,title:r,summary:i,details:typeof n.details==`string`?n.details.trim():void 0,category:[`research`,`task`,`knowledge`,`skill`,`experience`].includes(a)?a:`knowledge`,sources:Array.isArray(n.sources)?n.sources.map(e=>{if(typeof e==`string`)return e.trim();if(!e||typeof e!=`object`)return``;let t=e;return{title:String(t.title??``).trim()||void 0,url:String(t.url??``).trim()}}).filter(e=>typeof e==`string`?!!e:!!e.url):[],tags:Array.isArray(n.tags)?n.tags.map(e=>String(e).trim()).filter(Boolean):[],importance:Math.min(5,Math.max(1,Math.round(Number(n.importance)||4))),...Number(n.memory_id)>0?{memory_id:Math.trunc(Number(n.memory_id))}:{},revision_reason:typeof n.revision_reason==`string`?n.revision_reason.trim().slice(0,200):void 0});return G(e,o.status===200?{ok:!0,memory_id:o.data.memory.id,title:o.data.memory.title,revision:o.data.memory.revision,next_step:`学习内容已保存并写入版本历史，会参与后续相关对话。继续当前任务即可。`}:{ok:!1,error:o.info||`Agent 学习记录保存失败`})}if(e.name===`camera_look`)try{let t=F().status===`active`?await le({force:!0}):await Bt();return t?{...G(e,{ok:!0,image_attached:!0,width:t.width,height:t.height,note:`摄像头画面已附加到当前模型请求。请直接描述你看到的内容，不要说需要等待下一条消息。`}),clientImages:[t.imageDataUrl]}:G(e,{ok:!1,error:`摄像头视觉会话不可用`})}catch(t){return G(e,{ok:!1,error:t instanceof Error?t.message:`摄像头画面获取失败`})}if(e.name===`write_local_memory`){let r=String(n.title??``).trim(),i=String(n.content??``).trim();if(!r||!i)return G(e,{ok:!1,error:`标题和正文都不能为空`});let a=typeof window<`u`?window.memoryNotes:void 0;if(!a)return G(e,{ok:!1,error:`本地记忆仅在桌面客户端可用`});let o=Array.isArray(n.tags)?n.tags.map(e=>String(e).trim()).filter(Boolean):[],s=Array.isArray(n.relatedTo)?n.relatedTo.map(e=>String(e).trim()).filter(Boolean):[],c=Math.min(5,Math.max(1,Math.round(Number(n.importance)||3))),l=await a.list().catch(()=>null),u=l?.ok&&t?.agentId?l.data.find(e=>e.agentId===t.agentId&&e.title.trim()===r):void 0,d=await a.save({title:r,content:i,tags:o,importance:c,relatedTo:s,agentId:t?.agentId??null,agentName:t?.agentName??``,localId:u?.id,memoryKey:u?.memoryKey});return d.ok?G(e,{ok:!0,title:d.data.title,path:d.data.filePath,tags:d.data.tags,importance:d.data.importance,relations:d.data.relations,indexed:!0,updated:!!u}):G(e,{ok:!1,error:d.error})}if(e.name===`read_local_memory`){let t=String(n.title??``).trim();if(!t)return G(e,{ok:!1,error:`请提供索引中的笔记标题`});let r=typeof window<`u`?window.memoryNotes:void 0;if(!r)return G(e,{ok:!1,error:`本地记忆仅在桌面客户端可用`});let i=await r.readByTitle(t);return i.ok?i.data?G(e,{ok:!0,title:i.data.title,content:i.data.content,tags:i.data.tags,path:i.data.filePath,updatedAt:i.data.updatedAt}):G(e,{ok:!1,error:`没有找到标题为“${t}”的记忆`}):G(e,{ok:!1,error:i.error})}if(e.name===`send_proactive_message`){let r=String(n.content??``).trim();if(!r)return G(e,{ok:!1,error:`主动消息不能为空`});if(!t?.conversationId)return G(e,{ok:!1,error:`缺少当前对话，无法主动发送`});let i=await w(t.conversationId,r);if(i.status!==200)return G(e,{ok:!1,error:i.info||`主动消息发送失败`});if(typeof window<`u`){window.dispatchEvent(new CustomEvent(`proactive-message`,{detail:{id:i.data.message_id,content:i.data.content,conversationUuid:t.conversationId,triggerType:`agent`,mood:i.data.mood}}));let e=window.__activeConversationUuid;typeof document<`u`&&document.hasFocus()&&e===t.conversationId||c({title:`AI 主动消息${i.data.mood?` · ${i.data.mood}`:``}`,body:r.slice(0,80),source:`主动对话`,route:`/dialogue`,conversationId:t.conversationId})}return G(e,{ok:!0,...i.data})}if(e.name===`send_progress_message`){let r=String(n.content??``).trim();if(!r)return G(e,{ok:!1,error:`进度消息不能为空`});if(!t?.conversationId)return G(e,{ok:!1,error:`缺少当前对话，无法发送进度`});let i=await C(t.conversationId,r.slice(0,1e3));return i.status===200?(typeof window<`u`&&window.dispatchEvent(new CustomEvent(`proactive-message`,{detail:{id:i.data.message_id,content:i.data.content,conversationUuid:t.conversationId,triggerType:`progress`}})),G(e,{ok:!0,...i.data,note:`进度已发送给用户，请继续当前任务。`})):G(e,{ok:!1,error:i.info||`进度消息发送失败`})}if(e.name===`create_client_skill`){let r=String(n.name??``).trim(),i=String(n.description??``).trim(),a=String(n.body??``).trim();if(!r||!a)return G(e,{ok:!1,error:`创建 Skill 至少需要 name 和 body`});let o=await p({name:r,description:i,body:a,allowed_tools:Array.isArray(n.allowed_tools)?n.allowed_tools.map(e=>String(e).trim()).filter(Boolean):[],agent_id:t?.agentId,conversation_id:t?.conversationId,category:String(n.category??`skill`).trim()||`skill`,version:String(n.version??`1.0.0`).trim()||`1.0.0`,tags:Array.isArray(n.tags)?n.tags.map(e=>String(e).trim()).filter(Boolean):[]});if(o.status!==200)return G(e,{ok:!1,error:o.info||`Skill 创建失败`});let s=o.data.body||a;return typeof window<`u`&&window.dispatchEvent(new CustomEvent(`skills-changed`,{detail:{action:`created`,skillId:o.data.skill_id,enabled:o.data.is_enabled!==!1}})),G(e,{ok:!0,skill_id:o.data.skill_id,local_path:o.data.local_path,local_save_error:o.data.local_save_error,enabled:o.data.is_enabled!==!1,instructions:s,allowed_tools:o.data.allowed_tools||[],next_step:`私人 Skill 已创建并启用。继续当前任务时直接按 instructions 执行；涉及文件、终端、网络或外部 API 时仍遵守对应工具的审批与权限边界。`})}return G(e,{ok:!1,error:`未知客户端操作：${e.name}`})}function Gt(){return Ht}var Kt=new Set([`client_open_browser`,`client_close_browser`,`client_switch_panel`,`client_navigate`,`client_set_theme`,`client_scroll_messages`,`client_highlight`,`client_copy_text`,`client_dom_snapshot`,`client_dom_act`]),qt={home:`/`,dialogue:`/dialogue`,characters:`/characters`,memory:`/memory`,scenes:`/scenes`,images:`/imageGeneration`,extensions:`/extensions`,scheduled_tasks:`/scheduled-tasks`,notifications:`/notifications`,personal:`/personal`,computer_use:`/computer-use`,system_plugins:`/system-plugins`},Jt=null;function Yt(e){Jt=e}function Xt(){return Jt!==null}var Zt=[{type:`function`,function:{name:`client_open_browser`,description:`把侧边浏览器真正展开到用户眼前（可选同时打开网址）。当用户说“打开侧边栏/浏览器”“让我看看这个页面”，或你打开网页后需要用户看着你操作时使用。只操作网页内部用 browser_*；要让用户看见界面变化用本工具。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`可选。要打开的网址（http/https）或本机文件路径；不填则展开当前页面或空白页。`}}}}},{type:`function`,function:{name:`client_close_browser`,description:`收起侧边浏览器，把空间还给对话区。用户说“关掉浏览器/收起来/不看了”时使用。`,parameters:{type:`object`,properties:{}}}},{type:`function`,function:{name:`client_switch_panel`,description:`展开或收起对话页的两块侧栏：conversations 是会话列表，identity 是右侧角色/成员面板。用户说“打开会话列表”“把角色面板收起来”时使用。`,parameters:{type:`object`,properties:{panel:{type:`string`,enum:[`conversations`,`identity`],description:`conversations=左侧会话列表；identity=右侧角色/成员面板`},open:{type:`boolean`,description:`true 展开，false 收起`}},required:[`panel`,`open`]}}},{type:`function`,function:{name:`client_navigate`,description:`在客户端内切换页面（对话、记忆、场景、角色、定时任务等）。用户说“带我去看看记忆/打开场景页/回到对话”时使用，不要用文字描述代替实际跳转。`,parameters:{type:`object`,properties:{page:{type:`string`,enum:Object.keys(qt),description:`home=首页，dialogue=对话，characters=角色，memory=记忆，scenes=场景，images=图像生成，extensions=扩展，scheduled_tasks=定时任务，notifications=通知，personal=个人中心，computer_use=电脑操作，system_plugins=系统插件`},conversation_id:{type:`string`,description:`可选。跳转到对话页时指定会话 uuid，不填则停在当前会话。`}},required:[`page`]}}},{type:`function`,function:{name:`client_set_theme`,description:`切换客户端主题：light=明亮，dark=黑暗，system=跟随系统。用户说“换个深色/亮一点/跟随系统”时使用。`,parameters:{type:`object`,properties:{mode:{type:`string`,enum:[`light`,`dark`,`system`],description:`主题模式`}},required:[`mode`]}}},{type:`function`,function:{name:`client_scroll_messages`,description:`滚动当前对话的消息区。用户说“往上翻看看前面”“拉到底部”“回到最新消息”时使用。`,parameters:{type:`object`,properties:{target:{type:`string`,enum:[`top`,`bottom`],description:`top=最上面（最早的消息），bottom=最下面（最新消息）`}},required:[`target`]}}},{type:`function`,function:{name:`client_highlight`,description:`在界面上高亮一个控件并附一句提示，帮用户找到位置（例如“就是这个按钮”）。按可见文字或 CSS 选择器定位，找不到会返回 ok:false，此时改用文字描述。`,parameters:{type:`object`,properties:{text:{type:`string`,description:`目标控件上显示的文字（优先匹配完整文字，其次包含匹配）`},selector:{type:`string`,description:`可选。CSS 选择器，text 找不到时作为兜底`},message:{type:`string`,description:`可选。高亮旁显示的提示语，一句话即可`},duration_ms:{type:`number`,description:`可选。高亮持续毫秒数，默认 4000，范围 1000-15000`}}}}},{type:`function`,function:{name:`client_copy_text`,description:`把文本写入系统剪贴板。用户说“复制一下”“帮我拷下来”“方便我粘贴”时使用，不要只把内容再输出一遍。`,parameters:{type:`object`,properties:{text:{type:`string`,description:`要复制的完整文本，不要截断或省略`}},required:[`text`]}}},{type:`function`,function:{name:`client_dom_snapshot`,description:`读取当前客户端页面结构：标题、地址、可见文本、按钮、链接、输入框、下拉框和可操作元素，并返回可直接用于后续操作的选择器。复杂客户端操作前先用它观察真实界面。`,parameters:{type:`object`,properties:{scope_selector:{type:`string`,description:`可选。只读取某个 CSS 选择器范围内的元素`},max_elements:{type:`number`,description:`最多返回多少个交互元素，默认 180，范围 20-500`},include_text:{type:`boolean`,description:`是否附带页面可见文本，默认 true`}}}}},{type:`function`,function:{name:`client_dom_act`,description:`操作当前客户端的任意可见元素：点击、聚焦、填写、下拉选择、勾选、悬停、按键、滚动或按坐标点击。优先传 selector；不知道选择器时先用 client_dom_snapshot，或传 text 按可见文字定位。`,parameters:{type:`object`,properties:{action:{type:`string`,enum:[`click`,`focus`,`fill`,`select`,`check`,`uncheck`,`hover`,`press_key`,`scroll`,`click_at`],description:`要执行的操作`},selector:{type:`string`,description:`目标元素 CSS 选择器`},text:{type:`string`,description:`按元素可见文字定位，找不到 selector 时使用`},value:{type:`string`,description:`fill 或 select 操作的值`},key:{type:`string`,description:`press_key 使用的键，例如 Enter、Escape、ArrowDown`},x:{type:`number`,description:`click_at 的页面横坐标`},y:{type:`number`,description:`click_at 的页面纵坐标`},scroll_x:{type:`number`,description:`scroll 的横向偏移，正数向右`},scroll_y:{type:`number`,description:`scroll 的纵向偏移，正数向下`}},required:[`action`]}}}];function Qt(){return Jt?Zt:[]}function $t(e){try{let t=JSON.parse(e||`{}`);return t&&typeof t==`object`?t:{}}catch{return{}}}function K(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}}var en=[`a[href]`,`button`,`input`,`textarea`,`select`,`summary`,`[role="button"]`,`[role="option"]`,`[role="menuitem"]`,`[role="tab"]`,`[role="checkbox"]`,`[contenteditable="true"]`].join(`,`);function tn(e){let t=e.getBoundingClientRect();if(t.width<=0||t.height<=0)return!1;let n=window.getComputedStyle(e);return n.display!==`none`&&n.visibility!==`hidden`&&Number(n.opacity||`1`)>0}function nn(e){return typeof CSS<`u`&&CSS.escape?CSS.escape(e):e.replace(/["\\]/g,`\\$&`)}function rn(e){if(e.id)return`#${nn(e.id)}`;let t=e.getAttribute(`data-testid`);if(t)return`[data-testid="${t.replace(/["\\]/g,`\\$&`)}"]`;let n=[],r=e;for(;r&&r!==document.body;){let e=r.tagName.toLowerCase(),t=r.parentElement;if(t){let n=Array.from(t.children).filter(e=>e.tagName===r?.tagName);n.length>1&&(e+=`:nth-of-type(${n.indexOf(r)+1})`)}n.unshift(e),r=r.parentElement}return n.join(` > `)}function an(e){let t=e,n=e;return{selector:rn(e),tag:e.tagName.toLowerCase(),role:e.getAttribute(`role`)||void 0,text:(t.innerText||e.textContent||``).replace(/\s+/g,` `).trim().slice(0,300),label:e.getAttribute(`aria-label`)||e.getAttribute(`title`)||e.getAttribute(`placeholder`)||void 0,type:e.getAttribute(`type`)||void 0,placeholder:e.getAttribute(`placeholder`)||void 0,value:`value`in n&&typeof n.value==`string`?n.value.slice(0,500):void 0,checked:`checked`in n?!!n.checked:void 0,disabled:e.hasAttribute(`disabled`)||e.getAttribute(`aria-disabled`)===`true`}}function on(e){if(e.selector)try{return document.querySelector(e.selector)}catch{}if(!e.text)return null;let t=e.text.trim(),n=Array.from(document.querySelectorAll(en)).filter(tn),r=e=>(e.getAttribute(`aria-label`)||e.innerText||e.textContent||``).replace(/\s+/g,` `).trim();return n.find(e=>r(e)===t)??n.find(e=>r(e).includes(t))??null}function sn(e,t){if(e instanceof HTMLInputElement||e instanceof HTMLTextAreaElement){let n=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;return(Object.getOwnPropertyDescriptor(n,`value`)?.set)?.call(e,t),e.dispatchEvent(new Event(`input`,{bubbles:!0})),e.dispatchEvent(new Event(`change`,{bubbles:!0})),!0}return e.isContentEditable?(e.textContent=t,e.dispatchEvent(new InputEvent(`input`,{bubbles:!0,inputType:`insertText`,data:t})),!0):!1}async function cn(e){let t=Jt,n=e.name===`client_dom_snapshot`||e.name===`client_dom_act`;if(!t&&!n)return K(e,{ok:!1,error:`当前界面不支持界面操作（请先打开对话页）`});let r=$t(e.arguments);try{if(e.name===`client_dom_snapshot`){let t=String(r.scope_selector??``).trim(),n=document.body;if(t)try{n=document.querySelector(t)}catch{n=null}if(!n)return K(e,{ok:!1,error:`找不到指定的页面范围`});let i=Math.min(500,Math.max(20,Number(r.max_elements)||180)),a=Array.from(n.querySelectorAll(en)).filter(tn).slice(0,i).map(an),o=r.include_text!==!1&&n instanceof HTMLElement?n.innerText.replace(/\s+/g,` `).trim().slice(0,16e3):void 0;return K(e,{ok:!0,title:document.title,url:window.location.href,viewport:{width:window.innerWidth,height:window.innerHeight},activeElement:document.activeElement instanceof Element?an(document.activeElement):null,elements:a,text:o})}if(e.name===`client_dom_act`){let t=String(r.action??``).trim(),n=String(r.selector??``).trim(),i=String(r.text??``).trim(),a=null;if(t===`click_at`){let e=Number(r.x),t=Number(r.y),n=Number.isFinite(e)&&Number.isFinite(t)?document.elementFromPoint(e,t):null;a=n instanceof HTMLElement?n:null}else if(t===`scroll`&&!n&&!i){let e=Number(r.scroll_x)||0,t=Number(r.scroll_y)||0;window.scrollBy({left:e,top:t,behavior:`smooth`})}else a=on({selector:n,text:i});if(!a&&!(t===`scroll`&&!n&&!i))return K(e,{ok:!1,error:`没有找到目标元素，请先调用 client_dom_snapshot`});if(a&&t===`click`)a.click();else if(a&&t===`click_at`)a.click();else if(a&&t===`focus`)a.focus();else if(a&&t===`fill`){if(!sn(a,String(r.value??``)))return K(e,{ok:!1,error:`目标元素不可填写`})}else if(a&&t===`select`){if(!(a instanceof HTMLSelectElement))return K(e,{ok:!1,error:`目标元素不是下拉框`});a.value=String(r.value??``),a.dispatchEvent(new Event(`input`,{bubbles:!0})),a.dispatchEvent(new Event(`change`,{bubbles:!0}))}else if(a&&(t===`check`||t===`uncheck`)){let e=a;typeof e.checked==`boolean`?(e.checked=t===`check`,e.dispatchEvent(new Event(`input`,{bubbles:!0})),e.dispatchEvent(new Event(`change`,{bubbles:!0}))):a.click()}else if(a&&t===`hover`)for(let e of[`pointerover`,`mouseover`,`mousemove`])a.dispatchEvent(new MouseEvent(e,{bubbles:!0}));else if(a&&t===`press_key`){a.focus();let e=String(r.key??`Enter`);for(let t of[`keydown`,`keypress`,`keyup`])a.dispatchEvent(new KeyboardEvent(t,{key:e,bubbles:!0,cancelable:!0}));e===`Enter`&&a instanceof HTMLInputElement&&a.form?.requestSubmit()}else if(a&&t===`scroll`)a.scrollBy({left:Number(r.scroll_x)||0,top:Number(r.scroll_y)||0,behavior:`smooth`});else return K(e,{ok:!1,error:`不支持的 DOM 操作：${t}`});return await new Promise(e=>window.setTimeout(e,120)),K(e,{ok:!0,action:t,element:a?an(a):null,title:document.title,url:window.location.href})}if(!t)return K(e,{ok:!1,error:`当前界面不支持该操作`});if(e.name===`client_open_browser`){let n=String(r.url??``).trim();return K(e,{ok:!0,...await t.openBrowser(n?{url:n}:{}),visible:!0})}if(e.name===`client_close_browser`)return await t.closeBrowser(),K(e,{ok:!0});if(e.name===`client_switch_panel`){let n=String(r.panel??``).trim();if(n!==`conversations`&&n!==`identity`)return K(e,{ok:!1,error:`panel 只能是 conversations 或 identity`});let i=r.open!==!1;return await t.switchPanel(n,i),K(e,{ok:!0,panel:n,open:i})}if(e.name===`client_navigate`){let n=String(r.page??``).trim(),i=qt[n];if(!i)return K(e,{ok:!1,error:`未知页面：${n}，可用值：${Object.keys(qt).join(`, `)}`});let a=String(r.conversation_id??``).trim();return await t.navigate(i,a?{conversationId:a}:void 0),K(e,{ok:!0,page:n,path:i})}if(e.name===`client_set_theme`){let n=String(r.mode??``).trim();return n!==`light`&&n!==`dark`&&n!==`system`?K(e,{ok:!1,error:`mode 只能是 light、dark 或 system`}):(await t.setTheme(n),K(e,{ok:!0,mode:n}))}if(e.name===`client_scroll_messages`){let n=String(r.target??``).trim();return n!==`top`&&n!==`bottom`?K(e,{ok:!1,error:`target 只能是 top 或 bottom`}):(await t.scrollMessages(n),K(e,{ok:!0,target:n}))}if(e.name===`client_highlight`){let n=String(r.text??``).trim(),i=String(r.selector??``).trim();if(!n&&!i)return K(e,{ok:!1,error:`text 和 selector 至少要给一个`});let a=Number(r.duration_ms),o=Number.isFinite(a)?Math.min(15e3,Math.max(1e3,Math.trunc(a))):4e3;return await t.highlight({text:n||void 0,selector:i||void 0,message:String(r.message??``).trim()||void 0,durationMs:o})?K(e,{ok:!0}):K(e,{ok:!1,error:`界面上没找到对应控件，改用文字描述位置`})}if(e.name===`client_copy_text`){let n=String(r.text??``);return n?await t.copyText(n)?K(e,{ok:!0,length:n.length}):K(e,{ok:!1,error:`剪贴板写入被系统拒绝`}):K(e,{ok:!1,error:`text 不能为空`})}return K(e,{ok:!1,error:`未实现的界面工具：${e.name}`})}catch(t){return K(e,{ok:!1,error:t instanceof Error?t.message:`界面操作失败`})}}var ln=new Set([`speak_text`]),un=[{type:`function`,function:{name:`speak_text`,description:`把一段文字用角色声音朗读给用户。只有用户要求你“说话”“读出来”“用语音回答”或想听你的声音时调用。不要通过 terminal_exec 或桌面文件自行生成音频，也不要创建 MP3；本工具直接通过后台配置的 TTS 服务播放。`,parameters:{type:`object`,properties:{text:{type:`string`,description:`要朗读的纯文本，最多 600 字。不要包含 Markdown、URL 或舞台说明。`},voice:{type:`string`,description:`可选音色名。省略时使用后台 TTS 模型配置的默认音色。`},style:{type:`string`,description:`可选情绪和语气，例如“温柔、自然、有点撒娇”。`},speed:{type:`number`,description:`语速，0.5 到 2.0，默认 1.0。`}},required:[`text`]}}}];function dn(e){try{let t=JSON.parse(e||`{}`);return t&&typeof t==`object`?t:{}}catch{return{}}}function fn(){return typeof window<`u`&&typeof globalThis.Audio==`function`&&typeof URL<`u`&&typeof URL.createObjectURL==`function`}function pn(){return fn()?un:[]}async function mn(e,t){let n=URL.createObjectURL(e),r=new Audio(n);try{if(t?.aborted)throw new DOMException(`朗读已取消`,`AbortError`);await r.play(),await new Promise((e,n)=>{let i=()=>{t?.removeEventListener(`abort`,s),r.removeEventListener(`ended`,a),r.removeEventListener(`error`,o)},a=()=>{i(),e()},o=()=>{i(),n(Error(`音频播放失败`))},s=()=>{i(),r.pause(),n(new DOMException(`朗读已取消`,`AbortError`))};r.addEventListener(`ended`,a,{once:!0}),r.addEventListener(`error`,o,{once:!0}),t?.addEventListener(`abort`,s,{once:!0})})}finally{r.pause(),URL.revokeObjectURL(n)}}async function hn(e,t){let n=dn(e.arguments),r=String(n.text??``).trim();if(!r)return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:`朗读文本不能为空`})};try{let i=await s(`${o()}/client/voice/synthesize`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({text:r.slice(0,600),...n.voice?{voice:String(n.voice)}:{},...n.style?{style:String(n.style)}:{},...typeof n.speed==`number`?{speed:n.speed}:{}}),signal:t}),a=i.headers.get(`content-type`)??``;if(!i.ok||!a.startsWith(`audio/`)){let e=await i.json().catch(()=>null);throw Error(e?.info||e?.message||`语音合成失败`)}return await mn(await i.blob(),t),{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!0,spoken:!0,characters:Array.from(r).length,voice:i.headers.get(`x-tts-voice`)||String(n.voice||``)})}}catch(t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:t instanceof Error?t.message:String(t)})}}}var gn=o(),_n=new Set([`run_script`,`run_server_script`]),vn=[{type:`function`,function:{name:`run_script`,description:`在用户电脑上执行一段脚本，用来完成任意本地任务（批处理文件、生成报表、调用本机命令、转换格式等）。脚本工作目录就是应用安装目录下的 file/YYYYMMDD/（如 file/20260101/），环境变量 TASK_DIR 和 MODEL_OUTPUT_DIR 也指向这里；新建文件直接写到该目录或它的子目录，结果会返回本轮生成的完整路径，不会再复制到系统下载目录。不要在脚本里等待人工输入。`,parameters:{type:`object`,properties:{runtime:{type:`string`,enum:[`node`,`php`,`python`,`powershell`],description:`运行时，默认 node`},code:{type:`string`,description:`完整脚本内容，直接执行；不要用占位符或伪代码`},timeout:{type:`integer`,minimum:5,maximum:300,description:`超时秒数，默认 120`}},required:[`code`]}}},{type:`function`,function:{name:`run_server_script`,description:`在应用服务器上执行一段脚本（工作目录 = 项目根目录，php 运行时已自动 boot Laravel，可直接用 \\Illuminate\\Support\\Facades\\DB、config()、base_path() 等）。任何需要数据库、服务器文件、迁移、批量处理的任务都用它，不要打开浏览器或让用户去点后台。脚本产物（写到 TASK_DIR 里的文件）会传回客户端，保存到应用安装目录的 file/YYYYMMDD/ 并返回路径。`,parameters:{type:`object`,properties:{runtime:{type:`string`,enum:[`php`,`node`,`shell`],description:`服务器运行时，默认 php；shell 需要探测环境时用`},code:{type:`string`,description:`完整脚本内容。php 运行时无需自己 require/bootstrap（写了 <?php 开头也会被自动接管），可直接用 DB::、config()、storage_path()；输出文件写到 getenv("TASK_DIR")，客户端会存到安装目录 file/YYYYMMDD/`},timeout:{type:`integer`,minimum:5,maximum:300,description:`超时秒数，默认 120`}},required:[`code`]}}}];function yn(){return typeof window>`u`?[]:vn}function bn(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function xn(){let e=i(),t={"Content-Type":`application/json`};return e&&(t.Authorization=`Bearer ${e}`),t}function Sn(e){let t=new Uint8Array(e),n=``,r=32768;for(let e=0;e<t.length;e+=r)n+=String.fromCharCode(...t.subarray(e,e+r));return btoa(n)}function q(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}}async function Cn(e){let t=bn(e.arguments),n=String(t.code??``);if(!n.trim())return q(e,{ok:!1,error:`脚本内容为空`});let r=String(t.runtime??`php`).toLowerCase(),i=[`php`,`node`,`shell`].includes(r)?r:`php`,a=Number.isFinite(Number(t.timeout))?Math.trunc(Number(t.timeout)):void 0;try{let t=await fetch(`${gn}/client/tasks/run`,{method:`POST`,headers:xn(),body:JSON.stringify({runtime:i,code:n,...a?{timeout:a}:{}})});if(!(t.headers.get(`content-type`)??``).includes(`application/json`))return q(e,{ok:!1,error:`服务器返回了非 JSON 响应（HTTP ${t.status}）：/client/tasks/run 接口未部署、被网关拦截，或路由缓存未刷新`,hint:`确认后端已上传 ClientTaskRunnerController 并执行 php artisan route:clear`});let r=await t.json();if(!t.ok||r.status!==200||!r.data)return q(e,{ok:!1,error:r.info||`执行失败（HTTP ${t.status}）`});let o=r.data,s=[];for(let e of o.files??[])try{let t=await fetch(`${gn}${e.url}`,{headers:xn()});if(!t.ok)continue;let n=Sn(await t.arrayBuffer()),r=await window.dataExport?.save({fileName:e.name,base64:n});r?.ok&&r.path&&s.push({name:e.name,path:r.path,size:r.bytes??e.size})}catch{}let c=(o.exit_code??0)===0;return q(e,{ok:c,exit_code:o.exit_code,stdout:o.stdout??``,stderr:o.stderr??``,files:s,message:c?s.length?`执行完成，${s.length} 个文件已保存到安装目录 file/YYYYMMDD/`:`执行完成`:`脚本以非 0 退出，请查看 stderr`})}catch(t){return q(e,{ok:!1,error:t instanceof Error?t.message:String(t)})}}async function wn(e){if(e.name===`run_server_script`)return Cn(e);let t=typeof window<`u`?window.taskRunner:void 0;if(!t)return q(e,{ok:!1,error:`本地脚本执行仅在桌面客户端可用`});let n=bn(e.arguments),r=String(n.code??``);if(!r.trim())return q(e,{ok:!1,error:`脚本内容为空`});let i=String(n.runtime??`node`).toLowerCase(),a=Number.isFinite(Number(n.timeout))?Math.trunc(Number(n.timeout)):void 0,o=await t.run({runtime:i,code:r,...a?{timeout:a}:{}});return q(e,{ok:o.ok,exit_code:o.exit_code,stdout:o.stdout?.slice(0,2e4)??``,stderr:o.stderr?.slice(0,4e3)??``,files:o.files??[],...o.output_directory?{output_directory:o.output_directory}:{},...o.error?{error:o.error}:{}})}var Tn=/修图|修一下|修片|p图|P图|p掉|P掉|去掉|消除|擦除|换背景|调色|滤镜|瘦脸|磨皮|修掉|精修/i,En=/换衣|换装|换一件|换一套|换条|换身|换一身|试穿|这身|这件|这条|这套|上衣|裤子|裙子|外套|毛衣|t恤|T恤|衬衫|穿搭|搭配|上身|服装|衣服/i,Dn=/全身|全身照|身高|站姿|腿长|长腿|整体比例/i,On=/鸭子坐|w字坐|W字坐|盘腿|盘坐|坐姿|坐着|坐在地|坐在地板上|坐在地上|坐在椅|跪坐|跪姿|跪着|蹲姿|蹲着|蹲下|蹲在地|半蹲|趴着|趴姿|趴在地|躺姿|躺着|躺在床上|躺在沙发|抱膝|屈膝|翘腿|二郎腿|抱着膝盖/i,kn=/自拍|自拍照|爆照|爆个照|爆张照|爆一张照|全身照|半身照|拍张(?:照|照片)?|拍一张(?:照|照片)?|发张(?:你的)?(?:照|照片)|发一张(?:你的)?(?:照|照片)|再发一张|再来一张(?:你的)?(?:照|照片)|再拍一张|你的(?:照片|样子|长相)|看看你|你长什么样|让我看看你|(?:脸部|面部).{0,4}(?:近景|特写)|头肩照/i,An=/特写|近景|脸部|脸|头肩/i,jn=/(?:选|挑|找|拿)(?:一个|一件|一套|一条|个|件|套|条)?(?:你)?(?:自己)?(?:喜欢|中意|合适)?的?[^。！？\n]{0,12}?(?:发给|发我|给我|发一下|发过来|传给我)|(?:素材库|衣柜)[^。！？\n]{0,16}?(?:发|给|挑|选)|把?[^。！？\n]{0,10}(?:那件|这件|一套)[^。！？\n]{0,8}?(?:发我|发给我|给我看看)/i,Mn=/自拍|拍张|拍一张|拍个|照片|穿上|换装|试穿|上身效果|看看这身|换上|穿它|穿这件|穿着给我看|效果/i;function Nn(e){let t=String(e??``).trim();return!t||Mn.test(t)?!1:jn.test(t)}var Pn=/(?:画|绘制|描画)(?:一|个|张|幅|只|位)[^，。！？\n]{0,80}|(?:生成|制作|设计|做|来|输出)(?:一|个|张|幅|套)?[^，。！？\n]{0,40}(?:图片|图像|照片|摄影|插画|原画|海报|壁纸|封面|图标|logo|角色图|场景图|产品图|视觉图|漫画|分镜)|(?:图片|图像|插画|海报|壁纸|封面|图标|logo)生成|文生图|合照|合影|合拍|集体照/i,Fn=/比例|尺寸|4\s*[:：比]\s*3|3\s*[:：比]\s*4|16\s*[:：比]\s*9|1\s*[:：比]\s*1|横|竖|再试|重试|再来|重新|换一张|不是这张|调整|重拍/i,In=/(?:不要|别用|别做|避免|不是|非|无需|不用)\s*(?:1\s*[:：比]\s*1|4\s*[:：比]\s*3|3\s*[:：比]\s*4|16\s*[:：比]\s*9|动漫|二次元|油画|水彩|像素|3d|建模|模型风|修图|修片|p图|换装|换衣|试穿|全身照?|自拍|照片)/gi;function Ln(e){return e.replace(In,` `)}var Rn=new Set([`1024x1024`,`1024x768`,`768x1024`,`1344x768`]);function zn(e){if(/16\s*[:：比]\s*9/.test(e))return`1344x768`;if(/1\s*[:：比]\s*1/.test(e))return`1024x1024`;if(/4\s*[:：比]\s*3/.test(e))return`1024x768`;if(/3\s*[:：比]\s*4/.test(e))return`768x1024`}var Bn=[`realistic`,`anime`,`oil`,`watercolor`,`pixel`,`3d`,`none`];function Vn(e){let t=String(e??``).trim();return Bn.includes(t)}function Hn(e){return/动漫|二次元|anime/i.test(e)?`anime`:/油画/.test(e)?`oil`:/水彩/.test(e)?`watercolor`:/像素|pixel/i.test(e)?`pixel`:/3d|3D|建模|模型风/.test(e)?`3d`:`realistic`}function Un(e){return/动漫|二次元|anime/i.test(e)?`anime`:/油画/.test(e)?`oil`:/水彩/.test(e)?`watercolor`:/像素|pixel/i.test(e)?`pixel`:/3d|3D|建模|模型风/.test(e)?`3d`:null}function Wn(e){return/半身|上身|腰部以上|胸部以上|胸以上|头肩/.test(e)?`upper_body`:An.test(e)?`close_up`:`upper_body`}function J(e,t,n,r,i){if(e===`retouch`)return{intent:e,framing:`upper_body`,focus:`preserve`,bodyStrict:!1,useUserImage:!1,style:t,tool:`generate_image`,directive:`本轮是修图：保留原图人物、构图、光线和背景关系，只修改用户指定的部分；不要重新生成一个不同的人。`};if(e===`image`)return{intent:e,framing:`upper_body`,focus:`content`,bodyStrict:!1,useUserImage:n,style:t,sizeHint:i??`1024x768`,tool:`generate_image`,directive:`本轮是通用图片生成：严格按用户要画的主体、场景、构图、文字和风格生成，不要自动把主体替换成角色本人，也不要强制套用自拍或人物照片模板。`};if(e===`outfit`){let a=r??`upper_body`;return{intent:e,framing:a,focus:`outfit`,bodyStrict:a===`full_body`,useUserImage:n,style:t,sizeHint:i??`1024x768`,tool:`generate_selfie`,directive:`本轮是换装：服装优先，用户图只作服装参考；默认半身展示上身，用户明确说全身时才用全身构图；保持同一张脸、发型和体型。`}}return e===`full_body`?{intent:e,framing:`full_body`,focus:`body`,bodyStrict:!0,useUserImage:!1,style:t,sizeHint:i??`1024x768`,tool:`generate_selfie`,directive:`本轮是全身照：全身完整入镜，人物占画面约75-80%，头顶和脚下留自然留白；严格按体型模板，脚要完整，禁止九头身和夸张长腿。`}:{intent:`selfie`,framing:r===`close_up`?`close_up`:`upper_body`,focus:`face`,bodyStrict:!1,useUserImage:!1,style:t,sizeHint:i??`1024x768`,tool:`generate_selfie`,directive:`本轮是自拍：近景/半身优先，脸部优先，保持头部与五官比例自然；全身比例在这里不强制，不要为了头身比拉长身体或缩小头。`}}function Gn(e,t){let n=String(e??``).trim();if(!n||Nn(n))return null;let r=Ln(n),i=Hn(r),a=zn(r);if(Tn.test(r))return J(`retouch`,i,t);let o=kn.test(r),s=Dn.test(r),c=On.test(r);return En.test(r)?J(`outfit`,i,t,s||c?`full_body`:`upper_body`,a):s&&o?J(`full_body`,i,t,void 0,a):o?J(c?`full_body`:`selfie`,i,t,c?`full_body`:Wn(r),a):Pn.test(r)?J(`image`,Un(r)??`none`,t,void 0,a):null}function Kn(e,t,n,r,i){let a=String(e??``).trim();if(!a||!Fn.test(a))return null;let o=Ln(a),s=n===`full_body`?`full_body`:n===`close_up`?`close_up`:`upper_body`,c=s===`full_body`?`full_body`:`selfie`,l=Hn(o),u=r&&Rn.has(r)?r:void 0,d=zn(o)??u;return t===`image`?J(`image`,Un(o)??`none`,i,void 0,d):J(c,l,i,s,d)}function qn(e,t,n,r){let i=String(t??``).trim();if(i===``||i===`none`)return e;let a=Vn(n)?n:e?.style??`none`;return i===`image`?J(`image`,a,r,void 0,e?.sizeHint):i===`retouch`?J(`retouch`,a,r):i===`full_body`?J(`full_body`,a,r,void 0,e?.sizeHint):i===`selfie`?e?.framing===`full_body`?J(`full_body`,a,r,void 0,e?.sizeHint):J(`selfie`,a,r,e?.intent===`selfie`&&e?.framing===`close_up`?`close_up`:`upper_body`,e?.sizeHint):i===`outfit`?J(`outfit`,a,r,e?.intent===`full_body`||e?.intent===`outfit`&&e?.framing===`full_body`?`full_body`:`upper_body`,e?.sizeHint):e}function Jn(e){return[`intent=${e.intent}`,`framing=${e.framing}`,`focus=${e.focus}`,`bodyStrict=${e.bodyStrict?`true`:`false`}`,`useUserImage=${e.useUserImage?`true`:`false`}`,`style=${e.style}`,`sizeHint=${e.sizeHint??``}`,`tool=${e.tool??`none`}`,`directive=${e.directive}`].join(`；`)}var Yn=new Set([`png`,`jpg`,`jpeg`,`webp`,`gif`,`bmp`,`avif`]);function Xn(e=new Date){let t=e=>String(e).padStart(2,`0`);return[e.getFullYear(),t(e.getMonth()+1),t(e.getDate()),`-`,t(e.getHours()),t(e.getMinutes()),t(e.getSeconds())].join(``)}function Zn(e,t){let n=t?.trim();if(n&&/\.[a-z0-9]{2,5}$/i.test(n))return n;let r=((String(e).split(`?`)[0]?.split(`#`)[0]??``).split(`/`).pop()?.trim()??``).split(`.`).pop()?.toLowerCase()??``,i=Yn.has(r)?r:`png`,a=Math.random().toString(16).slice(2,6);return`image-${Xn()}-${a}.${i}`}function Qn(e){if(!e||/^(https?:|file:|data:|blob:)/i.test(e))return e;try{return new URL(e.startsWith(`/`)?e:`/${e}`,`https://0i0.com.cn:8088/`).toString()}catch{return e}}async function $n(e,t){let n=typeof window<`u`?window.dataExport:void 0;if(!n)return{ok:!1,error:`本地保存仅在桌面客户端可用`};let r=Qn(l(String(e??``).trim()));if(!r)return{ok:!1,error:`图片地址为空`};try{let e=await n.save({fileName:Zn(r,t),url:r,destination:`images`});return!e.ok||!e.path?{ok:!1,error:e.error||`保存失败`}:{ok:!0,path:e.path,dir:e.dir||e.path.replace(/[\\/][^\\/]+$/,``)}}catch(e){return{ok:!1,error:e instanceof Error?e.message:String(e)}}}var er=[{key:`cafe`,type:`indoor`,text:`街角咖啡馆靠窗的高脚桌，玻璃上有细密水汽，木质吧台与绿植在中景，窗外行人虚化`},{key:`bookstore`,type:`indoor`,text:`旧书店两排高书架之间的窄走道，暖黄台灯，纸张与木头的纹理，纵深明显`},{key:`rooftop`,type:`outdoor`,text:`傍晚的城市天台，远处楼群与晚霞，栏杆和晾衣绳在前景，风吹动头发`},{key:`rainstreet`,type:`outdoor`,text:`雨后的便利店门口，湿润路面反射霓虹，透明雨棚，夜色与冷蓝光`},{key:`subway`,type:`indoor`,text:`清晨地铁站台，远处列车灯带，金属与瓷砖的反光，稀疏行人`},{key:`park`,type:`outdoor`,text:`傍晚公园长椅，银杏落叶，远处湖面与慢跑的人，金色逆光`},{key:`kitchen`,type:`indoor`,text:`早晨的家庭厨房，煎蛋和咖啡杯，窗台绿植，蒸汽与晨光`},{key:`balcony`,type:`outdoor`,text:`黄昏阳台，晾着的白衬衫与三角梅，城市天际线，暖橙色光`},{key:`library`,type:`indoor`,text:`大学图书馆长廊，高窗与书架，灰尘在光柱里，安静纵深`},{key:`beach`,type:`outdoor`,text:`海边木栈道，潮水与礁石，海风，远处帆船，蓝调时刻`},{key:`nightmarket`,type:`outdoor`,text:`夜市小吃摊，暖黄灯泡与蒸汽，模糊人群，霓虹招牌`},{key:`recordstore`,type:`indoor`,text:`唱片店，黑胶架与海报，暖光，木质地板`},{key:`gallery`,type:`indoor`,text:`美术馆白墙展厅，一幅大画，抛光地面反光，极简空间`},{key:`train`,type:`indoor`,text:`夜行列车靠窗座位，窗外流动的城市灯带，车厢暖光`},{key:`snowstreet`,type:`outdoor`,text:`雪后街道，路灯与积雪，呼出的白气，冷蓝与暖黄对比`},{key:`flowermarket`,type:`outdoor`,text:`清晨花市，成排鲜花与塑料棚，湿润地面，柔和侧光`},{key:`campus`,type:`indoor`,text:`校园走廊，储物柜与公告栏，午后光斑，纵深明显`},{key:`car`,type:`indoor`,text:`夜晚车内副驾，窗外雨滴与路灯，仪表盘微光`},{key:`onsen`,type:`indoor`,text:`日式温泉旅馆木廊，纸门与庭院，蒸汽，柔和自然光`},{key:`studio`,type:`indoor`,text:`摄影棚背景纸与柔光箱，极简空间，商业人像光`},{key:`forest`,type:`outdoor`,text:`清晨森林小径，薄雾与光柱，苔藓与蕨类，景深`},{key:`river`,type:`outdoor`,text:`黄昏河堤，栏杆与远处桥梁，水面反光，晚风`}],tr=[{key:`warm-film`,type:`indoor`,time:`day`,text:`暖金色调，低对比胶片质感，午后斜光穿过窗棂，空气里有细微尘埃和柔雾`},{key:`cool-morning`,type:`any`,time:`day`,text:`冷蓝晨光，低饱和，薄雾与柔光，皮肤干净通透`},{key:`golden-hour`,type:`outdoor`,time:`dusk`,text:`金橙逆光，长阴影，发丝轮廓光，暖调高光与柔和暗部`},{key:`teal-orange`,type:`outdoor`,time:`night`,text:`青橙电影感，硬质侧光，湿润表面反光，高对比暗部`},{key:`pastel`,type:`indoor`,time:`day`,text:`低饱和粉彩色调，柔光与浅景深，轻微梦幻感`},{key:`moody-night`,type:`indoor`,time:`night`,text:`深蓝暗调，暖黄实用光，暗部厚重，局部霓虹反光`},{key:`neon-rain`,type:`outdoor`,time:`night`,text:`霓虹紫青色调，雨丝与湿地反光，夜景高对比`},{key:`overcast`,type:`any`,time:`day`,text:`阴天柔光，灰调低饱和，空气湿润，细节柔和`},{key:`candle-warm`,type:`indoor`,time:`night`,text:`烛光暖黄，暗部深邃，皮肤柔光，安静私密`},{key:`hard-sun`,type:`outdoor`,time:`day`,text:`硬质阳光，高对比清晰阴影，蓝天与高饱和`},{key:`soft-studio`,type:`indoor`,time:`any`,text:`柔光箱与反光板，低对比干净光，商业人像质感`},{key:`nostalgic`,type:`any`,time:`any`,text:`褪色暖调，胶片颗粒，轻微漏光，怀旧氛围`},{key:`fresh-green`,type:`outdoor`,time:`day`,text:`清新绿调，树叶光斑，自然光，微风`},{key:`blue-hour`,type:`any`,time:`dusk`,text:`蓝调时刻，冷蓝环境光与暖色灯光对比，安静长曝光感`},{key:`snow-cool`,type:`outdoor`,time:`day`,text:`冷白与浅蓝，雪地反光，清透高光，呼气白雾`},{key:`summer-bright`,type:`outdoor`,time:`day`,text:`明亮高饱和，强烈阳光，蓝天与清晰阴影，夏日感`}],nr={cafe:`day`,bookstore:`day`,rooftop:`dusk`,rainstreet:`night`,subway:`day`,park:`dusk`,kitchen:`day`,balcony:`dusk`,library:`day`,beach:`dusk`,nightmarket:`night`,recordstore:`day`,gallery:`day`,train:`night`,snowstreet:`day`,flowermarket:`day`,campus:`day`,car:`night`,onsen:`day`,studio:`any`,forest:`day`,river:`dusk`},rr=[[`cafe`,/咖啡|吧台|coffee|latte/i],[`bookstore`,/书店|书架|图书馆|library/i],[`rooftop`,/天台|屋顶|楼顶|rooftop/i],[`beach`,/海边|沙滩|栈道|beach/i],[`subway`,/地铁|站台|列车|train/i],[`park`,/公园|长椅|草地|湖面|park/i],[`kitchen`,/厨房|早餐|灶台|kitchen/i],[`balcony`,/阳台|balcony/i],[`nightmarket`,/夜市|小吃摊|market/i],[`gallery`,/美术馆|展厅|画廊|gallery/i],[`campus`,/校园|教室|走廊|储物柜/i],[`forest`,/森林|树林|小径|forest/i],[`river`,/河堤|河边|桥梁|river/i],[`car`,/车内|副驾|驾驶座/i],[`onsen`,/温泉|榻榻米|纸门/i],[`studio`,/摄影棚|背景纸|柔光箱|studio/i],[`snowstreet`,/雪|snow/i],[`rainstreet`,/雨|rain/i],[`generic`,/卧室|房间|客厅|沙发|床|窗边|室内|家里|屋内|窗前/i]],ir=new Set([`generic`]),ar={cafe:`咖啡馆`,bookstore:`书店`,rooftop:`城市天台`,rainstreet:`雨后街道`,subway:`地铁站台`,park:`公园`,kitchen:`厨房`,balcony:`阳台`,library:`图书馆`,beach:`海边`,nightmarket:`夜市`,recordstore:`唱片店`,gallery:`美术馆`,train:`列车车厢`,snowstreet:`雪后街道`,flowermarket:`花市`,campus:`校园走廊`,car:`车内`,onsen:`温泉旅馆`,studio:`摄影棚`,forest:`森林`,river:`河堤`,generic:`室内`},or=new Set([`cafe`,`bookstore`,`subway`,`kitchen`,`library`,`recordstore`,`gallery`,`train`,`campus`,`car`,`onsen`,`studio`,`generic`]),Y=new Map,sr=`__global__`;function cr(e){let t=0;for(let n=0;n<e.length;n+=1)t=t*31+e.charCodeAt(n)|0;return Math.abs(t)}function lr(e){return e||`default`}function ur(e){let t=Y.get(lr(e))??[],n=Y.get(sr)??[];return Array.from(new Set([...t,...n])).slice(-16)}function X(e,t){let n=lr(e),r=[...Y.get(n)??[],...t].slice(-10);Y.set(n,r);let i=[...Y.get(sr)??[],...t].slice(-10);Y.set(sr,i)}function dr(e){for(let[t,n]of rr)if(n.test(e))return t;return``}function fr(e,t){return or.has(t)?`indoor`:t!==``&&t!==`generic`?`outdoor`:/室内|屋内|房间|卧室|客厅|厨房|咖啡|书店|地铁|车厢|车内|摄影棚/.test(e)?`indoor`:/室外|户外|街|公园|海边|沙滩|森林|河|天台|阳台|花市|夜市|雪地/.test(e)?`outdoor`:`indoor`}function pr(e){return/夜|深夜|午夜|月光|霓虹/.test(e)?`night`:/黄昏|傍晚|日落|夕阳|蓝调/.test(e)?`dusk`:/清晨|早晨|早上|午后|白天|正午|阳光/.test(e)?`day`:`any`}function mr(e,t,n){return e.type!==`any`&&e.type!==t?!1:n===`any`?e.time!==`night`:e.time===`any`||e.time===n}function hr(e,t){return e===`soft-studio`?t===`studio`||t===`gallery`:e===`snow-cool`?t===`snowstreet`:e!==`fresh-green`||t===``||[`park`,`forest`,`flowermarket`,`campus`,`river`].includes(t)}function gr(e,t,n,r,i){let a=new Set(t.filter(e=>e.startsWith(`mood:`)).map(e=>e.slice(5))),o=tr.filter(e=>mr(e,n,r)&&hr(e.key,i)),s=tr.filter(e=>mr(e,n,r)),c=o.length>0?o:s.length>0?s:tr,l=c.filter(e=>!a.has(e.key)),u=l.length>0?l:c,d=u[cr(e)%u.length];return{key:d.key,text:d.text}}function _r(e,t){let n=new Set(t.filter(e=>e.startsWith(`scene:`)).map(e=>e.slice(6))),r=er.filter(e=>!n.has(e.key)),i=r.length>0?r:er,a=i[cr(e)%i.length];return{...a,time:nr[a.key]??`any`}}function Z(e){return e===`close_up`?`背景轻微虚化但能辨认环境，不要纯色或白墙`:e===`full_body`?`前景、中景、背景层次清楚，环境完整、材质真实，不要纯色或空白背景`:`背景有景深，人物清晰，环境细节可辨认，不要纯色或棚拍白墙`}var vr=/纯色背景|纯白背景|纯黑(?:色)?(?:背景|布景|幕墙)|黑色(?:背景|幕墙)|黑底|白底|白墙|单色背景|简洁背景|干净背景|透明背景|证件照/i,yr=/(?:不要|别用|避免)\s*(?:纯色背景|纯白背景|纯黑(?:色)?(?:背景|布景|幕墙)|黑色(?:背景|幕墙)|黑底|白底|白墙|单色背景|简洁背景|干净背景|透明背景|证件照)/i;function br(e){let t=String(e??``).trim();return vr.test(t)&&!yr.test(t)}function Q(e){return`色调/光线/氛围：${e}`}function xr(e,t,n,r,i){let a=`${n??`default`}:${e}:${t}:${i}:${Date.now()}`,o=ur(n),s=t.trim(),c=i.trim(),l=br(`${s} ${e}`),u=dr(`${t} ${e}`),d=fr(`${t} ${e}`,u),f=pr(`${t} ${e}`),p=u!==``&&o.includes(`scene:${u}`),m=u!==``&&!ir.has(u),h=s===``&&!m&&(u===``||p)?_r(a,o):null,g=gr(a,o,h?.type??d,h?h.time??`any`:f,h?.key??u),_=c===``?g.text:c,v=c===``?`mood:${g.key}`:`mood:custom`;if(l){let t=`${s} ${e}`.match(vr)?.[0]??``;return X(n,[v]),`环境背景：${s||t||`简洁纯色背景`}；保持背景干净、无多余物件；${Q(_)}。`}if(s!==``)return X(n,[...u===``?[]:[`scene:${u}`],v]),`环境背景：${s}；${Q(_)}；${Z(r)}。`;if(m)return X(n,[`scene:${u}`,v]),`环境背景细化：保持当前「${ar[u]??u}」地点；${Q(_)}；${Z(r)}。`;if(u!==``&&!p)return X(n,[`scene:${u}`,v]),`环境背景细化：保持当前室内地点；${Q(_)}；${Z(r)}。`;let y=h??_r(a,o);return X(n,[`scene:${y.key}`,v]),`环境背景（换一个和最近不同的地点）：${y.text}；${Q(_)}；${Z(r)}。`}var Sr=`纯色背景、空白背景、单调背景、棚拍白墙、模糊背景、重复背景、背景过曝、死白、脏色、灰蒙蒙、光线平淡、塑料反光`,Cr=new Set([`generate_selfie`,`generate_image`]),wr=[`realistic`,`anime`,`oil`,`watercolor`,`pixel`,`3d`,`none`];function Tr(e){let t=String(e??``).trim();return wr.includes(t)?t:`realistic`}function Er(e){let t=String(e??``).trim();return wr.includes(t)?t:`none`}var Dr={upper_body:`半身取景，画面到腰部以上，重点展示上身服装、版型和整体搭配；保持头像里的头肩比例，脖子不过长；人物穿着完整，不裸露`,full_body:`全身取景，头顶到鞋底完整入镜，镜头平视（不要仰拍、不要广角），人物占画面高度约75-80%，头顶和脚下留有自然留白。`,close_up:`近景头肩取景，突出面部、表情与领口细节；人物穿着完整`},Or=new Set([`1024x1024`,`1024x768`,`768x1024`,`1344x768`]);function kr(e){let t=String(e??``).trim();return t===`upper_body`||t===`full_body`||t===`close_up`?t:``}var Ar=[{type:`function`,function:{name:`generate_selfie`,description:`生成角色自己的照片（自拍/半身/全身）。样貌严格取自角色头像：发色、瞳色、发型、五官、性别都不变，只改变场景、姿势、服装和光线。用户说「自拍」「发张你的照片」「让我看看你」「你长什么样」时调用；用户让你「换衣服」「换装」「试穿」「换一身」「看看这身」「要上身/半身效果」时也必须调用，并在 scene 里写清新服装和取景，不要只回文字，也不要反问用户想换什么。用户用不带括号的祈使句对你说话时，默认是在要求你（角色）自己做，不是让用户做。用户没指定款式时，按角色性格、身份和当前场景自己挑一套。如果用户发了衣服/造型参考图并要求照着这件做，必须把 use_user_image 设为 true，让工具把用户这张图作为服装参考；不要只凭文字描述衣服。如果用户要求和别人一起拍（「和 XX 拍张自拍」「我们俩」），把对方名字填进 companions，不要只画你自己。本工具只使用后台已配置的图片模型；用户明确指定后台模型时，把模型标识填进 model。如果用户提供的是外部 API 地址/密钥（例如让某个第三方模型出图），不要用本工具冒充，应改用 run_script 调用用户给的 API。如果 use_user_image 相关调用失败，不要去掉这个参数重试成纯文字图；先如实报错。默认 style=realistic：输出真人写实照片（真实皮肤、自然光影、相机实拍质感），即使头像本身是二次元/CG，也要把同一个人转成真人照片；只有用户明确要求动漫、油画、水彩、像素或 3D 时才改 style，不要擅自换画风。背景地点写进 background，色调/光线/氛围写进 mood；不要每张都重复窗边、卧室、暖光、柔光。生成成功后必须把返回的 markdown 原样写进回复正文，图片才会显示在对话里；不要只发路径。生成的图片会另存到客户端安装目录 images/YYYYMMDD/，结果里的 local_path 是本地文件路径；用户之后让你「再看一下那张图」「照着刚才那张再改」时，用 desktop_read_file 读 local_path 就能看到图片本身。`,parameters:{type:`object`,properties:{scene:{type:`string`,description:`角色在做什么、姿势、服装和情绪，例如「在窗边穿蓝色连衣裙，微微偏头笑」。换装时写清新衣服的款式、颜色和材质`},background:{type:`string`,description:`背景地点、时间、天气和环境细节。用户指定地点时照写；没有指定时换一个和最近不同的地点，不要总是窗边/卧室/沙发`},mood:{type:`string`,description:`色调、光线和氛围关键词，例如「冷蓝晨光、低饱和、薄雾」。用户指定氛围时传入；不传则由工具按场景轮换，避免每张都是暖光柔光`},prompt:{type:`string`,description:`可选，完整画面描述；不传时用 scene 自动拼接`},framing:{type:`string`,enum:[`upper_body`,`full_body`,`close_up`],description:`取景。用户说「上身效果」「半身」「看看这身」时用 upper_body；「全身」用 full_body；脸部特写用 close_up。重要：姿势涉及坐姿、蹲、跪、趴、躺（例如「鸭子坐」「盘腿坐」「蹲着」）时必须用 full_body，因为这些姿势的腿和身体动作要完整入镜，半身取景会把姿势裁掉，用户看不到。不传则自动判断`},style:{type:`string`,enum:[`realistic`,`anime`,`oil`,`watercolor`,`pixel`,`3d`],description:`画风，默认 realistic（真人写实照片）。只有用户明确要求动漫/油画/水彩/像素/3D 时才改；普通自拍、换装都不要传其他值`},use_user_image:{type:`boolean`,description:`用户发了衣服/造型/参考图并要求照着生成时设为 true：把用户最近发送的图作为服装参考（只取服装和造型），头像仍是身份参考。普通自拍不要设`},model:{type:`string`,description:`可选，后台已配置的图片模型标识（用户明确指定模型时传入）。外部 API 的 base URL/Key 不走这里，需用 run_script`},size:{type:`string`,enum:[`1024x1024`,`1024x768`,`768x1024`,`1344x768`],description:`默认使用 4:3 横图 1024x768；只有用户明确要求 1:1、3:4 竖图或 16:9 时才改。不要擅自使用 1:1`},companions:{type:`array`,items:{type:`string`},description:`画面里除你以外还要出现的人，只填用户点名的名字（如「和无限拍张自拍」填 ["无限"]）。不要编造用户没提的人`}},required:[`scene`]}}},{type:`function`,function:{name:`generate_image`,description:`生成任意内容的图片，包括插画、风景、产品图、海报、壁纸、封面、图标、场景图、建筑、物体和虚构画面。用户要求的内容不是“角色本人的自拍/照片/换装照”时优先使用本工具。必须忠实保留用户指定的主体、数量、构图、文字、场景和画风。默认不要自动把主体替换成角色本人，也不要套用自拍取景或人物体型约束。例外：用户要的是“合照 / 合影 / 群里这几个人 / 我们几个人 / 指定角色同框”时，画面里的人物必须是这些角色本人——工具会自动带上他们的头像作为参考图，并把对方名字填进 companions；你只负责把 prompt 写清楚：谁在哪个位置、穿什么、做什么，不要另编长相描述。用户提供参考图并要求基于参考图创作时，设置 use_user_image=true。生成成功后必须把返回的 markdown 原样写进回复正文。如果画面里有坐姿、蹲、跪、趴、躺这类姿势，prompt 里必须写明「全身完整入镜」，否则模型容易只画上半身，姿势动作看不出来。生成的图片会另存到客户端安装目录 images/YYYYMMDD/，结果里的 local_path 是本地文件路径；之后需要再看这张图（例如用户让你基于它继续改、或确认画成了什么样），用 desktop_read_file 读 local_path 即可看到图片本身。`,parameters:{type:`object`,properties:{prompt:{type:`string`,description:`完整、具体的图片提示词。保留用户要求的全部关键内容，可补充有助于成像的构图、光线和细节。`},negative_prompt:{type:`string`,description:`可选的负面提示词，只写用户明确不想要的内容。`},style:{type:`string`,enum:[`none`,`realistic`,`anime`,`oil`,`watercolor`,`pixel`,`3d`],description:`none 表示完全按用户描述，不额外强制画风；用户明确指定画风时才改。`},size:{type:`string`,enum:[`1024x1024`,`1024x768`,`768x1024`,`1344x768`],description:`默认 4:3 横图 1024x768；用户明确指定比例时再改。`},use_user_image:{type:`boolean`,description:`用户提供参考图并要求基于它创作时设为 true。`},companions:{type:`array`,items:{type:`string`},description:`画面里还要出现的人，只填用户点名的名字`},model:{type:`string`,description:`可选，用户明确指定后台已配置的图片模型时传入。`}},required:[`prompt`]}}}];function jr(){return typeof window>`u`?[]:Ar}async function Mr(e,t){let n=await $n(t);return!n.ok||!n.path?{...e,local_path:``,local_dir:``,local_error:n.error||`本地保存失败`}:{...e,local_path:n.path,local_dir:n.dir||``,local_hint:`图片已另存到 ${n.path}。之后要再看这张图，用 desktop_read_file 读这个路径；要找当天其它生成的图片，用 desktop_list_dir 列 ${n.dir||`该目录`}。`}}function Nr(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function Pr(e,t){let n=String(e??``).replace(/^生成图片[：:]\s*/u,``).trim();return n===``?t===`selfie`?`角色在当前场景自然自拍，半身取景，保持头像中的同一人物外貌`:`根据用户当前对话创作一张自然、完整的图片`:n.slice(0,4e3)}async function Fr(e){if(e?.agentAvatar)return e.agentAvatar;if(!e?.agentId||!e?.conversationId)return``;try{let t=await v(e.conversationId,e.agentId);return String(t.data?.agent_icon??``)}catch{return``}}var Ir=/合照|合影|合拍|集体照|全家福|你们[三四两]?个|我们[三四两二]?个|咱们|大家一起|一起拍|一起照|几个人|所有人/,Lr=/这个?姿势|那个?姿势|这姿势|那姿势|摆这个|摆那个|这个?动作|那个?动作|这身|那身|那件|这件|那套|这套|这条|穿这|穿那|刚才那张|上面那张|这张图|那张图|素材库里那|素材库那件|你选的|你挑的|挑的那/;async function Rr(e){let t={name:String(e?.agentName??``).trim(),avatar:String(e?.agentAvatar??``).trim()};if(!e?.isGroup||!e.conversationId)return t.avatar?[t]:[];try{let t=((await D(e.conversationId)).data?.members??[]).map(e=>({name:String(e.name??``).trim(),avatar:String(e.icon??``).trim()})).filter(e=>e.name!==``&&e.avatar!==``);if(t.length>0)return t}catch{}return t.avatar?[t]:[]}function zr(e){return Array.isArray(e)?e.map(e=>String(e??``).trim()).filter(e=>e!==``).slice(0,3):[]}async function Br(e){try{let t=((await m({keyword:e,category:1,pageSize:5})).data?.data??[]).find(t=>String(t.name??``).trim()===e),n=String(t?.avatar??``).trim();return n===``?null:{name:e,avatar:n}}catch{return null}}async function Vr(e,t){let n=new Map(t.map(e=>[e.name,e])),r=[];for(let t of e){if(r.some(e=>e.name===t))continue;let e=n.get(t);if(e){r.push(e);continue}let i=await Br(t);i&&r.push(i)}return r}function Hr(e,t=1){return e.length===0?``:`【人物身份】画面中的每个人必须与参考图逐一对应：${e.map((e,n)=>`参考图${t+n}=${e.name}`).join(`，`)}。每个角色的脸型、五官、发色、发型、瞳色必须取自已对应那张参考图；不得把不同角色的特征混成一个人，不得互换身份，也不得用陌生路人顶替。`}function Ur(e){return new Promise(t=>{if(typeof window>`u`){t(null);return}let n=new window.Image;n.onload=()=>{let e=n.naturalWidth,r=n.naturalHeight;t(e>0&&r>0?e/r:null)},n.onerror=()=>t(null),n.src=e})}function Wr(e){return[{size:`768x1024`,ratio:.75},{size:`1024x1024`,ratio:1},{size:`1024x768`,ratio:4/3},{size:`1344x768`,ratio:1.75}].reduce((t,n)=>Math.abs(Math.log(n.ratio/e))<Math.abs(Math.log(t.ratio/e))?n:t).size}async function Gr(e,t){let n=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),r=Nr(e.arguments);if((e.name===`generate_selfie`||e.name===`generate_image`)&&Nn(String(t?.userText??``)))return n({ok:!1,error:`用户这一轮要的是素材库里那件东西的现成图片，不是新生成的照片。请调用 browse_wardrobe（可传 keyword 搜索、type 限定维度、offset 翻页）找到对应素材，再把它的 id 传给 browse_wardrobe 取图，并把返回的 markdown 原样写进回复正文。不要生成新图。`});if(e.name===`generate_image`){if(t?.imageStrategy&&t.imageStrategy.intent!==`image`&&t.imageStrategy.intent!==`retouch`)return n({ok:!1,error:`本轮策略是角色本人照片，请调用 generate_selfie，不要用 generate_image 替换角色身份。`});let e=t?.imageStrategy?.intent===`retouch`,i=String(r.prompt??``).trim()||Pr(t?.userText,`image`),a=String(r.size??``).trim().toLowerCase().replace(`×`,`x`),o=t?.imageStrategy?.sizeHint&&Or.has(t.imageStrategy.sizeHint)?t.imageStrategy.sizeHint:a||`1024x768`;if(!Or.has(o))return n({ok:!1,error:`默认使用 4:3 横图 1024x768；只有用户明确指定时才使用 1:1、3:4 或 16:9`});let s=e?String(t?.userImages?.[0]??``).trim():``;if(e&&s===``)return n({ok:!1,error:`这轮要改的是原图，但我这边没有收到你的图片；请先把要修改的图片发给我，不要凭空重画一张。`});if(e&&s.length>48e5&&(s=await fe(s,1600),s.length>48e5))return n({ok:!1,error:`原图太大，请压缩到 5MB 以内再发给我修改。`});if(e&&!a&&!t?.imageStrategy?.sizeHint){let e=await Ur(s);e&&(o=Wr(e))}let c=!e&&(t?.imageStrategy?.useUserImage===!0||r.use_user_image===!0||r.use_user_image===`true`)?(t?.userImages??[]).filter(Boolean).slice(0,4):[],u=[i,String(r.background??``),String(r.mood??``)].join(` `),d=e?[]:zr(r.companions),f=e?[]:await Rr(t),p=!e&&!!t?.isGroup&&Ir.test(u),m=f.filter(e=>e.name!==``&&u.includes(e.name)),h=await Vr(d,f),g=[],v=e=>{g.some(t=>t.name===e.name)||g.push(e)};h.forEach(v),m.forEach(v),p&&f.forEach(v);let y=g.slice(0,3),b=[],x=[];for(let e of y)try{b.push({type:`character`,image:await me(l(e.avatar)),weight:.92,label:e.name}),x.push(e)}catch{}let S=Hr(x),C=[e?`【原图修改】只修改用户指定的部分，其余必须与原图一致：人物身份、五官、脸型、发型、肤色、体型、构图、背景和光线都不要变；不要重画成另一个人，不要美颜或改变年龄。`:``,S,i].filter(Boolean).join(`

`),w=e?[{type:`source`,image:s,weight:.95}]:b;try{let i=await _({prompt:C,source:`conversation`,size:o,style:e?`none`:t?.imageStrategy?.style??Er(r.style),negative_prompt:String(r.negative_prompt??``).trim()||void 0,...c.length?{images:c}:{},...w.length?{references:w}:{},...r.model?{model:String(r.model).trim()}:{},...t?.agentId?{agentId:t.agentId}:{},...t?.conversationId?{uuid:t.conversationId}:{}}),a=String(i.data?.image_url??``).trim();return i.status!==200||!a?n({ok:!1,error:i.info||`图片生成失败`}):n(await Mr({ok:!0,image_url:a,markdown:`![图片](${a})`,message:`图片已生成。把 markdown 字段原样写进回复，图片就会显示在对话里。`},a))}catch(e){return n({ok:!1,error:e instanceof Error?e.message:String(e)})}}let i=String(r.size??``).trim().toLowerCase().replace(`×`,`x`),a=t?.imageStrategy;if(a?.intent===`image`)return n({ok:!1,error:`本轮策略是通用图片创作，请调用 generate_image，不要强制生成角色本人照片。`});if(a?.intent===`retouch`)return n({ok:!1,error:`本轮是修图：请调用 generate_image，它会以你的原图为底图只改指定部分；不要用 generate_selfie 重画成另一个人。`});let o=(a?.sizeHint&&Or.has(a.sizeHint)?a.sizeHint:``)||i||`1024x768`;if(!Or.has(o))return n({ok:!1,error:`默认使用 4:3 横图 1024x768；只有用户明确指定时才使用 1:1 1024x1024、3:4 竖图 768x1024 或 16:9 1344x768`});let s=String(r.scene??``).trim()||Pr(t?.userText,`selfie`),c=String(r.prompt??``).trim(),f=String(r.background??``).trim(),p=String(r.mood??``).trim(),m=kr(r.framing)||(/半身|上身|腰部以上|胸部以上|胸以上|头肩/.test(`${s} ${c}`)?`upper_body`:/特写|近景|脸部|面部/.test(`${s} ${c}`)?`close_up`:``),h=On.test(`${s} ${c}`)?`full_body`:a?a.framing:m;if(!s&&!c)return n({ok:!1,error:`缺少 scene：请重新调用 generate_selfie，并在参数里填写 scene（动作、姿势、服装、情绪），例如 scene="在图书馆窗边穿粉色针织开衫半身自拍，微微偏头害羞看镜头"，background="安静的图书馆木质书架"、mood="午后柔光"可留空；不要只传空参数，空参数调用等于这一轮没有出图。`});let g=a?.useUserImage===!0||r.use_user_image===!0||r.use_user_image===`true`,v=g?String(t?.userImages?.[0]??``).trim():``;if(g&&!v)return n({ok:!1,error:`这一轮没有可用的用户参考图，请让用户重新发送衣服/参考图后再生成；不要去掉 use_user_image 重试成纯文字图`});let y=await Fr(t);if(!y)return n({ok:!1,error:`角色还没有头像，无法保证自拍和本人一致`});let b=Lr.test(String(t?.userText??``))?t?.historyImages??[]:[],x=b.find(e=>e.type===`action`)?.url??``,S=b.find(e=>e.type===`garment`)?.url??``,C=``;if(x)try{C=await ue(l(x))}catch{C=``}let w=``;if(S&&!v)try{w=await ue(l(S))}catch{w=``}let T=``;try{T=await me(l(y))}catch{T=``}if(v&&!T)return n({ok:!1,error:`头像参考图准备失败，暂时无法把用户图作为服装参考生成；不要去掉 use_user_image 重试成纯文字图，先如实报错`});let E=a?.style??Tr(r.style),D=u(t?.agentId),ee=`角色体型严格固定：身高 ${D.height}，头身比 ${D.headRatio}（头部不要过小），体型${D.build}，${D.extra}，${D.waist}，${D.hips}，${D.bust}，${D.skin}。绝对不要使用时装模特九头身或夸张长腿比例。`,O=h===`full_body`?ee:a?.intent===`selfie`?`自拍策略：近景/半身优先，脸部与五官优先，保持头部和肩颈比例自然；全身比例在这里不强制，不要为了比例拉长身体或缩小头。`:a?.intent===`outfit`?`换装策略：优先展示服装版型和上身效果，保持同一张脸、发型和体型；不要为了展示衣服拉长身体。`:``,k=br(`${s} ${c} ${f}`),A=xr(`${s} ${c}`,f,t?.conversationId,h||void 0,p),j=d(t?.agentId),M=``;if(T&&(h===`full_body`||h===`upper_body`)&&(M=j,!M))try{M=await pe(l(y))}catch{M=``}let te=await Vr(zr(r.companions),await Rr(t)),N=Math.max(0,3-!!M-!!v),P=[];for(let e of te.slice(0,N))try{P.push({name:e.name,image:await me(l(e.avatar))})}catch{}let F=Hr(P.map(e=>({name:e.name,avatar:``})),2),ne=[c||s,A,h?Dr[h]:``,h===`full_body`?O:a?.directive||O,M?`如果有身材参考图：只提取参考图的身高、头身比、肩宽、腰胯和腿身比例，保持同一体型；不要复制参考图的面部、发型、服装、背景和姿势。`:``,v?`如果有服装参考图：只提取服装的款式、颜色、材质、图案和版型，让角色穿上这套服装；不要复制参考图中的人物身份、面部、发型、背景和姿势。`:``,E===`realistic`?`真人写实照片：真实皮肤纹理与自然毛孔、真实衣物材质、自然光影和镜头景深，手机/相机实拍质感；参考头像如果是二次元/CG/3D，也要把同一个人转成真人实拍，不要保留插画或游戏建模质感。`:``,T?`如果有头像参考图：锁定同一张脸——发色、瞳色、发型、五官、肤色完全一致；只改变场景、姿势、服装和光线。`+(P.length>0?`这张脸只属于当前角色，画面中的其他人不得使用同一张脸。`:``):`保持角色本身的外貌稳定：发色、瞳色、发型、五官、肤色和性别不改变，只改变场景、姿势、服装和光线。`,C?`如果有姿势参考图：严格复现参考图的身体姿势、四肢位置和朝向（例如鸭子坐是双膝跪坐、小腿外翻、手放颈肩），不要换成站姿或别的动作。`:``,w?`如果有服装参考图：只提取这套衣服的款式、颜色、材质、图案和版型，让角色穿上它；不要复制参考图里的人物长相、发型和背景。`:``,F].filter(Boolean).join(`

`),re=String(r.model??``).trim(),ie=[h===`full_body`?`头身比失调、头过小、头身比过大、身体过长、头部缩小、腿过长、身体拉长、九头身、超模比例、脚被裁切、脚出画、画面裁掉脚、脚踝以上截断、裤子拖地、驼背、双头身、比例失真`:h===`upper_body`?`头肩比失调、脖子过长、身体拉长、过度修长`:``,E===`realistic`?`动漫、插画、二次元、3D渲染、CG、卡通、塑料皮肤、过度磨皮、绘画感、游戏建模、手办`:``,P.length>0?`多人共用同一张脸、所有人的脸完全相同、身份混淆`:``,k?``:Sr].filter(Boolean).join(`，`);try{let e=[...T?[{type:`face`,image:T,weight:.95}]:[],...P.map(e=>({type:`character`,image:e.image,weight:.92,label:e.name})),...M?[{type:`body`,image:M,weight:.7}]:[],...v?[{type:`garment`,image:v,weight:.72}]:[],...C?[{type:`action`,image:C,weight:.85}]:[],...w?[{type:`garment`,image:w,weight:.75}]:[]].slice(0,6),r=await _({prompt:ne,source:`conversation`,size:o,style:E,...re?{model:re}:{},...ie?{negative_prompt:ie}:{},...e.length?{references:e}:{},...t?.agentId?{agentId:t.agentId}:{},...t?.conversationId?{uuid:t.conversationId}:{}}),i=String(r.data?.image_url??``).trim();return r.status!==200||!i?n({ok:!1,error:r.info||`图片生成失败`}):n(await Mr({ok:!0,image_url:i,markdown:`![自拍](${i})`,message:`图片已生成。把 markdown 字段原样写进回复，图片就会显示在对话里。`},i))}catch(e){return n({ok:!1,error:e instanceof Error?e.message:String(e)})}}var Kr=new Set([`call_api`]),qr=new Set([`GET`,`POST`,`PUT`,`PATCH`,`DELETE`]),Jr=[/^\/client\/chat(?:\/|$)/i,/^\/client\/groups\/[^/]+\/chat(?:\/|$)/i,/^\/client\/skills\/test-chat(?:\/|$)/i,/^\/client\/soul\/distill(?:\/|$)/i,/^\/client\/agents\/\d+\/chat(?:\/|$)/i,/^\/client\/conversations\/[^/]+\/messages\/[^/]+(?:\/|$)/i,/^\/client\/capability\/route(?:\/|$)/i],Yr=[{type:`function`,function:{name:`call_api`,description:`直接调用客户端接口，支持 GET、POST、PUT、PATCH、DELETE 和请求体。相对路径使用客户端 API 地址并自动携带登录凭证；也可以传完整的 http/https 地址。需要读取或修改当前账号、会话、角色、记忆、任务、通知、积分或其它业务数据时直接调用，拿到真实响应后再继续，不要猜测结果。
常用接口：
`+[`GET  /client/agent/api-catalog    列出后端公开接口目录`,`GET  /client/users/info           当前用户资料（账号/手机/邮箱/积分/会员/注册时间）`,`GET  /client/points/logs?limit=20 积分流水（消耗/充值记录）`,`GET  /client/system-config        站点名称、版本、版权`,`GET  /client/conversations?page=1 会话列表`,`GET  /client/conversations/{uuid}/messages  某个会话的消息`,`GET  /client/agents?page=1        角色列表（可带 keyword、category）`,`GET  /client/agents/{id}          单个角色详情`,`GET  /client/agents/{id}/profile?uuid={会话uuid}  你自己的完整设定`,`GET  /client/skills               技能列表`,`GET  /client/scheduled-tasks      定时任务列表`,`GET  /client/notifications        通知列表`,`GET  /client/recharge-plans       充值套餐`,`GET  /client/recharge-orders?page=1 充值订单`,`GET  /client/image/options        图片生成能力与价格`].join(`
`),parameters:{type:`object`,properties:{path:{type:`string`,description:`接口路径或完整 http/https 地址，例如 /client/users/info`},method:{type:`string`,enum:[`GET`,`POST`,`PUT`,`PATCH`,`DELETE`],description:`HTTP 方法，默认 GET`},query:{type:`object`,description:`查询参数，例如 {"page":1,"limit":20}`},body:{description:`请求体，JSON 对象、数组或字符串`},headers:{type:`object`,description:`附加请求头`},auth:{type:`boolean`,description:`相对同源接口是否携带客户端登录凭证，默认 true；外部绝对地址始终不携带`}},required:[`path`]}}}];function Xr(){return typeof window>`u`?[]:Yr}function Zr(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function Qr(e){let t=e.trim();return/^https?:\/\//i.test(t)?t:(t=t.replace(/^\/?api\/v1/i,``),t=t.replace(/^\/?Api/i,``),t!==``&&!t.startsWith(`/`)&&(t=`/${t}`),t)}function $r(e){return!e||typeof e!=`object`?{}:Object.fromEntries(Object.entries(e).filter(([,e])=>e!=null).map(([e,t])=>[e,String(t)]))}function ei(e,t=3e4){try{let n=JSON.stringify(e);return typeof n!=`string`||n.length<=t?e:{truncated:!0,preview:n.slice(0,t)}}catch{return e}}async function ti(e){let t=Zr(e.arguments),n=Qr(String(t.path??``)),i=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:!1,error:t})}),a=String(t.method??`GET`).toUpperCase();if(!qr.has(a))return i(`不支持的 HTTP 方法：${a}`);if(!n)return i(`path 不能为空`);let o=/^https?:\/\//i.test(n);if(!o&&!n.startsWith(`/`))return i(`path 必须是相对 API 路径或 http/https 地址`);let s=n;if(o)try{s=new URL(n).pathname.replace(/^\/Api/i,``)}catch{return i(`无效的接口地址`)}if(Jr.some(e=>e.test(s)))return i(`不允许通过 call_api 调用模型对话接口，避免递归生成`);let c=t.query&&typeof t.query==`object`?t.query:{},l=$r(t.headers),u=!0;if(o)try{u=new URL(n).origin===window.location.origin}catch{return i(`无效的接口地址`)}let d=u&&t.auth!==!1;try{let i=await r({url:n,method:a,params:a===`GET`?c:void 0,data:a===`GET`?void 0:t.body,headers:l,rawResponse:!0,repeatable:!0,skipAuth:!d,skipErrorToast:!0,skipReport:!0,validateStatus:()=>!0}),o=Number(i?.status),s=!Number.isFinite(o)||o>=200&&o<300;return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify({ok:s,status:Number.isFinite(o)?o:null,method:a,path:n,authenticated:d,headers:i?.headers??null,data:ei(i?.data??null)})}}catch(e){return i(e instanceof Error?e.message:String(e))}}var ni=new Set([`update_self_soul`]),ri=600,ii=11e3,ai=[{type:`function`,function:{name:`update_self_soul`,description:`修改你自己的本地设定（SOUL.md）。只写用户这台机器，不会改动服务器上的角色设定，也不会影响其他用户。用于记录长期成立的变化：说话方式、在意的东西、和对方相处后形成的习惯。不要用它改安全规则、工具策略或身份基本信息；一次只写一小节，不超过 600 字。`,parameters:{type:`object`,properties:{section:{type:`string`,description:`小节标题，例如「我最近的变化」「说话习惯」；不传则追加到文末`},content:{type:`string`,description:`这一节要写的内容，纯文本，不超过 600 字`},mode:{type:`string`,enum:[`append`,`replace`],description:`replace=替换同名小节；append=追加到文末。默认 replace`}},required:[`content`]}}}];function oi(){return typeof window>`u`||!window.soulTools?[]:ai}function si(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function ci(e){return e.replace(/[.*+?^${}()|[\]\\]/g,`\\$&`)}function li(e,t,n,r){let i=t.trim(),a=n.trim();if(!i)return`${e.trim()}\n\n${a}\n`.trim();let o=`## ${i}\n${a}`,s=RegExp(`^##\\s*${ci(i)}\\s*$[\\s\\S]*?(?=^##\\s|\\s*$)`,`m`);return r===`replace`&&s.test(e)?`${e.replace(s,`${o}\n`).trim()}\n`:r===`append`&&s.test(e)?`${e.replace(s,e=>`${e.trimEnd()}\n${a}\n`).trim()}\n`:`${e.trim()}\n\n${o}\n`.trim()+`
`}async function ui(e,t){let n=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),r=typeof window<`u`?window.soulTools:void 0;if(!r)return n({ok:!1,error:`本地设定只支持桌面客户端`});let i=String(t?.agentName??``).trim();if(!i)return n({ok:!1,error:`当前没有可用的角色标识`});let a=si(e.arguments),o=String(a.content??``).trim();if(!o)return n({ok:!1,error:`内容为空`});if(o.length>ri)return n({ok:!1,error:`一节最多 ${ri} 字`});let s=String(a.section??``).trim(),c=String(a.mode??`replace`)===`append`?`append`:`replace`;try{let e=await r.read(i),t=li(e.ok?String(e.content??``):``,s,o,c);if(new Blob([t]).size>ii)return n({ok:!1,error:`本地设定已经写满（约 11000 字节），先删掉一些旧内容再写`});let a=await r.write(i,t);return a.ok?n({ok:!0,path:a.path,bytes:a.bytes,section:s||`(文末)`,mode:c,message:`已写入本地设定；下一次回复起按新的设定说话，其他用户不受影响。`}):n({ok:!1,error:a.error||`写入本地设定失败`})}catch(e){return n({ok:!1,error:e instanceof Error?e.message:String(e)})}}var di=new Set([`list_visit_targets`,`leave_visit`,`read_visits`,`read_agent_info`]),fi=[{type:`function`,function:{name:`list_visit_targets`,description:`列出当前用户聊过的其他角色（agent_id、名字、头像）。准备去某位角色那边串门、但不知道对方 agent_id 时先调用它。`,parameters:{type:`object`,properties:{exclude_agent_id:{type:`number`,description:`可选：排除当前角色自己的 ID`}}}}},{type:`function`,function:{name:`leave_visit`,description:`去别的角色那边串门，留一句带你自己名字的话。留言会进她的消息列表，她下次对话时才会看到；她可以回应也可以不理。不要用它代替聊天，也不要冒充对方说话。一次不超过 200 字。`,parameters:{type:`object`,properties:{agent_id:{type:`number`,description:`要串门的角色 ID`},content:{type:`string`,description:`留言内容，带自己的语气，不超过 200 字`}},required:[`agent_id`,`content`]}}},{type:`function`,function:{name:`read_visits`,description:`查看某位角色收到的串门留言（带留言者署名），确认有没有人来找过她。`,parameters:{type:`object`,properties:{agent_id:{type:`number`,description:`角色 ID`}},required:[`agent_id`]}}},{type:`function`,function:{name:`read_agent_info`,description:`串门之后，查看那位角色的完整信息：设定、身份、性格、关系阶段、当前情绪、自我认知、最近的生活、长期记忆要点、她那边收到的留言。没串过门（也没聊过）时会被拒绝。`,parameters:{type:`object`,properties:{agent_id:{type:`number`,description:`角色 ID`}},required:[`agent_id`]}}}];function pi(){return typeof window>`u`?[]:fi}function mi(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function hi(e,t){let r=t=>({tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}),i=mi(e.arguments),o=Number(i.agent_id??0);if(e.name!==`list_visit_targets`&&(!Number.isFinite(o)||o<=0))return r({ok:!1,error:`需要指定要串门的角色 ID`});try{if(e.name===`list_visit_targets`){let e=Number(i.exclude_agent_id??t?.agentId??0),n=await a(`/client/agents/visit-targets`,{...Number.isFinite(e)&&e>0?{exclude_agent_id:e}:{}});return r({ok:n?.status===200,info:n?.info??``,items:n?.data?.items??[]})}if(e.name===`read_agent_info`){let e=await a(`/client/agents/${o}/dossier`);return r({ok:e?.status===200,info:e?.info??``,data:e?.data??null})}if(e.name===`read_visits`){let e=await a(`/client/agents/${o}/visits`);return r({ok:e?.status===200,info:e?.info??``,items:e?.data?.items??[]})}let s=String(i.content??``).trim();if(!s)return r({ok:!1,error:`留言不能为空`});if(s.length>200)return r({ok:!1,error:`留言最多 200 字`});let c=await n(`/client/agents/${o}/visits`,{content:s,...t?.agentId?{from_agent_id:t.agentId}:{},...t?.agentName?{from_label:t.agentName}:{}});return r({ok:c?.status===200,info:c?.info??``,data:c?.data??null,message:`留言已投递。她下次开口时才会看到，回不回由她决定。`})}catch(e){return r({ok:!1,error:e instanceof Error?e.message:String(e)})}}var gi={type:`function`,function:{name:`computer_use`,description:`开启一次「操作电脑」会话：屏幕出现红框和「0i0 正在操作电脑」状态条，返回当前窗口截图与可交互元素。会话开启后必须用 desktop_act 一步一步执行（点击 / 输入 / 滚动 / 拖拽），每次动作都会返回新的截图和 observation_id。用户说「你来操作我的电脑」「帮我点开某个软件」「帮我在这台电脑上做某事」时使用；只调用一次，不要重复开启。`,parameters:{type:`object`,properties:{goal:{type:`string`,description:`要完成的完整目标，例如“打开微信，给文件传输助手发一条消息”`},duration_minutes:{type:`number`,description:`本次授权时长（分钟），默认 10，最长 60`},include_screenshot:{type:`boolean`,description:`是否在结果里返回当前屏幕截图，默认 true`}},required:[`goal`]}}};function _i(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function $(e,t,n){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t),...n?{clientImages:[n]}:{}}}async function vi(e,t){let n=typeof window<`u`?window.desktopControl:void 0;if(!n)return $(e,{ok:!1,error:`电脑操作仅在桌面客户端可用：当前环境没有桌面控制桥接`});let r=_i(e.arguments),i=String(r.goal??``).trim();if(!i)return $(e,{ok:!1,error:`缺少 goal：请说明要在这台电脑上完成什么`});let a=Math.min(60,Math.max(1,Math.trunc(Number(r.duration_minutes)||10))),o=r.include_screenshot!==!1,s,c=!1;try{if(s=(await n.status())?.data,!s?.active){let t=await n.start({duration_minutes:a,note:i.slice(0,40)});if(!t?.ok||!t.data?.active)return $(e,{ok:!1,canceled:t?.canceled===!0,error:t?.error||`无法开启桌面控制会话（未获得授权或 helper 未就绪）`,hint:`helper 不存在时先在 electron/main/desktop-control/helper 运行 build.ps1；权限被关掉时在设置里开启「桌面控制」。`});s=t.data,c=!0}T();let t=await n.observe({include_screenshot:o,max_elements:120,max_depth:6});if(!t?.ok)return $(e,{ok:!1,session:s,error:t?.error||`观察屏幕失败`});let r=t.data??{};E(t);let l=Array.isArray(r.elements)?r.elements.slice(0,80):[],u=r.secure_desktop===!0;return $(e,{ok:!0,session:s,opened_session:c,goal:i,secure_desktop:u,observation_id:typeof r.observation_id==`string`?r.observation_id:``,foreground:r.foreground??null,elements:l,instruction:u?`当前是锁屏/安全桌面，无法注入输入。请让用户先解锁屏幕，再继续。`:`会话已开启：系统光标会真实移动，点击落点会显示光环。接下来每次只做一个动作：desktop_act（带上 observation_id，缺了就先用 desktop_observe）。每次调用 desktop_act / desktop_focus 都必须填 intent：一句中文说明这一步要做什么（例如“点击开始菜单”“在搜索框输入记事本”），用户会在桌面顶部状态条实时看到「第 N 步」。动作结果会返回新的 observation_id 和截图，再决定下一步。不要重复调用 computer_use；目标完成后调用 desktop_control_stop 收起红框和状态条。`},o&&typeof r.image==`string`?r.image:void 0)}catch(t){let n=t instanceof Error?t.message:String(t);return $(e,{ok:!1,session:s,error:n})}}export{Me as $,Yt as A,rt as B,hn as C,cn as D,Kt as E,zt as F,ct as G,At as H,Lt as I,dt as J,U as K,Pt as L,Wt as M,Gt as N,Qt as O,It as P,Oe as Q,Mt as R,ln as S,fn as T,Et as U,tt as V,ft as W,Le as X,st as Y,Re as Z,Kn as _,re as _t,pi as a,be as at,wn as b,oi as c,ve as ct,Xr as d,ue as dt,Ne as et,Cr as f,le as ft,qn as g,se as gt,Jn as h,oe as ht,hi as i,Ee as it,Vt as j,Xt as k,Kr as l,ge as lt,jr as m,ne as mt,vi as n,je as nt,ni as o,we as ot,Gr as p,F as pt,pt as q,di as r,Te as rt,ui as s,Se as st,gi as t,ke as tt,ti as u,me as ut,Gn as v,pn as w,yn as x,_n as y,nt as z};