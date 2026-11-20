import { CheckCircle2, XCircle } from "lucide-react";

export interface NotificationLogEntry {
  id: string;
  time: string;
  ok: boolean;
  message: string;
}

export function NotificationLogs({
  logs,
  onClear,
}: {
  logs: NotificationLogEntry[];
  onClear: () => void;
}) {
  return (
    <div className="mt-4 rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[11px] font-medium text-(--color-text-secondary)">
          测试日志
        </span>
        <button
          type="button"
          onClick={onClear}
          className="cursor-pointer text-[11px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
        >
          清空
        </button>
      </div>
      <div className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
        {logs.length === 0 && (
          <div className="py-6 text-center text-[11px] text-(--color-text-secondary)">
            暂无测试记录，点击上方按钮开始
          </div>
        )}
        {logs.map((log) => (
          <div
            key={log.id}
            className="flex items-start gap-2 rounded-lg bg-(--color-bg-secondary) px-3 py-2"
          >
            {log.ok ? (
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-(--color-accent)" />
            ) : (
              <XCircle className="mt-0.5 size-3.5 shrink-0 text-red-500" />
            )}
            <div className="min-w-0 flex-1 text-xs leading-relaxed text-(--color-text-primary)">
              <span className="mr-2 shrink-0 font-mono text-[10px] text-(--color-text-secondary)">
                {log.time}
              </span>
              {log.message}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
