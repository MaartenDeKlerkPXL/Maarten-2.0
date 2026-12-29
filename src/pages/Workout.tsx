import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, CloudOff, Flag, House, Trash2 } from "lucide-react";
import { useData } from "../lib/store";
import { navigate } from "../lib/router";
import { fmt, todayIso } from "../lib/dates";
import { haptic } from "../lib/hooks";
import { strengthWorkouts, workoutSteps } from "../lib/fitness";
import type { WorkoutExercise } from "../lib/types";
import { isSportHabit } from "../lib/useWeekly";
import { useToast } from "../components/Toast";
import { GuidedSteps } from "../components/GuidedWorkout";
import { RestBar, useRest, useWakeLock } from "../components/RestTimer";
import { PlaceBadge, useNextTraining } from "../components/TrainingPlan";
import { RulesButton } from "../components/TrainingRules";
import { WarmupBlock } from "../components/WarmupBlock";

/** Pas melden als iets echt blijft hangen, niet bij elke set even. */
function useStuck(waiting: number) {
  const [stuck, setStuck] = useState(false);
  const busy = waiting > 0;
  useEffect(() => {
    if (!busy) return setStuck(false);
    const t = window.setTimeout(() => setStuck(true), 3000);
    return () => window.clearTimeout(t);
  }, [busy]);
  return stuck;
}

export default function WorkoutPage({ id }: { id: string }) {
  const { workouts, exercises, sets, workoutExercises, templates, habits, waiting, updateWorkout, deleteWorkout, setHabitDone } = useData();
  const toast = useToast();
  const workout = workouts.find((w) => w.id === id);
  const { rest, start, extend, stop } = useRest(id);
  const stuck = useStuck(waiting);
  const { running, canGoHome, startHome } = useNextTraining();
  const isToday = workout?.workout_date === todayIso();
  useWakeLock(!!workout && isToday && !workout.finished_at);

  // oudere trainingen hebben geen klaargezette oefeningen: toon dan wat er gelogd is
  const looseIds = useRef(new Map<string, string>());
  const steps = useMemo(() => {
    const own = workoutExercises.filter((p) => p.workout_id === id);
    const planned = new Set(own.map((p) => p.exercise_id));
    const guided = new Set(exercises.filter((e) => e.grp !== "warmup" && e.grp !== "cardio").map((e) => e.id));
    const mine = sets.filter((s) => s.workout_id === id && guided.has(s.exercise_id) && !planned.has(s.exercise_id));
    const logged = [...new Set(mine.map((s) => s.exercise_id))].map((exercise_id, i): WorkoutExercise => {
      if (!looseIds.current.has(exercise_id)) looseIds.current.set(exercise_id, crypto.randomUUID());
      const timed = exercises.find((e) => e.id === exercise_id)?.kind === "time";
      return {
        id: looseIds.current.get(exercise_id)!, workout_id: id, exercise_id, replaces_id: null, sort: own.length + i + 1,
        sets: Math.min(10, mine.filter((s) => s.exercise_id === exercise_id).length), target_low: timed ? 20 : 8, target_high: timed ? 30 : 12, rest_seconds: 90, note: null,
        weight_kg: null, weight_choice: null, created_at: new Date().toISOString(),
      };
    });
    return workoutSteps([...own, ...logged], exercises, sets, id);
  }, [workoutExercises, exercises, sets, id]);

  if (!workout) {
    return (
      <div className="py-16 text-center">
        <p className="text-muted">Training niet gevonden.</p>
        <button onClick={() => navigate("/fitness")} className="btn btn-ghost mt-4">Terug naar Fitness</button>
      </div>
    );
  }
  const template = templates.find((t) => t.id === workout.template_id);
  const count = sets.filter((s) => s.workout_id === workout.id).length;
  const complete = steps.filter((s) => s.complete).length;
  const current = steps.findIndex((s) => !s.complete) + 1;
  const place = workout.kind === "thuis" ? "thuis" : "sportschool";
  // wat al gelogd is blijft zichtbaar, ook als het op deze plek niet kan
  const warmups = exercises.filter((e) => e.grp === "warmup" && ((e.active && (!e.place || e.place === place)) || sets.some((s) => s.workout_id === id && s.exercise_id === e.id)));

  const finish = () => {
    if (!count) return toast.show("Vink eerst iets af, dan kun je de training afronden.", "error");
    if (!workout.finished_at) updateWorkout(workout.id, { finished_at: new Date().toISOString() });
    // Sporten telt pas met minstens één kracht- of thuisoefening
    const real = strengthWorkouts([workout], sets, exercises).length > 0;
    const habit = habits.find(isSportHabit);
    if (real && habit) setHabitDone(habit.id, workout.workout_date);
    stop();
    haptic([20, 40, 60]);
    toast.show(real ? "Training opgeslagen 💪" : "Warming-up opgeslagen. Sporten telt pas mee met een oefening erbij.");
    navigate("/fitness");
  };

  return (
    <div className={`mx-auto max-w-2xl ${rest ? "pb-24" : ""}`}>
      <button onClick={() => navigate("/fitness")} className="-ml-1 mb-2 inline-flex min-h-11 items-center gap-0.5 text-sm font-medium text-accent-2">
        <ChevronLeft className="size-4" /> Fitness
      </button>
      <header className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight">{template?.name ?? (workout.kind === "thuis" ? "Thuistraining" : "Training")}</h1>
          <p className="mt-1 text-sm text-muted first-letter:uppercase">
            {isToday ? "vandaag" : fmt(workout.workout_date, "EEEE d MMMM")}
            {steps.length > 0 && ` · ${current ? `oefening ${current} van ${steps.length}` : `alle ${steps.length} oefeningen gedaan`}`}
          </p>
        </div>
        <div className="flex gap-2">
        <RulesButton />
        <button
          onClick={() => {
            if (count === 0 || confirm("Deze training verwijderen? Ook de afgevinkte sets gaan dan weg.")) {
              stop();
              deleteWorkout(workout.id);
              navigate("/fitness");
            }
          }}
          className="btn btn-ghost size-11 p-0 text-muted"
          aria-label="Training verwijderen"
        >
          <Trash2 className="size-4" />
        </button>
        </div>
      </header>
      {workout.kind === "thuis" && <div className="mb-4"><PlaceBadge place="thuis" /></div>}
      {steps.length > 0 && (
        <div className="mb-5 flex gap-1" role="progressbar" aria-label="Voortgang" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={complete}>
          {steps.map((s) => <span key={s.plan.id} className={`h-1.5 flex-1 rounded-full transition ${s.complete ? "bg-success" : s.done.length ? "bg-accent" : "bg-surface-3"}`} />)}
        </div>
      )}

      <div className="space-y-3">
        {warmups.length > 0 && <WarmupBlock workout={workout} options={warmups} minutes={template?.warmup_minutes || undefined} note={template?.warmup_note} />}
        {running?.id === workout.id && canGoHome && (
          <button onClick={() => startHome()} className="btn btn-ghost min-h-11 w-full text-muted"><House className="size-4" /> Toch thuis trainen</button>
        )}
        <GuidedSteps key={workout.kind} workout={workout} steps={steps} onRest={start} />
      </div>

      <button onClick={finish} className="btn btn-primary mt-6 w-full py-3.5 text-[15px]">
        <Flag className="size-4" /> Klaar
      </button>
      {stuck ? (
        <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-amber-300"><CloudOff className="size-3.5 shrink-0" /> Geen bereik. Alles staat op je telefoon en wordt later verstuurd.</p>
      ) : (
        <p className="mt-3 text-center text-xs text-faint">
          {steps.length > complete && complete > 0 ? "Niet alles gedaan? Klaar mag altijd: alleen afgevinkte sets tellen mee." : "Elke afgevinkte set wordt meteen bewaard."}
        </p>
      )}
      {rest && <RestBar rest={rest} onExtend={extend} onStop={stop} />}
    </div>
  );
}
