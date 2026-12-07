/**
 * 供应商图标的底框样式。
 *
 * 底色只留一点点品牌色，让彩色 logo 自己站出来；
 * 单色 logo（OpenAI、xAI、Ollama 这类）用主题正文色，深色主题下自动变白，
 * 品牌色接近白的时候也不会糊在背景上。
 */
export function brandTileStyle(color: string, colored = true) {
  return {
    backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)`,
    borderColor: `color-mix(in srgb, ${color} 26%, transparent)`,
    color: colored ? 'inherit' : 'var(--color-text-primary)',
  }
}
