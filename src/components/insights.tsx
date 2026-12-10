import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import type { Insight } from "@/core/body";
import { cx } from "@/components/ui";

const ICON = { bien: CheckCircle2, neutro: Info, atencion: AlertCircle };

export function InsightList({ items }: { items: Insight[] }) {
  return (
    <ul className="space-y-2.5" data-testid="insights">
      {items.map((it) => {
        const Icon = ICON[it.tone];
        return (
          <li key={it.text} className="flex gap-2.5 text-[14px] leading-snug">
            <Icon className={cx("mt-0.5 size-[18px] shrink-0", it.tone === "bien" ? "text-ok" : it.tone === "atencion" ? "text-carbs" : "text-ink-3")} />
            <span>{it.text}</span>
          </li>
        );
      })}
    </ul>
  );
}
