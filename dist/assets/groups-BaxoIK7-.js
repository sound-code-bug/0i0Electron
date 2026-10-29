import{r as e}from"./rolldown-runtime-XKyaHtl9.js";import{t}from"./react-DlmbjZJV.js";import{t as n}from"./message-BVdltO4S.js";import{a as r}from"./chunk-6KYCQHYJ-L3O9qfxd.js";import{t as i}from"./createLucideIcon-CGSCXUn7.js";import{t as a}from"./search-DwqVc73t.js";import{t as o}from"./x-btq7uCpF.js";import{g as s}from"./useButton-0X-H_q9Z.js";import{t as c}from"./jsx-runtime-LKYXHABd.js";import{t as l}from"./attach-DdjSnPjs.js";import{c as u}from"./client-characters-BHHMi7HN.js";import{A as d,F as f,I as p,J as m,L as h,M as g,N as _,P as v,j as y,m as b,p as x,tt as S,z as C}from"./index-CXSYknMH.js";import{i as w,t as T,u as E}from"./client-groups-DWTG2yNU.js";import{t as D}from"./button-Dui9Z9Wq.js";var O={name:`arrow-up-right`,size:24,node:[[`path`,{d:`M7 7h10v10`,key:`1tivn9`}],[`path`,{d:`M7 17 17 7`,key:`1vkiza`}]]};O.node;var k=i(O),A=e(t(),1),j=A.forwardRef(function(e,t){let{render:n,className:r,style:i,id:a,...o}=e,c=h(),l=v(a);return c.useSyncedValueWithCleanup(`titleElementId`,l),s(`h2`,e,{ref:t,props:[{id:l},o]})}),M=c();function N({...e}){return(0,M.jsx)(y,{"data-slot":`dialog`,...e})}function P({...e}){return(0,M.jsx)(g,{"data-slot":`dialog-portal`,...e})}function F({className:e,...t}){return(0,M.jsx)(p,{"data-slot":`dialog-overlay`,className:d(`fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0`,e),...t})}function I({className:e,children:t,showCloseButton:n=!0,...r}){return(0,M.jsxs)(P,{children:[(0,M.jsx)(F,{}),(0,M.jsxs)(_,{"data-slot":`dialog-content`,className:d(`fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-md bg-popover p-4 text-sm text-popover-foreground ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`,e),...r,children:[t,n&&(0,M.jsxs)(f,{"data-slot":`dialog-close`,render:(0,M.jsx)(D,{variant:`ghost`,className:`absolute top-2 right-2`,size:`icon-sm`}),children:[(0,M.jsx)(o,{}),(0,M.jsx)(`span`,{className:`sr-only`,children:`Close`})]})]})]})}function L({className:e,...t}){return(0,M.jsx)(`div`,{"data-slot":`dialog-header`,className:d(`flex flex-col gap-2`,e),...t})}function R({className:e,...t}){return(0,M.jsx)(j,{"data-slot":`dialog-title`,className:d(`text-base leading-none font-medium`,e),...t})}function z(){let e=r(),[t,n]=(0,A.useState)([]),[i,o]=(0,A.useState)(!0),[s,c]=(0,A.useState)(!1),[l,u]=(0,A.useState)(``),d=(0,A.useCallback)(async()=>{try{let e=await w();n(e.data??[])}catch{}finally{o(!1)}},[]);(0,A.useEffect)(()=>{d()},[d]);let f=l.trim()?t.filter(e=>`${e.name} ${e.members.map(e=>e.name).join(` `)}`.toLowerCase().includes(l.trim().toLowerCase())):t,p=t.filter(e=>e.type===2).length,m=t.length-p;return(0,M.jsxs)(x,{title:`群聊`,description:`管理角色群聊与剧情群聊`,icon:C,scroll:!1,children:[(0,M.jsx)(b,{className:`flex-1`,children:(0,M.jsxs)(`div`,{className:`relative min-h-full`,children:[(0,M.jsx)(`div`,{className:`pointer-events-none absolute inset-0 opacity-[0.4]`,style:{backgroundImage:`linear-gradient(color-mix(in srgb, var(--color-border) 60%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--color-border) 60%, transparent) 1px, transparent 1px)`,backgroundSize:`56px 56px`,maskImage:`radial-gradient(ellipse 80% 50% at 50% 0%, black 30%, transparent 80%)`,WebkitMaskImage:`radial-gradient(ellipse 80% 50% at 50% 0%, black 30%, transparent 80%)`}}),(0,M.jsx)(`div`,{className:`pointer-events-none absolute left-1/2 top-0 -translate-x-1/2\r
                       w-[900px] h-[400px] opacity-[0.18]`,style:{background:`radial-gradient(ellipse at center, var(--color-accent) 0%, transparent 60%)`,filter:`blur(100px)`}}),(0,M.jsxs)(`div`,{className:`relative mx-auto w-full max-w-5xl px-8 pb-32 pt-8`,children:[(0,M.jsxs)(`div`,{className:`mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between`,children:[(0,M.jsxs)(`div`,{children:[(0,M.jsxs)(`div`,{className:`mb-3 flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-(--color-text-secondary)`,children:[(0,M.jsx)(`span`,{className:`w-5 h-px bg-(--color-border)`}),(0,M.jsx)(`span`,{children:`Workspace`})]}),(0,M.jsx)(`h2`,{className:`text-[26px] font-light tracking-tight text-(--color-text-primary) leading-none`,children:`全部群聊`}),(0,M.jsx)(`p`,{className:`mt-2 text-[12px] text-(--color-text-secondary)`,children:i?`载入中…`:`共 ${t.length} 个 · 角色 ${m} · 剧情 ${p}`})]}),(0,M.jsxs)(`div`,{className:`flex w-full items-center gap-2 sm:w-auto`,children:[(0,M.jsxs)(`div`,{className:`relative flex-1 sm:w-[280px]`,children:[(0,M.jsx)(a,{className:`absolute left-3.5 top-1/2 -translate-y-1/2 size-3.5 text-(--color-text-secondary) opacity-60`}),(0,M.jsx)(`input`,{value:l,onChange:e=>u(e.target.value),placeholder:`搜索群聊或成员…`,className:`w-full h-10 pl-9 pr-3 rounded-xl text-[13px]\r
                               bg-(--color-bg-secondary)\r
                               border border-(--color-border)\r
                               text-(--color-text-primary)\r
                               placeholder:text-(--color-text-secondary)/50\r
                               outline-none\r
                               focus:border-(--color-accent)\r
                               focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]\r
                               transition-all duration-300`})]}),(0,M.jsxs)(`button`,{type:`button`,onClick:()=>c(!0),className:`shrink-0 h-10 px-4 rounded-xl\r
                             text-[12.5px] font-medium\r
                             bg-(--color-accent) text-white\r
                             hover:opacity-90\r
                             transition-all duration-300\r
                             inline-flex items-center gap-1.5\r
                             shadow-[0_8px_30px_-12px_color-mix(in_srgb,var(--color-accent)_70%,transparent)]`,children:[(0,M.jsx)(S,{className:`size-3.5`,strokeWidth:2.5}),`新建群聊`]})]})]}),i?(0,M.jsx)(V,{}):t.length===0?(0,M.jsx)(H,{onCreate:()=>c(!0)}):f.length===0?(0,M.jsx)(`div`,{className:`py-24 text-center`,children:(0,M.jsx)(`p`,{className:`text-[13px] text-(--color-text-secondary)`,children:`没有匹配的群聊`})}):(0,M.jsx)(`div`,{className:`grid grid-cols-1 md:grid-cols-2 gap-3`,children:f.map((t,n)=>(0,M.jsx)(B,{group:t,index:n,onClick:()=>e(`/dialogue?group=${t.uuid}`)},t.uuid))})]})]})}),(0,M.jsx)(U,{open:s,onClose:()=>c(!1),onSuccess:t=>{c(!1),d(),e(`/groups/${t.uuid}`)}})]})}function B({group:e,index:t,onClick:n}){let r=e.type===2,i=e.members.map(e=>e.name).join(`、`),a=e.last_message||`${i} 的群聊`,o=e.members.length;return(0,M.jsxs)(`button`,{type:`button`,onClick:n,style:{animationDelay:`${Math.min(t,8)*40}ms`},className:`\r
        group/card relative w-full text-left overflow-hidden\r
        flex flex-col gap-4\r
        p-5 rounded-2xl\r
        bg-(--color-bg-secondary)\r
        border border-(--color-border)\r
        hover:border-[color-mix(in_srgb,var(--color-accent)_45%,transparent)]\r
        hover:-translate-y-[2px]\r
        hover:shadow-[0_20px_50px_-20px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]\r
        transition-all duration-500 ease-out\r
        animate-[cardIn_0.55s_cubic-bezier(0.22,1,0.36,1)_both]\r
      `,children:[(0,M.jsxs)(`span`,{className:`absolute top-4 right-4\r
                   inline-flex items-center gap-1\r
                   h-6 px-2 rounded-full\r
                   text-[10px] font-medium tracking-wider uppercase\r
                   border`,style:r?{background:`color-mix(in srgb, var(--color-accent) 12%, transparent)`,borderColor:`color-mix(in srgb, var(--color-accent) 35%, transparent)`,color:`var(--color-accent)`}:{background:`color-mix(in srgb, var(--color-text-primary) 5%, transparent)`,borderColor:`var(--color-border)`,color:`var(--color-text-secondary)`},children:[r?(0,M.jsx)(m,{className:`size-2.5`,strokeWidth:2.5}):(0,M.jsx)(C,{className:`size-2.5`,strokeWidth:2.5}),r?`剧情`:`角色`]}),(0,M.jsxs)(`div`,{className:`flex items-start gap-3.5 pr-16`,children:[(0,M.jsxs)(`div`,{className:`relative shrink-0`,children:[(0,M.jsx)(E,{members:e.members,size:44}),(0,M.jsx)(`span`,{className:`absolute -bottom-2 left-1/2 -translate-x-1/2\r
                       w-8 h-2 rounded-full opacity-60 blur-md`,style:{background:r?`var(--color-accent)`:`var(--color-text-primary)`}})]}),(0,M.jsxs)(`div`,{className:`min-w-0 flex-1 pt-0.5`,children:[(0,M.jsx)(`h3`,{className:`truncate text-[14.5px] font-medium text-(--color-text-primary) tracking-tight leading-tight`,children:e.name}),(0,M.jsxs)(`p`,{className:`mt-1.5 flex items-center gap-1.5 text-[11px] text-(--color-text-secondary)`,children:[(0,M.jsx)(`span`,{className:`tabular-nums`,children:o}),(0,M.jsx)(`span`,{className:`opacity-60`,children:`·`}),(0,M.jsx)(`span`,{className:`truncate`,children:i})]})]})]}),(0,M.jsx)(`div`,{className:`relative rounded-xl px-3.5 py-3\r
                   bg-[color-mix(in_srgb,var(--color-text-primary)_3%,transparent)]\r
                   border border-[color-mix(in_srgb,var(--color-border)_60%,transparent)]`,children:(0,M.jsx)(`p`,{className:`line-clamp-2 text-[12px] leading-relaxed text-(--color-text-secondary)`,children:a})}),(0,M.jsxs)(`div`,{className:`flex items-center justify-between pt-1`,children:[(0,M.jsx)(`span`,{className:`text-[10px] uppercase tracking-[0.2em] text-(--color-text-secondary) opacity-70`,children:`Open`}),(0,M.jsxs)(`span`,{className:`inline-flex items-center gap-1 text-[11px] font-medium\r
                     text-(--color-text-primary) opacity-40\r
                     group-hover/card:opacity-100\r
                     transition-opacity duration-300`,children:[`进入`,(0,M.jsx)(k,{className:`size-3 transition-transform duration-300\r
                       group-hover/card:translate-x-0.5 group-hover/card:-translate-y-0.5`,strokeWidth:2.2})]})]}),(0,M.jsx)(`span`,{className:`pointer-events-none absolute inset-0 rounded-2xl\r
                   opacity-0 group-hover/card:opacity-100\r
                   transition-opacity duration-500`,style:{background:`radial-gradient(circle at 0% 0%, color-mix(in srgb, var(--color-accent) 10%, transparent) 0%, transparent 45%)`}})]})}function V(){return(0,M.jsx)(`div`,{className:`grid grid-cols-1 md:grid-cols-2 gap-3`,children:[0,1,2,3].map(e=>(0,M.jsxs)(`div`,{className:`p-5 rounded-2xl\r
                     bg-(--color-bg-secondary)\r
                     border border-(--color-border)\r
                     animate-pulse`,style:{animationDelay:`${e*120}ms`},children:[(0,M.jsxs)(`div`,{className:`flex items-start gap-3.5`,children:[(0,M.jsx)(`div`,{className:`w-11 h-11 rounded-full bg-(--color-border)`}),(0,M.jsxs)(`div`,{className:`flex-1 space-y-2 pt-1`,children:[(0,M.jsx)(`div`,{className:`h-3 w-28 rounded-full bg-(--color-border)`}),(0,M.jsx)(`div`,{className:`h-2.5 w-40 rounded-full bg-(--color-border) opacity-60`})]})]}),(0,M.jsx)(`div`,{className:`mt-4 h-14 rounded-xl bg-(--color-border) opacity-40`})]},e))})}function H({onCreate:e}){return(0,M.jsxs)(`div`,{className:`mx-auto mt-16 max-w-md text-center`,children:[(0,M.jsxs)(`div`,{className:`relative mx-auto mb-6 w-20 h-20`,children:[(0,M.jsx)(`div`,{className:`absolute inset-0 rounded-full blur-3xl opacity-60`,style:{background:`var(--color-accent)`}}),(0,M.jsx)(`div`,{className:`relative w-full h-full rounded-full\r
                     bg-(--color-bg-secondary)\r
                     border border-(--color-border)\r
                     flex items-center justify-center`,children:(0,M.jsx)(C,{className:`size-7 text-(--color-text-secondary)`,strokeWidth:1.5})})]}),(0,M.jsx)(`h3`,{className:`text-[18px] font-light text-(--color-text-primary) tracking-tight`,children:`还没有群聊`}),(0,M.jsx)(`p`,{className:`mt-2 text-[12.5px] leading-relaxed text-(--color-text-secondary)`,children:`创建角色群聊或剧情群聊后，会话会集中显示在这里。`}),(0,M.jsxs)(`button`,{type:`button`,onClick:e,className:`mt-7 h-10 px-5 rounded-full\r
                   text-[12.5px] font-medium\r
                   bg-(--color-accent) text-white\r
                   hover:opacity-90\r
                   transition-all duration-300\r
                   inline-flex items-center gap-2\r
                   shadow-[0_8px_30px_-10px_color-mix(in_srgb,var(--color-accent)_70%,transparent)]`,children:[(0,M.jsx)(S,{className:`size-3.5`,strokeWidth:2.5}),`创建第一个群聊`]})]})}function U({open:e,onClose:t,onSuccess:r}){let[i,s]=(0,A.useState)(1),[c,d]=(0,A.useState)(``),[f,p]=(0,A.useState)([]),[h,g]=(0,A.useState)([]),[_,v]=(0,A.useState)([]),[y,b]=(0,A.useState)(null),[x,S]=(0,A.useState)(!1),[w,E]=(0,A.useState)(``),[D,O]=(0,A.useState)(``);(0,A.useEffect)(()=>{e&&(s(1),d(``),v([]),b(null),E(``),O(``),Promise.all([u({category:1}),u({category:2})]).then(([e,t])=>{p(e.data?.data??[]),g(t.data?.data??[])}).catch(()=>{}))},[e]);let k=e=>{v(t=>t.includes(e)?t.filter(t=>t!==e):t.length>=5?(n.warning(`最多选择 5 个角色成员`),t):[...t,e])},j=w.trim()?f.filter(e=>e.name.toLowerCase().includes(w.trim().toLowerCase())):f,P=D.trim()?h.filter(e=>e.name.toLowerCase().includes(D.trim().toLowerCase())):h,F=f.filter(e=>_.includes(e.id)),z=h.find(e=>e.id===y)||null,B=_.length>=2&&_.length<=5&&(i!==2||y!==null);return(0,M.jsx)(N,{open:e,onOpenChange:e=>!e&&t(),children:(0,M.jsx)(I,{className:`\r
  !block !p-0 !gap-0 !bg-transparent !border-0 !shadow-none !max-w-none w-0 h-0\r
  [&>button]:hidden\r
`,children:(0,M.jsx)(`div`,{className:`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6`,children:(0,M.jsxs)(`div`,{onClick:e=>e.stopPropagation(),className:`\r
              relative w-full sm:max-w-3xl\r
              flex flex-col\r
              h-[85vh] max-h-[85vh]\r
              bg-(--color-bg-secondary)\r
              border border-(--color-border)\r
              rounded-2xl overflow-hidden\r
              shadow-[0_40px_120px_-40px_rgba(0,0,0,0.8)]\r
            `,children:[(0,M.jsxs)(`div`,{className:`relative shrink-0 px-6 pt-6 pb-5 border-b border-(--color-border)`,children:[(0,M.jsx)(`div`,{className:`pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2\r
                           w-[420px] h-[200px] opacity-30 blur-3xl`,style:{background:`radial-gradient(ellipse at center, var(--color-accent) 0%, transparent 60%)`}}),(0,M.jsx)(`button`,{type:`button`,onClick:t,className:`absolute top-4 right-4 w-8 h-8 rounded-full\r
                           flex items-center justify-center\r
                           text-(--color-text-secondary)\r
                           hover:bg-(--color-bg-primary) hover:text-(--color-text-primary)\r
                           transition-colors duration-200`,"aria-label":`关闭`,children:(0,M.jsx)(o,{className:`size-4`})}),(0,M.jsxs)(L,{className:`relative`,children:[(0,M.jsxs)(`div`,{className:`flex items-center gap-2 mb-2`,children:[(0,M.jsx)(`span`,{className:`w-5 h-px bg-(--color-border)`}),(0,M.jsx)(`span`,{className:`text-[10px] uppercase tracking-[0.24em] text-(--color-text-secondary)`,children:`New Group`})]}),(0,M.jsx)(R,{className:`text-[20px] font-light tracking-tight text-(--color-text-primary)`,children:`新建群聊`})]}),(0,M.jsxs)(`div`,{className:`relative mt-5 flex items-center gap-2 text-[11px]`,children:[(0,M.jsx)(W,{index:1,label:`选择类型`,done:i!==null}),(0,M.jsx)(G,{}),(0,M.jsx)(W,{index:2,label:i===2?`剧情与成员`:`选择成员`,done:_.length>=2&&(i!==2||y!==null)}),(0,M.jsx)(G,{}),(0,M.jsx)(W,{index:3,label:`命名群聊`,done:c.trim().length>0,optional:!0})]})]}),(0,M.jsx)(`div`,{className:`flex-1 min-h-0 overflow-y-auto scrollbar-hide`,children:(0,M.jsxs)(`div`,{className:`space-y-7 px-6 py-6`,children:[(0,M.jsx)(Y,{label:`① 群聊类型`,children:(0,M.jsxs)(`div`,{className:`grid grid-cols-2 gap-3`,children:[(0,M.jsx)(J,{active:i===1,icon:(0,M.jsx)(C,{className:`size-4`,strokeWidth:1.8}),title:`角色群聊`,desc:`多个角色同场对话，没有剧本约束`,onClick:()=>{s(1),b(null)}}),(0,M.jsx)(J,{active:i===2,icon:(0,M.jsx)(m,{className:`size-4`,strokeWidth:1.8}),title:`剧情群聊`,desc:`围绕一个剧本推进叙事`,onClick:()=>s(2)})]})}),i===2&&(0,M.jsx)(Y,{label:`② 剧情剧本`,hint:z?(0,M.jsxs)(`span`,{className:`text-(--color-accent)`,children:[`已选：`,z.name]}):(0,M.jsx)(`span`,{className:`text-(--color-text-secondary) opacity-70`,children:`必选`}),children:(0,M.jsxs)(`div`,{className:`space-y-2.5`,children:[(0,M.jsxs)(`div`,{className:`relative`,children:[(0,M.jsx)(a,{className:`absolute left-3.5 top-1/2 -translate-y-1/2 size-3.5 text-(--color-text-secondary) opacity-60`}),(0,M.jsx)(`input`,{value:D,onChange:e=>O(e.target.value),placeholder:`搜索剧本…`,className:`\r
                            w-full h-10 pl-9 pr-3 rounded-xl text-[12.5px]\r
                            bg-(--color-bg-primary)\r
                            border border-(--color-border)\r
                            text-(--color-text-primary)\r
                            placeholder:text-(--color-text-secondary)/50\r
                            outline-none\r
                            focus:border-(--color-accent)\r
                            focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]\r
                            transition-all duration-300\r
                          `})]}),(0,M.jsx)(`div`,{className:`\r
                          max-h-[220px] overflow-y-auto scrollbar-hide\r
                          rounded-xl border border-(--color-border)\r
                          bg-(--color-bg-primary)\r
                        `,children:P.length===0?(0,M.jsx)(`div`,{className:`py-10 text-center text-[12px] text-(--color-text-secondary)`,children:D?`没有匹配的剧本`:`暂无可用剧本`}):P.map(e=>{let t=e.id===y;return(0,M.jsxs)(`button`,{type:`button`,onClick:()=>b(e.id),className:`
                                  relative w-full text-left
                                  flex items-start gap-3
                                  px-3.5 py-3
                                  border-b border-(--color-border) last:border-b-0
                                  transition-colors duration-200
                                  ${t?`bg-[color-mix(in_srgb,var(--color-accent)_8%,transparent)]`:`hover:bg-[color-mix(in_srgb,var(--color-text-primary)_3%,transparent)]`}
                                `,children:[t&&(0,M.jsx)(`span`,{className:`absolute left-0 top-2 bottom-2 w-[2px] rounded-r`,style:{background:`var(--color-accent)`}}),(0,M.jsx)(`img`,{src:l(e.image??``),alt:e.name,className:`size-10 shrink-0 rounded-lg object-cover ring-1 ring-(--color-border)`}),(0,M.jsxs)(`div`,{className:`min-w-0 flex-1`,children:[(0,M.jsxs)(`div`,{className:`flex items-center gap-2`,children:[(0,M.jsx)(`span`,{className:`truncate text-[13px] font-medium text-(--color-text-primary)`,children:e.name}),t&&(0,M.jsx)(`span`,{className:`shrink-0 text-[9px] font-medium px-1.5 py-0.5 rounded-full`,style:{background:`color-mix(in srgb, var(--color-accent) 15%, transparent)`,color:`var(--color-accent)`},children:`已选`})]}),(0,M.jsx)(`p`,{className:`mt-1 line-clamp-2 text-[11px] leading-relaxed text-(--color-text-secondary)`,children:e.description||`未填写简介`})]})]},e.id)})})]})}),(0,M.jsx)(Y,{label:i===2?`③ 群成员`:`② 群成员`,hint:(0,M.jsxs)(`span`,{className:`tabular-nums`,children:[_.length,(0,M.jsx)(`span`,{className:`opacity-50`,children:` / 5`}),(0,M.jsx)(`span`,{className:`ml-2 opacity-70`,children:`至少 2 个`})]}),children:(0,M.jsxs)(`div`,{className:`space-y-3`,children:[F.length>0&&(0,M.jsxs)(`div`,{className:`\r
                          flex flex-wrap gap-1.5\r
                          rounded-xl border border-(--color-border)\r
                          bg-(--color-bg-primary)\r
                          px-3 py-2.5\r
                        `,children:[F.map(e=>(0,M.jsxs)(`span`,{className:`\r
                              inline-flex items-center gap-1.5\r
                              h-7 pl-1 pr-1.5 rounded-full\r
                              bg-[color-mix(in_srgb,var(--color-accent)_10%,transparent)]\r
                              border border-[color-mix(in_srgb,var(--color-accent)_40%,transparent)]\r
                              text-[11.5px] text-(--color-text-primary)\r
                            `,children:[(0,M.jsx)(`img`,{src:l(e.image??``),alt:e.name,className:`size-5 rounded-full object-cover`}),(0,M.jsx)(`span`,{className:`max-w-[80px] truncate`,children:e.name}),(0,M.jsx)(`button`,{type:`button`,onClick:()=>k(e.id),className:`\r
                                w-4 h-4 rounded-full\r
                                flex items-center justify-center\r
                                text-(--color-text-secondary)\r
                                hover:bg-[color-mix(in_srgb,var(--color-accent)_30%,transparent)]\r
                                hover:text-(--color-text-primary)\r
                                transition-colors\r
                              `,"aria-label":`移除 ${e.name}`,children:(0,M.jsx)(`svg`,{width:`8`,height:`8`,viewBox:`0 0 8 8`,fill:`none`,children:(0,M.jsx)(`path`,{d:`M1.5 1.5L6.5 6.5M6.5 1.5L1.5 6.5`,stroke:`currentColor`,strokeWidth:`1.4`,strokeLinecap:`round`})})})]},e.id)),(0,M.jsx)(`button`,{type:`button`,onClick:()=>v([]),className:`\r
                            ml-auto text-[11px] text-(--color-text-secondary)\r
                            hover:text-(--color-text-primary)\r
                            transition-colors\r
                            px-2\r
                          `,children:`清空`})]}),(0,M.jsxs)(`div`,{className:`relative`,children:[(0,M.jsx)(a,{className:`absolute left-3.5 top-1/2 -translate-y-1/2 size-3.5 text-(--color-text-secondary) opacity-60`}),(0,M.jsx)(`input`,{value:w,onChange:e=>E(e.target.value),placeholder:`搜索角色…`,className:`\r
                          w-full h-10 pl-9 pr-3 rounded-xl text-[12.5px]\r
                          bg-(--color-bg-primary)\r
                          border border-(--color-border)\r
                          text-(--color-text-primary)\r
                          placeholder:text-(--color-text-secondary)/50\r
                          outline-none\r
                          focus:border-(--color-accent)\r
                          focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]\r
                          transition-all duration-300\r
                        `})]}),(0,M.jsx)(`div`,{className:`grid grid-cols-2 sm:grid-cols-3 gap-2.5`,children:j.length===0?(0,M.jsx)(`div`,{className:`col-span-full py-10 text-center text-[12px] text-(--color-text-secondary)`,children:w?`没有匹配的角色`:`暂无可用角色`}):j.map(e=>{let t=_.includes(e.id),n=!t&&_.length>=5;return(0,M.jsxs)(`button`,{type:`button`,onClick:()=>k(e.id),disabled:n,className:`
                                relative flex items-center gap-2.5
                                px-2.5 py-2.5 rounded-xl
                                text-left text-[12.5px]
                                border transition-all duration-300
                                ${t?`bg-[color-mix(in_srgb,var(--color-accent)_10%,transparent)] border-[color-mix(in_srgb,var(--color-accent)_55%,transparent)] text-(--color-text-primary)`:n?`bg-(--color-bg-primary) border-(--color-border) text-(--color-text-secondary) opacity-40 cursor-not-allowed`:`bg-(--color-bg-primary) border-(--color-border) text-(--color-text-secondary) hover:border-[color-mix(in_srgb,var(--color-accent)_35%,transparent)] hover:text-(--color-text-primary)`}
                              `,children:[(0,M.jsxs)(`div`,{className:`relative shrink-0`,children:[(0,M.jsx)(`img`,{src:l(e.image??``),alt:e.name,className:`size-9 rounded-full object-cover ring-1 ring-(--color-border)`}),t&&(0,M.jsx)(`span`,{className:`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full\r
                                               flex items-center justify-center\r
                                               ring-2 ring-(--color-bg-primary)`,style:{background:`var(--color-accent)`},children:(0,M.jsx)(`svg`,{width:`9`,height:`9`,viewBox:`0 0 9 9`,fill:`none`,children:(0,M.jsx)(`path`,{d:`M2 4.5L3.8 6.3L7 3`,stroke:`white`,strokeWidth:`1.5`,strokeLinecap:`round`,strokeLinejoin:`round`})})})]}),(0,M.jsx)(`span`,{className:`truncate flex-1 font-medium`,children:e.name})]},e.id)})})]})}),(0,M.jsx)(Y,{label:i===2?`④ 群名称`:`③ 群名称`,hint:`可选`,children:(0,M.jsx)(`input`,{value:c,onChange:e=>d(e.target.value),placeholder:`留空则默认使用成员姓名拼接`,maxLength:100,className:`\r
                      w-full h-11 px-3.5 rounded-xl text-[13px]\r
                      bg-(--color-bg-primary)\r
                      border border-(--color-border)\r
                      text-(--color-text-primary)\r
                      placeholder:text-(--color-text-secondary)/50\r
                      outline-none\r
                      focus:border-(--color-accent)\r
                      focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]\r
                      transition-all duration-300\r
                    `})})]})}),(0,M.jsxs)(`div`,{className:`shrink-0 flex flex-col gap-3 border-t border-(--color-border) px-6 py-4 bg-(--color-bg-secondary)`,children:[(0,M.jsxs)(`div`,{className:`flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-(--color-text-secondary)`,children:[(0,M.jsx)(K,{label:`类型`,value:i===2?`剧情群聊`:`角色群聊`}),(0,M.jsx)(q,{}),(0,M.jsx)(K,{label:`成员`,value:`${_.length} 人`,warn:_.length<2}),i===2&&(0,M.jsxs)(M.Fragment,{children:[(0,M.jsx)(q,{}),(0,M.jsx)(K,{label:`剧本`,value:z?.name||`未选择`,warn:!z})]}),(0,M.jsx)(q,{}),(0,M.jsx)(K,{label:`群名`,value:c.trim()||`自动生成`,muted:!c.trim()})]}),(0,M.jsxs)(`div`,{className:`flex items-center justify-end gap-2`,children:[(0,M.jsx)(`button`,{type:`button`,onClick:t,className:`\r
                    h-9 px-4 rounded-full text-[12px]\r
                    bg-transparent text-(--color-text-secondary)\r
                    border border-(--color-border)\r
                    hover:bg-(--color-bg-primary)\r
                    hover:text-(--color-text-primary)\r
                    transition-all duration-300\r
                  `,children:`取消`}),(0,M.jsx)(`button`,{type:`button`,onClick:async()=>{if(_.length<2||_.length>5)n.warning(`请选择 2~5 个角色成员`);else if(i===2&&!y)n.warning(`剧情群聊请选择一个剧情 Agent`);else{S(!0);try{let e=await T({name:c.trim()||void 0,type:i,agent_ids:_,...i===2&&y?{story_agent_id:y}:{}});e.status===200&&e.data?(n.success(`群聊创建成功`),r(e.data)):n.error(e.info||`创建失败`)}catch(e){n.error(e?.message||`创建失败`)}finally{S(!1)}}},disabled:x||!B,className:`\r
                    h-9 px-5 rounded-full text-[12px] font-medium\r
                    bg-(--color-accent) text-white\r
                    hover:opacity-90\r
                    disabled:opacity-40 disabled:cursor-not-allowed\r
                    transition-all duration-300\r
                    shadow-[0_8px_30px_-10px_color-mix(in_srgb,var(--color-accent)_70%,transparent)]\r
                  `,children:x?`创建中…`:`创建群聊`})]})]})]})})})})}function W({index:e,label:t,done:n,optional:r}){return(0,M.jsxs)(`div`,{className:`flex items-center gap-2`,children:[(0,M.jsx)(`span`,{className:`
          w-5 h-5 rounded-full
          flex items-center justify-center
          text-[10px] font-medium tabular-nums
          border transition-all duration-300
          ${n?`text-white border-transparent`:`text-(--color-text-secondary) border-(--color-border) bg-(--color-bg-primary)`}
        `,style:n?{background:`var(--color-accent)`,boxShadow:`0 0 12px -2px color-mix(in srgb, var(--color-accent) 60%, transparent)`}:void 0,children:n?(0,M.jsx)(`svg`,{width:`9`,height:`9`,viewBox:`0 0 9 9`,fill:`none`,children:(0,M.jsx)(`path`,{d:`M2 4.5L3.8 6.3L7 3`,stroke:`white`,strokeWidth:`1.6`,strokeLinecap:`round`,strokeLinejoin:`round`})}):e}),(0,M.jsxs)(`span`,{className:`
          text-[11px] tracking-wide
          ${n?`text-(--color-text-primary)`:`text-(--color-text-secondary)`}
        `,children:[t,r&&(0,M.jsx)(`span`,{className:`ml-1 text-[10px] opacity-50`,children:`可选`})]})]})}function G(){return(0,M.jsx)(`span`,{className:`flex-1 h-px bg-(--color-border) mx-1 min-w-[16px]`})}function K({label:e,value:t,warn:n,muted:r}){return(0,M.jsxs)(`span`,{className:`inline-flex items-center gap-1.5`,children:[(0,M.jsx)(`span`,{className:`uppercase tracking-[0.18em] text-[9.5px] opacity-60`,children:e}),(0,M.jsx)(`span`,{className:`
          font-medium
          ${n?`text-(--color-accent)`:``}
          ${r?`text-(--color-text-secondary) opacity-70`:`text-(--color-text-primary)`}
        `,children:t})]})}function q(){return(0,M.jsx)(`span`,{className:`w-1 h-1 rounded-full bg-(--color-border) opacity-80`})}function J({active:e,icon:t,title:n,desc:r,onClick:i}){return(0,M.jsxs)(`button`,{type:`button`,onClick:i,className:`
        relative text-left
        p-4 rounded-xl
        border transition-all duration-300
        ${e?`bg-[color-mix(in_srgb,var(--color-accent)_8%,transparent)] border-[color-mix(in_srgb,var(--color-accent)_50%,transparent)]`:`bg-(--color-bg-primary) border-(--color-border) hover:border-(--color-text-secondary)/30`}
      `,children:[(0,M.jsxs)(`div`,{className:`flex items-center gap-2 mb-2
          ${e?`text-(--color-accent)`:`text-(--color-text-secondary)`}`,children:[t,(0,M.jsx)(`span`,{className:`text-[13px] font-medium text-(--color-text-primary)`,children:n})]}),(0,M.jsx)(`p`,{className:`text-[11px] leading-relaxed text-(--color-text-secondary)`,children:r}),e&&(0,M.jsx)(`span`,{className:`absolute top-3 right-3 w-1.5 h-1.5 rounded-full`,style:{background:`var(--color-accent)`,boxShadow:`0 0 10px color-mix(in srgb, var(--color-accent) 80%, transparent)`}})]})}function Y({label:e,hint:t,children:n}){return(0,M.jsxs)(`div`,{children:[(0,M.jsxs)(`div`,{className:`mb-2.5 flex items-baseline justify-between`,children:[(0,M.jsx)(`div`,{className:`text-[10px] uppercase tracking-[0.22em] text-(--color-text-secondary)`,children:e}),t&&(0,M.jsx)(`div`,{className:`text-[10.5px] text-(--color-text-secondary) opacity-80`,children:t})]}),n]})}export{z as default};