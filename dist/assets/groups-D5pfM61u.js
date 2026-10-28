import{r as e}from"./rolldown-runtime-QTnfLwEv.js";import{t}from"./react-Biaal4sZ.js";import{t as n}from"./message-DnGgAvEF.js";import{a as r}from"./chunk-62JRHF6Z-Dg1jdZ15.js";import{t as i}from"./createLucideIcon-BH-UdBI-.js";import{i as a,t as o}from"./layout-CUKW9zVn.js";import{t as s}from"./plus-BtCuT4Zm.js";import{t as c}from"./search-Dgz5VVpg.js";import{t as l}from"./sparkles-sff7rBLD.js";import{t as u}from"./users-BTyhSkrx.js";import{t as d}from"./x-DABKLv87.js";import{w as f}from"./useButton-DAotgnEG.js";import{$ as p,at as m,et as h,o as g,r as _,t as v}from"./DialogRoot-Dj2-ifmz.js";import{d as y}from"./EditProfileModal-pxT-k0pK.js";import{t as b}from"./jsx-runtime-By8HlURe.js";import{t as x}from"./utils-hZG6twJP.js";import{t as S}from"./attach-DdjSnPjs.js";import{c as C}from"./client-characters-BcPvdk4E.js";import{t as w}from"./button-CfXM6Dv6.js";import{i as T,t as E,u as D}from"./client-groups-BUIJHkxk.js";var O=i(`arrow-up-right`,[[`path`,{d:`M7 7h10v10`,key:`1tivn9`}],[`path`,{d:`M7 17 17 7`,key:`1vkiza`}]]),k=e(t(),1),A=k.forwardRef(function(e,t){let{render:n,className:r,style:i,id:a,...o}=e,{store:s}=m(),c=y(a);return s.useSyncedValueWithCleanup(`titleElementId`,c),f(`h2`,e,{ref:t,props:[{id:c},o]})}),j=b();function M({...e}){return(0,j.jsx)(v,{"data-slot":`dialog`,...e})}function N({...e}){return(0,j.jsx)(_,{"data-slot":`dialog-portal`,...e})}function P({className:e,...t}){return(0,j.jsx)(h,{"data-slot":`dialog-overlay`,className:x(`fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0`,e),...t})}function F({className:e,children:t,showCloseButton:n=!0,...r}){return(0,j.jsxs)(N,{children:[(0,j.jsx)(P,{}),(0,j.jsxs)(g,{"data-slot":`dialog-content`,className:x(`fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-md bg-popover p-4 text-sm text-popover-foreground ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`,e),...r,children:[t,n&&(0,j.jsxs)(p,{"data-slot":`dialog-close`,render:(0,j.jsx)(w,{variant:`ghost`,className:`absolute top-2 right-2`,size:`icon-sm`}),children:[(0,j.jsx)(d,{}),(0,j.jsx)(`span`,{className:`sr-only`,children:`Close`})]})]})]})}function I({className:e,...t}){return(0,j.jsx)(`div`,{"data-slot":`dialog-header`,className:x(`flex flex-col gap-2`,e),...t})}function L({className:e,...t}){return(0,j.jsx)(A,{"data-slot":`dialog-title`,className:x(`text-base leading-none font-medium`,e),...t})}function R(){let e=r(),[t,n]=(0,k.useState)([]),[i,l]=(0,k.useState)(!0),[d,f]=(0,k.useState)(!1),[p,m]=(0,k.useState)(``),h=(0,k.useCallback)(async()=>{try{let e=await T();n(e.data??[])}catch{}finally{l(!1)}},[]);(0,k.useEffect)(()=>{h()},[h]);let g=p.trim()?t.filter(e=>`${e.name} ${e.members.map(e=>e.name).join(` `)}`.toLowerCase().includes(p.trim().toLowerCase())):t,_=t.filter(e=>e.type===2).length,v=t.length-_;return(0,j.jsxs)(o,{title:`群聊`,description:`管理角色群聊与剧情群聊`,icon:u,scroll:!1,children:[(0,j.jsx)(a,{className:`flex-1`,children:(0,j.jsxs)(`div`,{className:`relative min-h-full`,children:[(0,j.jsx)(`div`,{className:`pointer-events-none absolute inset-0 opacity-[0.4]`,style:{backgroundImage:`linear-gradient(color-mix(in srgb, var(--color-border) 60%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--color-border) 60%, transparent) 1px, transparent 1px)`,backgroundSize:`56px 56px`,maskImage:`radial-gradient(ellipse 80% 50% at 50% 0%, black 30%, transparent 80%)`,WebkitMaskImage:`radial-gradient(ellipse 80% 50% at 50% 0%, black 30%, transparent 80%)`}}),(0,j.jsx)(`div`,{className:`pointer-events-none absolute left-1/2 top-0 -translate-x-1/2
                       w-[900px] h-[400px] opacity-[0.18]`,style:{background:`radial-gradient(ellipse at center, var(--color-accent) 0%, transparent 60%)`,filter:`blur(100px)`}}),(0,j.jsxs)(`div`,{className:`relative mx-auto w-full max-w-5xl px-8 pb-32 pt-8`,children:[(0,j.jsxs)(`div`,{className:`mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between`,children:[(0,j.jsxs)(`div`,{children:[(0,j.jsxs)(`div`,{className:`mb-3 flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-(--color-text-secondary)`,children:[(0,j.jsx)(`span`,{className:`w-5 h-px bg-(--color-border)`}),(0,j.jsx)(`span`,{children:`Workspace`})]}),(0,j.jsx)(`h2`,{className:`text-[26px] font-light tracking-tight text-(--color-text-primary) leading-none`,children:`全部群聊`}),(0,j.jsx)(`p`,{className:`mt-2 text-[12px] text-(--color-text-secondary)`,children:i?`载入中…`:`共 ${t.length} 个 · 角色 ${v} · 剧情 ${_}`})]}),(0,j.jsxs)(`div`,{className:`flex w-full items-center gap-2 sm:w-auto`,children:[(0,j.jsxs)(`div`,{className:`relative flex-1 sm:w-[280px]`,children:[(0,j.jsx)(c,{className:`absolute left-3.5 top-1/2 -translate-y-1/2 size-3.5 text-(--color-text-secondary) opacity-60`}),(0,j.jsx)(`input`,{value:p,onChange:e=>m(e.target.value),placeholder:`搜索群聊或成员…`,className:`w-full h-10 pl-9 pr-3 rounded-xl text-[13px]
                               bg-(--color-bg-secondary)
                               border border-(--color-border)
                               text-(--color-text-primary)
                               placeholder:text-(--color-text-secondary)/50
                               outline-none
                               focus:border-(--color-accent)
                               focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]
                               transition-all duration-300`})]}),(0,j.jsxs)(`button`,{type:`button`,onClick:()=>f(!0),className:`shrink-0 h-10 px-4 rounded-xl
                             text-[12.5px] font-medium
                             bg-(--color-accent) text-white
                             hover:opacity-90
                             transition-all duration-300
                             inline-flex items-center gap-1.5
                             shadow-[0_8px_30px_-12px_color-mix(in_srgb,var(--color-accent)_70%,transparent)]`,children:[(0,j.jsx)(s,{className:`size-3.5`,strokeWidth:2.5}),`新建群聊`]})]})]}),i?(0,j.jsx)(B,{}):t.length===0?(0,j.jsx)(V,{onCreate:()=>f(!0)}):g.length===0?(0,j.jsx)(`div`,{className:`py-24 text-center`,children:(0,j.jsx)(`p`,{className:`text-[13px] text-(--color-text-secondary)`,children:`没有匹配的群聊`})}):(0,j.jsx)(`div`,{className:`grid grid-cols-1 md:grid-cols-2 gap-3`,children:g.map((t,n)=>(0,j.jsx)(z,{group:t,index:n,onClick:()=>e(`/dialogue?group=${t.uuid}`)},t.uuid))})]})]})}),(0,j.jsx)(H,{open:d,onClose:()=>f(!1),onSuccess:t=>{f(!1),h(),e(`/groups/${t.uuid}`)}})]})}function z({group:e,index:t,onClick:n}){let r=e.type===2,i=e.members.map(e=>e.name).join(`、`),a=e.last_message||`${i} 的群聊`,o=e.members.length;return(0,j.jsxs)(`button`,{type:`button`,onClick:n,style:{animationDelay:`${Math.min(t,8)*40}ms`},className:`
        group/card relative w-full text-left overflow-hidden
        flex flex-col gap-4
        p-5 rounded-2xl
        bg-(--color-bg-secondary)
        border border-(--color-border)
        hover:border-[color-mix(in_srgb,var(--color-accent)_45%,transparent)]
        hover:-translate-y-[2px]
        hover:shadow-[0_20px_50px_-20px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]
        transition-all duration-500 ease-out
        animate-[cardIn_0.55s_cubic-bezier(0.22,1,0.36,1)_both]
      `,children:[(0,j.jsxs)(`span`,{className:`absolute top-4 right-4
                   inline-flex items-center gap-1
                   h-6 px-2 rounded-full
                   text-[10px] font-medium tracking-wider uppercase
                   border`,style:r?{background:`color-mix(in srgb, var(--color-accent) 12%, transparent)`,borderColor:`color-mix(in srgb, var(--color-accent) 35%, transparent)`,color:`var(--color-accent)`}:{background:`color-mix(in srgb, var(--color-text-primary) 5%, transparent)`,borderColor:`var(--color-border)`,color:`var(--color-text-secondary)`},children:[r?(0,j.jsx)(l,{className:`size-2.5`,strokeWidth:2.5}):(0,j.jsx)(u,{className:`size-2.5`,strokeWidth:2.5}),r?`剧情`:`角色`]}),(0,j.jsxs)(`div`,{className:`flex items-start gap-3.5 pr-16`,children:[(0,j.jsxs)(`div`,{className:`relative shrink-0`,children:[(0,j.jsx)(D,{members:e.members,size:44}),(0,j.jsx)(`span`,{className:`absolute -bottom-2 left-1/2 -translate-x-1/2
                       w-8 h-2 rounded-full opacity-60 blur-md`,style:{background:r?`var(--color-accent)`:`var(--color-text-primary)`}})]}),(0,j.jsxs)(`div`,{className:`min-w-0 flex-1 pt-0.5`,children:[(0,j.jsx)(`h3`,{className:`truncate text-[14.5px] font-medium text-(--color-text-primary) tracking-tight leading-tight`,children:e.name}),(0,j.jsxs)(`p`,{className:`mt-1.5 flex items-center gap-1.5 text-[11px] text-(--color-text-secondary)`,children:[(0,j.jsx)(`span`,{className:`tabular-nums`,children:o}),(0,j.jsx)(`span`,{className:`opacity-60`,children:`·`}),(0,j.jsx)(`span`,{className:`truncate`,children:i})]})]})]}),(0,j.jsx)(`div`,{className:`relative rounded-xl px-3.5 py-3
                   bg-[color-mix(in_srgb,var(--color-text-primary)_3%,transparent)]
                   border border-[color-mix(in_srgb,var(--color-border)_60%,transparent)]`,children:(0,j.jsx)(`p`,{className:`line-clamp-2 text-[12px] leading-relaxed text-(--color-text-secondary)`,children:a})}),(0,j.jsxs)(`div`,{className:`flex items-center justify-between pt-1`,children:[(0,j.jsx)(`span`,{className:`text-[10px] uppercase tracking-[0.2em] text-(--color-text-secondary) opacity-70`,children:`Open`}),(0,j.jsxs)(`span`,{className:`inline-flex items-center gap-1 text-[11px] font-medium
                     text-(--color-text-primary) opacity-40
                     group-hover/card:opacity-100
                     transition-opacity duration-300`,children:[`进入`,(0,j.jsx)(O,{className:`size-3 transition-transform duration-300
                       group-hover/card:translate-x-0.5 group-hover/card:-translate-y-0.5`,strokeWidth:2.2})]})]}),(0,j.jsx)(`span`,{className:`pointer-events-none absolute inset-0 rounded-2xl
                   opacity-0 group-hover/card:opacity-100
                   transition-opacity duration-500`,style:{background:`radial-gradient(circle at 0% 0%, color-mix(in srgb, var(--color-accent) 10%, transparent) 0%, transparent 45%)`}})]})}function B(){return(0,j.jsx)(`div`,{className:`grid grid-cols-1 md:grid-cols-2 gap-3`,children:[0,1,2,3].map(e=>(0,j.jsxs)(`div`,{className:`p-5 rounded-2xl
                     bg-(--color-bg-secondary)
                     border border-(--color-border)
                     animate-pulse`,style:{animationDelay:`${e*120}ms`},children:[(0,j.jsxs)(`div`,{className:`flex items-start gap-3.5`,children:[(0,j.jsx)(`div`,{className:`w-11 h-11 rounded-full bg-(--color-border)`}),(0,j.jsxs)(`div`,{className:`flex-1 space-y-2 pt-1`,children:[(0,j.jsx)(`div`,{className:`h-3 w-28 rounded-full bg-(--color-border)`}),(0,j.jsx)(`div`,{className:`h-2.5 w-40 rounded-full bg-(--color-border) opacity-60`})]})]}),(0,j.jsx)(`div`,{className:`mt-4 h-14 rounded-xl bg-(--color-border) opacity-40`})]},e))})}function V({onCreate:e}){return(0,j.jsxs)(`div`,{className:`mx-auto mt-16 max-w-md text-center`,children:[(0,j.jsxs)(`div`,{className:`relative mx-auto mb-6 w-20 h-20`,children:[(0,j.jsx)(`div`,{className:`absolute inset-0 rounded-full blur-3xl opacity-60`,style:{background:`var(--color-accent)`}}),(0,j.jsx)(`div`,{className:`relative w-full h-full rounded-full
                     bg-(--color-bg-secondary)
                     border border-(--color-border)
                     flex items-center justify-center`,children:(0,j.jsx)(u,{className:`size-7 text-(--color-text-secondary)`,strokeWidth:1.5})})]}),(0,j.jsx)(`h3`,{className:`text-[18px] font-light text-(--color-text-primary) tracking-tight`,children:`还没有群聊`}),(0,j.jsx)(`p`,{className:`mt-2 text-[12.5px] leading-relaxed text-(--color-text-secondary)`,children:`创建角色群聊或剧情群聊后，会话会集中显示在这里。`}),(0,j.jsxs)(`button`,{type:`button`,onClick:e,className:`mt-7 h-10 px-5 rounded-full
                   text-[12.5px] font-medium
                   bg-(--color-accent) text-white
                   hover:opacity-90
                   transition-all duration-300
                   inline-flex items-center gap-2
                   shadow-[0_8px_30px_-10px_color-mix(in_srgb,var(--color-accent)_70%,transparent)]`,children:[(0,j.jsx)(s,{className:`size-3.5`,strokeWidth:2.5}),`创建第一个群聊`]})]})}function H({open:e,onClose:t,onSuccess:r}){let[i,a]=(0,k.useState)(1),[o,s]=(0,k.useState)(``),[f,p]=(0,k.useState)([]),[m,h]=(0,k.useState)([]),[g,_]=(0,k.useState)([]),[v,y]=(0,k.useState)(null),[b,x]=(0,k.useState)(!1),[w,T]=(0,k.useState)(``),[D,O]=(0,k.useState)(``);(0,k.useEffect)(()=>{e&&(a(1),s(``),_([]),y(null),T(``),O(``),Promise.all([C({category:1}),C({category:2})]).then(([e,t])=>{p(e.data?.data??[]),h(t.data?.data??[])}).catch(()=>{}))},[e]);let A=e=>{_(t=>t.includes(e)?t.filter(t=>t!==e):t.length>=5?(n.warning(`最多选择 5 个角色成员`),t):[...t,e])},N=w.trim()?f.filter(e=>e.name.toLowerCase().includes(w.trim().toLowerCase())):f,P=D.trim()?m.filter(e=>e.name.toLowerCase().includes(D.trim().toLowerCase())):m,R=f.filter(e=>g.includes(e.id)),z=m.find(e=>e.id===v)||null,B=g.length>=2&&g.length<=5&&(i!==2||v!==null);return(0,j.jsx)(M,{open:e,onOpenChange:e=>!e&&t(),children:(0,j.jsx)(F,{className:`
  !block !p-0 !gap-0 !bg-transparent !border-0 !shadow-none !max-w-none w-0 h-0
  [&>button]:hidden
`,children:(0,j.jsx)(`div`,{className:`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6`,children:(0,j.jsxs)(`div`,{onClick:e=>e.stopPropagation(),className:`
              relative w-full sm:max-w-3xl
              flex flex-col
              h-[85vh] max-h-[85vh]
              bg-(--color-bg-secondary)
              border border-(--color-border)
              rounded-2xl overflow-hidden
              shadow-[0_40px_120px_-40px_rgba(0,0,0,0.8)]
            `,children:[(0,j.jsxs)(`div`,{className:`relative shrink-0 px-6 pt-6 pb-5 border-b border-(--color-border)`,children:[(0,j.jsx)(`div`,{className:`pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2
                           w-[420px] h-[200px] opacity-30 blur-3xl`,style:{background:`radial-gradient(ellipse at center, var(--color-accent) 0%, transparent 60%)`}}),(0,j.jsx)(`button`,{type:`button`,onClick:t,className:`absolute top-4 right-4 w-8 h-8 rounded-full
                           flex items-center justify-center
                           text-(--color-text-secondary)
                           hover:bg-(--color-bg-primary) hover:text-(--color-text-primary)
                           transition-colors duration-200`,"aria-label":`关闭`,children:(0,j.jsx)(d,{className:`size-4`})}),(0,j.jsxs)(I,{className:`relative`,children:[(0,j.jsxs)(`div`,{className:`flex items-center gap-2 mb-2`,children:[(0,j.jsx)(`span`,{className:`w-5 h-px bg-(--color-border)`}),(0,j.jsx)(`span`,{className:`text-[10px] uppercase tracking-[0.24em] text-(--color-text-secondary)`,children:`New Group`})]}),(0,j.jsx)(L,{className:`text-[20px] font-light tracking-tight text-(--color-text-primary)`,children:`新建群聊`})]}),(0,j.jsxs)(`div`,{className:`relative mt-5 flex items-center gap-2 text-[11px]`,children:[(0,j.jsx)(U,{index:1,label:`选择类型`,done:i!==null}),(0,j.jsx)(W,{}),(0,j.jsx)(U,{index:2,label:i===2?`剧情与成员`:`选择成员`,done:g.length>=2&&(i!==2||v!==null)}),(0,j.jsx)(W,{}),(0,j.jsx)(U,{index:3,label:`命名群聊`,done:o.trim().length>0,optional:!0})]})]}),(0,j.jsx)(`div`,{className:`flex-1 min-h-0 overflow-y-auto scrollbar-hide`,children:(0,j.jsxs)(`div`,{className:`space-y-7 px-6 py-6`,children:[(0,j.jsx)(J,{label:`① 群聊类型`,children:(0,j.jsxs)(`div`,{className:`grid grid-cols-2 gap-3`,children:[(0,j.jsx)(q,{active:i===1,icon:(0,j.jsx)(u,{className:`size-4`,strokeWidth:1.8}),title:`角色群聊`,desc:`多个角色同场对话，没有剧本约束`,onClick:()=>{a(1),y(null)}}),(0,j.jsx)(q,{active:i===2,icon:(0,j.jsx)(l,{className:`size-4`,strokeWidth:1.8}),title:`剧情群聊`,desc:`围绕一个剧本推进叙事`,onClick:()=>a(2)})]})}),i===2&&(0,j.jsx)(J,{label:`② 剧情剧本`,hint:z?(0,j.jsxs)(`span`,{className:`text-(--color-accent)`,children:[`已选：`,z.name]}):(0,j.jsx)(`span`,{className:`text-(--color-text-secondary) opacity-70`,children:`必选`}),children:(0,j.jsxs)(`div`,{className:`space-y-2.5`,children:[(0,j.jsxs)(`div`,{className:`relative`,children:[(0,j.jsx)(c,{className:`absolute left-3.5 top-1/2 -translate-y-1/2 size-3.5 text-(--color-text-secondary) opacity-60`}),(0,j.jsx)(`input`,{value:D,onChange:e=>O(e.target.value),placeholder:`搜索剧本…`,className:`
                            w-full h-10 pl-9 pr-3 rounded-xl text-[12.5px]
                            bg-(--color-bg-primary)
                            border border-(--color-border)
                            text-(--color-text-primary)
                            placeholder:text-(--color-text-secondary)/50
                            outline-none
                            focus:border-(--color-accent)
                            focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]
                            transition-all duration-300
                          `})]}),(0,j.jsx)(`div`,{className:`
                          max-h-[220px] overflow-y-auto scrollbar-hide
                          rounded-xl border border-(--color-border)
                          bg-(--color-bg-primary)
                        `,children:P.length===0?(0,j.jsx)(`div`,{className:`py-10 text-center text-[12px] text-(--color-text-secondary)`,children:D?`没有匹配的剧本`:`暂无可用剧本`}):P.map(e=>{let t=e.id===v;return(0,j.jsxs)(`button`,{type:`button`,onClick:()=>y(e.id),className:`
                                  relative w-full text-left
                                  flex items-start gap-3
                                  px-3.5 py-3
                                  border-b border-(--color-border) last:border-b-0
                                  transition-colors duration-200
                                  ${t?`bg-[color-mix(in_srgb,var(--color-accent)_8%,transparent)]`:`hover:bg-[color-mix(in_srgb,var(--color-text-primary)_3%,transparent)]`}
                                `,children:[t&&(0,j.jsx)(`span`,{className:`absolute left-0 top-2 bottom-2 w-[2px] rounded-r`,style:{background:`var(--color-accent)`}}),(0,j.jsx)(`img`,{src:S(e.image??``),alt:e.name,className:`size-10 shrink-0 rounded-lg object-cover ring-1 ring-(--color-border)`}),(0,j.jsxs)(`div`,{className:`min-w-0 flex-1`,children:[(0,j.jsxs)(`div`,{className:`flex items-center gap-2`,children:[(0,j.jsx)(`span`,{className:`truncate text-[13px] font-medium text-(--color-text-primary)`,children:e.name}),t&&(0,j.jsx)(`span`,{className:`shrink-0 text-[9px] font-medium px-1.5 py-0.5 rounded-full`,style:{background:`color-mix(in srgb, var(--color-accent) 15%, transparent)`,color:`var(--color-accent)`},children:`已选`})]}),(0,j.jsx)(`p`,{className:`mt-1 line-clamp-2 text-[11px] leading-relaxed text-(--color-text-secondary)`,children:e.description||`未填写简介`})]})]},e.id)})})]})}),(0,j.jsx)(J,{label:i===2?`③ 群成员`:`② 群成员`,hint:(0,j.jsxs)(`span`,{className:`tabular-nums`,children:[g.length,(0,j.jsx)(`span`,{className:`opacity-50`,children:` / 5`}),(0,j.jsx)(`span`,{className:`ml-2 opacity-70`,children:`至少 2 个`})]}),children:(0,j.jsxs)(`div`,{className:`space-y-3`,children:[R.length>0&&(0,j.jsxs)(`div`,{className:`
                          flex flex-wrap gap-1.5
                          rounded-xl border border-(--color-border)
                          bg-(--color-bg-primary)
                          px-3 py-2.5
                        `,children:[R.map(e=>(0,j.jsxs)(`span`,{className:`
                              inline-flex items-center gap-1.5
                              h-7 pl-1 pr-1.5 rounded-full
                              bg-[color-mix(in_srgb,var(--color-accent)_10%,transparent)]
                              border border-[color-mix(in_srgb,var(--color-accent)_40%,transparent)]
                              text-[11.5px] text-(--color-text-primary)
                            `,children:[(0,j.jsx)(`img`,{src:S(e.image??``),alt:e.name,className:`size-5 rounded-full object-cover`}),(0,j.jsx)(`span`,{className:`max-w-[80px] truncate`,children:e.name}),(0,j.jsx)(`button`,{type:`button`,onClick:()=>A(e.id),className:`
                                w-4 h-4 rounded-full
                                flex items-center justify-center
                                text-(--color-text-secondary)
                                hover:bg-[color-mix(in_srgb,var(--color-accent)_30%,transparent)]
                                hover:text-(--color-text-primary)
                                transition-colors
                              `,"aria-label":`移除 ${e.name}`,children:(0,j.jsx)(`svg`,{width:`8`,height:`8`,viewBox:`0 0 8 8`,fill:`none`,children:(0,j.jsx)(`path`,{d:`M1.5 1.5L6.5 6.5M6.5 1.5L1.5 6.5`,stroke:`currentColor`,strokeWidth:`1.4`,strokeLinecap:`round`})})})]},e.id)),(0,j.jsx)(`button`,{type:`button`,onClick:()=>_([]),className:`
                            ml-auto text-[11px] text-(--color-text-secondary)
                            hover:text-(--color-text-primary)
                            transition-colors
                            px-2
                          `,children:`清空`})]}),(0,j.jsxs)(`div`,{className:`relative`,children:[(0,j.jsx)(c,{className:`absolute left-3.5 top-1/2 -translate-y-1/2 size-3.5 text-(--color-text-secondary) opacity-60`}),(0,j.jsx)(`input`,{value:w,onChange:e=>T(e.target.value),placeholder:`搜索角色…`,className:`
                          w-full h-10 pl-9 pr-3 rounded-xl text-[12.5px]
                          bg-(--color-bg-primary)
                          border border-(--color-border)
                          text-(--color-text-primary)
                          placeholder:text-(--color-text-secondary)/50
                          outline-none
                          focus:border-(--color-accent)
                          focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]
                          transition-all duration-300
                        `})]}),(0,j.jsx)(`div`,{className:`grid grid-cols-2 sm:grid-cols-3 gap-2.5`,children:N.length===0?(0,j.jsx)(`div`,{className:`col-span-full py-10 text-center text-[12px] text-(--color-text-secondary)`,children:w?`没有匹配的角色`:`暂无可用角色`}):N.map(e=>{let t=g.includes(e.id),n=!t&&g.length>=5;return(0,j.jsxs)(`button`,{type:`button`,onClick:()=>A(e.id),disabled:n,className:`
                                relative flex items-center gap-2.5
                                px-2.5 py-2.5 rounded-xl
                                text-left text-[12.5px]
                                border transition-all duration-300
                                ${t?`bg-[color-mix(in_srgb,var(--color-accent)_10%,transparent)] border-[color-mix(in_srgb,var(--color-accent)_55%,transparent)] text-(--color-text-primary)`:n?`bg-(--color-bg-primary) border-(--color-border) text-(--color-text-secondary) opacity-40 cursor-not-allowed`:`bg-(--color-bg-primary) border-(--color-border) text-(--color-text-secondary) hover:border-[color-mix(in_srgb,var(--color-accent)_35%,transparent)] hover:text-(--color-text-primary)`}
                              `,children:[(0,j.jsxs)(`div`,{className:`relative shrink-0`,children:[(0,j.jsx)(`img`,{src:S(e.image??``),alt:e.name,className:`size-9 rounded-full object-cover ring-1 ring-(--color-border)`}),t&&(0,j.jsx)(`span`,{className:`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full
                                               flex items-center justify-center
                                               ring-2 ring-(--color-bg-primary)`,style:{background:`var(--color-accent)`},children:(0,j.jsx)(`svg`,{width:`9`,height:`9`,viewBox:`0 0 9 9`,fill:`none`,children:(0,j.jsx)(`path`,{d:`M2 4.5L3.8 6.3L7 3`,stroke:`white`,strokeWidth:`1.5`,strokeLinecap:`round`,strokeLinejoin:`round`})})})]}),(0,j.jsx)(`span`,{className:`truncate flex-1 font-medium`,children:e.name})]},e.id)})})]})}),(0,j.jsx)(J,{label:i===2?`④ 群名称`:`③ 群名称`,hint:`可选`,children:(0,j.jsx)(`input`,{value:o,onChange:e=>s(e.target.value),placeholder:`留空则默认使用成员姓名拼接`,maxLength:100,className:`
                      w-full h-11 px-3.5 rounded-xl text-[13px]
                      bg-(--color-bg-primary)
                      border border-(--color-border)
                      text-(--color-text-primary)
                      placeholder:text-(--color-text-secondary)/50
                      outline-none
                      focus:border-(--color-accent)
                      focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]
                      transition-all duration-300
                    `})})]})}),(0,j.jsxs)(`div`,{className:`shrink-0 flex flex-col gap-3 border-t border-(--color-border) px-6 py-4 bg-(--color-bg-secondary)`,children:[(0,j.jsxs)(`div`,{className:`flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-(--color-text-secondary)`,children:[(0,j.jsx)(G,{label:`类型`,value:i===2?`剧情群聊`:`角色群聊`}),(0,j.jsx)(K,{}),(0,j.jsx)(G,{label:`成员`,value:`${g.length} 人`,warn:g.length<2}),i===2&&(0,j.jsxs)(j.Fragment,{children:[(0,j.jsx)(K,{}),(0,j.jsx)(G,{label:`剧本`,value:z?.name||`未选择`,warn:!z})]}),(0,j.jsx)(K,{}),(0,j.jsx)(G,{label:`群名`,value:o.trim()||`自动生成`,muted:!o.trim()})]}),(0,j.jsxs)(`div`,{className:`flex items-center justify-end gap-2`,children:[(0,j.jsx)(`button`,{type:`button`,onClick:t,className:`
                    h-9 px-4 rounded-full text-[12px]
                    bg-transparent text-(--color-text-secondary)
                    border border-(--color-border)
                    hover:bg-(--color-bg-primary)
                    hover:text-(--color-text-primary)
                    transition-all duration-300
                  `,children:`取消`}),(0,j.jsx)(`button`,{type:`button`,onClick:async()=>{if(g.length<2||g.length>5){n.warning(`请选择 2~5 个角色成员`);return}if(i===2&&!v){n.warning(`剧情群聊请选择一个剧情 Agent`);return}x(!0);try{let e=await E({name:o.trim()||void 0,type:i,agent_ids:g,...i===2&&v?{story_agent_id:v}:{}});e.status===200&&e.data?(n.success(`群聊创建成功`),r(e.data)):n.error(e.info||`创建失败`)}catch(e){n.error(e?.message||`创建失败`)}finally{x(!1)}},disabled:b||!B,className:`
                    h-9 px-5 rounded-full text-[12px] font-medium
                    bg-(--color-accent) text-white
                    hover:opacity-90
                    disabled:opacity-40 disabled:cursor-not-allowed
                    transition-all duration-300
                    shadow-[0_8px_30px_-10px_color-mix(in_srgb,var(--color-accent)_70%,transparent)]
                  `,children:b?`创建中…`:`创建群聊`})]})]})]})})})})}function U({index:e,label:t,done:n,optional:r}){return(0,j.jsxs)(`div`,{className:`flex items-center gap-2`,children:[(0,j.jsx)(`span`,{className:`
          w-5 h-5 rounded-full
          flex items-center justify-center
          text-[10px] font-medium tabular-nums
          border transition-all duration-300
          ${n?`text-white border-transparent`:`text-(--color-text-secondary) border-(--color-border) bg-(--color-bg-primary)`}
        `,style:n?{background:`var(--color-accent)`,boxShadow:`0 0 12px -2px color-mix(in srgb, var(--color-accent) 60%, transparent)`}:void 0,children:n?(0,j.jsx)(`svg`,{width:`9`,height:`9`,viewBox:`0 0 9 9`,fill:`none`,children:(0,j.jsx)(`path`,{d:`M2 4.5L3.8 6.3L7 3`,stroke:`white`,strokeWidth:`1.6`,strokeLinecap:`round`,strokeLinejoin:`round`})}):e}),(0,j.jsxs)(`span`,{className:`
          text-[11px] tracking-wide
          ${n?`text-(--color-text-primary)`:`text-(--color-text-secondary)`}
        `,children:[t,r&&(0,j.jsx)(`span`,{className:`ml-1 text-[10px] opacity-50`,children:`可选`})]})]})}function W(){return(0,j.jsx)(`span`,{className:`flex-1 h-px bg-(--color-border) mx-1 min-w-[16px]`})}function G({label:e,value:t,warn:n,muted:r}){return(0,j.jsxs)(`span`,{className:`inline-flex items-center gap-1.5`,children:[(0,j.jsx)(`span`,{className:`uppercase tracking-[0.18em] text-[9.5px] opacity-60`,children:e}),(0,j.jsx)(`span`,{className:`
          font-medium
          ${n?`text-(--color-accent)`:``}
          ${r?`text-(--color-text-secondary) opacity-70`:`text-(--color-text-primary)`}
        `,children:t})]})}function K(){return(0,j.jsx)(`span`,{className:`w-1 h-1 rounded-full bg-(--color-border) opacity-80`})}function q({active:e,icon:t,title:n,desc:r,onClick:i}){return(0,j.jsxs)(`button`,{type:`button`,onClick:i,className:`
        relative text-left
        p-4 rounded-xl
        border transition-all duration-300
        ${e?`bg-[color-mix(in_srgb,var(--color-accent)_8%,transparent)] border-[color-mix(in_srgb,var(--color-accent)_50%,transparent)]`:`bg-(--color-bg-primary) border-(--color-border) hover:border-(--color-text-secondary)/30`}
      `,children:[(0,j.jsxs)(`div`,{className:`flex items-center gap-2 mb-2
          ${e?`text-(--color-accent)`:`text-(--color-text-secondary)`}`,children:[t,(0,j.jsx)(`span`,{className:`text-[13px] font-medium text-(--color-text-primary)`,children:n})]}),(0,j.jsx)(`p`,{className:`text-[11px] leading-relaxed text-(--color-text-secondary)`,children:r}),e&&(0,j.jsx)(`span`,{className:`absolute top-3 right-3 w-1.5 h-1.5 rounded-full`,style:{background:`var(--color-accent)`,boxShadow:`0 0 10px color-mix(in srgb, var(--color-accent) 80%, transparent)`}})]})}function J({label:e,hint:t,children:n}){return(0,j.jsxs)(`div`,{children:[(0,j.jsxs)(`div`,{className:`mb-2.5 flex items-baseline justify-between`,children:[(0,j.jsx)(`div`,{className:`text-[10px] uppercase tracking-[0.22em] text-(--color-text-secondary)`,children:e}),t&&(0,j.jsx)(`div`,{className:`text-[10.5px] text-(--color-text-secondary) opacity-80`,children:t})]}),n]})}export{R as default};