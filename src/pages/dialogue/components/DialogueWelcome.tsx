import logoIcon from "@/assets/logo/icon.png";

/**
 * 没有激活会话（或会话列表为空）时的空态：
 * 不展示任何界面内容，只在中心显示 logo。
 */
export default function DialogueWelcome() {
  return (
    <div className="absolute inset-0 z-20 grid place-items-center">
      <img
        src={logoIcon}
        alt="0i0"
        draggable={false}
        className="size-24 select-none object-contain opacity-90 drop-shadow-[0_18px_40px_rgba(0,0,0,0.18)]"
      />
    </div>
  );
}
