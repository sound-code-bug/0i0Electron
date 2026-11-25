import{r as e}from"./rolldown-runtime-QTnfLwEv.js";import{t}from"./react-Biaal4sZ.js";import"./message-Zu2-Zg2x.js";import{a as n}from"./chunk-62JRHF6Z-UQkcvRgX.js";import{t as r}from"./arrow-up-right-Cs8mBye-.js";import{i,t as a}from"./layout-aNXyilz5.js";import{t as o}from"./plus-BtCuT4Zm.js";import{t as s}from"./search-Dgz5VVpg.js";import{t as c}from"./users-B2jKrIVK.js";import{t as l}from"./jsx-runtime-By8HlURe.js";import{n as u,t as d}from"./GroupAvatar-BeCtRTTw.js";import"./client-characters-En3iZgB9.js";import{a as f}from"./client-groups-DY8C5NEu.js";var p=e(t(),1),m=l();function h(){let e=n(),[t,r]=(0,p.useState)([]),[l,d]=(0,p.useState)(!0),[h,y]=(0,p.useState)(!1),[b,x]=(0,p.useState)(``),S=(0,p.useCallback)(async()=>{try{let e=await f();r(e.data??[])}catch{}finally{d(!1)}},[]);(0,p.useEffect)(()=>{S()},[S]);let C=b.trim()?t.filter(e=>`${e.name} ${e.members.map(e=>e.name).join(` `)}`.toLowerCase().includes(b.trim().toLowerCase())):t;return(0,m.jsxs)(a,{title:`群聊`,description:`管理角色群聊`,icon:c,scroll:!1,children:[(0,m.jsx)(i,{className:`flex-1`,children:(0,m.jsxs)(`div`,{className:`relative min-h-full`,children:[(0,m.jsx)(`div`,{className:`pointer-events-none absolute inset-0 opacity-[0.4]`,style:{backgroundImage:`linear-gradient(color-mix(in srgb, var(--color-border) 60%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--color-border) 60%, transparent) 1px, transparent 1px)`,backgroundSize:`56px 56px`,maskImage:`radial-gradient(ellipse 80% 50% at 50% 0%, black 30%, transparent 80%)`,WebkitMaskImage:`radial-gradient(ellipse 80% 50% at 50% 0%, black 30%, transparent 80%)`}}),(0,m.jsx)(`div`,{className:`pointer-events-none absolute left-1/2 top-0 -translate-x-1/2
                       w-[900px] h-[400px] opacity-[0.18]`,style:{background:`radial-gradient(ellipse at center, var(--color-accent) 0%, transparent 60%)`,filter:`blur(100px)`}}),(0,m.jsxs)(`div`,{className:`relative mx-auto w-full max-w-5xl px-8 pb-32 pt-8`,children:[(0,m.jsxs)(`div`,{className:`mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between`,children:[(0,m.jsxs)(`div`,{children:[(0,m.jsxs)(`div`,{className:`mb-3 flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-(--color-text-secondary)`,children:[(0,m.jsx)(`span`,{className:`w-5 h-px bg-(--color-border)`}),(0,m.jsx)(`span`,{children:`Workspace`})]}),(0,m.jsx)(`h2`,{className:`text-[26px] font-light tracking-tight text-(--color-text-primary) leading-none`,children:`全部群聊`}),(0,m.jsx)(`p`,{className:`mt-2 text-[12px] text-(--color-text-secondary)`,children:l?`载入中…`:`共 ${t.length} 个角色群聊`})]}),(0,m.jsxs)(`div`,{className:`flex w-full items-center gap-2 sm:w-auto`,children:[(0,m.jsxs)(`div`,{className:`relative flex-1 sm:w-[280px]`,children:[(0,m.jsx)(s,{className:`absolute left-3.5 top-1/2 -translate-y-1/2 size-3.5 text-(--color-text-secondary) opacity-60`}),(0,m.jsx)(`input`,{value:b,onChange:e=>x(e.target.value),placeholder:`搜索群聊或成员…`,className:`w-full h-10 pl-9 pr-3 rounded-xl text-[13px]
                               bg-(--color-bg-secondary)
                               border border-(--color-border)
                               text-(--color-text-primary)
                               placeholder:text-(--color-text-secondary)/50
                               outline-none
                               focus:border-(--color-accent)
                               focus:ring-4 focus:ring-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]
                               transition-all duration-300`})]}),(0,m.jsxs)(`button`,{type:`button`,onClick:()=>y(!0),className:`shrink-0 h-10 px-4 rounded-xl
                             text-[12.5px] font-medium
                             bg-(--color-accent) text-white
                             hover:opacity-90
                             transition-all duration-300
                             inline-flex items-center gap-1.5
                             shadow-[0_8px_30px_-12px_color-mix(in_srgb,var(--color-accent)_70%,transparent)]`,children:[(0,m.jsx)(o,{className:`size-3.5`,strokeWidth:2.5}),`新建群聊`]})]})]}),l?(0,m.jsx)(_,{}):t.length===0?(0,m.jsx)(v,{onCreate:()=>y(!0)}):C.length===0?(0,m.jsx)(`div`,{className:`py-24 text-center`,children:(0,m.jsx)(`p`,{className:`text-[13px] text-(--color-text-secondary)`,children:`没有匹配的群聊`})}):(0,m.jsx)(`div`,{className:`grid grid-cols-1 md:grid-cols-2 gap-3`,children:C.map((t,n)=>(0,m.jsx)(g,{group:t,index:n,onClick:()=>e(`/groups/${t.uuid}`)},t.uuid))})]})]})}),(0,m.jsx)(u,{open:h,onClose:()=>y(!1),onSuccess:t=>{y(!1),S(),e(`/groups/${t.uuid}`)}})]})}function g({group:e,index:t,onClick:n}){let i=e.members.map(e=>e.name).join(`、`),a=e.last_message||`${i} 的群聊`,o=e.members.length;return(0,m.jsxs)(`button`,{type:`button`,onClick:n,style:{animationDelay:`${Math.min(t,8)*40}ms`},className:`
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
      `,children:[(0,m.jsxs)(`span`,{className:`absolute top-4 right-4
                   inline-flex items-center gap-1
                   h-6 px-2 rounded-full
                   text-[10px] font-medium tracking-wider uppercase
                   border`,style:{background:`color-mix(in srgb, var(--color-text-primary) 5%, transparent)`,borderColor:`var(--color-border)`,color:`var(--color-text-secondary)`},children:[(0,m.jsx)(c,{className:`size-2.5`,strokeWidth:2.5}),`角色`]}),(0,m.jsxs)(`div`,{className:`flex items-start gap-3.5 pr-16`,children:[(0,m.jsxs)(`div`,{className:`relative shrink-0`,children:[(0,m.jsx)(d,{members:e.members,size:44}),(0,m.jsx)(`span`,{className:`absolute -bottom-2 left-1/2 -translate-x-1/2
                       w-8 h-2 rounded-full opacity-60 blur-md`,style:{background:`var(--color-text-primary)`}})]}),(0,m.jsxs)(`div`,{className:`min-w-0 flex-1 pt-0.5`,children:[(0,m.jsx)(`h3`,{className:`truncate text-[14.5px] font-medium text-(--color-text-primary) tracking-tight leading-tight`,children:e.name}),(0,m.jsxs)(`p`,{className:`mt-1.5 flex items-center gap-1.5 text-[11px] text-(--color-text-secondary)`,children:[(0,m.jsx)(`span`,{className:`tabular-nums`,children:o}),(0,m.jsx)(`span`,{className:`opacity-60`,children:`·`}),(0,m.jsx)(`span`,{className:`truncate`,children:i})]})]})]}),(0,m.jsx)(`div`,{className:`relative rounded-xl px-3.5 py-3
                   bg-[color-mix(in_srgb,var(--color-text-primary)_3%,transparent)]
                   border border-[color-mix(in_srgb,var(--color-border)_60%,transparent)]`,children:(0,m.jsx)(`p`,{className:`line-clamp-2 text-[12px] leading-relaxed text-(--color-text-secondary)`,children:a})}),(0,m.jsxs)(`div`,{className:`flex items-center justify-between pt-1`,children:[(0,m.jsx)(`span`,{className:`text-[10px] uppercase tracking-[0.2em] text-(--color-text-secondary) opacity-70`,children:`Open`}),(0,m.jsxs)(`span`,{className:`inline-flex items-center gap-1 text-[11px] font-medium
                     text-(--color-text-primary) opacity-40
                     group-hover/card:opacity-100
                     transition-opacity duration-300`,children:[`进入`,(0,m.jsx)(r,{className:`size-3 transition-transform duration-300
                       group-hover/card:translate-x-0.5 group-hover/card:-translate-y-0.5`,strokeWidth:2.2})]})]}),(0,m.jsx)(`span`,{className:`pointer-events-none absolute inset-0 rounded-2xl
                   opacity-0 group-hover/card:opacity-100
                   transition-opacity duration-500`,style:{background:`radial-gradient(circle at 0% 0%, color-mix(in srgb, var(--color-accent) 10%, transparent) 0%, transparent 45%)`}})]})}function _(){return(0,m.jsx)(`div`,{className:`grid grid-cols-1 md:grid-cols-2 gap-3`,children:[0,1,2,3].map(e=>(0,m.jsxs)(`div`,{className:`p-5 rounded-2xl
                     bg-(--color-bg-secondary)
                     border border-(--color-border)
                     animate-pulse`,style:{animationDelay:`${e*120}ms`},children:[(0,m.jsxs)(`div`,{className:`flex items-start gap-3.5`,children:[(0,m.jsx)(`div`,{className:`w-11 h-11 rounded-full bg-(--color-border)`}),(0,m.jsxs)(`div`,{className:`flex-1 space-y-2 pt-1`,children:[(0,m.jsx)(`div`,{className:`h-3 w-28 rounded-full bg-(--color-border)`}),(0,m.jsx)(`div`,{className:`h-2.5 w-40 rounded-full bg-(--color-border) opacity-60`})]})]}),(0,m.jsx)(`div`,{className:`mt-4 h-14 rounded-xl bg-(--color-border) opacity-40`})]},e))})}function v({onCreate:e}){return(0,m.jsxs)(`div`,{className:`mx-auto mt-16 max-w-md text-center`,children:[(0,m.jsxs)(`div`,{className:`relative mx-auto mb-6 w-20 h-20`,children:[(0,m.jsx)(`div`,{className:`absolute inset-0 rounded-full blur-3xl opacity-60`,style:{background:`var(--color-accent)`}}),(0,m.jsx)(`div`,{className:`relative w-full h-full rounded-full
                     bg-(--color-bg-secondary)
                     border border-(--color-border)
                     flex items-center justify-center`,children:(0,m.jsx)(c,{className:`size-7 text-(--color-text-secondary)`,strokeWidth:1.5})})]}),(0,m.jsx)(`h3`,{className:`text-[18px] font-light text-(--color-text-primary) tracking-tight`,children:`还没有群聊`}),(0,m.jsx)(`p`,{className:`mt-2 text-[12.5px] leading-relaxed text-(--color-text-secondary)`,children:`创建角色群聊后，会话会集中显示在这里。`}),(0,m.jsxs)(`button`,{type:`button`,onClick:e,className:`mt-7 h-10 px-5 rounded-full
                   text-[12.5px] font-medium
                   bg-(--color-accent) text-white
                   hover:opacity-90
                   transition-all duration-300
                   inline-flex items-center gap-2
                   shadow-[0_8px_30px_-10px_color-mix(in_srgb,var(--color-accent)_70%,transparent)]`,children:[(0,m.jsx)(o,{className:`size-3.5`,strokeWidth:2.5}),`创建第一个群聊`]})]})}export{h as default};