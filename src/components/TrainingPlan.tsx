import { useMemo, useState } from "react";
import { CalendarClock, CalendarDays, Dumbbell, House, Play } from "lucide-react";
import { useData } from "../lib/store";
import { useToday } from "../lib/hooks";
import { addIsoDays, fmt, relativeDay } from "../lib/dates";
import { describeTarget, missedInRow, nextTraining, plansFromTemplate, replacedByHome, strengthWorkouts, templateItems, type Occurrence, type TemplateItem } from "../lib/fitness";
import { navigate } from "../lib/router";
import type { WorkoutTemplate } from "../lib/types";
import { useRule } from "./TrainingRules";
import { TrainingSheet } from "./WeekPlan";

/** De eerstvolgende training volgens het weekschema, plus de training die vandaag al loopt. */
export function useNextTraining() {
  const data = useData();
  const { workouts, sets, exercises, workoutExercises, createWorkout, updateWorkout, saveWorkoutExercise, deleteWorkoutExercise } = data;
  const today = useToday();
  const { templates, templateExercises, trainingSchedule, trainingPeriods, plannedTrainings } = data;
  const { next, missed } = useMemo(
    () => {
      const plan = { templates, templateExercises, trainingSchedule, trainingPeriods, plannedTrainings };
      const done = strengthWorkouts(workouts, sets, exercises);
      return { next: nextTraining(plan, done, today), missed: missedInRow(plan, done, today) };
    },
    [templates, templateExercises, trainingSchedule, trainingPeriods, plannedTrainings, workouts, sets, exercises, today],
  );
  const running = [...workouts].reverse().find((w) => w.workout_date === today && !w.finished_at && (w.kind === "kracht" || w.kind === "thuis"));

  /** Ga verder met de training van vandaag, of begin de geplande (of een losse) training. */
  const start = (o: Occurrence | null) => {
    if (running) return navigate(`/fitness/training/${running.id}`);
    const id = crypto.randomUUID();
    const extra = o ? { template_id: o.template.id, plan_date: o.original, kind: o.template.place } : {};
    const items = o ? templateItems(data, exercises, o.template.id, o.original) : [];
    createWorkout(today, { id, ...extra, kind: o?.template.place === "thuis" ? "thuis" : "kracht" }, plansFromTemplate(items, id, new Date().toISOString(), () => crypto.randomUUID()));
    navigate(`/fitness/training/${id}`);
  };

  const homeTemplate = [...templates].sort((a, b) => a.sort - b.sort).find((t) => t.active && t.place === "thuis");
  const replaces = replacedByHome(next, today);
  /** Een lopende training mag nog naar thuis zolang er alleen een warming-up in zit. */
  const canGoHome = !running || (running.kind !== "thuis" && !strengthWorkouts([running], sets, exercises).length);

  /** Begin de thuistraining, in plaats van de training van vandaag of een gemiste training. */
  const startHome = (o: Occurrence | null = replaces) => {
    if (running && !canGoHome) return navigate(`/fitness/training/${running.id}`);
    const id = running?.id ?? crypto.randomUUID();
    const plan_date = running?.plan_date ?? o?.original ?? null;
    const fields = { kind: "thuis" as const, template_id: homeTemplate?.id ?? null, plan_date };
    const items = homeTemplate ? templateItems(data, exercises, homeTemplate.id, plan_date ?? today) : [];
    const plans = plansFromTemplate(items, id, new Date().toISOString(), () => crypto.randomUUID());
    if (running) {
      workoutExercises.filter((p) => p.workout_id === id).forEach((p) => deleteWorkoutExercise(p.id));
      updateWorkout(id, fields);
      plans.forEach(saveWorkoutExercise);
    } else createWorkout(today, { id, ...fields }, plans);
    navigate(`/fitness/training/${id}`);
  };
  return { next, missed, running, start, startHome, canGoHome, replaces };
}

export const warmupText = (t: WorkoutTemplate) => (t.warmup_minutes ? `${t.warmup_minutes} min ${t.warmup_note ?? "warming-up"}` : null);

export function PlaceBadge({ place }: { place: WorkoutTemplate["place"] }) {
  const Icon = place === "thuis" ? House : Dumbbell;
  return <span className="chip"><Icon className="size-3" /> {place === "thuis" ? "Thuis" : "Sportschool"}</span>;
}

/** Genummerde oefeningen met "3 × 8–12" rechts. */
export function ItemList({ items, template }: { items: TemplateItem[]; template: WorkoutTemplate }) {
  const warmup = warmupText(template);
  return (
    <ol className="space-y-2">
      {warmup && (
        <li className="flex items-baseline gap-3 text-sm text-muted">
          <span className="w-5 shrink-0 text-center text-xs text-faint">–</span>
          <span className="min-w-0 flex-1">Warming-up: {warmup}</span>
        </li>
      )}
      {items.map(({ row, exercise, sets }, i) => (
        <li key={row.id} className="flex items-baseline gap-3 text-sm">
          <span className="w-5 shrink-0 text-center text-xs font-bold tabular text-faint">{i + 1}</span>
          <span className="min-w-0 flex-1 font-medium">
            {exercise.name}
            {row.note && <span className="block text-xs font-normal text-faint">{row.note}</span>}
          </span>
          <span className="shrink-0 tabular text-muted">{sets} × {describeTarget(exercise, row)}</span>
        </li>
      ))}
    </ol>
  );
}

export function NextTrainingCard() {
  const data = useData();
  const { exercises, templates } = data;
  const today = useToday();
  const { next, missed, running, start, startHome, canGoHome, replaces } = useNextTraining();
  const [cannot, setCannot] = useState(false);
  const missRule = useRule("na_missen", "");
  const active = running && templates.find((t) => t.id === running.template_id);
  const template = running ? active : next?.template;
  const date = running ? running.plan_date ?? running.workout_date : next?.original;
  const items = template && date ? templateItems(data, exercises, template.id, date) : [];
  const late = !running && next && next.date < today;

  return (
    <section className="card card-pad mb-5" style={{ background: "radial-gradient(90% 120% at 0% 0%, #3b82f624, transparent 60%), var(--color-surface)" }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="section-title">{running ? "Bezig" : "Volgende training"}</h2>
          <p className="mt-1 font-display text-2xl font-bold tracking-tight">{running ? active?.name ?? "Losse training" : next?.template.name ?? "Niets gepland"}</p>
          {!running && next && (
            <p className="mt-0.5 text-sm text-muted first-letter:uppercase">
              {next.date <= today ? relativeDay(next.date, today) : next.date === addIsoDays(today, 1) ? `Morgen · ${fmt(next.date, "EEEE d MMMM")}` : fmt(next.date, "EEEE d MMMM")}
            </p>
          )}
        </div>
        {template && <PlaceBadge place={template.place} />}
      </div>
      {late && (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-amber-400/10 px-3 py-2 text-xs font-medium text-amber-300">
          <CalendarClock className="size-3.5 shrink-0" /> Nog in te halen {next.lastDay === today ? "vandaag" : `tot en met ${fmt(next.lastDay, "EEEE")}`}
        </p>
      )}
      {!running && next && missed > 0 && (
        <div className="mt-3 rounded-2xl border border-amber-400/25 bg-amber-400/10 px-3.5 py-3">
          <p className="font-semibold text-amber-200">{missed === 1 ? "De volgende sla je niet over." : "Deze gaat door, desnoods thuis."}</p>
          <p className="mt-0.5 text-xs text-amber-200/80">{missed === 1 ? "Je hebt één training gemist." : `Je hebt ${missed} trainingen achter elkaar gemist.`} {missRule}</p>
        </div>
      )}
      {!running && next?.moved && <p className="mt-2 text-xs text-faint">Verplaatst van {fmt(next.original, "EEEE d MMMM")}</p>}
      {template && items.length > 0 && <div className="mt-4"><ItemList items={items} template={template} /></div>}
      {!running && !next && (
        <p className="mt-2 text-sm text-muted">Er staat geen training klaar. Bekijk je schema of begin een losse training.</p>
      )}
      <div className="mt-5 flex gap-2">
        <button onClick={() => start(next)} className="btn btn-primary flex-1 py-3.5 text-[15px]">
          <Play className="size-4" fill="currentColor" /> {running ? "Verder" : next ? `Start ${next.template.name}` : "Start losse training"}
        </button>
        <button onClick={() => navigate("/fitness/schema")} className="btn btn-ghost py-3.5">
          <CalendarDays className="size-4" /> Schema
        </button>
      </div>
      {canGoHome && !(next === replaces && next?.template.place === "thuis") && (
        <button onClick={() => startHome()} className="btn btn-ghost mt-2 h-auto w-full py-3">
          <House className="size-4 shrink-0" />
          <span className="text-left leading-tight">
            Thuistraining
            <span className="block text-xs font-normal text-muted">
              {running ? "Toch thuis trainen" : replaces ? `In plaats van ${replaces.template.name}` : "Extra, naast je schema"}
            </span>
          </span>
        </button>
      )}
      {!running && next && (
        <div className="mt-1 grid grid-cols-2 gap-2 text-xs font-medium text-muted">
          <button onClick={() => setCannot(true)} className="min-h-11 hover:text-text">Lukt het niet?</button>
          <button onClick={() => start(null)} className="min-h-11 hover:text-text">Losse training</button>
        </div>
      )}
      {cannot && next && <TrainingSheet training={next} start="skip" onClose={() => setCannot(false)} />}
    </section>
  );
}
