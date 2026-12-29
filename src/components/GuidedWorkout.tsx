import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, ChevronDown, Info, Plus, Repeat, Timer, Trophy } from "lucide-react";
import { useData } from "../lib/store";
import { haptic } from "../lib/hooks";
import {
  advise, describeSession, describeTarget, fmtDuration, fmtKg, isImprovement, metricOf, parseNum, sessionsFor, stepWeight, type Session, type Step, type Suggestion,
} from "../lib/fitness";
import { readJson, writeJson } from "../lib/outbox";
import type { Exercise, Workout, WorkoutExercise, WorkoutSet } from "../lib/types";
import { CheckCircle } from "./ui";
import { Sheet } from "./Sheet";
import { Stepper } from "./Stepper";
import { str } from "./WarmupBlock";

/** Eerdere sessies per oefening, gezien vanaf deze training. */
export function useHistories(workout: Workout | null) {
  const { exercises, workouts, sets, workoutExercises } = useData();
  return useMemo(() => {
    const earlier = workout
      ? workouts.filter((w) => w.id !== workout.id && (w.workout_date < workout.workout_date || (w.workout_date === workout.workout_date && w.created_at < workout.created_at)))
      : workouts;
    return new Map(exercises.map((e) => [e.id, sessionsFor(e, earlier, sets, workoutExercises)]));
  }, [exercises, workouts, sets, workoutExercises, workout]);
}

const KNOWN = "maarten.uitleg.bekend";
/** Uitleg van de uitvoering; dichtgeklapt blijft dicht, ook de volgende training. */
function Instructions({ ex }: { ex: Exercise }) {
  const [known, setKnown] = useState(() => readJson<string[]>(KNOWN, []).includes(ex.id));
  if (!ex.instructions) return null;
  const toggle = () => {
    const list = readJson<string[]>(KNOWN, []).filter((x) => x !== ex.id);
    writeJson(KNOWN, known ? list : [...list, ex.id]);
    setKnown(!known);
  };
  return (
    <div className="rounded-2xl bg-surface-2/70">
      <button onClick={toggle} aria-expanded={!known} className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-muted">
        <Info className="size-3.5" /> <span className="flex-1">Uitleg</span>
        {!known && <span className="font-normal text-faint">Ken ik</span>}
        <ChevronDown className={`size-4 transition ${known ? "" : "rotate-180"}`} />
      </button>
      {!known && <p className="px-3.5 pb-3 text-sm leading-relaxed text-muted">{ex.instructions}</p>}
    </div>
  );
}

const hasWeight = (ex: Exercise) => ex.kind === "weight" || ex.kind === "assist";
const unitOf = (ex: Exercise) => (ex.kind === "time" ? "sec" : ex.kind === "cardio" ? "min" : "reps");

function WeightPanel({ step, advice, onSave }: { step: Step; advice: Suggestion; onSave: (p: WorkoutExercise) => void }) {
  const { plan, exercise: ex } = step;
  const suggested = advice.weight ?? null;
  const current = plan.weight_kg != null ? Number(plan.weight_kg) : suggested;
  const [text, setText] = useState(str(current, true));
  // andere oefening of advies: veld bijwerken, maar niet tijdens het typen van hetzelfde getal
  useEffect(() => {
    setText((t) => (parseNum(t) === current ? t : str(current, true)));
  }, [current]);
  const own = plan.weight_kg != null && suggested != null && Number(plan.weight_kg) !== suggested;

  const change = (v: string) => {
    setText(v);
    const n = parseNum(v);
    if (n == null) return;
    onSave({ ...plan, weight_kg: n === suggested ? null : n, weight_choice: n === suggested || suggested == null ? null : plan.weight_choice });
  };
  const choose = (weight_choice: WorkoutExercise["weight_choice"]) => {
    haptic(8);
    onSave({ ...plan, weight_choice });
  };
  return (
    <div>
      <Stepper
        big value={text} decimals step={Number(ex.increment_kg) || 2.5} suffix={ex.kind === "assist" ? "kg hulp" : /rugzak/i.test(ex.name) ? "kg in je rugzak" : "kg"} label={`Gewicht ${ex.name}`}
        stepper={ex.weight_steps?.length ? (cur, dir) => stepWeight(ex, cur, dir) : undefined} onChange={change}
      />
      {own ? (
        <div className="mt-2 rounded-2xl border border-accent/30 bg-accent/10 p-3">
          <p className="mb-2 text-sm">
            Advies was {fmtKg(suggested)} kg. {plan.weight_choice === "vandaag" ? "Dit gewicht telt alleen vandaag." : plan.weight_choice === "vanaf_nu" ? `Het volgende advies gaat verder vanaf ${fmtKg(plan.weight_kg)} kg.` : "Geldt dit gewicht alleen vandaag of vanaf nu?"}
          </p>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Voor hoe lang">
            {([["vandaag", "Alleen vandaag"], ["vanaf_nu", "Vanaf nu"]] as const).map(([v, label]) => (
              <button key={v} onClick={() => choose(v)} aria-pressed={plan.weight_choice === v} className={`btn min-h-11 ${plan.weight_choice === v ? "bg-accent text-white" : "btn-ghost"}`}>{label}</button>
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-2 text-sm leading-snug text-muted">
          {suggested != null && <b className="text-text">{fmtKg(suggested)} kg. </b>}
          {advice.reason}
        </p>
      )}
    </div>
  );
}

const Nr = ({ n }: { n: number }) => <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-3 text-xs font-bold tabular text-muted" aria-label={`Set ${n}`}>{n}</span>;

/** Afgevinkte set: gewicht en aantal blijven aan te passen. */
function DoneRow({ ex, set, index }: { ex: Exercise; set: WorkoutSet; index: number }) {
  const { saveSet, deleteSet } = useData();
  const [n, setN] = useState(str(ex.kind === "time" ? set.seconds : ex.kind === "cardio" ? Math.round((set.seconds ?? 0) / 60) : set.reps));
  const [kg, setKg] = useState(str(set.weight_kg, true));
  const change = (v: string) => {
    setN(v);
    const x = parseNum(v);
    if (!x) return;
    saveSet({ ...set, ...(ex.kind === "time" ? { seconds: x } : ex.kind === "cardio" ? { seconds: x * 60 } : { reps: x }) });
  };
  const changeKg = (v: string) => {
    setKg(v);
    const x = parseNum(v);
    if (x != null) saveSet({ ...set, weight_kg: x });
  };
  return (
    <div className="flex items-center gap-1.5 py-1.5">
      <Nr n={index + 1} />
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {hasWeight(ex) && (
          <Stepper
            value={kg} step={Number(ex.increment_kg) || 2.5} decimals suffix={ex.kind === "assist" ? "kg hulp" : "kg"} label={`Set ${index + 1} gewicht`} width="w-10"
            stepper={ex.weight_steps?.length ? (cur, dir) => stepWeight(ex, cur, dir) : undefined} onChange={changeKg}
          />
        )}
        <Stepper value={n} step={ex.kind === "time" ? 5 : 1} suffix={unitOf(ex)} label={`Set ${index + 1} aantal`} width="w-9" onChange={change} />
        {set.level ? <span className="text-xs text-muted">niveau {set.level}</span> : null}
      </div>
      <CheckCircle size="lg" checked color="#34D399" label={`Set ${index + 1} ongedaan maken`} onClick={() => { haptic(8); deleteSet(set.id); }} />
    </div>
  );
}

function OpenRow({ ex, index, value, active, blocked, onTick }: { ex: Exercise; index: number; value: number; active: boolean; blocked: boolean; onTick: (n: number, level: number | null) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [level, setLevel] = useState("");
  const n = text ?? String(value);
  return (
    <div className={`flex items-center gap-1.5 py-1.5 ${active ? "" : "opacity-45"}`}>
      <Nr n={index + 1} />
      <Stepper value={n} step={ex.kind === "time" ? 5 : 1} suffix={unitOf(ex)} label={`Set ${index + 1} aantal`} onChange={setText} />
      {ex.kind === "cardio" && <Stepper value={level} step={1} suffix="niveau" width="w-8" onChange={setLevel} />}
      <span className="flex-1" />
      <button
        disabled={!active || blocked || !parseNum(n)}
        onClick={() => onTick(parseNum(n)!, parseNum(level) || null)}
        aria-label={`Set ${index + 1} afvinken`}
        className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-accent/60 text-accent-2 transition active:scale-90 disabled:border-line-strong"
      >
        <span className="size-3 rounded-full bg-current opacity-60" />
      </button>
    </div>
  );
}

function Picker({ title, options, onPick, onClose }: { title: string; options: Exercise[]; onPick: (e: Exercise) => void; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="overflow-hidden rounded-2xl border border-line">
        {options.map((e) => (
          <button key={e.id} onClick={() => onPick(e)} className="flex min-h-12 w-full items-center border-b border-line px-4 py-3 text-left font-medium last:border-0 hover:bg-white/[0.03]">{e.name}</button>
        ))}
      </div>
    </Sheet>
  );
}

function StepCard({
  step, number, total, open, history, date, onOpen, onRest, onLater, onReplace, last,
}: {
  step: Step; number: number; total: number; open: boolean; history: Session[]; date: string; last: boolean;
  onOpen: () => void; onRest: (seconds: number) => void; onLater: () => void; onReplace: () => void;
}) {
  const { saveSet, saveWorkoutExercise, deleteWorkoutExercise, exercises } = useData();
  const { plan, exercise: ex, done, complete } = step;
  const ref = useRef<HTMLDivElement>(null);
  const advice = useMemo(() => advise(ex, history, { low: plan.target_low, high: plan.target_high }, date), [ex, history, plan.target_low, plan.target_high, date]);
  const weight = plan.weight_kg != null ? Number(plan.weight_kg) : advice.weight ?? null;
  const best = history.reduce<number | null>((b, s) => (b == null || isImprovement(ex, s.metric!, b) ? s.metric : b), null);
  const metric = metricOf(ex, done).metric;
  const isPR = metric != null && best != null && isImprovement(ex, metric, best);
  const replaced = plan.replaces_id && exercises.find((e) => e.id === plan.replaces_id)?.name;

  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    wasOpen.current = open;
  }, [open]);

  const base = ex.kind === "time" ? advice.seconds ?? 20 : ex.kind === "cardio" ? Math.round((advice.seconds ?? 600) / 60) : advice.reps ?? 8;
  // ging de vorige set moeizamer dan het advies, stel dan datzelfde aantal voor
  const lastDone = done[done.length - 1];
  const prev = lastDone && (ex.kind === "time" ? lastDone.seconds : ex.kind === "cardio" ? null : lastDone.reps);
  const value = prev ? Math.min(base, prev) : base;

  const tick = (n: number, level: number | null) => {
    haptic([10, 30, 10]);
    saveSet({
      workout_id: plan.workout_id, exercise_id: ex.id, set_no: (lastDone?.set_no ?? 0) + 1,
      weight_kg: hasWeight(ex) ? weight : null, reps: ex.kind === "time" || ex.kind === "cardio" ? null : n,
      seconds: ex.kind === "time" ? n : ex.kind === "cardio" ? n * 60 : null, level,
    });
    if (!(last && done.length + 1 >= plan.sets)) onRest(plan.rest_seconds);
  };

  return (
    <div ref={ref} className={`card scroll-mt-24 overflow-hidden transition ${open ? "border-accent/40" : complete ? "border-emerald-400/25" : ""}`}>
      <button onClick={onOpen} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <span className={`grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold tabular ${complete ? "bg-emerald-400/15 text-success" : open ? "bg-accent text-white" : "bg-surface-2 text-muted"}`}>{complete ? "✓" : number}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 font-semibold">
            <span className="truncate">{ex.name}</span>
            {isPR && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-300"><Trophy className="size-3" /> PR</span>}
          </span>
          <span className="block truncate text-xs text-muted">
            {complete ? describeSession(ex, done) : `${plan.sets} × ${describeTarget(ex, plan)}${hasWeight(ex) && weight != null ? ` · ${fmtKg(weight)} kg` : ""}`}
            {!complete && done.length > 0 && ` · ${done.length} van ${plan.sets} gedaan`}
          </span>
        </span>
        <ChevronDown className={`size-4 shrink-0 text-faint transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="space-y-4 border-t border-line px-4 pb-4 pt-3">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="font-semibold text-accent-3">Oefening {number} van {total}</span>
            <span>{plan.sets} × {describeTarget(ex, plan)}{plan.note ? ` · ${plan.note}` : ""}</span>
            <span className="inline-flex items-center gap-1"><Timer className="size-3" /> {fmtDuration(plan.rest_seconds)} rust</span>
          </p>
          {replaced && <p className="text-xs text-faint">Vandaag in plaats van {replaced}</p>}
          <Instructions key={ex.id} ex={ex} />
          {complete && plan.weight_kg == null ? null : hasWeight(ex) ? <WeightPanel key={plan.id + ex.id} step={step} advice={advice} onSave={saveWorkoutExercise} /> : <p className="text-sm leading-snug text-muted">{advice.reason}</p>}
          <div className="divide-y divide-line/60">
            {done.map((s, i) => <DoneRow key={s.id} ex={ex} set={s} index={i} />)}
            {Array.from({ length: Math.max(0, plan.sets - done.length) }, (_, i) => (
              <OpenRow key={`${ex.id}-${done.length + i}-${done.length}`} ex={ex} index={done.length + i} value={value} active={i === 0} blocked={hasWeight(ex) && weight == null} onTick={tick} />
            ))}
          </div>
          {hasWeight(ex) && weight == null && <p className="text-xs font-medium text-amber-300">Kies eerst een gewicht, dan kun je de set afvinken.</p>}
          <div className="flex flex-wrap gap-2">
            {!complete && <button onClick={onLater} className="btn btn-ghost min-h-11 flex-1 whitespace-nowrap px-3"><ArrowDownToLine className="size-4" /> Later doen</button>}
            {!complete && <button onClick={onReplace} className="btn btn-ghost min-h-11 flex-1 whitespace-nowrap px-3"><Repeat className="size-4" /> Vervangen</button>}
            <button onClick={() => saveWorkoutExercise({ ...plan, sets: Math.min(10, Math.max(plan.sets, done.length) + 1) })} className="btn btn-ghost min-h-11 flex-1 whitespace-nowrap px-3"><Plus className="size-4" /> Extra set</button>
          </div>
          {!done.length && <button onClick={() => { haptic(8); deleteWorkoutExercise(plan.id); }} className="min-h-11 w-full text-center text-xs font-medium text-faint hover:text-text">Vandaag niet doen</button>}
        </div>
      )}
    </div>
  );
}

/** Alle oefeningen van vandaag in volgorde; de eerste die niet af is staat open. */
export function GuidedSteps({ workout, steps, onRest }: { workout: Workout; steps: Step[]; onRest: (seconds: number) => void }) {
  const { exercises, saveWorkoutExercise } = useData();
  const histories = useHistories(workout);
  const [manual, setManual] = useState<string | null | undefined>(undefined);
  const [picking, setPicking] = useState<"add" | WorkoutExercise | null>(null);
  const firstOpen = steps.find((s) => !s.complete)?.plan.id ?? null;
  const openId = manual === undefined ? (workout.finished_at ? null : firstOpen) : manual;
  // is de geopende oefening af, dan vanzelf door naar de volgende
  const openStep = steps.find((s) => s.plan.id === openId);
  const wasComplete = useRef(new Map(steps.map((s) => [s.plan.id, s.complete])));
  useEffect(() => {
    if (openStep?.complete && wasComplete.current.get(openStep.plan.id) === false) setManual(undefined);
    wasComplete.current = new Map(steps.map((s) => [s.plan.id, s.complete]));
  }, [steps, openStep]);

  const inPlan = new Set(steps.map((s) => s.exercise.id));
  const home = workout.kind === "thuis";
  const options = exercises
    .filter((e) => e.active && !inPlan.has(e.id) && (e.grp === "kracht" || e.grp === "core" || e.grp === "thuis"))
    .sort((a, b) => Number((b.grp === "thuis") === home) - Number((a.grp === "thuis") === home) || a.sort - b.sort);
  const targetFor = (e: Exercise, from?: WorkoutExercise) => {
    const old = from && exercises.find((x) => x.id === from.exercise_id);
    const timed = (k?: string) => k === "time";
    if (from && old && timed(old.kind) === timed(e.kind)) return {};
    return timed(e.kind) ? { target_low: 20, target_high: 30, note: null } : { target_low: 8, target_high: 12, note: null };
  };
  const renumber = (list: WorkoutExercise[]) => list.forEach((p, i) => p.sort !== i + 1 && saveWorkoutExercise({ ...p, sort: i + 1 }));

  const later = (step: Step) => {
    haptic(10);
    saveWorkoutExercise({ ...step.plan, sort: Math.max(...steps.map((s) => s.plan.sort)) + 1 });
    setManual(undefined);
  };
  const pick = (e: Exercise) => {
    const fresh = { id: crypto.randomUUID(), workout_id: workout.id, exercise_id: e.id, weight_kg: null, weight_choice: null, created_at: new Date().toISOString() } as const;
    if (picking === "add") {
      saveWorkoutExercise({ ...fresh, replaces_id: null, sort: Math.max(0, ...steps.map((s) => s.plan.sort)) + 1, sets: 3, target_low: 8, target_high: 12, rest_seconds: 90, note: null, ...targetFor(e) });
      setManual(fresh.id);
    } else if (picking) {
      const done = steps.find((s) => s.plan.id === picking.id)?.done.length ?? 0;
      const original = picking.replaces_id ?? picking.exercise_id;
      const next = { ...picking, ...fresh, replaces_id: original === e.id ? null : original, ...targetFor(e, picking) };
      if (!done) saveWorkoutExercise({ ...next, id: picking.id, created_at: picking.created_at });
      else {
        // wat al gedaan is blijft staan; de overige sets gaan naar de vervanger
        saveWorkoutExercise({ ...picking, sets: done });
        const list = steps.map((s) => s.plan);
        const at = list.findIndex((p) => p.id === picking.id);
        const replacement = { ...next, sets: Math.max(1, picking.sets - done), sort: at + 2 };
        saveWorkoutExercise(replacement);
        list.slice(at + 1).forEach((p, i) => saveWorkoutExercise({ ...p, sort: at + 3 + i }));
        renumber(list.slice(0, at));
      }
      setManual(undefined);
    }
    setPicking(null);
  };

  return (
    <>
      {steps.map((s, i) => (
        <StepCard
          key={s.plan.id} step={s} number={i + 1} total={steps.length} open={s.plan.id === openId} history={histories.get(s.exercise.id) ?? []} date={workout.workout_date}
          last={steps.every((x) => x === s || x.complete)}
          onOpen={() => setManual(s.plan.id === openId ? null : s.plan.id)} onRest={onRest} onLater={() => later(s)} onReplace={() => setPicking(s.plan)}
        />
      ))}
      <button onClick={() => setPicking("add")} className="btn btn-ghost w-full py-3 text-muted"><Plus className="size-4" /> Oefening toevoegen</button>
      {picking && <Picker title={picking === "add" ? "Oefening toevoegen" : "Vandaag vervangen door"} options={options} onPick={pick} onClose={() => setPicking(null)} />}
    </>
  );
}
