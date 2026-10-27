import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve('public/digital-life')
const appPath = path.join(root, 'app.js')
const integrityPath = path.join(root, 'integrity.json')
const anchor = 'Object.defineProperty(et,"resources",{get:()=>U?.cache.stats});'
const bridge = String.raw`
const DIGITAL_LIFE_EXPRESSIONS=["annoyed_1","annoyed_2","annoyed_3","idle","petting","crying","asking_hug","hugging","study","study_tired"];
et.setExpression=(expression,options={})=>{
  const next=String(expression||"idle");
  if(!DIGITAL_LIFE_EXPRESSIONS.includes(next))return false;
  g.gesture=null;
  g.clearPinchEmotion();
  g.meal=null;
  if(next.startsWith("annoyed_")){
    const level=Number(next.slice(-1));
    g.pinchCount=level;
    g.pinchReactionUntil=options.hold===false?C()+Ui:Number.MAX_SAFE_INTEGER;
    if(g.state!=="idle")g.transition("idle","digital-life.expression");
    else Ut();
    return true;
  }
  if(next==="study"||next==="study_tired"){
    g.studyStarted=C();
    g.studyCycleMs=g.studyDurationMs;
    g.tiredSince=next==="study_tired"?C():null;
  }else{
    g.studyStarted=null;
    g.tiredSince=null;
  }
  g.transition(next,"digital-life.expression");
  return true;
};
window.addEventListener("message",event=>{
  const data=event.data;
  if(!data||data.type!=="digital-life:expression")return;
  const applied=et.setExpression(data.expression,{hold:data.hold});
  event.source?.postMessage({type:"digital-life:expression-applied",expression:data.expression,applied},"*");
});
`
const diagnostics = String.raw`
// digital-life:diagnostics
et.refreshDiagnostics=()=>{
  const cache=U?.cache?.stats;
  const avatar=a("avatar");
  const set=(id,value)=>{const node=a(id);if(node)node.textContent=String(value)};
  set("diagnosticRenderer",U?.backend||"启动中");
  set("diagnosticFps",Math.round(ce)+" FPS");
  set("diagnosticCanvas",avatar?.width&&avatar?.height?avatar.width+" × "+avatar.height:"— × —");
  set("diagnosticCache",cache?cache.resident.length+" / "+cache.limit:"—");
  set("diagnosticState",String(g.state||"idle").toUpperCase());
  set("diagnosticSession",document.hidden?"BACKGROUND":/Electron/i.test(navigator.userAgent)?"DESKTOP / ELECTRON":"LOCAL / WEB");
};
et.refreshDiagnostics();
setInterval(()=>{if(!a("settingsOverlay").hidden)et.refreshDiagnostics()},1000);
`
const settingsControls = String.raw`
// digital-life:settings-controls
et.openSettings=()=>ki();
window.addEventListener("message",event=>{
  if(event.data?.type==="digital-life:open-settings")et.openSettings();
});
`

function replaceRequired(source, before, after, label) {
  if (source.includes(after)) return source
  if (!source.includes(before)) {
    throw new Error(`Unable to find digital-life setting anchor: ${label}`)
  }
  return source.replace(before, after)
}

let source = await readFile(appPath, 'utf8')
source = replaceRequired(
  source,
  'var Q=Object.freeze({showNodeInfo:!0,showRootEnvironment:!0,showConsole:!0,showClock:!0,avoidTaskbar:!0,showParticles:!0,mouseTracking:!0,enablePet:!0,enablePinch:!0,infoSide:"left",characterScale:100,brightness:88,motion:80,fps:30,systemInterval:5,studyMinutes:10,showChatter:!0,chatterInterval:45,mealEffects:!0,showMusic:!0,musicMotion:!0,musicEffects:!0,musicSensitivity:100});',
  'var Q=Object.freeze({showNodeInfo:!0,showRootEnvironment:!0,showConsole:!0,showClock:!0,avoidTaskbar:!0,showParticles:!0,mouseTracking:!0,enablePet:!0,enablePinch:!0,autoBlink:!0,showEmotionPanel:!0,showRecognitionPanel:!0,showBehaviorPanel:!0,infoSide:"left",characterScale:100,brightness:88,motion:80,fps:30,systemInterval:5,studyMinutes:10,showChatter:!0,chatterInterval:45,mealEffects:!0,showMusic:!0,musicMotion:!0,musicEffects:!0,musicSensitivity:100,pinchTolerance:4,hugDuration:4.2});',
  'default settings',
)
source = replaceRequired(
  source,
  '[["systemInterval",2,60],["chatterInterval",15,180],["studyMinutes",1,120]]',
  '[["systemInterval",2,60],["chatterInterval",15,180],["studyMinutes",1,120],["pinchTolerance",2,6]]',
  'integer ranges',
)
source = replaceRequired(
  source,
  '[["characterScale",75,120],["brightness",45,115],["motion",0,100],["fps",15,60],["musicSensitivity",50,150]]',
  '[["characterScale",75,120],["brightness",45,115],["motion",0,100],["fps",15,60],["musicSensitivity",50,150],["hugDuration",2,10]]',
  'decimal ranges',
)
source = replaceRequired(
  source,
  'this.pinchCount=0,this.pinchReactionUntil=0,this.hugRequired=!1,',
  'this.pinchCount=0,this.pinchReactionUntil=0,this.hugRequired=!1,this.pinchTolerance=4,this.hugDurationMs=Yt,',
  'state defaults',
)
source = replaceRequired(
  source,
  'this.pinchCount>3?(this.hugRequired=!0,',
  'this.pinchCount>=this.pinchTolerance?(this.hugRequired=!0,',
  'pinch tolerance',
)
source = replaceRequired(
  source,
  'this.state==="hugging"&&i-this.since>=Yt&&',
  'this.state==="hugging"&&i-this.since>=this.hugDurationMs&&',
  'hug duration state',
)
source = replaceRequired(
  source,
  'g.state==="hugging"?Math.sin(tt((C()-g.since)/Yt,0,1)*Math.PI):0',
  'g.state==="hugging"?Math.sin(tt((C()-g.since)/g.hugDurationMs,0,1)*Math.PI):0',
  'hug duration animation',
)
source = replaceRequired(
  source,
  'g.studyDurationMs=m.studyMinutes*60*1e3,',
  'g.studyDurationMs=m.studyMinutes*60*1e3,g.pinchTolerance=m.pinchTolerance,g.hugDurationMs=m.hugDuration*1e3,',
  'apply interaction settings',
)
source = replaceRequired(
  source,
  'a("consolePanel").hidden=!m.showConsole,a("clockPanel").hidden=!m.showClock,a("dust").hidden=!m.showParticles,',
  'a("consolePanel").hidden=!m.showConsole,a("clockPanel").hidden=!m.showClock,a("dust").hidden=!m.showParticles,document.querySelector(".emotion-panel").hidden=!m.showEmotionPanel,document.querySelector(".recognition-panel").hidden=!m.showRecognitionPanel,document.querySelector(".interaction-panel").hidden=!m.showBehaviorPanel,',
  'apply panel visibility',
)
source = replaceRequired(
  source,
  'blink:!r&&e>0&&t%6200>6e3&&t%6200<6140',
  'blink:m.autoBlink&&!r&&e>0&&t%6200>6e3&&t%6200<6140',
  'auto blink',
)
source = replaceRequired(
  source,
  'infoside:"infoSide",characterscale:"characterScale",brightness:"brightness",motion:"motion",fps:"fps",showchatter:"showChatter",chatterinterval:"chatterInterval"}',
  'infoside:"infoSide",characterscale:"characterScale",brightness:"brightness",motion:"motion",fps:"fps",showchatter:"showChatter",chatterinterval:"chatterInterval",showemotionpanel:"showEmotionPanel",showrecognitionpanel:"showRecognitionPanel",showbehaviorpanel:"showBehaviorPanel",autoblink:"autoBlink",pinchtolerance:"pinchTolerance",hugduration:"hugDuration"}',
  'wallpaper property mapping',
)
source = replaceRequired(
  source,
  'a("settingsOverlay").hidden=!1,ot(),a("closeSettings").focus(),ss.refresh()',
  'a("settingsOverlay").hidden=!1,ot(),a("closeSettings").focus(),ss.refresh(),window.parent.postMessage({type:"digital-life:settings-open"},"*")',
  'settings open bridge',
)
source = replaceRequired(
  source,
  'a("settingsOverlay").hidden=!0,ot(),wi?.focus()',
  'a("settingsOverlay").hidden=!0,ot(),wi?.focus(),window.parent.postMessage({type:"digital-life:settings-close"},"*")',
  'settings close bridge',
)

if (!source.includes('digital-life:expression')) {
  if (!source.includes(anchor)) {
    throw new Error('Unable to find the digital-life bridge anchor in app.js')
  }
  source = source.replace(anchor, `${anchor}${bridge}`)
}
if (!source.includes('digital-life:diagnostics')) {
  const readyMessage =
    'window.parent.postMessage({type:"digital-life:ready"},"*");'
  if (!source.includes(readyMessage)) {
    throw new Error('Unable to find the digital-life ready message anchor')
  }
  source = source.replace(readyMessage, `${diagnostics}${readyMessage}`)
}
if (!source.includes('digital-life:settings-controls')) {
  const diagnosticsMarker = '// digital-life:diagnostics'
  if (!source.includes(diagnosticsMarker)) {
    throw new Error('Unable to find the digital-life diagnostics anchor')
  }
  source = source.replace(
    diagnosticsMarker,
    `${settingsControls}${diagnosticsMarker}`,
  )
}

const previousSource = await readFile(appPath, 'utf8')
if (source !== previousSource) {
  await writeFile(appPath, source, 'utf8')
  console.log('digital-life settings and bridge updated')
} else {
  console.log('digital-life settings and bridge already current')
}

const integrity = JSON.parse(await readFile(integrityPath, 'utf8'))
let integrityChanged = false
for (const entry of integrity.files ?? []) {
  const content = await readFile(path.join(root, entry.file))
  const bytes = Buffer.byteLength(content)
  const sha256 = createHash('sha256').update(content).digest('hex')
  if (entry.bytes !== bytes || entry.sha256 !== sha256) {
    entry.bytes = bytes
    entry.sha256 = sha256
    integrityChanged = true
  }
}
if (integrityChanged) {
  integrity.builtAt = new Date().toISOString()
  await writeFile(
    integrityPath,
    `${JSON.stringify(integrity, null, 2)}\n`,
    'utf8',
  )
  console.log('digital-life integrity updated')
}
