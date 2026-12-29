import { useCallback, useEffect, useRef, useState } from "react";
import { SkipForward } from "lucide-react";
import { haptic } from "../lib/hooks";
import { readJson, writeJson } from "../lib/outbox";

const KEY = "maarten.rust";
interface Rest {
  workoutId: string;
  /** eindtijd in ms: klopt ook als de app even dicht was */
  end: number;
  total: number;
}

let audio: AudioContext | null = null;
/** Geluid mag op iPhone alleen na een tik; daarom klaarzetten bij het afvinken. */
function prepareSound() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") audio.resume();
  } catch {
    audio = null;
  }
}
function beep() {
  if (audio?.state !== "running") return;
  for (const at of [0, 0.25]) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, audio.currentTime + at);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + at + 0.18);
    osc.connect(gain).connect(audio.destination);
    osc.start(audio.currentTime + at);
    osc.stop(audio.currentTime + at + 0.2);
  }
}

export function useRest(workoutId: string) {
  const [rest, setRest] = useState<Rest | null>(() => {
    const saved = readJson<Rest | null>(KEY, null);
    // een oude timer van uren geleden niet meer tonen
    return saved?.workoutId === workoutId && Date.now() - saved.end < 5 * 60_000 ? saved : null;
  });
  const set = useCallback((r: Rest | null) => {
    writeJson(KEY, r);
    setRest(r);
  }, []);
  return {
    rest,
    start: useCallback((seconds: number) => {
      prepareSound();
      set(seconds > 0 ? { workoutId, end: Date.now() + seconds * 1000, total: seconds } : null);
    }, [set, workoutId]),
    extend: (seconds: number) => rest && set({ ...rest, end: Math.max(rest.end, Date.now()) + seconds * 1000, total: rest.total + seconds }),
    stop: useCallback(() => set(null), [set]),
  };
}

export function RestBar({ rest, onExtend, onStop }: { rest: Rest; onExtend: (s: number) => void; onStop: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((rest.end - now) / 1000));
  const over = left === 0;
  const signalled = useRef(rest.end < Date.now() ? rest.end : 0);
  useEffect(() => {
    if (!over || signalled.current === rest.end) return;
    signalled.current = rest.end;
    // alleen op tijd, niet als je de app veel later weer opent
    if (Date.now() - rest.end < 3000) {
      beep();
      haptic([60, 60, 60]);
    }
  }, [over, rest.end]);

  return (
    <div role="timer" aria-label="Rusttijd" className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+68px)] z-40 px-3 lg:bottom-6 lg:left-64">
      <div className={`mx-auto flex max-w-2xl items-center gap-2 overflow-hidden rounded-2xl border p-2 pl-4 shadow-2xl backdrop-blur-xl ${over ? "border-emerald-400/40 bg-emerald-950/90" : "border-line-strong bg-surface-3/95"}`}>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{over ? "Rust voorbij" : "Rust"}</p>
          <p className={`font-display text-2xl font-bold leading-none tabular ${over ? "text-success" : ""}`}>
            {over ? "Volgende set" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}
          </p>
        </div>
        <button onClick={() => onExtend(30)} className="btn btn-ghost h-12 px-4">+30 sec</button>
        <button onClick={onStop} className="btn btn-primary h-12 px-4">{over ? "Oké" : <><SkipForward className="size-4" /> Overslaan</>}</button>
        {!over && <span className="absolute bottom-0 left-0 h-0.5 bg-accent transition-[width] duration-300 ease-linear" style={{ width: `${(left / rest.total) * 100}%` }} />}
      </div>
    </div>
  );
}

/** Scherm aan houden tijdens de training (iPhone laat geen timer lopen op een vergrendeld scherm). */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const request = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then((l) => {
        if (gone) l.release();
        else lock = l;
      }, () => undefined);
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", request);
      lock?.release().catch(() => undefined);
    };
  }, [active]);
}
