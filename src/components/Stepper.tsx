import { Minus, Plus } from "lucide-react";
import { haptic } from "../lib/hooks";
import { parseNum } from "../lib/fitness";

/** Getal-invoer met − / + knoppen (groot genoeg voor zweterige vingers). */
export function Stepper({
  value, onChange, step, suffix, decimals = false, width = "w-12", full = false, stepper,
}: {
  value: string; onChange: (v: string) => void; step: number; suffix?: string; decimals?: boolean; width?: string; full?: boolean;
  /** eigen stapfunctie, bv. de gewichtsreeks van een machine */
  stepper?: (current: number | null, dir: 1 | -1) => number;
}) {
  const bump = (d: number) => {
    haptic(6);
    const n = parseNum(value);
    const next = stepper ? stepper(n, d > 0 ? 1 : -1) : Math.max(0, Math.round(((n ?? 0) + d) * 100) / 100);
    onChange(String(next).replace(".", ","));
  };
  return (
    <div className={`flex items-center rounded-xl border border-line bg-surface-2 ${full ? "w-full" : ""}`}>
      <button type="button" onClick={() => bump(-step)} className="grid h-10 w-8 shrink-0 place-items-center text-muted active:scale-90" aria-label="Minder">
        <Minus className="size-3.5" />
      </button>
      <div className={`relative ${full ? "min-w-0 flex-1" : ""}`}>
        <input
          inputMode={decimals ? "decimal" : "numeric"}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(decimals ? /[^\d,.]/g : /\D/g, ""))}
          onFocus={(e) => e.target.select()}
          className={`${full ? "w-full" : width} bg-transparent py-2 text-center text-[16px] font-semibold tabular outline-none`}
        />
        {suffix && <span className="pointer-events-none absolute -bottom-1.5 left-1/2 -translate-x-1/2 text-[9px] font-medium uppercase text-faint">{suffix}</span>}
      </div>
      <button type="button" onClick={() => bump(step)} className="grid h-10 w-8 shrink-0 place-items-center text-muted active:scale-90" aria-label="Meer">
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}
