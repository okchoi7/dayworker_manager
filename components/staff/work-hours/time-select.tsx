import { HALF_HOUR_OPTIONS } from "@/lib/submission/format";
import { cn } from "@/lib/utils";

/** 30분 단위 시각 선택 */
export function TimeSelect({ className, value, ...props }: React.ComponentProps<"select"> & { value: string }) {
  return (
    <select
      value={value}
      className={cn(
        "h-9 rounded-md border border-input bg-background px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
        className,
      )}
      {...props}
    >
      <option value="">--:--</option>
      {/* 30분 단위가 아닌 저장값도 그대로 보여 준다. */}
      {value && !HALF_HOUR_OPTIONS.includes(value) && <option value={value}>{value}</option>}
      {HALF_HOUR_OPTIONS.map((time) => (
        <option key={time} value={time}>
          {time}
        </option>
      ))}
    </select>
  );
}
