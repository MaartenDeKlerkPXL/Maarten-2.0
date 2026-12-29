import { useMemo, useState } from "react";
import { ArrowLeftRight, Bike, CalendarClock, Check, ChevronRight, Footprints, Plus, Timer, Trash2, Waves } from "lucide-react";
import { useData } from "../lib/store";
import { haptic, useToday } from "../lib/hooks";
import { addIsoDays, fmt, relativeDay } from "../lib/dates";
import {
  CARDIO, cardioExercise, cardioLogs, cardioPlans, cardioRecords, describeCardio, fitnessTests, fmtKg, furtherAndHeavier, occurrences, parseNum, suggestCardio, TEST_KM,
  type CardioLog, type CardioPlan,
} from "../lib/fitness";
import { TestSheet } from "./FitnessTest";
import type { CardioActivity } from "../lib/types";
import { BarChart } from "./Charts";
import { Sheet } from "./Sheet";
import { Stepper } from "./Stepper";
import { useToast } from "./Toast";
import { Field, Segmented } from "./ui";

const ICON = { wandelen: Footprints, fietsen: Bike, roeien: Waves, conditietest: Timer } as const;
const nameOf = (a: CardioPlan["activity"]) => (a === "conditietest" ? "Conditietest" : CARDIO[a].label);
const OPTIONS = (Object.keys(CARDIO) as CardioActivity[]).map((value) => ({ value, label: CARDIO[value].label }));
const str = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));

export function useCardio() {
  const { workouts, sets, exercises, cardioSchedule, cardioWeeks, settings } = useData();
  const testStart = settings?.fitness_test_start ?? null;
  const today = useToday();
  return useMemo(() => {
    const logs = cardioLogs(workouts, sets, exercises);
    const tests = fitnessTests(workouts, sets);
    return { logs, tests, plans: cardioPlans(cardioSchedule, cardioWeeks, logs, today, { start: testStart, dates: tests.map((t) => t.date) }) };
  }, [workouts, sets, exercises, cardioSchedule, cardioWeeks, testStart, today]);
}

/** Wandeling, rit of roeisessie noteren of aanpassen. */
function LogSheet({ log, activity: first, onClose }: { log?: CardioLog; activity: CardioActivity; onClose: () => void }) {
  const { exercises, createWorkout, updateWorkout, saveSet, deleteWorkout } = useData();
  const { logs } = useCardio();
  const toast = useToast();
  const today = useToday();
  const [activity, setActivity] = useState(first);
  const [date, setDate] = useState(log?.date ?? today);
  const others = logs.filter((l) => l.workout.id !== log?.workout.id);
  const hint = suggestCardio(activity, others, date);
  const start = (a: CardioActivity) => {
    const s = suggestCardio(a, others, date);
    return { km: str(s.km), min: str(s.minutes), kg: str(s.kg) };
  };
  const [f, setF] = useState(() => (log ? { km: str(log.km), min: str(log.seconds && Math.round(log.seconds / 60)), kg: str(log.kg) } : start(first)));
  const km = parseNum(f.km) || null;
  const min = parseNum(f.min) || null;
  const kg = activity === "wandelen" ? parseNum(f.kg) || null : null;
  const valid = activity === "roeien" ? !!(min || km) : !!km;
  const both = activity === "wandelen" && furtherAndHeavier(logs, { id: log?.workout.id, date, km, kg });
  const seconds = min && Math.round(min * 60);

  const save = () => {
    const ex = cardioExercise(exercises, activity);
    if (!valid || !date) return toast.show(activity === "roeien" ? "Vul de tijd of de afstand in." : "Vul de afstand in.", "error");
    if (!ex) return toast.show(`De oefening ${CARDIO[activity].label} ontbreekt.`, "error");
    const id = log?.workout.id ?? crypto.randomUUID();
    if (log) updateWorkout(id, { workout_date: date });
    else createWorkout(date, { id, kind: "cardio", finished_at: new Date().toISOString() });
    saveSet({ ...log?.set, workout_id: id, exercise_id: ex.id, set_no: 1, distance_km: km, seconds, weight_kg: kg });
    haptic([10, 30, 10]);
    toast.show(log ? "Aangepast." : `${CARDIO[activity].label} genoteerd. Goed bezig!`);
    onClose();
  };

  return (
    <Sheet
      open onClose={onClose} title={log ? "Buitencardio aanpassen" : "Buitencardio noteren"}
      footer={
        <div className="flex gap-2">
          {log && (
            <button
              className="btn btn-ghost size-13 shrink-0 p-0 text-danger" aria-label="Verwijderen"
              onClick={() => {
                if (!confirm("Deze buitencardio verwijderen?")) return;
                deleteWorkout(log.workout.id);
                onClose();
              }}
            ><Trash2 className="size-4" /></button>
          )}
          <button className="btn btn-primary min-h-13 flex-1" onClick={save}><Check className="size-4" /> Opslaan</button>
        </div>
      }
    >
      <div className="space-y-4">
        {!log && <Segmented options={OPTIONS} value={activity} onChange={(a) => { setActivity(a); setF(start(a)); }} />}
        {!log && <p className="rounded-2xl bg-accent/10 px-3.5 py-3 text-sm text-accent-3">{hint.reason}</p>}
        <Field label="Afstand" group><Stepper big value={f.km} step={activity === "fietsen" ? 1 : 0.5} decimals suffix="km" label="Afstand in km" onChange={(v) => setF({ ...f, km: v })} /></Field>
        <div className={`grid gap-3 ${activity === "wandelen" ? "grid-cols-2" : ""}`}>
          <Field label="Tijd" group><Stepper full value={f.min} step={5} suffix="min" label="Tijd in minuten" onChange={(v) => setF({ ...f, min: v })} /></Field>
          {activity === "wandelen" && <Field label="Rugzak" group><Stepper full value={f.kg} step={1} decimals suffix="kg" label="Rugzak in kg" onChange={(v) => setF({ ...f, kg: v })} /></Field>}
        </div>
        {both && <p className="rounded-2xl border border-amber-400/25 bg-amber-400/10 px-3.5 py-3 text-sm text-amber-200">Dit is verder én zwaarder dan je vorige week liep. Kies liever één van de twee.</p>}
        <Field label="Datum"><input type="date" className="input" max={today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}

function MoveSheet({ plan, onClose }: { plan: CardioPlan; onClose: () => void }) {
  const data = useData();
  const today = useToday();
  const toast = useToast();
  const days = Array.from({ length: 7 }, (_, i) => addIsoDays(plan.week, i)).filter((d) => d >= today && d !== plan.date);
  const trainings = new Map(occurrences(data, plan.week, addIsoDays(plan.week, 6)).filter((o) => !o.skipped).map((o) => [o.date, o.template.name]));
  return (
    <Sheet open onClose={onClose} title={`${nameOf(plan.activity)} verplaatsen`}>
      <p className="mb-3 text-sm text-muted">Nu: {fmt(plan.date, "EEEE d MMMM")}. Naar welke dag?</p>
      {days.length === 0 && <p className="text-sm text-muted">Deze week zijn er geen andere dagen meer.</p>}
      <div className="grid grid-cols-2 gap-2">
        {days.map((d) => (
          <button
            key={d} className="min-h-14 rounded-2xl border border-line bg-surface-2 px-3 py-2 text-left active:scale-[0.97]"
            onClick={() => {
              data.saveCardioWeek(plan.week, { planned_date: d });
              toast.show(`${nameOf(plan.activity)} staat nu op ${fmt(d, "EEEE")}.`);
              onClose();
            }}
          >
            <span className="block text-sm font-semibold first-letter:uppercase">{d === today ? "Vandaag" : fmt(d, "EEEE d MMM")}</span>
            {trainings.has(d) && <span className="block text-xs text-amber-300">Ook {trainings.get(d)}</span>}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/** Buitencardio van deze week: wat, wanneer en hoe ver. Staat los van de krachttraining. */
export function OutdoorCardioCard() {
  const { exercises, cardioSchedule, cardioWeeks, saveCardioWeek } = useData();
  const today = useToday();
  const { logs, tests, plans } = useCardio();
  const [sheet, setSheet] = useState<"log" | "test" | "move" | null>(null);
  if (!cardioExercise(exercises, "wandelen")) return null;
  const thisWeek = plans.find((p) => p.week <= today && (p.done || p.logs.length));
  const next = plans.find((p) => !p.done);
  const testing = next?.activity === "conditietest";
  const activity: CardioActivity = !next || next.activity === "conditietest" ? "wandelen" : next.activity;
  const Icon = ICON[next?.activity ?? activity];
  const hint = suggestCardio(activity, logs, next && next.date > today ? next.date : today);
  const goal = [hint.km && `${fmtKg(hint.km)} km`, hint.kg && `${fmtKg(hint.kg)} kg rugzak`, hint.minutes && `± ${hint.minutes} min`].filter(Boolean).join(" · ");
  const swap = activity === "wandelen" ? "fietsen" : "wandelen";
  /** Test een week opschuiven; deze week dan gewoon wat er zonder test aan de beurt was. */
  const postpone = () => {
    if (!next) return;
    const usual = cardioPlans(cardioSchedule, cardioWeeks.filter((w) => w.activity !== "conditietest"), logs, today).find((p) => p.week === next.week)?.activity ?? "wandelen";
    haptic(8);
    saveCardioWeek(next.week, { activity: usual });
    saveCardioWeek(addIsoDays(next.week, 7), { activity: "conditietest" });
  };

  return (
    <section className="card card-pad mb-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="section-title">Buitencardio</h2>
          {next && (
            <>
              <p className="mt-1.5 font-display text-xl font-bold leading-tight">{nameOf(next.activity)}</p>
              <p className="mt-0.5 text-sm text-muted first-letter:uppercase">
                {next.date < today ? `Stond op ${fmt(next.date, "EEEE")}, kan deze week nog`
                  : `${next.date <= addIsoDays(today, 1) ? `${relativeDay(next.date, today)} · ` : ""}${fmt(next.date, "EEEE d MMMM")}`}
              </p>
            </>
          )}
        </div>
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent-3"><Icon className="size-5" /></span>
      </div>
      {next && (
        <div className="mt-3 rounded-2xl bg-surface-2 px-3.5 py-3">
          {(testing || goal) && <p className="font-semibold tabular">{testing ? `${TEST_KM} km · zonder rugzak` : goal}</p>}
          <p className="text-xs text-muted">{testing ? `Stevig wandelen, steeds dezelfde route${tests.at(-1)?.route ? `: ${tests.at(-1)!.route}` : ""}. Komt in plaats van je buitencardio.` : hint.reason}</p>
        </div>
      )}
      {thisWeek && <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-300"><Check className="size-3.5" /> Deze week gedaan: {[...thisWeek.logs.map((l) => CARDIO[l.activity].label.toLowerCase()), ...(tests.some((t) => t.date >= thisWeek.week && t.date <= addIsoDays(thisWeek.week, 6)) ? ["conditietest"] : [])].join(" en ")}</p>}
      {testing && <button onClick={() => setSheet("test")} className="btn btn-ghost mt-3 w-full py-3.5"><Timer className="size-4" /> Conditietest noteren</button>}
      <button onClick={() => setSheet("log")} className={`btn btn-ghost w-full py-3.5 ${testing ? "mt-2" : "mt-3"}`}><Plus className="size-4" /> Buitencardio noteren</button>
      {next && testing && (
        <div className="mt-1 grid grid-cols-2 gap-1 text-xs font-medium text-muted">
          <button onClick={postpone} className="flex min-h-11 items-center justify-center gap-1 hover:text-text"><ArrowLeftRight className="size-3.5" /> Week later</button>
          <button onClick={() => setSheet("move")} className="flex min-h-11 items-center justify-center gap-1 hover:text-text"><CalendarClock className="size-3.5" /> Andere dag</button>
        </div>
      )}
      {next && !testing && (
        <div className="mt-1 grid grid-cols-3 gap-1 text-xs font-medium text-muted">
          <button onClick={() => { haptic(8); saveCardioWeek(next.week, { activity: swap }); }} className="flex min-h-11 items-center justify-center gap-1 hover:text-text"><ArrowLeftRight className="size-3.5" /> {CARDIO[swap].label}</button>
          <button onClick={() => { haptic(8); saveCardioWeek(next.week, { activity: activity === "roeien" ? null : "roeien" }); }} className="flex min-h-11 items-center justify-center gap-1 hover:text-text">{activity === "roeien" ? "Toch naar buiten" : "Slecht weer?"}</button>
          <button onClick={() => setSheet("move")} className="flex min-h-11 items-center justify-center gap-1 hover:text-text"><CalendarClock className="size-3.5" /> Andere dag</button>
        </div>
      )}
      {sheet === "log" && <LogSheet activity={next && next.week <= today ? activity : thisWeek?.logs[0]?.activity ?? activity} onClose={() => setSheet(null)} />}
      {sheet === "test" && <TestSheet onClose={() => setSheet(null)} />}
      {sheet === "move" && next && <MoveSheet plan={next} onClose={() => setSheet(null)} />}
    </section>
  );
}

/** Eigen geschiedenis van buitencardio, met de afstand als hoofdgetal. */
export function OutdoorCardioHistory() {
  const { logs } = useCardio();
  const [choice, setChoice] = useState<CardioActivity | null>(null);
  const [edit, setEdit] = useState<CardioLog | null>(null);
  const [all, setAll] = useState(false);
  const records = useMemo(() => cardioRecords(logs), [logs]);
  if (!logs.length) return null;
  const shown = choice ?? logs[logs.length - 1].activity;
  const list = logs.filter((l) => l.activity === shown);
  const recent = list.filter((l) => l.km).slice(-12);
  const far = Math.max(0, ...list.map((l) => l.km ?? 0));
  const heavy = Math.max(0, ...list.map((l) => l.kg ?? 0));
  // lijn = verste afstand tot dan toe, ook van vóór de getoonde periode; die daalt nooit
  const record = recent.map((l) => Math.max(...list.filter((x) => x.date <= l.date).map((x) => x.km ?? 0)));
  const point = (l: CardioLog, value: number) => ({ label: fmt(l.date, "d/M"), value, tooltip: [fmt(l.date, "d MMM"), describeCardio(l)].filter(Boolean).join(" · ") });

  return (
    <section className="card card-pad">
      <h2 className="section-title mb-3">Buitencardio · afstand</h2>
      <Segmented options={OPTIONS.filter((o) => logs.some((l) => l.activity === o.value))} value={shown} onChange={setChoice} />
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div>
          <p className="font-display text-2xl font-bold tabular">{far ? fmtKg(far) : "–"} <span className="text-sm font-medium text-muted">km</span></p>
          <p className="text-xs text-faint">Verste {shown === "wandelen" ? "wandeling" : shown === "fietsen" ? "rit" : "keer"}</p>
        </div>
        {shown === "wandelen" && (
          <div>
            <p className="font-display text-2xl font-bold tabular">{heavy ? fmtKg(heavy) : "–"} <span className="text-sm font-medium text-muted">kg</span></p>
            <p className="text-xs text-faint">Zwaarste rugzak</p>
          </div>
        )}
      </div>
      {recent.length > 0 && (
        <div className="mt-4">
          <p className="mb-1 text-xs text-muted">Afstand in km · lijn = verste tot dan toe</p>
          <BarChart points={recent.map((l) => point(l, l.km!))} targets={record} unit="km" floor={5} />
          {shown === "wandelen" && heavy > 0 && (
            <>
              <p className="mb-1 mt-3 text-xs text-muted">Rugzak in kg</p>
              <BarChart points={recent.map((l) => point(l, l.kg ?? 0))} unit="kg" floor={5} height={96} />
            </>
          )}
        </div>
      )}
      <div className="mt-3 divide-y divide-line">
        {[...list].reverse().slice(0, all ? undefined : 5).map((l) => (
          <button key={l.workout.id} onClick={() => setEdit(l)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold tabular">
                {l.km ? `${fmtKg(l.km)} km` : CARDIO[l.activity].label}
                {records.get(l.workout.id)?.map((r) => <span key={r} className="ml-2 inline-block rounded-full bg-emerald-400/10 px-2 py-0.5 align-middle text-[10px] font-semibold text-emerald-300">{r}</span>)}
              </span>
              <span className="block truncate text-xs text-muted"><span className="inline-block first-letter:uppercase">{fmt(l.date, "EEEEEE d MMM")}</span>{describeCardio(l) && ` · ${describeCardio(l)}`}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-faint" />
          </button>
        ))}
      </div>
      {list.length > 5 && !all && <button onClick={() => setAll(true)} className="btn btn-ghost mt-2 w-full text-xs">Toon alle {list.length}</button>}
      {edit && <LogSheet log={edit} activity={edit.activity} onClose={() => setEdit(null)} />}
    </section>
  );
}
