import { build } from 'vite'
import { chromium, expect } from '@playwright/test'
import { resolve } from 'node:path'

// 使用真实组件与分句逻辑，替换网络和音频设备，不产生语音费用。
const result = await build({
  configFile: false, logLevel: 'error', resolve: { alias: { '@/services/api': '\0@/services/api', '@/utils/request': '\0@/utils/request', '@': resolve('src') } },
  plugins: [{ name: 'voice-fixture',
    resolveId(id) { if (['voice-test', '@/services/api', '@/utils/request'].includes(id)) return '\0'+id },
    load(id) {
      if (id === '\0@/services/api') return `export async function clientFetch(_, options){
        window.calls.push(JSON.parse(options.body));
        return window.fail ? new Response('{}',{status:503}) : new Response(null,{headers:{'content-type':'audio/mpeg'}})
      }`
      if (id === '\0@/utils/request') return `export const resolveApiBaseURL=()=>''`
      if (id === '\0voice-test') return `
        import React from 'react'; import {createRoot} from 'react-dom/client';
        import {VoiceReply,pendingVoiceReply} from '@/pages/dialogue/components/VoiceReply';
        window.calls=[]; window.tracks=[];
        window.Audio=class { duration=3.8; constructor(){tracks.push(this)} set src(v){this.url=v;queueMicrotask(()=>this.onloadedmetadata?.())} get src(){return this.url} async play(){if(!tracks.indexOf(this)&&!window.started)await new Promise(resolve=>window.start=resolve);this.paused=false} pause(){this.paused=true} };
        const root=createRoot(document.querySelector('main'));
        function Row({id,text}){const [expanded,onExpand]=React.useState(false);return React.createElement(VoiceReply,{id,text,expanded,onExpand,agentId:672})}
        window.render=(id,text,auto)=>{if(auto)pendingVoiceReply.key=text;root.render(React.createElement(React.StrictMode,null,React.createElement(Row,{key:id,id,text}))) };
        render(1,'历史',false)`
    }
  }],
  build: { write:false, rollupOptions:{input:'voice-test'} }
})
const browser = await chromium.launch()
try {
  const page = await browser.newPage({viewport:{width:220,height:80}})
  await page.setContent('<style>*{box-sizing:border-box}body{margin:11px 17px;background:#1e1e1e}</style><main></main>')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  for (const file of result.output) {
    if (file.fileName.endsWith('.css')) await page.addStyleTag({content:file.source})
    if (file.type==='chunk') await page.addScriptTag({type:'module',content:file.code})
  }
  const play=page.locator('.voice-reply-play'), row=page.locator('.voice-reply')
  await expect(play).toBeVisible()
  await expect(play).toHaveText('1"')
  expect(await page.evaluate(()=>calls.length)).toBe(0)
  await expect(page.locator('.voice-reply-dot')).toHaveCount(0)
  await page.evaluate(()=>render(2,'你好，**AI**。',true))
  await expect(play).toHaveText('4"')
  await expect(page.locator('.voice-reply-actions')).toHaveCSS('opacity','0')
  expect(await page.evaluate(()=>calls)).toEqual([{agent_id:672,text:'你好，AI。',speed:1}])
  expect(await play.boundingBox()).toMatchObject({width:153,height:54})
  if (process.env.VOICE_SCREENSHOT) await page.screenshot({path:process.env.VOICE_SCREENSHOT})
  await page.evaluate(()=>{window.started=true;window.start()})
  await expect(row).toHaveAttribute('data-state','playing')
  await play.click()
  await expect(row).toHaveAttribute('data-state','paused')
  await expect(page.locator('.voice-reply-actions')).toHaveCSS('opacity','1')
  await expect(page.locator('.voice-reply input')).toHaveCount(0)
  await play.click()
  await expect(row).toHaveAttribute('data-state','playing')
  await page.getByText('转文字').click()
  await expect(page.getByText('收起')).toBeVisible()
  expect(await page.evaluate(()=>calls.length)).toBe(1)
  await page.evaluate(()=>{window.fail=true;render(3,'测试',true)})
  await expect(row).toHaveAttribute('data-state','error')
  await expect(page.getByText('收起')).toBeVisible()
  await page.evaluate(()=>window.fail=false)
  await play.click()
  await expect(row).toHaveAttribute('data-state','playing')
  await page.evaluate(()=>render(4,'中'.repeat(620),true))
  await expect.poll(()=>page.evaluate(()=>calls.length)).toBe(5)
  await page.evaluate(()=>tracks[2].onended())
  await expect.poll(()=>page.evaluate(()=>calls.length)).toBe(6)
  expect(await page.evaluate(()=>calls.slice(-3).map(c=>c.text).join(''))).toBe('中'.repeat(620))
  console.log('通过：历史静默、估算时长、自动播放、紧凑气泡尺寸、悬停转文字、暂停续播、无音量控件、错误恢复、长文预取')
} finally { await browser.close() }
