import { addIsoDays, daysBetween, iso, isoDow, parseIso, weekStart } from "./dates";
import type {
  CardioActivity, CardioSchedule, CardioWeek, Exercise, PlannedTraining, PushupLog, Settings, TemplateExercise, TrainingPeriod, TrainingSchedule, Workout, WorkoutExercise, WorkoutSet,
  WorkoutTemplate,
} from "./types";

// ───────────── Pushups: rustig opbouwen naar het doel ─────────────
export interface PushupWeek {
  start: string;
  target: number;
  daysHit: number;
  daysCounted: number;
  promoted: boolean;
}

export interface PushupPlan {
  target: number;
  weekIndex: number;
  weeks: PushupWeek[];
  weeksToGoal: number;
  byDay: Map<string, number>;
}

/** Elke week waarin je het dagdoel ≥ 5 van de 7 dagen haalt, gaat het doel met `step` omhoog (max = goal). */
export function pushupPlan(settings: Settings, logs: PushupLog[], today: string): PushupPlan {
  const byDay = new Map<string, number>();
  for (const l of logs) byDay.set(l.log_date, (byDay.get(l.log_date) ?? 0) + l.reps);
  const startDate = settings.pushup_start_date > today ? today : settings.pushup_start_date;
  let target = Math.min(settings.pushup_start_target, settings.pushup_goal);
  const weeks: PushupWeek[] = [];
  let w = iso(weekStart(parseIso(startDate)));
  const thisWeek = iso(weekStart(parseIso(today)));
  while (w < thisWeek) {
    const days = Array.from({ length: 7 }, (_, i) => addIsoDays(w, i)).filter((d) => d >= startDate);
    const daysHit = days.filter((d) => (byDay.get(d) ?? 0) >= target).length;
    const needed = Math.ceil((days.length * 5) / 7);
    const promoted = daysHit >= needed && target < settings.pushup_goal;
    weeks.push({ start: w, target, daysHit, daysCounted: days.length, promoted });
    if (promoted) target = Math.min(settings.pushup_goal, target + settings.pushup_step);
    w = addIsoDays(w, 7);
  }
  weeks.push({ start: thisWeek, target, daysHit: 0, daysCounted: 0, promoted: false });
  const weeksToGoal = Math.max(0, Math.ceil((settings.pushup_goal - target) / Math.max(1, settings.pushup_step)));
  return { target, weekIndex: weeks.length, weeks, weeksToGoal, byDay };
}

/** Push-ups uit trainingen, in dezelfde vorm als losse invoer. Afgeleid, dus een aangepaste set telt vanzelf goed mee. */
export function trainingPushups(workouts: Workout[], sets: WorkoutSet[], exercises: Exercise[]): PushupLog[] {
  const counts = new Set(exercises.filter((e) => e.counts_as_pushups).map((e) => e.id));
  const date = new Map(workouts.map((w) => [w.id, w.workout_date]));
  return sets
    .filter((s) => counts.has(s.exercise_id) && s.reps && date.has(s.workout_id))
    .map((s) => ({ id: s.id, log_date: date.get(s.workout_id)!, reps: s.reps!, created_at: s.created_at }));
}

export function targetOn(plan: PushupPlan, date: string): number {
  const ws = iso(weekStart(parseIso(date)));
  return plan.weeks.find((w) => w.start === ws)?.target ?? plan.target;
}

// ───────────── Krachttraining ─────────────
/** "" → null (niet 0), "42,5" → 42.5 */
export const parseNum = (v: string) => {
  if (!v || !v.trim()) return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};


/** Volgend/vorig gewicht: op de gewichtsreeks van de machine, anders ± increment. */
export function stepWeight(ex: Exercise, current: number | null, dir: 1 | -1): number {
  const steps = (ex.weight_steps ?? []).map(Number).sort((a, b) => a - b);
  const w = current ?? 0;
  if (steps.length) {
    if (dir > 0) return steps.find((s) => s > w + 0.001) ?? steps[steps.length - 1];
    return [...steps].reverse().find((s) => s < w - 0.001) ?? steps[0];
  }
  const inc = Number(ex.increment_kg) || 2.5;
  return Math.max(0, Math.round((w + dir * inc) * 100) / 100);
}

export const fmtKg = (n: number | null | undefined) =>
  n == null ? "–" : `${Number(n).toLocaleString("nl-NL", { maximumFractionDigits: 1 })}`;

export const fmtDuration = (sec: number | null | undefined) => {
  if (!sec) return "–";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m}:${String(s).padStart(2, "0")}` : `${s}s`;
};

/** Epley: geschatte 1 herhaling maximum. */
export const e1rm = (kg: number, reps: number) => (reps <= 1 ? kg : kg * (1 + reps / 30));

export interface Session {
  workout: Workout;
  date: string;
  sets: WorkoutSet[];
  /** hoofdgetal om voortgang te volgen (hoger = beter, behalve bij 'assist') */
  metric: number | null;
  best: WorkoutSet | null;
  volume: number;
  /** klaargezette oefening van die dag (doel en gekozen gewicht); ontbreekt bij losse en oudere trainingen */
  plan?: WorkoutExercise;
}

export function metricOf(ex: Exercise, sets: WorkoutSet[]): { metric: number | null; best: WorkoutSet | null } {
  const valid = sets.filter((s) => (s.reps ?? 0) > 0 || (s.seconds ?? 0) > 0 || (s.distance_km ?? 0) > 0);
  if (!valid.length) return { metric: null, best: null };
  switch (ex.kind) {
    case "weight": {
      const best = valid.reduce((a, b) => (e1rm(b.weight_kg ?? 0, b.reps ?? 0) > e1rm(a.weight_kg ?? 0, a.reps ?? 0) ? b : a));
      return { metric: Math.round(e1rm(best.weight_kg ?? 0, best.reps ?? 0) * 10) / 10, best };
    }
    case "assist": {
      const withReps = valid.filter((s) => (s.reps ?? 0) >= 5);
      const pool = withReps.length ? withReps : valid;
      const best = pool.reduce((a, b) => ((b.weight_kg ?? 0) < (a.weight_kg ?? 0) ? b : a));
      return { metric: best.weight_kg ?? 0, best };
    }
    case "reps": {
      const best = valid.reduce((a, b) => ((b.reps ?? 0) > (a.reps ?? 0) ? b : a));
      return { metric: best.reps ?? 0, best };
    }
    case "time": {
      const best = valid.reduce((a, b) => ((b.seconds ?? 0) > (a.seconds ?? 0) ? b : a));
      return { metric: best.seconds ?? 0, best };
    }
    case "cardio": {
      const best = valid[0];
      // losse cardio: de afstand telt, niet hoe snel het ging
      if (ex.grp === "cardio") return { metric: best.distance_km ? Number(best.distance_km) : null, best };
      if (best.distance_km && best.seconds) return { metric: Math.round((best.distance_km / (best.seconds / 3600)) * 10) / 10, best };
      return { metric: best.level ?? null, best };
    }
  }
}

export function sessionsFor(ex: Exercise, workouts: Workout[], sets: WorkoutSet[], plans: WorkoutExercise[] = []): Session[] {
  const planOf = new Map(plans.filter((p) => p.exercise_id === ex.id).map((p) => [p.workout_id, p]));
  const byWorkout = new Map<string, WorkoutSet[]>();
  for (const s of sets) {
    if (s.exercise_id !== ex.id) continue;
    const list = byWorkout.get(s.workout_id) ?? [];
    list.push(s);
    byWorkout.set(s.workout_id, list);
  }
  return workouts
    .filter((w) => byWorkout.has(w.id))
    .map((w) => {
      const ss = byWorkout.get(w.id)!.sort((a, b) => a.set_no - b.set_no);
      const { metric, best } = metricOf(ex, ss);
      const volume = ss.reduce((n, s) => n + (s.weight_kg ?? 0) * (s.reps ?? 0), 0);
      return { workout: w, date: w.workout_date, sets: ss, metric, best, volume, plan: planOf.get(w.id) };
    })
    .filter((s) => s.metric != null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.workout.created_at.localeCompare(b.workout.created_at));
}

export const lowerIsBetter = (ex: Exercise) => ex.kind === "assist";

export function isImprovement(ex: Exercise, now: number, before: number) {
  return lowerIsBetter(ex) ? now < before : now > before;
}

export function describeSet(ex: Exercise, s: WorkoutSet | null): string {
  if (!s) return "–";
  switch (ex.kind) {
    case "weight":
      return `${fmtKg(s.weight_kg)} kg × ${s.reps ?? 0}`;
    case "assist":
      return `${fmtKg(s.weight_kg)} kg hulp × ${s.reps ?? 0}`;
    case "reps":
      return `${s.reps ?? 0} herhalingen`;
    case "time":
      return fmtDuration(s.seconds);
    case "cardio": {
      const parts = [fmtDuration(s.seconds)];
      if (s.distance_km) parts.push(`${fmtKg(s.distance_km)} km`);
      if (s.level) parts.push(`niveau ${s.level}`);
      return parts.join(" · ");
    }
  }
}

export function describeSession(ex: Exercise, sets: WorkoutSet[]): string {
  if (!sets.length) return "–";
  if (ex.kind === "cardio" || ex.kind === "time") return sets.map((s) => describeSet(ex, s)).join(", ");
  const same = sets.every((s) => s.weight_kg === sets[0].weight_kg && s.reps === sets[0].reps);
  if (same) {
    const s = sets[0];
    if (ex.kind === "reps") return `${sets.length} × ${s.reps}`;
    return `${sets.length} × ${s.reps} @ ${fmtKg(s.weight_kg)} kg${ex.kind === "assist" ? " hulp" : ""}`;
  }
  if (ex.kind === "reps") return sets.map((s) => s.reps).join(" / ");
  return sets.map((s) => `${fmtKg(s.weight_kg)}×${s.reps}`).join(", ");
}

export const REP_LOW = 8;
export const REP_HIGH = 12;

export interface Range {
  low: number | null;
  high: number | null;
}

export interface Suggestion {
  text: string;
  /** korte reden, los van het gewicht of doel zelf */
  reason: string;
  weight?: number | null;
  reps?: number | null;
  seconds?: number | null;
}

/** Werkgewicht van een sessie: het gewicht dat je "vanaf nu" koos, anders het zwaarste (bij hulp: het lichtste). */
export function workWeight(ex: Exercise, s: Session): number {
  if (s.plan?.weight_choice === "vanaf_nu" && s.plan.weight_kg != null) return Number(s.plan.weight_kg);
  const all = s.sets.map((x) => Number(x.weight_kg ?? 0));
  return ex.kind === "assist" ? Math.min(...all) : Math.max(...all);
}

/** De sets op het werkgewicht; daarop beoordelen we of het ging. */
function workSets(ex: Exercise, s: Session): WorkoutSet[] {
  const w = workWeight(ex, s);
  const at = s.sets.filter((x) => Number(x.weight_kg ?? 0) === w);
  return at.length ? at : s.sets;
}

const failed = (ex: Exercise, s: Session, low: number) => workSets(ex, s).some((x) => (x.reps ?? 0) < low);

/** Progressive overload: wat probeer je vandaag? */
export function suggestNext(ex: Exercise, last: Session | undefined, range: Range = { low: REP_LOW, high: REP_HIGH }): Suggestion | null {
  if (!last) return null;
  const low = range.low ?? REP_LOW;
  const high = range.high ?? REP_HIGH;
  const sets = workSets(ex, last);
  const top = workWeight(ex, last);
  // alle geplande sets gedaan én vol: pas dan een stap verder
  const complete = !last.plan || last.sets.length >= last.plan.sets;
  const allHigh = complete && sets.every((s) => (s.reps ?? 0) >= high);
  const worst = Math.min(...sets.map((s) => s.reps ?? 0));
  const inc = Number(ex.increment_kg) || 2.5;
  const before = `Vorige keer ${describeSession(ex, last.sets)}.`;
  switch (ex.kind) {
    case "weight": {
      const heavier = stepWeight(ex, top, 1);
      if (allHigh && heavier > top) {
        return { text: `Zwaarder: ${fmtKg(heavier)} kg × ${low}–${high}`, reason: `Vorige keer haalde je alle sets van ${high} op ${fmtKg(top)} kg.`, weight: heavier, reps: low };
      }
      if (allHigh) return { text: `${fmtKg(top)} kg is het maximum: probeer meer herhalingen`, reason: "Dit is het zwaarste gewicht. Probeer meer herhalingen.", weight: top, reps: high };
      if (worst >= high) return { text: `Blijf op ${fmtKg(top)} kg en doe alle sets`, reason: `Vorige keer deed je ${last.sets.length} van de ${last.plan!.sets} sets. Eerst alle sets op ${fmtKg(top)} kg.`, weight: top, reps: high };
      if (worst < low) return { text: `Blijf op ${fmtKg(top)} kg en haal ${low}+ herhalingen`, reason: `Vorige keer haalde je niet elke set ${low}. Eerst overal ${low} herhalingen.`, weight: top, reps: low };
      return { text: `${fmtKg(top)} kg: probeer +1 herhaling per set`, reason: `${before} Probeer 1 herhaling meer.`, weight: top, reps: Math.min(high, worst + 1) };
    }
    case "assist": {
      const less = Math.max(0, top - inc);
      if (allHigh) return { text: `Minder hulp: ${fmtKg(less)} kg × ${low}–${high}`, reason: `Vorige keer haalde je alle sets van ${high}. Nu met minder hulp.`, weight: less, reps: low };
      return { text: `${fmtKg(top)} kg hulp: probeer +1 herhaling per set`, reason: `${before} Probeer 1 herhaling meer.`, weight: top, reps: Math.min(high, worst + 1) };
    }
    case "reps": {
      // zonder vast doel (bv. push-ups): beste set + 1. Met doel: rustig naar de bovengrens.
      const goal = range.high == null ? (last.best?.reps ?? 0) + 1 : Math.max(low, Math.min(high, worst + 1));
      if (range.high != null && worst >= high) return { text: `Doel gehaald: houd ${high} herhalingen vast`, reason: `Vorige keer haalde je overal ${high}. Houd dit netjes vast.`, reps: high };
      return { text: `Doel: ${goal} herhalingen`, reason: before, reps: goal };
    }
    case "time": {
      const goal = Math.min(...last.sets.map((s) => s.seconds ?? 0)) + 5;
      return { text: `Doel: ${fmtDuration(goal)} volhouden`, reason: `${before} Probeer 5 seconden langer.`, seconds: goal };
    }
    case "cardio": {
      const b = last.best;
      if (b?.distance_km && b.seconds) {
        const goal = Math.round((b.distance_km + 0.1) * 10) / 10;
        return { text: `Doel: ${fmtKg(goal)} km in ${fmtDuration(b.seconds)}`, reason: before, seconds: b.seconds };
      }
      if (b?.level) return { text: `Doel: niveau ${b.level + 1} of langer volhouden`, reason: before, seconds: b.seconds };
      return null;
    }
  }
}

export const BREAK_DAYS = 14;
const FIRST_TIME = "Begin licht en zoek een gewicht waarmee je 10 herhalingen haalt en er nog 2 over hebt.";

/**
 * Advies voor vandaag: suggestNext plus de regels om terug te schakelen.
 * Eén stap lichter na een pauze van meer dan 14 dagen, of als je twee keer achter elkaar de ondergrens niet haalde.
 * Sessies met een gewicht voor "alleen vandaag" tellen niet mee voor het gewicht, wel voor hoe lang geleden het was.
 */
export function advise(ex: Exercise, history: Session[], range: Range, today: string): Suggestion {
  const counted = history.filter((s) => s.plan?.weight_choice !== "vandaag");
  const last = counted[counted.length - 1];
  const prev = counted[counted.length - 2];
  const low = range.low ?? REP_LOW;
  if (!last) {
    if (ex.kind === "weight" || ex.kind === "assist") return { text: FIRST_TIME, reason: FIRST_TIME, weight: null, reps: 10 };
    if (ex.kind === "time") return { text: "Eerste keer", reason: "Eerste keer: begin rustig en stop als je houding verslapt.", seconds: range.low ?? 20 };
    if (ex.kind === "reps") return { text: "Eerste keer", reason: "Eerste keer: stop als je er nog ongeveer 2 goed zou kunnen.", reps: range.low ?? REP_LOW };
    return { text: "Eerste keer", reason: "Eerste keer: kies een rustig tempo.", seconds: 600 };
  }
  const next = suggestNext(ex, last, range) ?? { text: "", reason: `Vorige keer ${describeSession(ex, last.sets)}.`, seconds: last.best?.seconds ?? null };
  const pause = daysBetween(history[history.length - 1].date, today);
  const long = pause > BREAK_DAYS;

  if (ex.kind === "weight" || ex.kind === "assist") {
    const top = workWeight(ex, last);
    const stuck = !!prev && failed(ex, last, low) && failed(ex, prev, low) && (ex.kind === "assist" ? workWeight(ex, prev) >= top : workWeight(ex, prev) <= top);
    if (!long && !stuck) return next;
    const lighter = ex.kind === "assist" ? top + (Number(ex.increment_kg) || 2.5) : stepWeight(ex, top, -1);
    const why = long ? `Je deed dit ${pause} dagen niet` : `Twee keer achter elkaar haalde je de ${low} niet`;
    const reason = lighter === top ? `${why}. Dit is al het lichtste gewicht: doe het rustig aan.` : `${why}, dus één stap lichter dan ${fmtKg(top)} kg.`;
    return { text: `${fmtKg(lighter)} kg × ${low}`, reason, weight: lighter, reps: low };
  }
  if (!long) return next;
  // zonder gewicht: na een pauze herhalen in plaats van ophogen
  const reason = `Je deed dit ${pause} dagen niet. Herhaal wat je toen haalde.`;
  if (ex.kind === "time") return { ...next, reason, seconds: Math.min(...last.sets.map((s) => s.seconds ?? 0)) };
  if (ex.kind === "reps") return { ...next, reason, reps: Math.max(1, Math.min(...last.sets.map((s) => s.reps ?? 0))) };
  return { ...next, reason };
}

export function weekKey(date: string) {
  return iso(weekStart(parseIso(date)));
}

export const daysAgo = (date: string, today: string) => {
  const d = daysBetween(date, today);
  return d === 0 ? "vandaag" : d === 1 ? "gisteren" : `${d} dagen geleden`;
};

// ───────────── Trainingsplan ─────────────
export interface TrainingPlan {
  templates: WorkoutTemplate[];
  templateExercises: TemplateExercise[];
  trainingSchedule: TrainingSchedule[];
  trainingPeriods: TrainingPeriod[];
  plannedTrainings: PlannedTraining[];
}

export interface Occurrence {
  /** dag volgens het weekschema: hoort bij de training, ook als die verplaatst is */
  original: string;
  /** dag waarop hij nu gepland staat */
  date: string;
  /** laatste dag waarop je hem nog kunt inhalen */
  lastDay: string;
  template: WorkoutTemplate;
  moved: boolean;
  skipped: boolean;
  reason: string | null;
}

const validOn = (r: { valid_from: string | null; valid_until: string | null }, date: string) =>
  (!r.valid_from || r.valid_from <= date) && (!r.valid_until || date <= r.valid_until);

/** Eerstvolgende datum ná `date` op deze weekdag (1 = maandag). */
export function nextWeekday(date: string, weekday: number): string {
  return addIsoDays(date, ((weekday - isoDow(parseIso(date)) + 6) % 7) + 1);
}

export const periodOn = (periods: TrainingPeriod[], date: string): TrainingPeriod | null => periods.find((p) => validOn(p, date)) ?? null;

/** Alle trainingen die tussen `from` en `to` gepland staan: weekschema plus afwijkingen (verplaatst, extra, overgeslagen). */
export function occurrences(plan: TrainingPlan, from: string, to: string): Occurrence[] {
  const templates = new Map(plan.templates.map((t) => [t.id, t]));
  const overrides = new Map(plan.plannedTrainings.map((p) => [p.original_date, p]));
  // ruimer zoeken: een training kan van buiten deze periode hierheen verplaatst zijn
  const start = addIsoDays(from, -31);
  const end = addIsoDays(to, 31);
  const days = new Map<string, TrainingSchedule | null>();
  for (let d = start; d <= end; d = addIsoDays(d, 1)) {
    const slot = plan.trainingSchedule.find((s) => s.weekday === isoDow(parseIso(d)) && validOn(s, d));
    if (slot) days.set(d, slot);
  }
  for (const d of overrides.keys()) if (d >= start && d <= end && !days.has(d)) days.set(d, null);

  const out: Occurrence[] = [];
  for (const [original, slot] of days) {
    const o = overrides.get(original);
    const template = templates.get(o?.template_id ?? slot?.template_id ?? "");
    if (!template) continue;
    const date = o?.planned_date ?? original;
    if (date < from || date > to) continue;
    const fallback = slot?.fallback_weekday ? nextWeekday(original, slot.fallback_weekday) : null;
    out.push({
      original, date, template,
      lastDay: fallback && fallback > date ? fallback : date,
      moved: date !== original,
      skipped: o?.status === "overgeslagen",
      reason: o?.reason ?? null,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.original.localeCompare(b.original));
}

/** Trainingen met minstens één kracht-, core- of thuisoefening (een warming-up of losse cardio telt niet). */
export function strengthWorkouts(workouts: Workout[], sets: WorkoutSet[], exercises: Exercise[]): Workout[] {
  const strength = new Set(exercises.filter((e) => e.grp !== "warmup" && e.grp !== "cardio").map((e) => e.id));
  const ids = new Set(sets.filter((s) => strength.has(s.exercise_id)).map((s) => s.workout_id));
  return workouts.filter((w) => ids.has(w.id));
}

/** Gedaan = er is een krachttraining bij deze geplande dag gelogd. Losse trainingen tellen als ze op de geplande dag zelf zijn gedaan. */
export const isDone = (o: Occurrence, done: Workout[]) =>
  done.some((w) => (w.plan_date ? w.plan_date === o.original : w.workout_date === o.date));

/** De training die nu aan de beurt is: de eerste die nog open staat en nog kan (gepland of in te halen). */
export function nextTraining(plan: TrainingPlan, done: Workout[], today: string): Occurrence | null {
  return occurrences(plan, addIsoDays(today, -7), addIsoDays(today, 60)).find((o) => !o.skipped && o.lastDay >= today && !isDone(o, done)) ?? null;
}

// ───────────── Overslaan, weekdoel en streak ─────────────
export const SKIP_REASONS = [
  { value: "ziek", label: "Ziek", excused: true },
  { value: "geblesseerd", label: "Geblesseerd", excused: true },
  { value: "vakantie", label: "Vakantie", excused: true },
  { value: "werk", label: "Werk", excused: false },
  { value: "iets anders", label: "Iets anders", excused: false },
] as const;
/** Ziek, geblesseerd of vakantie: geen overtreding en geen gebroken reeks. */
export const isExcused = (o: Occurrence) => o.skipped && SKIP_REASONS.some((r) => r.excused && r.value === o.reason);

export type OccurrenceStatus = "gedaan" | "vrij" | "overgeslagen" | "gemist" | "inhalen" | "vandaag" | "gepland";
export function occurrenceStatus(o: Occurrence, done: Workout[], today: string): OccurrenceStatus {
  if (isDone(o, done)) return "gedaan";
  if (o.skipped) return isExcused(o) ? "vrij" : "overgeslagen";
  if (o.date === today) return "vandaag";
  if (o.date > today) return "gepland";
  return o.lastDay >= today ? "inhalen" : "gemist";
}

/** Hoeveel trainingen je tot nu toe achter elkaar hebt gemist. Ziek zijn telt niet mee, en een latere training zet hem op 0. */
export function missedInRow(plan: TrainingPlan, done: Workout[], today: string): number {
  let n = 0;
  for (const o of occurrences(plan, addIsoDays(today, -60), addIsoDays(today, 14)).reverse()) {
    const status = occurrenceStatus(o, done, today);
    if (status === "vrij" || status === "gepland" || status === "vandaag" || status === "inhalen") continue;
    if (status === "gedaan" || done.some((w) => w.workout_date > o.date)) break;
    n++;
  }
  return n;
}

/** Eén keer gesport, met de week (maandag) waarvoor het telt: een ingehaalde training hoort bij de week waarin hij gepland stond. */
export interface TrainingUnit {
  date: string;
  week: string;
}
export const trainingUnits = (done: Workout[]): TrainingUnit[] =>
  done.map((w) => ({ date: w.workout_date, week: weekKey(w.plan_date ?? w.workout_date) }));

/** Hetzelfde voor de afgevinkte dagen van de gewoonte Sporten. */
export function habitUnits(dates: Iterable<string>, done: Workout[]): TrainingUnit[] {
  const byDate = new Map<string, Set<string>>();
  for (const u of trainingUnits(done)) byDate.set(u.date, (byDate.get(u.date) ?? new Set()).add(u.week));
  return [...dates].flatMap((date) => [...(byDate.get(date) ?? [weekKey(date)])].map((week) => ({ date, week })));
}

/** Weekdoel dat in deze week gold; buiten de periodes geldt `fallback`. */
export const weekGoal = (periods: TrainingPeriod[], week: string, fallback: number) => periodOn(periods, addIsoDays(week, 6))?.week_goal ?? fallback;

export interface WeekResult {
  week: string;
  goal: number;
  count: number;
  /** vrij = ziek, geblesseerd of vakantie: telt niet mee · bezig = kan nog gehaald worden */
  status: "gehaald" | "vrij" | "bezig" | "gemist";
}

/** Resultaat per week, van de eerste training tot en met deze week. */
export function weekResults(plan: TrainingPlan, done: Workout[], units: TrainingUnit[], today: string, fallback: number): WeekResult[] {
  const now = weekKey(today);
  const counts = new Map<string, number>();
  for (const u of units) counts.set(u.week, (counts.get(u.week) ?? 0) + 1);
  const first = [...counts.keys(), now].sort()[0];
  const planned = new Map<string, Occurrence[]>();
  for (const o of occurrences(plan, first, addIsoDays(now, 28))) {
    const k = weekKey(o.original);
    planned.set(k, [...(planned.get(k) ?? []), o]);
  }
  const out: WeekResult[] = [];
  for (let week = first; week <= now; week = addIsoDays(week, 7)) {
    const goal = weekGoal(plan.trainingPeriods, week, fallback);
    const count = counts.get(week) ?? 0;
    const list = planned.get(week) ?? [];
    // zondag gemist maar maandag nog in te halen: de week is nog niet voorbij
    const open = week === now || list.some((o) => !o.skipped && o.lastDay >= today && !isDone(o, done));
    const status = count >= goal ? "gehaald" : list.some(isExcused) ? "vrij" : open ? "bezig" : "gemist";
    out.push({ week, goal, count, status });
  }
  return out;
}

/** Weken achter elkaar met het weekdoel gehaald. Een vrije of nog lopende week telt niet mee en breekt niets. */
export function weekStreak(results: WeekResult[]): number {
  let n = 0;
  for (const r of [...results].reverse()) {
    if (r.status === "gemist") break;
    if (r.status === "gehaald") n++;
  }
  return n;
}

/** De training die een thuistraining van vandaag vervangt: die van vandaag, of een gemiste die nog in te halen is. */
export const replacedByHome = (next: Occurrence | null, today: string) => (next && next.date <= today ? next : null);

export interface TemplateItem {
  row: TemplateExercise;
  exercise: Exercise;
  /** aantal sets op deze datum, met het maximum van de periode erin verwerkt */
  sets: number;
}

/** De oefeningen van een sjabloon zoals ze op `date` gelden, in volgorde. */
export function templateItems(plan: TrainingPlan, exercises: Exercise[], templateId: string, date: string): TemplateItem[] {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const max = periodOn(plan.trainingPeriods, date)?.max_sets ?? Infinity;
  return plan.templateExercises
    .filter((r) => r.template_id === templateId && validOn(r, date) && byId.has(r.exercise_id))
    .sort((a, b) => a.sort - b.sort)
    .map((row) => ({ row, exercise: byId.get(row.exercise_id)!, sets: Math.min(row.sets, max) }));
}

/** "8–12", "20–30 sec", of "max" als er geen vast aantal is. */
export function describeTarget(ex: Exercise, row: Pick<TemplateExercise, "target_low" | "target_high">): string {
  const lo = row.target_low ?? row.target_high;
  const hi = row.target_high ?? row.target_low;
  if (lo == null || hi == null) return "max";
  return `${lo === hi ? lo : `${lo}–${hi}`}${ex.kind === "time" ? " sec" : ""}`;
}

// ───────────── Tijdens een training ─────────────
export interface Step {
  plan: WorkoutExercise;
  exercise: Exercise;
  /** afgevinkte sets, op volgorde */
  done: WorkoutSet[];
  complete: boolean;
}

/** De klaargezette oefeningen van een training met wat er al is afgevinkt. */
export function workoutSteps(plans: WorkoutExercise[], exercises: Exercise[], sets: WorkoutSet[], workoutId: string): Step[] {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  return plans
    .filter((p) => p.workout_id === workoutId && byId.has(p.exercise_id))
    .sort((a, b) => a.sort - b.sort)
    .map((plan) => {
      const done = sets.filter((s) => s.workout_id === workoutId && s.exercise_id === plan.exercise_id).sort((a, b) => a.set_no - b.set_no);
      return { plan, exercise: byId.get(plan.exercise_id)!, done, complete: done.length >= plan.sets };
    });
}

/** Sjabloon → klaargezette oefeningen voor deze training. */
export const plansFromTemplate = (items: TemplateItem[], workoutId: string, now: string, newId: () => string): WorkoutExercise[] =>
  items.map(({ row, exercise, sets }, i) => ({
    id: newId(), workout_id: workoutId, exercise_id: exercise.id, replaces_id: null, sort: i + 1, sets,
    target_low: row.target_low, target_high: row.target_high, rest_seconds: row.rest_seconds, note: row.note,
    weight_kg: null, weight_choice: null, created_at: now,
  }));

// ───────────── Buitencardio ─────────────
export const CARDIO: Record<CardioActivity, { label: string; exercise: string }> = {
  wandelen: { label: "Wandelen", exercise: "wandelen met rugzak" },
  fietsen: { label: "Fietsen", exercise: "buiten fietsen" },
  roeien: { label: "Roeien", exercise: "roeien" },
};
export const cardioExercise = (exercises: Exercise[], a: CardioActivity) =>
  exercises.find((e) => e.grp === "cardio" && e.name.toLowerCase() === CARDIO[a].exercise);

export interface CardioLog {
  workout: Workout;
  set: WorkoutSet;
  activity: CardioActivity;
  date: string;
  km: number | null;
  seconds: number | null;
  /** gewicht van de rugzak */
  kg: number | null;
}

const numOrNull = (v: number | null) => (v == null ? null : Number(v));

/** Alle gelogde buitencardio, oudste eerst. */
export function cardioLogs(workouts: Workout[], sets: WorkoutSet[], exercises: Exercise[]): CardioLog[] {
  const activity = new Map<string, CardioActivity>();
  for (const a of Object.keys(CARDIO) as CardioActivity[]) {
    const ex = cardioExercise(exercises, a);
    if (ex) activity.set(ex.id, a);
  }
  const byWorkout = new Map(workouts.filter((w) => w.kind === "cardio").map((w) => [w.id, w]));
  return sets
    .filter((s) => byWorkout.has(s.workout_id) && activity.has(s.exercise_id))
    .map((set) => {
      const workout = byWorkout.get(set.workout_id)!;
      return {
        workout, set, activity: activity.get(set.exercise_id)!, date: workout.workout_date,
        km: numOrNull(set.distance_km), seconds: numOrNull(set.seconds), kg: numOrNull(set.weight_kg),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.workout.created_at.localeCompare(b.workout.created_at));
}

export interface CardioPlan {
  week: string;
  date: string;
  activity: CardioActivity | "conditietest";
  moved: boolean;
  done: boolean;
  /** buitencardio die week, zonder de test */
  logs: CardioLog[];
}

/** Elke 4 weken een conditietest, geteld vanaf de week van de eerste. */
export const isTestWeek = (start: string | null, week: string) => {
  const n = start ? daysBetween(weekKey(start), week) / 7 : -1;
  return n >= 0 && n % 4 === 0;
};

/**
 * Buitencardio per week vanaf deze week: om en om wandelen en fietsen, tenzij je geruild hebt.
 * Roeien schuift de beurt door. De conditietest neemt eens per 4 weken de plek in en verandert de volgorde niet.
 */
export function cardioPlans(
  schedule: CardioSchedule[], overrides: CardioWeek[], logs: CardioLog[], today: string,
  test: { start: string | null; dates: string[] } = { start: null, dates: [] }, weeks = 6,
): CardioPlan[] {
  const now = weekKey(today);
  let last = [...logs].reverse().find((l) => l.activity !== "roeien" && l.date < now)?.activity ?? null;
  const out: CardioPlan[] = [];
  for (let i = 0; i < weeks; i++) {
    const week = addIsoDays(now, i * 7);
    const own = overrides.find((o) => o.week_start === week);
    const done = logs.filter((l) => weekKey(l.date) === week);
    const outside = [...done].reverse().find((l) => l.activity !== "roeien");
    const slot = schedule.find((s) => validOn(s, addIsoDays(week, s.weekday - 1)));
    const usual = slot ? addIsoDays(week, slot.weekday - 1) : null;
    const date = own?.planned_date ?? usual;
    const tested = test.dates.some((d) => weekKey(d) === week);
    const testing = own?.activity ? own.activity === "conditietest" : isTestWeek(test.start, week);
    const activity = testing || (tested && !done.length) ? "conditietest" : done[done.length - 1]?.activity ?? own?.activity ?? (last === "wandelen" ? "fietsen" : "wandelen");
    if (date) out.push({ week, date, activity, moved: !!usual && date !== usual, done: tested || (!testing && done.length > 0), logs: done });
    if (outside) last = outside.activity;
    else if (date && !done.length && activity !== "roeien" && activity !== "conditietest") last = activity;
  }
  return out;
}

const WALK_MAX_KM = 8;
const RIDE_MAX_KM = 25;
const PACK_STEPS = [5, 7, 9, 10];
/** Na zes weken niet gedaan eerst herhalen. Om en om met een test ertussen zit je normaal onder de vier. */
const CARDIO_BREAK_DAYS = 42;

export interface CardioSuggestion {
  km: number | null;
  kg: number | null;
  minutes: number | null;
  reason: string;
}

/** Voorstel voor de volgende keer: verder óf zwaarder, nooit allebei, en hooguit één stap per week. */
export function suggestCardio(activity: CardioActivity, all: CardioLog[], date: string): CardioSuggestion {
  const logs = all.filter((l) => l.activity === activity && l.date <= date);
  const last = logs[logs.length - 1];
  const walk = activity === "wandelen";
  const talk = "in een tempo waarin je nog kunt praten";
  if (activity === "roeien") return { km: last?.km ?? null, kg: null, minutes: last?.seconds ? Math.round(last.seconds / 60) : null, reason: `Voor slecht weer: rustig roeien in de sportschool, ${talk}.` };
  if (!last?.km) return { km: null, kg: walk ? PACK_STEPS[0] : null, minutes: 45, reason: `Begin met ongeveer 45 minuten, ${talk}.` };

  const make = (km: number, kg: number | null, reason: string): CardioSuggestion => ({
    km: Math.round(km * 10) / 10, kg, reason,
    minutes: last.seconds ? Math.max(5, Math.round((km * last.seconds) / 60 / last.km! / 5) * 5) : null,
  });
  const kg = walk ? last.kg ?? 0 : null;
  if (weekKey(last.date) === weekKey(date)) return make(last.km, kg, "Deze week al gedaan. Houd het gelijk, volgende week weer een stap.");
  if (daysBetween(last.date, date) > CARDIO_BREAK_DAYS) return make(last.km, kg, "Dit is langer dan zes weken geleden. Herhaal eerst je vorige keer.");

  // één mindere dag zet je niet terug: ga uit van je verste keer van de laatste weken met minstens dit gewicht
  const best = Math.max(...logs.filter((l) => daysBetween(l.date, date) <= CARDIO_BREAK_DAYS && (l.kg ?? 0) >= (kg ?? 0)).map((l) => l.km ?? 0));
  if (!walk) return best < RIDE_MAX_KM ? make(Math.min(RIDE_MAX_KM, best + 2), null, "Een stukje verder dan je verste rit.") : make(RIDE_MAX_KM, null, `Je zit op ${RIDE_MAX_KM} km. Zo houden.`);
  if (kg! < PACK_STEPS[0]) return make(last.km, PACK_STEPS[0], `Neem ${PACK_STEPS[0]} kg mee, de afstand blijft gelijk.`);
  if (best < WALK_MAX_KM) return make(Math.min(WALK_MAX_KM, best + 0.5), kg, "Een halve kilometer verder, zelfde rugzak.");
  const heavier = PACK_STEPS.find((s) => s > kg!);
  if (!heavier) return make(WALK_MAX_KM, kg, `Je zit op je doel van ${WALK_MAX_KM} km met ${fmtKg(kg)} kg. Zo houden.`);
  if (last.km < WALK_MAX_KM) return make(WALK_MAX_KM, kg, `Eerst weer ${WALK_MAX_KM} km, daarna pas zwaarder.`);
  return make(WALK_MAX_KM, heavier, `${WALK_MAX_KM} km gehaald: je rugzak wordt ${fmtKg(heavier - kg!)} kg zwaarder, niet verder.`);
}

/** Ga je in deze week verder én zwaarder dan je laatste wandeling van vóór deze week? */
export function furtherAndHeavier(all: CardioLog[], now: { id?: string; date: string; km: number | null; kg: number | null }): boolean {
  const week = weekKey(now.date);
  const walks = all.filter((l) => l.activity === "wandelen" && l.workout.id !== now.id);
  const before = [...walks].reverse().find((l) => l.date < week);
  if (!before?.km) return false;
  const same = walks.filter((l) => weekKey(l.date) === week);
  const km = Math.max(now.km ?? 0, ...same.map((l) => l.km ?? 0));
  const kg = Math.max(now.kg ?? 0, ...same.map((l) => l.kg ?? 0));
  return km > before.km && kg > (before.kg ?? 0);
}

/** Wat er beter was dan alle eerdere keren. Alleen vooruitgang: een kortere of lichtere keer krijgt geen label. */
export function cardioRecords(logs: CardioLog[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const best = new Map<CardioActivity, { km: number; kg: number }>();
  for (const l of logs) {
    const b = best.get(l.activity);
    const labels: string[] = [];
    if (b && (l.km ?? 0) > b.km) labels.push("Verste tot nu toe");
    if (b && (l.kg ?? 0) > b.kg) labels.push("Zwaarste rugzak");
    out.set(l.workout.id, labels);
    best.set(l.activity, { km: Math.max(b?.km ?? 0, l.km ?? 0), kg: Math.max(b?.kg ?? 0, l.kg ?? 0) });
  }
  return out;
}

export const speedOf = (l: { km: number | null; seconds: number | null }) => (l.km && l.seconds ? Math.round((l.km / (l.seconds / 3600)) * 10) / 10 : null);
/** Rest van de regel onder de afstand: "1 u 5 min · 4,2 km/u · 5 kg rugzak" */
export function describeCardio(l: { km: number | null; seconds: number | null; kg: number | null }): string {
  const min = l.seconds ? Math.round(l.seconds / 60) : 0;
  const speed = speedOf(l);
  return [
    min && (min >= 60 ? `${Math.floor(min / 60)} u${min % 60 ? ` ${min % 60} min` : ""}` : `${min} min`),
    speed && `${fmtKg(speed)} km/u`,
    l.kg && `${fmtKg(l.kg)} kg rugzak`,
  ].filter(Boolean).join(" · ");
}

// ───────────── Conditietest ─────────────
export const TEST_KM = 2;

export interface FitnessTest {
  workout: Workout;
  set: WorkoutSet;
  date: string;
  seconds: number;
  /** hoe buiten adem, 1 = helemaal niet, 10 = volledig */
  breath: number | null;
  route: string | null;
}

/** Alle conditietests, oudste eerst. */
export function fitnessTests(workouts: Workout[], sets: WorkoutSet[]): FitnessTest[] {
  const tests = new Map(workouts.filter((w) => w.kind === "conditietest").map((w) => [w.id, w]));
  return sets
    .filter((s) => tests.has(s.workout_id) && s.seconds)
    .map((set) => {
      const workout = tests.get(set.workout_id)!;
      return { workout, set, date: workout.workout_date, seconds: Number(set.seconds), breath: numOrNull(set.level), route: workout.notes };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.workout.created_at.localeCompare(b.workout.created_at));
}

/** "50 sec sneller · 2 punten minder buiten adem" */
export function compareTests(before: FitnessTest, now: FitnessTest): string {
  const s = before.seconds - now.seconds;
  const time = s ? `${Math.abs(s) >= 60 ? `${fmtDuration(Math.abs(s))} min` : `${Math.abs(s)} sec`} ${s > 0 ? "sneller" : "langzamer"}` : "even snel";
  if (before.breath == null || now.breath == null) return time;
  const b = before.breath - now.breath;
  return `${time} · ${b ? `${Math.abs(b)} ${Math.abs(b) === 1 ? "punt" : "punten"} ${b > 0 ? "minder" : "meer"} buiten adem` : "even veel buiten adem"}`;
}
