import { Minus, Plus } from "lucide-react";
import { haptic } from "../lib/hooks";
import { parseNum } from "../lib/fitness";

/** Getal-invoer met − / + knoppen (groot genoeg voor zweterige vingers). */
export function Stepper({
  value, onChange, step, suffix, label, decimals = false, width = "w-12", full = false, big = false, stepper,
}: {
  value: string; onChange: (v: string) => void; step: number; suffix?: string; label?: string; decimals?: boolean; width?: string; full?: boolean;
  /** extra groot, met één duim te bedienen */
  big?: boolean;
  /** eigen stapfunctie, bv. de gewichtsreeks van een machine */
  stepper?: (current: number | null, dir: 1 | -1) => number;
}) {
  const bump = (d: number) => {
    haptic(6);
    const n = parseNum(value);
    const next = stepper ? stepper(n, d > 0 ? 1 : -1) : Math.max(0, Math.round(((n ?? 0) + d) * 100) / 100);
    onChange(String(next).replace(".", ","));
  };
  const button = `grid shrink-0 place-items-center text-muted active:scale-90 ${big ? "size-16" : "h-11 w-9"}`;
  const icon = big ? "size-6" : "size-3.5";
  return (
    <div className={`flex items-center border border-line bg-surface-2 ${big ? "rounded-2xl" : "rounded-xl"} ${full || big ? "w-full" : ""}`}>
      <button type="button" onClick={() => bump(-step)} className={button} aria-label="Minder">
        <Minus className={icon} />
      </button>
      <div className={`relative ${full || big ? "min-w-0 flex-1" : ""}`}>
        <input
          inputMode={decimals ? "decimal" : "numeric"}
          value={value}
          aria-label={label ?? suffix}
          onChange={(e) => onChange(e.target.value.replace(decimals ? /[^\d,.]/g : /\D/g, ""))}
          onFocus={(e) => e.target.select()}
          className={`${full || big ? "w-full" : width} bg-transparent text-center tabular outline-none ${big ? "py-2.5 font-display text-4xl font-bold" : "py-2 text-[16px] font-semibold"}`}
        />
        {suffix && (
          <span className={`pointer-events-none absolute left-1/2 -translate-x-1/2 font-medium uppercase text-faint ${big ? "-bottom-0.5 text-[10px]" : "-bottom-1.5 text-[9px]"}`}>{suffix}</span>
        )}
      </div>
      <button type="button" onClick={() => bump(step)} className={button} aria-label="Meer">
        <Plus className={icon} />
      </button>
    </div>
  );
}
