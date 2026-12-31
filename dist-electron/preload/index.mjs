var{contextBridge:e,ipcRenderer:t,webUtils:n}=require("electron"),r=new Set([`admin:elevate`,`admin:status`,`app:get-version`,`auth:user-profile:sync`,`browser:clear-session`,`clipboard:write-image`,`image:download`,`image:read-data-url`,`memory:list-agents`,`memory:load-agent`,`memory:save-agent-soul`,`checkpoint:save`,`checkpoint:load`,`checkpoint:clear`,`conversation-list:load`,`conversation-list:save`,`message-cache:clear`,`message-cache:load`,`message-cache:save`,`soul:open-root`,`update:cancel-download`,`update:check`,`update:install`,`update:launch-installed`,`update:start-download`]),i=new Set([`client-chat-timing`]),a=new Set([`auth:user-profile:changed`,`auth-tokens:changed`,`browser:open-tab`,`main-process-message`,`reference-picker-window:initial-type`,`settings-window:initial-key`,`update:download-progress`,`update:downloaded`,`update:error`,`window:maximized`,`settings-window:changed`]),o=new Set(`auth-tokens:get.auth-tokens:set.auth-tokens:clear.wechat:bind-platform-account.app:get-app-behavior.app:get-close-behavior.app:get-login-item.app:open-user-data-directory.app:quit.app:set-global-shortcut.app:set-keep-awake.app:set-login-item.cache:clear.cache:size.tray:get-visible.tray:set-visible.data-export:downloads-directory.data-export:save.desktop-control:act.desktop-control:focus.desktop-control:observe.desktop-control:pause.desktop-control:peek.desktop-control:resume.desktop-control:start.desktop-control:status.desktop-control:stop.desktop-control:wait.desktop-control:windows.desktop:tool.external-browser:execute.memory-notes:clear.memory-notes:context.memory-notes:list.memory-notes:open-vault.memory-notes:read-by-title.memory-notes:remove.memory-notes:save.model-keys:get.model-keys:remove.model-keys:set.model-keys:status.model-provider:probe.notify:is-supported.notify:show.payment:close.payment:open.reference-picker-window:close.reference-picker-window:open.reference-picker-window:remove.reference-picker-window:select.settings-storage:load-memories.settings-storage:load-settings.settings-storage:save-memories.settings-storage:save-settings.settings-storage:status.settings-window:changed.settings-window:close.settings-window:open.skill-registry:get.skill-registry:load.skill-registry:read-resource.skill-registry:refresh.skill:delete-local.skill:get-root.skill:prune-local.skill:run.skill:save-local.skill:sync-system-plugins.soul:read.soul:write.task:run-script.terminal:cancel.terminal:tool.voice-call-window:close.voice-call-window:get-always-on-top.voice-call-window:hangup.voice-call-window:minimize.voice-call-window:open.voice-call-window:set-always-on-top.voice-call-window:state.voice-realtime:audio.voice-realtime:cancel.voice-realtime:mute.voice-realtime:start.voice-realtime:stop.voice-realtime:tool-result.voice-realtime:unmute.web:tool.wechat-login:close.wechat-login:open.wechat:cancel-bind.wechat:get-bind-credentials.wechat:get-status.wechat:list-chats.wechat:poll-status.wechat:send.wechat:set-server-managed.wechat:start-bind.wechat:start-polling.wechat:stop-polling.wechat:unbind.window:control.window:edit.window:hide-to-tray.window:view`.split(`.`)),s=new Set([`app:set-close-behavior`,`app:set-minimize-to-tray`,`notify:incoming`,`notify:set-unread-count`]),c=new Set([`auth-tokens:changed`,`notification:clicked`,`reference-picker-window:removed`,`reference-picker-window:selected`,`settings-window:changed`,`skill-registry:changed`,`voice-call-window:closed`,`voice-call-window:state`,`voice-call-window:switch`,`voice-realtime:event`,`wechat:message`,`window:close-hidden`,`wechat:status`]),l=new Set([...r,...o]),u=new Set([...i,...s]),d=new Set([...a,...c]);function f(e,t){return Error(`IPC ${e} 通道未授权：${String(t)}`)}function p(e,...n){return typeof e!=`string`||!l.has(e)?Promise.reject(f(`invoke`,e)):t.invoke(e,...n)}function m(e,...n){if(typeof e!=`string`||!u.has(e))throw f(`send`,e);t.send(e,...n)}function h(e,...n){return typeof e!=`string`||!r.has(e)?Promise.reject(f(`invoke`,e)):t.invoke(e,...n)}function g(e,...n){if(typeof e!=`string`||!i.has(e))throw f(`send`,e);t.send(e,...n)}var _=new WeakMap;function v(e,n,r=d){if(typeof e!=`string`||!r.has(e))throw f(`event`,e);let i=(e,...t)=>n(e,...t);return _.set(n,i),t.on(e,i)}function y(e,n,r=d){if(typeof e!=`string`||!r.has(e))throw f(`event`,e);let i=_.get(n);t.off(e,i??n),i&&_.delete(n)}e.exposeInMainWorld(`ipcRenderer`,{on(...e){let[t,n]=e;return v(t,(e,...t)=>n(e,...t),a)},off(...e){let[t,...n]=e;return y(t,...n,a)},send(...e){let[t,...n]=e;return g(t,...n)},invoke(...e){let[t,...n]=e;return h(t,...n)}}),e.exposeInMainWorld(`windowActions`,{edit:e=>p(`window:edit`,e),view:e=>p(`window:view`,e),control:e=>p(`window:control`,e),quit:()=>p(`app:quit`)}),e.exposeInMainWorld(`clipboardImage`,{writeImage:e=>p(`clipboard:write-image`,e)}),e.exposeInMainWorld(`desktopTools`,{tool:(e,t)=>p(`desktop:tool`,e,t)}),e.exposeInMainWorld(`desktopControl`,{start:e=>p(`desktop-control:start`,e),stop:()=>p(`desktop-control:stop`),peek:e=>p(`desktop-control:peek`,e),observe:e=>p(`desktop-control:observe`,e),act:e=>p(`desktop-control:act`,e),wait:e=>p(`desktop-control:wait`,e),windows:()=>p(`desktop-control:windows`),focus:e=>p(`desktop-control:focus`,e),status:()=>p(`desktop-control:status`),pause:()=>p(`desktop-control:pause`),resume:()=>p(`desktop-control:resume`)}),e.exposeInMainWorld(`dataExport`,{save:e=>p(`data-export:save`,e),downloadsDirectory:()=>p(`data-export:downloads-directory`)}),e.exposeInMainWorld(`soulTools`,{read:e=>p(`soul:read`,e),write:(e,t)=>p(`soul:write`,{agentName:e,content:t})}),e.exposeInMainWorld(`taskRunner`,{run:e=>p(`task:run-script`,e)}),e.exposeInMainWorld(`terminalTools`,{tool:(e,t)=>p(`terminal:tool`,e,t),cancel:()=>p(`terminal:cancel`)}),e.exposeInMainWorld(`paymentWindow`,{open:e=>p(`payment:open`,e),close:()=>p(`payment:close`)}),e.exposeInMainWorld(`wechatLoginWindow`,{open:e=>p(`wechat-login:open`,e),close:()=>p(`wechat-login:close`)}),e.exposeInMainWorld(`settingsWindow`,{open:(e,t)=>p(`settings-window:open`,e,t),close:()=>p(`settings-window:close`),broadcastChange:e=>p(`settings-window:changed`,e),onChange:e=>{let t=(t,n)=>e(n);return v(`settings-window:changed`,t),()=>y(`settings-window:changed`,t)}}),e.exposeInMainWorld(`referencePickerWindow`,{open:(e,t)=>p(`reference-picker-window:open`,e,t===!0),close:()=>p(`reference-picker-window:close`),select:e=>p(`reference-picker-window:select`,e),onSelected:e=>{let t=(t,n)=>e(n);return v(`reference-picker-window:selected`,t),()=>y(`reference-picker-window:selected`,t)},remove:e=>p(`reference-picker-window:remove`,e),onRemoved:e=>{let t=(t,n)=>e(n);return v(`reference-picker-window:removed`,t),()=>y(`reference-picker-window:removed`,t)}}),e.exposeInMainWorld(`voiceCallWindow`,{open:e=>p(`voice-call-window:open`,e),hangup:e=>p(`voice-call-window:hangup`,e),syncState:e=>p(`voice-call-window:state`,e),minimize:()=>p(`voice-call-window:minimize`),closeSelf:e=>p(`voice-call-window:close`,e),getAlwaysOnTop:()=>p(`voice-call-window:get-always-on-top`),setAlwaysOnTop:e=>p(`voice-call-window:set-always-on-top`,e),onClosed:e=>{let t=(t,n)=>e(n);return v(`voice-call-window:closed`,t),()=>y(`voice-call-window:closed`,t)},onState:e=>{let t=(t,n)=>e(n);return v(`voice-call-window:state`,t),()=>y(`voice-call-window:state`,t)},onSwitch:e=>{let t=(t,n)=>e(n);return v(`voice-call-window:switch`,t),()=>y(`voice-call-window:switch`,t)}}),e.exposeInMainWorld(`voiceRealtime`,{start:e=>p(`voice-realtime:start`,e),stop:()=>p(`voice-realtime:stop`),mute:()=>p(`voice-realtime:mute`),unmute:()=>p(`voice-realtime:unmute`),cancel:()=>p(`voice-realtime:cancel`),sendAudio:e=>p(`voice-realtime:audio`,e),sendToolResult:e=>p(`voice-realtime:tool-result`,e),onEvent:e=>{let t=(t,n)=>e(n);return v(`voice-realtime:event`,t),()=>y(`voice-realtime:event`,t)}}),e.exposeInMainWorld(`externalBrowser`,{execute:(e,t={})=>p(`external-browser:execute`,e,t)}),e.exposeInMainWorld(`memoryNotes`,{list:()=>p(`memory-notes:list`),save:e=>p(`memory-notes:save`,e),context:e=>p(`memory-notes:context`,e),readByTitle:e=>p(`memory-notes:read-by-title`,e),remove:e=>p(`memory-notes:remove`,e),clear:()=>p(`memory-notes:clear`),openVault:()=>p(`memory-notes:open-vault`)}),e.exposeInMainWorld(`settingsStorage`,{loadSettings:()=>p(`settings-storage:load-settings`),saveSettings:e=>p(`settings-storage:save-settings`,e),loadMemories:()=>p(`settings-storage:load-memories`),saveMemories:e=>p(`settings-storage:save-memories`,e),getStatus:()=>p(`settings-storage:status`)}),e.exposeInMainWorld(`modelProvider`,{probe:e=>p(`model-provider:probe`,e)}),e.exposeInMainWorld(`modelKeys`,{get:e=>p(`model-keys:get`,e),set:(e,t)=>p(`model-keys:set`,e,t),status:()=>p(`model-keys:status`),remove:e=>p(`model-keys:remove`,e)}),e.exposeInMainWorld(`authTokens`,{get:()=>p(`auth-tokens:get`),set:e=>p(`auth-tokens:set`,e),clear:()=>p(`auth-tokens:clear`)}),e.exposeInMainWorld(`skillTools`,{saveLocal:(e,t)=>p(`skill:save-local`,e,t),deleteLocal:(e,t)=>p(`skill:delete-local`,e,t),getRoot:e=>p(`skill:get-root`,e),pruneLocal:(e,t)=>p(`skill:prune-local`,e,t),run:e=>p(`skill:run`,e),getRegistry:e=>p(`skill-registry:get`,e),refreshRegistry:e=>p(`skill-registry:refresh`,e),loadRegistrySkill:(e,t)=>p(`skill-registry:load`,e,t),readSkillResource:(e,t,n)=>p(`skill-registry:read-resource`,e,t,n),onRegistryChanged:e=>{let t=(t,n)=>e(n);return v(`skill-registry:changed`,t),()=>y(`skill-registry:changed`,t)},syncSystemPlugins:(e,t)=>p(`skill:sync-system-plugins`,e,t)}),e.exposeInMainWorld(`webTools`,{tool:(e,t)=>p(`web:tool`,e,t)}),e.exposeInMainWorld(`fileTools`,{getPathForFile:e=>n.getPathForFile(e)}),e.exposeInMainWorld(`cacheTools`,{clear:()=>p(`cache:clear`),size:()=>p(`cache:size`)}),e.exposeInMainWorld(`appSettings`,{getLoginItem:()=>p(`app:get-login-item`),setLoginItem:e=>p(`app:set-login-item`,e),getCacheSize:()=>p(`cache:size`),openUserDataDirectory:()=>p(`app:open-user-data-directory`),hideToTray:()=>p(`window:hide-to-tray`),getTrayVisible:()=>p(`tray:get-visible`),setTrayVisible:e=>p(`tray:set-visible`,e),getCloseBehavior:()=>p(`app:get-close-behavior`),setCloseBehavior:e=>m(`app:set-close-behavior`,e),setMinimizeToTray:e=>m(`app:set-minimize-to-tray`,e),getAppBehavior:()=>p(`app:get-app-behavior`),setKeepAwake:e=>p(`app:set-keep-awake`,e),setGlobalShortcut:e=>p(`app:set-global-shortcut`,e),onCloseHidden:e=>{let t=(t,n)=>e(n);return v(`window:close-hidden`,t),()=>y(`window:close-hidden`,t)}}),e.exposeInMainWorld(`notify`,{isSupported:()=>p(`notify:is-supported`),show:e=>p(`notify:show`,e),incoming:e=>m(`notify:incoming`,e),setUnreadCount:e=>m(`notify:set-unread-count`,e),onClicked:e=>{let t=(t,n)=>e(n);return v(`notification:clicked`,t),()=>y(`notification:clicked`,t)}}),e.exposeInMainWorld(`wechatGateway`,{getStatus:()=>p(`wechat:get-status`),startBind:()=>p(`wechat:start-bind`),pollBindStatus:()=>p(`wechat:poll-status`),cancelBind:()=>p(`wechat:cancel-bind`),unbind:()=>p(`wechat:unbind`),getBindCredentials:()=>p(`wechat:get-bind-credentials`),bindPlatformAccount:e=>p(`wechat:bind-platform-account`,e),startPolling:()=>p(`wechat:start-polling`),stopPolling:()=>p(`wechat:stop-polling`),setServerManaged:e=>p(`wechat:set-server-managed`,e),sendMessage:(e,t,n)=>p(`wechat:send`,e,t,n),listChats:()=>p(`wechat:list-chats`),onMessage:e=>{let t=(t,n)=>e(n);return v(`wechat:message`,t),()=>y(`wechat:message`,t)},onStatusChange:e=>{let t=(t,n)=>e(n);return v(`wechat:status`,t),()=>y(`wechat:status`,t)}});function b(e=[`complete`,`interactive`]){return new Promise(t=>{e.includes(document.readyState)?t(!0):document.addEventListener(`readystatechange`,()=>{e.includes(document.readyState)&&t(!0)})})}var x={append(e,t){if(!Array.from(e.children).find(e=>e===t))return e.appendChild(t)},remove(e,t){if(Array.from(e.children).find(e=>e===t))return e.removeChild(t)}};function S(){let e=`app-loading`,t=`0i0`;try{t=window.localStorage.getItem(`system-config-loading-text`)||window.localStorage.getItem(`system-config-site-name`)||t}catch{}let n=`
.app-loading-wrap {
  --la-bg: #f5f7fa;
  --la-text: #14181f;
  --la-accent: #16a34a;
  --la-shadow: rgba(22, 163, 74, 0.38);
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: var(--la-bg);
  color: var(--la-text);
  border-radius: 10px;
  z-index: 99999;
}
.app-loading-wrap.dark {
  --la-bg: #0f1115;
  --la-text: #e8ecf2;
  --la-accent: #22c55e;
  --la-shadow: rgba(34, 197, 94, 0.38);
}
.${e} {
  position: relative;
  width: 48px;
  height: 48px;
}
.${e}::before {
  position: absolute;
  top: 60px;
  left: 0;
  width: 48px;
  height: 5px;
  content: '';
  background: var(--la-shadow);
  border-radius: 50%;
  animation: app-loading-shadow 0.5s linear infinite;
}
.${e}::after {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  content: '';
  background: var(--la-accent);
  border-radius: 4px;
  animation: app-loading-jump 0.5s linear infinite;
}
.app-loading-title {
  margin-top: 66px;
  font-size: 22px;
  font-weight: 600;
  letter-spacing: 0;
}
@keyframes app-loading-jump {
  15% { border-bottom-right-radius: 3px; }
  25% { transform: translateY(9px) rotate(22.5deg); }
  50% {
    border-bottom-right-radius: 40px;
    transform: translateY(18px) scale(1, 0.9) rotate(45deg);
  }
  75% { transform: translateY(9px) rotate(67.5deg); }
  100% { transform: translateY(0) rotate(90deg); }
}
@keyframes app-loading-shadow {
  0%, 100% { transform: scale(1, 1); }
  50% { transform: scale(1.2, 1); }
}
    `,r=document.createElement(`style`),i=document.createElement(`div`),a=document.createElement(`div`),o=document.createElement(`div`);r.id=`app-loading-style`,r.innerHTML=n,i.className=`app-loading-wrap`,a.className=e,o.className=`app-loading-title`,o.textContent=t,i.append(a,o);let s=`app-loading-shown`;return{appendLoading(){try{if(window.location.hash.startsWith(`#/settings-window`)||window.location.hash.startsWith(`#/reference-picker-window`))return}catch{}try{if(window.sessionStorage.getItem(s)===`1`)return;window.sessionStorage.setItem(s,`1`)}catch{}document.documentElement?.classList.contains(`dark`)&&i.classList.add(`dark`),x.append(document.head,r),x.append(document.body,i)},removeLoading(){x.remove(document.head,r),x.remove(document.body,i)}}}var{appendLoading:C,removeLoading:w}=S();b().then(C),window.onmessage=e=>{e.data?.payload===`removeLoading`&&w()},setTimeout(w,4999);