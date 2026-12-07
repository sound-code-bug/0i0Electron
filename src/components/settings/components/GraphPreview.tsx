import MemoryGraph3D from '@/pages/memory/MemoryGraph3D'
import type { CoreModule, NebulaStar } from '@/pages/memory/MemoryGraph3D'

/** 临时预览：3d-force-graph 版记忆海（用完删除） */
const MODULES: CoreModule[] = [
  { key: 'neuron', label: '神经元', system: 'neural', count: 24 },
  { key: 'glia', label: '星形胶质细胞', system: 'neural', count: 18 },
  { key: 'hippo', label: '海马体', system: 'cognitive', count: 22 },
  { key: 'cortex', label: '大脑皮层', system: 'cognitive', count: 14 },
  { key: 'prefrontal', label: '前额叶', system: 'cognitive', count: 9 },
  { key: 'amygdala', label: '杏仁核', system: 'emotional', count: 20 },
  { key: 'hypothalamus', label: '下丘脑', system: 'emotional', count: 5 },
  { key: 'nacc', label: '伏隔核', system: 'emotional', count: 8 },
]

const TEXTS = [
  '用户昨天说要早点睡，结果还是聊到两点',
  '她提到公司楼下的猫又胖了一圈',
  '周五要交的那份表格第三行填反了',
  '用户喜欢被叫「小鱼」，不喜欢被叫全名',
  '上次争论的那部电影，她后来自己看完了',
  '她答应过周末陪妈妈去医院复查',
  '下雨天她心情会低一点，话变少',
  '用户换了新键盘，说手感像打字机',
]

function buildStars(): NebulaStar[] {
  const stars: NebulaStar[] = []
  let index = 0
  for (const module of MODULES) {
    for (let i = 0; i < module.count; i += 1) {
      const day = 1 + ((index * 7) % 3)
      stars.push({
        id: `${module.key}-${i}`,
        importance: 1 + ((index * 3) % 4),
        label: TEXTS[index % TEXTS.length]!,
        module: module.key,
        createdAt: `2026-12-0${day}T10:00:00+08:00`,
        observationCount: 1,
      })
      index += 1
    }
  }
  return stars
}

const STARS = buildStars()

export default function GraphPreview() {
  return (
    <div className="h-screen w-screen bg-[#0d0f12] p-6">
      <div className="h-full w-full overflow-hidden rounded-xl border border-white/10 bg-[#11141a]">
        <MemoryGraph3D
          stars={STARS}
          modules={MODULES}
          mode="single"
          selectedId="hippo-3"
          selectedConnection={null}
          chainIds={['hippo-3', 'amygdala-2', 'nacc-1']}
          onSelect={() => undefined}
          onSelectConnection={() => undefined}
          theme="dark"
          coreLabel="大肥鱼"
          coreAvatar=""
        />
      </div>
    </div>
  )
}
