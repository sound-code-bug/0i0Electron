import { Bell, BellOff, Laptop } from "lucide-react";

export function NotificationStatusCards({
  supported,
  notifications,
  sound,
}: {
  supported: boolean | null;
  notifications: boolean;
  sound: boolean;
}) {
  return (
    <div className="mb-4 grid grid-cols-2 gap-3">
      <div className="rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-4">
        <div className="flex items-center gap-2 text-[11px] text-(--color-text-secondary)">
          <Laptop className="size-3.5" />
          平台 / 系统通知
        </div>
        <div className="mt-1.5 text-sm font-medium text-(--color-text-primary)">
          {supported === null
            ? "检测中…"
            : supported
              ? "支持原生通知"
              : "不支持（应用内弹窗）"}
        </div>
      </div>
      <div className="rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-4">
        <div className="flex items-center gap-2 text-[11px] text-(--color-text-secondary)">
          {notifications ? (
            <Bell className="size-3.5" />
          ) : (
            <BellOff className="size-3.5" />
          )}
          通知总开关 / 提示音
        </div>
        <div className="mt-1.5 text-sm font-medium text-(--color-text-primary)">
          {notifications ? "已开启" : "已关闭"} · 提示音
          {sound ? "开" : "关"}
        </div>
      </div>
    </div>
  );
}