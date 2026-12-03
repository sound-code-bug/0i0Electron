import MemoryCore, {
  type CoreModule,
  type NebulaStar,
} from '@/pages/memory/MemoryCore'
import { useState } from 'react'

const MODULES: CoreModule[] = [
  { key: 'neuron', label: '神经元', system: 'neural', count: 3 },
  { key: 'network', label: '神经网络', system: 'neural', count: 2 },
  { key: 'astrocyte', label: '星形胶质细胞', system: 'neural', count: 1 },
  { key: 'neurotransmitter', label: '神经递质', system: 'neural', count: 1 },
  { key: 'hippocampus', label: '海马体', system: 'cognitive', count: 6 },
  { key: 'cortex', label: '大脑皮层', system: 'cognitive', count: 3 },
  { key: 'prefrontal', label: '前额叶', system: 'cognitive', count: 2 },
  { key: 'amygdala', label: '杏仁核', system: 'emotional', count: 3 },
  { key: 'hypothalamus', label: '下丘脑', system: 'emotional', count: 1 },
  { key: 'accumbens', label: '伏隔核', system: 'emotional', count: 1 },
  { key: 'basal_ganglia', label: '基底神经节', system: 'behavioral', count: 2 },
  { key: 'cerebellum', label: '小脑', system: 'behavioral', count: 1 },
]

const SAMPLE: Array<[string, string]> = [
  ['hippocampus', '与用户的这段互动角色感到松了口气：代码改完了'],
  ['hippocampus', '用户提出把报错交给运维处理，角色接受了'],
  ['hippocampus', '角色记住了用户今天下午要回来继续测试'],
  ['hippocampus', '用户说「随便写点吧」，角色去改了桌面文档'],
  ['hippocampus', '一段关于 error 6 的排查经过被记了下来'],
  ['hippocampus', '角色注意到用户对重复报错开始不耐烦'],
  ['amygdala', '用户表达了对重复报错的烦躁'],
  ['amygdala', '用户说「我找人来解决」时角色感到轻松'],
  ['amygdala', '用户连续追问时角色略显紧张'],
  ['cortex', '用户偏好简短回复，不喜欢长篇解释'],
  ['cortex', '用户熟悉 PHP 与前端，不需要解释基础概念'],
  ['cortex', '用户习惯先看结论再看细节'],
  ['prefrontal', '下一步应先确认 php.ini 的 upload_tmp_dir'],
  ['prefrontal', '用户倾向于把运维相关的事交出去'],
  ['network', '导出失败与内存上限有关'],
  ['network', '文档改动与 error 6 排查相关'],
  ['neuron', '用户称呼角色为 0i0助手'],
  ['neuron', '角色默认语气是平静的'],
  ['neuron', '用户使用的是 Windows 桌面客户端'],
  ['basal_ganglia', '每天下班前整理一次待办'],
  ['basal_ganglia', '改代码前先备份原文件'],
  ['hypothalamus', '用户这几天的作息偏晚'],
  ['accumbens', '用户夸了角色一次，角色记住了这次正反馈'],
  ['astrocyte', '近一周记忆更新集中在代码排查'],
  ['neurotransmitter', '用户偏好夜间交流'],
  ['cerebellum', '改完文件后要跑一次语法检查'],
]

const STARS: NebulaStar[] = SAMPLE.map(([module, label], index) => ({
  id: `demo-${index}`,
  module,
  label,
  importance: ((index * 7) % 5) + 1,
  createdAt: new Date(
    Date.now() - (SAMPLE.length - index) * 86400000 * 0.7,
  ).toISOString(),
  connections:
    index % 5 === 0 && index > 2
      ? [`demo-${index - 3}`, `demo-${index - 2}`]
      : undefined,
}))

export default function MemoryCoreDemo() {
  const [selected, setSelected] = useState<string | null>(null)
  return (
    <div style={{ height: '100vh', background: '#070b0e' }}>
      <MemoryCore
        stars={STARS}
        modules={MODULES}
        mode="single"
        selectedId={selected}
        selectedConnection={null}
        chainIds={selected ? [selected] : []}
        onSelect={setSelected}
        onSelectConnection={() => {}}
        theme="dark"
        coreLabel="0i0助手"
      />
    </div>
  )
}
