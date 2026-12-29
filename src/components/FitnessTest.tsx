import { useMemo, useState } from "react";
import { Check, ChevronRight, Trash2 } from "lucide-react";
import { useData } from "../lib/store";
import { haptic, useToday } from "../lib/hooks";
import { fmt } from "../lib/dates";
import { compareTests, fitnessTests, fmtDuration, parseNum, TEST_KM, type FitnessTest } from "../lib/fitness";
import { LineChart } from "./Charts";
import { Sheet } from "./Sheet";
import { Stepper } from "./Stepper";
import { useToast } from "./Toast";
import { Field } from "./ui";

const useTests = () => {
  const { workouts, sets } = useData();
  return useMemo(() => fitnessTests(workouts, sets), [workouts, sets]);
};

/** Conditietest noteren of aanpassen: tijd over 2 km en hoe buiten adem je was. */
export function TestSheet({ test, onClose }: { test?: FitnessTest; onClose: () => void }) {
  const { exercises, createWorkout, updateWorkout, saveSet, deleteWorkout } = useData();
  const tests = useTests();
  const toast = useToast();
  const today = useToday();
  const [min, setMin] = useState(test ? String(Math.floor(test.seconds / 60)) : "");
  const [sec, setSec] = useState(test ? String(test.seconds % 60) : "0");
  const [breath, setBreath] = useState<number | null>(test?.breath ?? null);
  const [route, setRoute] = useState(test?.route ?? tests[tests.length - 1]?.route ?? "");
  const [date, setDate] = useState(test?.date ?? today);

  const save = () => {
    const ex = exercises.find((e) => e.name === "Conditietest");
    const seconds = Math.round((parseNum(min) ?? 0) * 60 + (parseNum(sec) ?? 0));
    if (!seconds || !breath || !date) return toast.show(!seconds ? "Vul je tijd in." : !breath ? "Kies hoe buiten adem je was." : "Kies een datum.", "error");
    if (!ex) return toast.show("De oefening Conditietest ontbreekt.", "error");
    const id = test?.workout.id ?? crypto.randomUUID();
    const notes = route.trim() || null;
    if (test) updateWorkout(id, { workout_date: date, notes });
    else createWorkout(date, { id, kind: "conditietest", finished_at: new Date().toISOString(), notes });
    saveSet({ ...test?.set, workout_id: id, exercise_id: ex.id, set_no: 1, distance_km: TEST_KM, seconds, level: breath });
    haptic([10, 30, 10]);
    toast.show(test ? "Aangepast." : "Conditietest genoteerd.");
    onClose();
  };

  return (
    <Sheet
      open onClose={onClose} title={test ? "Conditietest aanpassen" : "Conditietest"}
      footer={
        <div className="flex gap-2">
          {test && (
            <button
              className="btn btn-ghost size-13 shrink-0 p-0 text-danger" aria-label="Verwijderen"
              onClick={() => {
                if (!confirm("Deze conditietest verwijderen?")) return;
                deleteWorkout(test.workout.id);
                onClose();
              }}
            ><Trash2 className="size-4" /></button>
          )}
          <button className="btn btn-primary min-h-13 flex-1" onClick={save}><Check className="size-4" /> Opslaan</button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="rounded-2xl bg-accent/10 px-3.5 py-3 text-sm text-accent-3">{TEST_KM} km stevig wandelen, zonder rugzak en steeds dezelfde route. Zo kun je je tests eerlijk vergelijken.</p>
        <Field label="Tijd" group>
          <div className="grid grid-cols-2 gap-3">
            <Stepper full value={min} step={1} suffix="min" label="Minuten" onChange={setMin} />
            <Stepper full value={sec} step={5} suffix="sec" label="Seconden" onChange={(v) => setSec((parseNum(v) ?? 0) > 59 ? "59" : v)} />
          </div>
        </Field>
        <Field label="Hoe buiten adem was je?" group hint="1 = helemaal niet, 10 = ik kon niet meer">
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button
                key={n} type="button" aria-pressed={breath === n} onClick={() => { haptic(6); setBreath(n); }}
                className={`h-12 rounded-xl border font-semibold tabular ${breath === n ? "border-accent bg-accent/20 text-text" : "border-line bg-surface-2 text-muted"}`}
              >{n}</button>
            ))}
          </div>
        </Field>
        <Field label="Route"><input className="input" maxLength={120} placeholder="Zelfde route als vorige keer" value={route} onChange={(e) => setRoute(e.target.value)} /></Field>
        <Field label="Datum"><input type="date" className="input" max={today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}

/** Tests naast elkaar: tijd en hoe buiten adem, met het verschil met de vorige en de eerste. */
export function FitnessTestHistory() {
  const tests = useTests();
  const [edit, setEdit] = useState<FitnessTest | null>(null);
  if (!tests.length) return null;
  const last = tests[tests.length - 1];
  const breaths = tests.filter((t) => t.breath != null);
  const otherRoute = tests.length > 1 && last.route !== tests[tests.length - 2].route;
  return (
    <section className="card card-pad">
      <h2 className="section-title mb-3">Conditietest · {TEST_KM} km</h2>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <p className="font-display text-2xl font-bold tabular">{fmtDuration(last.seconds)}</p>
          <p className="text-xs text-faint">Laatste tijd</p>
        </div>
        <div>
          <p className="font-display text-2xl font-bold tabular">{last.breath ?? "–"}<span className="text-sm font-medium text-muted"> / 10</span></p>
          <p className="text-xs text-faint">Buiten adem</p>
        </div>
      </div>
      {tests.length === 1 ? (
        <p className="mt-3 text-sm text-muted">Dit is je startpunt. Over 4 weken vergelijk je hier je tweede test.</p>
      ) : (
        <div className="mt-3 space-y-1 rounded-2xl bg-surface-2 px-3.5 py-3 text-sm">
          <p><span className="text-muted">Vorige test: </span><span className="font-semibold">{compareTests(tests[tests.length - 2], last)}</span></p>
          {tests.length > 2 && <p><span className="text-muted">Eerste test: </span><span className="font-semibold">{compareTests(tests[0], last)}</span></p>}
          {otherRoute && <p className="text-xs text-amber-300">Let op: dit was een andere route dan de vorige keer.</p>}
        </div>
      )}
      {tests.length > 1 && (
        <div className="mt-4">
          <p className="mb-1 text-xs text-muted">Tijd · hoger in de grafiek is sneller</p>
          <LineChart invert points={tests.map((t) => ({ label: fmt(t.date, "d/M"), value: t.seconds, tooltip: fmt(t.date, "d MMM") }))} format={(v) => fmtDuration(v)} axisFormat={(v) => fmtDuration(Math.round(v))} />
          {breaths.length > 1 && (
            <>
              <p className="mb-1 mt-3 text-xs text-muted">Buiten adem · hoger in de grafiek is beter</p>
              <LineChart invert height={120} points={breaths.map((t) => ({ label: fmt(t.date, "d/M"), value: t.breath!, tooltip: fmt(t.date, "d MMM") }))} format={(v) => `${v} van 10`} />
            </>
          )}
        </div>
      )}
      <div className="mt-3 divide-y divide-line">
        {[...tests].reverse().map((t) => (
          <button key={t.workout.id} onClick={() => setEdit(t)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold tabular">{fmtDuration(t.seconds)}{t.breath != null && <span className="font-normal text-muted"> · buiten adem {t.breath}/10</span>}</span>
              <span className="block truncate text-xs text-muted"><span className="inline-block first-letter:uppercase">{fmt(t.date, "EEEEEE d MMM yyyy")}</span>{t.route && ` · ${t.route}`}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-faint" />
          </button>
        ))}
      </div>
      {edit && <TestSheet test={edit} onClose={() => setEdit(null)} />}
    </section>
  );
}
