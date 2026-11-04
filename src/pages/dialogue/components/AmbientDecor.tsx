/**
 * 背景点缀：一层静态点阵 + 两团柔光。
 *
 * 刻意不做动画：DynamicBackground 已经有光晕/雨丝/粒子在动，
 * 这里再加动效会把"安静"的底色变成噪音，也白烧 GPU。
 * 全部是 CSS 渐变，不涉及 canvas 或 requestAnimationFrame。
 */
export default function AmbientDecor() {
  return (
    <div
      className="ambient-decor pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      <div className="ambient-grid absolute inset-0" />
      <div className="ambient-blob ambient-blob--a" />
      <div className="ambient-blob ambient-blob--b" />
    </div>
  );
}
