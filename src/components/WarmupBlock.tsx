import { useMemo, useRef, useState } from "react";
import { useData } from "../lib/store";
import { fmt } from "../lib/dates";
import { haptic } from "../lib/hooks";
import { describeSession, fmtKg, parseNum, sessionsFor } from "../lib/fitness";
import type { Exercise, Workout } from "../lib/types";
import { Stepper } from "./Stepper";
import { CheckCircle } from "./ui";

export const str = (n: number | null | undefined, dec = false) => (n == null ? "" : dec ? String(Number(n)).replace(".", ",") : String(n));

/** Warming-up: soort en minuten, en als je wilt afstand of niveau om te zien of je sneller wordt. */
export function WarmupBlock({ workout, options, minutes = 10, note }: { workout: Workout; options: Exercise[]; minutes?: number; note?: string | null }) {
  const { sets, workouts, saveSet, deleteSet } = useData();
  const existing = sets.find((s) => s.workout_id === workout.id && options.some((o) => o.id === s.exercise_id));
  const lastUsed = useMemo(() => {
    const prev = [...sets].reverse().find((s) => s.workout_id !== workout.id && options.some((o) => o.id === s.exercise_id));
    return prev?.exercise_id;
  }, [sets, workout.id, options]);
  const [typeId, setTypeId] = useState(existing?.exercise_id ?? lastUsed ?? options[0]?.id);
  const ex = options.find((o) => o.id === typeId) ?? options[0];
  const history = useMemo(() => (ex ? sessionsFor(ex, workouts.filter((w) => w.id !== workout.id), sets) : []), [ex, workouts, workout.id, sets]);
  const last = history[history.length - 1];

  const [min, setMin] = useState(existing?.seconds ? String(Math.round(existing.seconds / 60)) : String(minutes));
  const [km, setKm] = useState(str(existing?.distance_km, true));
  const [lvl, setLvl] = useState(str(existing?.level));
  const setId = useRef(existing?.id ?? crypto.randomUUID());

  if (!ex) return null;
  const save = (p: { min?: string; km?: string; lvl?: string; type?: string } = {}) =>
    saveSet({
      id: setId.current, workout_id: workout.id, exercise_id: p.type ?? ex.id, set_no: 1,
      seconds: Math.round((parseNum(p.min ?? min) || minutes) * 60), distance_km: parseNum(p.km ?? km) || null, level: parseNum(p.lvl ?? lvl) || null,
      ...(existing ? { created_at: existing.created_at } : {}),
    });
  // al afgevinkt: elke wijziging meteen bewaren
  const change = (p: Parameters<typeof save>[0]) => existing && save(p);

  const kmN = parseNum(km);
  const speed = kmN ? Math.round((kmN / ((parseNum(min) || minutes) / 60)) * 10) / 10 : null;
  const lastSpeed = last?.best?.distance_km ? last.metric : null;
  const better = speed != null && lastSpeed != null && speed > lastSpeed;

  return (
    <div className={`card card-pad ${existing ? "border-emerald-400/25" : ""}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="section-title">Warming-up</h2>
          {note && <p className="mt-0.5 text-xs text-faint">{minutes} minuten {note}</p>}
        </div>
        <CheckCircle
          size="lg" checked={!!existing} color="#34D399" label={existing ? "Warming-up ongedaan maken" : "Warming-up gedaan"}
          onClick={() => {
            haptic(existing ? 8 : [10, 30, 10]);
            if (existing) {
              deleteSet(existing.id);
              setId.current = crypto.randomUUID();
            } else save();
          }}
        />
      </div>
      <div className="mb-3 flex gap-1.5">
        {options.map((o) => (
          <button
            key={o.id}
            onClick={() => {
              setTypeId(o.id);
              change({ type: o.id });
            }}
            className={`flex-1 rounded-xl border px-2 py-2.5 text-sm font-semibold transition ${o.id === ex.id ? "border-accent bg-accent/15 text-text" : "border-line bg-surface-2 text-muted"}`}
          >
            {o.name}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <Stepper full value={min} step={1} suffix="min" onChange={(v) => { setMin(v); change({ min: v }); }} />
        <Stepper full value={km} step={0.1} decimals suffix="km" onChange={(v) => { setKm(v); change({ km: v }); }} />
        <Stepper full value={lvl} step={1} suffix="niveau" onChange={(v) => { setLvl(v); change({ lvl: v }); }} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {speed != null && (
          <span className={`font-semibold tabular ${better ? "text-success" : "text-text"}`}>
            {fmtKg(speed)} km/u {better && "↑ sneller dan vorige keer"}
          </span>
        )}
        {last && (
          <span className="text-muted">
            Vorige ({fmt(last.date, "d MMM")}): {describeSession(ex, last.sets)}
            {lastSpeed ? ` · ${fmtKg(lastSpeed)} km/u` : ""}
          </span>
        )}
        {!existing && <span className="text-faint">Km en niveau zijn niet verplicht. Tik op het rondje als je klaar bent.</span>}
      </div>
    </div>
  );
}
