import { Select as SelectPrimitive } from '@base-ui/react/select'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * 下拉选择（基于 @base-ui/react/select 封装，样式对齐项目主题）。
 * 用法：
 *   <SelectRoot value={v} onValueChange={setV}>
 *     <SelectTrigger><SelectValue /></SelectTrigger>
 *     <SelectPopup>
 *       <SelectItem value="a">选项 A</SelectItem>
 *     </SelectPopup>
 *   </SelectRoot>
 */

function SelectRoot(props: SelectPrimitive.Root.Props<string, false>) {
  return <SelectPrimitive.Root<string, false> {...props} />
}

function SelectTrigger({ className, children, ...props }: SelectPrimitive.Trigger.Props) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        'flex h-7 items-center justify-between gap-1 rounded-full border border-(--color-border) px-2.5 text-[11px] leading-none text-(--color-text-primary) outline-none transition-colors hover:border-(--color-accent)/50 data-[popup-open]:border-(--color-accent) data-[disabled]:opacity-50',
        typeof className === 'function' ? undefined : className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon className="shrink-0 opacity-60">
        <ChevronDown className="size-3" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

function SelectValue(props: SelectPrimitive.Value.Props) {
  return <SelectPrimitive.Value {...props} />
}

function SelectPopup({ className, ...props }: SelectPrimitive.Popup.Props) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner sideOffset={4} align="start">
        <SelectPrimitive.Popup
          className={cn(
            'z-50 min-w-24 overflow-hidden rounded-lg border border-(--color-border) bg-(--color-bg-secondary) p-1 shadow-lg',
            typeof className === 'function' ? undefined : className,
          )}
          {...props}
        />
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  )
}

function SelectItem({ className, children, ...props }: SelectPrimitive.Item.Props) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs leading-none text-(--color-text-primary) outline-none transition-colors data-[highlighted]:bg-(--color-accent)/10 data-[selected]:text-(--color-accent)',
        typeof className === 'function' ? undefined : className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="text-(--color-accent)">
        <Check className="size-3.5" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  )
}

export { SelectRoot, SelectTrigger, SelectValue, SelectPopup, SelectItem }
