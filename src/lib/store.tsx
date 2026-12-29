import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "./supabase";
import { addIsoDays, todayIso } from "./dates";
import { applyOps, enqueue, isNetworkError, readJson, retryable, writeJson, type Op } from "./outbox";
import { useToast } from "../components/Toast";
import type {
  Birthday, CardioSchedule, CardioWeek, Category, Countdown, Exercise, Habit, HabitLog, HabitTimer, Inspiration, PlannedTraining, ProjectProgress, ProjectSource,
  ProjectTask, PushupLog, RecurringTodo, ScheduleItem, Settings, TemplateExercise, Todo, TrainingPeriod, TrainingRule, TrainingSchedule, TrainingWeek, WaterLog, Workout,
  WorkoutExercise, WorkoutSet, WorkoutTemplate,
} from "./types";
import { parseTaskText } from "../../supabase/functions/_shared/todoMarkdown.ts";

interface DataState {
  loading: boolean;
  settings: Settings | null;
  categories: Category[];
  todos: Todo[];
  schedule: ScheduleItem[];
  habits: Habit[];
  habitLogs: HabitLog[];
  timers: HabitTimer[];
  birthdays: Birthday[];
  water: WaterLog[];
  recurring: RecurringTodo[];
  exercises: Exercise[];
  workouts: Workout[];
  sets: WorkoutSet[];
  workoutExercises: WorkoutExercise[];
  pushups: PushupLog[];
  inspiration: Inspiration[];
  projects: ProjectSource[];
  projectTasks: ProjectTask[];
  projectProgress: ProjectProgress[];
  countdowns: Countdown[];
  templates: WorkoutTemplate[];
  templateExercises: TemplateExercise[];
  trainingSchedule: TrainingSchedule[];
  trainingPeriods: TrainingPeriod[];
  plannedTrainings: PlannedTraining[];
  trainingRules: TrainingRule[];
  trainingWeeks: TrainingWeek[];
  cardioSchedule: CardioSchedule[];
  cardioWeeks: CardioWeek[];
}

const EMPTY: DataState = {
  loading: true, settings: null, categories: [], todos: [], schedule: [], habits: [], habitLogs: [],
  timers: [], birthdays: [], water: [], recurring: [], exercises: [], workouts: [], sets: [], workoutExercises: [], pushups: [], inspiration: [],
  projects: [], projectTasks: [], projectProgress: [], countdowns: [],
  templates: [], templateExercises: [], trainingSchedule: [], trainingPeriods: [], plannedTrainings: [], trainingRules: [], trainingWeeks: [], cardioSchedule: [], cardioWeeks: [],
};

type ListKey = Exclude<keyof DataState, "loading" | "settings">;
const TABLES: Record<ListKey, string> = {
  categories: "categories", todos: "todos", schedule: "schedule_items", habits: "habits", habitLogs: "habit_logs",
  timers: "habit_timers", birthdays: "birthdays", water: "water_logs", recurring: "recurring_todos",
  exercises: "exercises", workouts: "workouts", sets: "workout_sets", workoutExercises: "workout_exercises", pushups: "pushup_logs", inspiration: "inspiration",
  projects: "project_sources", projectTasks: "project_tasks", projectProgress: "project_progress", countdowns: "countdowns",
  templates: "workout_templates", templateExercises: "template_exercises", trainingSchedule: "training_schedule",
  trainingPeriods: "training_periods", plannedTrainings: "planned_trainings", trainingRules: "training_rules", trainingWeeks: "training_weeks",
  cardioSchedule: "cardio_schedule", cardioWeeks: "cardio_weeks",
};

export type NewTodo = Partial<Omit<Todo, "id">> & { title: string };

const unwrap = <T,>(p: PromiseLike<{ data: T | null; error: unknown }>) =>
  Promise.resolve(p).then((r) => {
    if (r.error) throw r.error;
    return r.data as T;
  });

function projectQueries(since: string) {
  return [
    unwrap<ProjectSource[]>(supabase.from("project_sources").select("*").order("volgorde").order("created_at")),
    unwrap<ProjectTask[]>(supabase.from("project_tasks").select("*").order("volgorde").limit(10000)),
    unwrap<ProjectProgress[]>(supabase.from("project_progress").select("*").gte("datum", since).order("datum").limit(20000)),
  ] as const;
}

/** De database geeft hooguit 1000 rijen per keer; haal de rest in stukken op, anders vallen de nieuwste weg. */
async function all<T>(query: () => { range: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }> }): Promise<T[]> {
  const size = 1000;
  const rows: T[] = [];
  for (;;) {
    const page = await unwrap<T[]>(query().range(rows.length, rows.length + size - 1) as PromiseLike<{ data: T[] | null; error: unknown }>);
    rows.push(...page);
    if (page.length < size) return rows;
  }
}

/** Zonder geldige sessie vraagt de app gegevens op als onbekende en krijgt hij lege lijsten terug; dat mag niets overschrijven. */
async function requireSession() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Geen verbinding (network)");
}

/** Fitnessgegevens die de training nodig heeft om ook zonder bereik te openen. */
const OFFLINE_KEYS = ["settings", "habits", "habitLogs", "exercises", "workouts", "sets", "workoutExercises", "pushups", "templates", "templateExercises",
  "trainingSchedule", "trainingPeriods", "plannedTrainings", "trainingRules", "trainingWeeks", "cardioSchedule", "cardioWeeks"] as const satisfies readonly (keyof DataState)[];
/** Lijsten die via de wachtrij worden opgeslagen. */
const QUEUED = ["workouts", "sets", "workoutExercises", "habitLogs", "plannedTrainings", "trainingWeeks", "cardioWeeks"] as const satisfies readonly (keyof DataState)[];
type QueuedKey = (typeof QUEUED)[number];
/** Leg wachtende wijzigingen over deze gegevens heen. */
const withQueued = (state: DataState, ops: Op[]): DataState =>
  ops.length ? { ...state, ...Object.fromEntries(QUEUED.map((k) => [k, applyOps(state[k] as { id: string }[], TABLES[k], ops)])) } : state;
const outboxKey = (user: string) => `maarten.wachtrij.${user}`;
export const snapshotKey = (user: string) => `maarten.fitness.${user}`;

async function loadTrainingPlan() {
  const [templates, templateExercises, trainingSchedule, trainingPeriods, plannedTrainings, trainingRules, trainingWeeks, cardioSchedule, cardioWeeks] = await Promise.all([
    unwrap<WorkoutTemplate[]>(supabase.from("workout_templates").select("*").order("sort")),
    unwrap<TemplateExercise[]>(supabase.from("template_exercises").select("*").order("sort")),
    unwrap<TrainingSchedule[]>(supabase.from("training_schedule").select("*").order("valid_from")),
    unwrap<TrainingPeriod[]>(supabase.from("training_periods").select("*").order("valid_from")),
    unwrap<PlannedTraining[]>(supabase.from("planned_trainings").select("*").order("original_date")),
    unwrap<TrainingRule[]>(supabase.from("training_rules").select("*").order("sort")),
    unwrap<TrainingWeek[]>(supabase.from("training_weeks").select("*").order("week_start")),
    unwrap<CardioSchedule[]>(supabase.from("cardio_schedule").select("*").order("valid_from")),
    unwrap<CardioWeek[]>(supabase.from("cardio_weeks").select("*").order("week_start")),
  ]);
  return { templates, templateExercises, trainingSchedule, trainingPeriods, plannedTrainings, trainingRules, trainingWeeks, cardioSchedule, cardioWeeks };
}

function useDataStore(userId: string) {
  const toast = useToast();
  const [state, setState] = useState<DataState>(EMPTY);
  const stateRef = useRef(state);
  stateRef.current = state;
  const lastLoad = useRef(0);

  const fail = useCallback((e: unknown) => {
    console.error(e);
    toast.show((e as { message?: string })?.message ?? "Er ging iets mis", "error");
  }, [toast]);

  // ── Wachtrij: trainingen en sets blijven op het toestel staan tot ze verstuurd zijn (zie outbox.ts)
  const pending = useRef<Op[]>(readJson(outboxKey(userId), []));
  const journal = useRef<Op[]>([]);
  const [waiting, setWaiting] = useState(pending.current.length);
  const sending = useRef<Promise<void> | null>(null);
  const setPending = useCallback((list: Op[]) => {
    pending.current = list;
    writeJson(outboxKey(userId), list.length ? list : null);
    setWaiting(list.length);
  }, [userId]);

  const flushRef = useRef<() => void>(() => undefined);
  const flush = useCallback((): Promise<void> => {
    let blocked = false;
    sending.current ??= (async () => {
      blocked = true;
      if (pending.current.length) await requireSession();
      while (pending.current.length) {
        const op = pending.current[0];
        const signal = AbortSignal.timeout(15_000);
        const { error, status } = op.type === "delete"
          ? await supabase.from(op.table).delete().eq("id", op.id).abortSignal(signal)
          : await supabase.from(op.table).upsert(op.row!, op.ignoreOn ? { onConflict: op.ignoreOn, ignoreDuplicates: true } : undefined).abortSignal(signal);
        if (error && retryable(status)) return; // geen bereik: later opnieuw
        if (error) fail(error);
        // intussen gewijzigd? dan blijft de nieuwe versie staan voor de volgende ronde
        setPending(pending.current.filter((o) => o !== op));
      }
      blocked = false;
    })().catch((e) => console.warn("Versturen uitgesteld", e)).finally(() => {
      sending.current = null;
      if (!blocked && pending.current.length) flushRef.current();
    });
    return sending.current;
  }, [fail, setPending]);

  flushRef.current = flush;

  const push = useCallback((op: Op) => {
    journal.current.push(op);
    setPending(enqueue(pending.current, op));
    flush();
  }, [flush, setPending]);

  useEffect(() => {
    flush();
    const retry = () => void (pending.current.length && flush());
    const timer = window.setInterval(retry, 10_000);
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [flush]);

  /** Laat de bewaarde fitnessgegevens zien zolang er niets geladen is. */
  const showSnapshot = useCallback(() => {
    if (!stateRef.current.loading) return true;
    const saved = readJson<Partial<DataState> | null>(snapshotKey(userId), null);
    if (!saved) return false;
    setState((s) => {
      if (!s.loading) return s;
      return withQueued({ ...s, ...saved, loading: false }, pending.current);
    });
    return true;
  }, [userId]);
  useEffect(() => {
    // slecht bereik in de sportschool: niet blijven wachten op het laden
    if (!window.location.hash.startsWith("#/fitness")) return;
    const t = window.setTimeout(showSnapshot, 3000);
    return () => window.clearTimeout(t);
  }, [showSnapshot]);

  const refresh = useCallback(async () => {
    lastLoad.current = Date.now();
    // ook wat nu onderweg is telt mee: dat kan net na het laden pas in de database staan
    const before = pending.current;
    const mark = journal.current.length;
    const since = addIsoDays(todayIso(), -400);
    const q = <T,>(p: PromiseLike<{ data: T | null; error: unknown }>) =>
      Promise.resolve(p).then((r) => {
        if (r.error) throw r.error;
        return r.data as T;
      });
    try {
      await requireSession();
      const [settings, categories, todos, schedule, habits, habitLogs, timers, birthdays, water, recurring, exercises, workouts, sets, workoutExercises, pushups, inspiration, countdowns, trainingPlan, projects, projectTasks, projectProgress] = await Promise.all([
        q<Settings>(supabase.from("settings").select("*").maybeSingle()),
        q<Category[]>(supabase.from("categories").select("*").order("sort")),
        q<Todo[]>(supabase.from("todos").select("*").is("archived_at", null).order("due_date", { nullsFirst: false }).limit(2000)),
        q<ScheduleItem[]>(supabase.from("schedule_items").select("*").order("weekday").order("start_time")),
        q<Habit[]>(supabase.from("habits").select("*").order("sort")),
        all<HabitLog>(() => supabase.from("habit_logs").select("id, habit_id, log_date").gte("log_date", since).order("log_date").order("id")),
        q<HabitTimer[]>(supabase.from("habit_timers").select("*")),
        q<Birthday[]>(supabase.from("birthdays").select("*").order("month").order("day")),
        all<WaterLog>(() => supabase.from("water_logs").select("*").gte("log_date", since).order("created_at").order("id")),
        q<RecurringTodo[]>(supabase.from("recurring_todos").select("*").order("created_at")),
        q<Exercise[]>(supabase.from("exercises").select("*").order("sort")),
        q<Workout[]>(supabase.from("workouts").select("*").gte("workout_date", since).order("workout_date").limit(2000)),
        all<WorkoutSet>(() => supabase.from("workout_sets").select("*").gte("created_at", `${since}T00:00:00Z`).order("created_at").order("id")),
        all<WorkoutExercise>(() => supabase.from("workout_exercises").select("*").gte("created_at", `${since}T00:00:00Z`).order("created_at").order("id")),
        all<PushupLog>(() => supabase.from("pushup_logs").select("*").gte("log_date", since).order("created_at").order("id")),
        q<Inspiration[]>(supabase.from("inspiration").select("*").order("sotd_date", { ascending: false }).limit(2000)),
        q<Countdown[]>(supabase.from("countdowns").select("*").order("datum")),
        loadTrainingPlan(),
        ...projectQueries(since),
      ] as const);
      const next = withQueued({
        loading: false, settings, categories, todos, schedule, habits, habitLogs, timers, birthdays, water, recurring, exercises,
        workouts, sets, workoutExercises, pushups,
        inspiration, countdowns, ...trainingPlan, projects: projects as ProjectSource[], projectTasks: projectTasks as ProjectTask[],
        projectProgress: projectProgress as ProjectProgress[],
      }, [...before, ...journal.current.slice(mark)]);
      setState(next);
      writeJson(snapshotKey(userId), Object.fromEntries(OFFLINE_KEYS.map((k) => [k, next[k]])));
    } catch (e) {
      if (!showSnapshot()) setState((s) => ({ ...s, loading: false }));
      // tijdens een training staat de melding op de pagina zelf, niet over de rusttimer heen
      if (isNetworkError(e) && window.location.hash.startsWith("#/fitness/training/")) return;
      if (isNetworkError(e)) toast.show("Geen verbinding. Wat je logt blijft op je telefoon staan.", "error");
      else fail(e);
    }
  }, [fail, toast, userId, showSnapshot]);

  useEffect(() => {
    refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastLoad.current > 20_000) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [refresh]);

  // ── generieke helpers (optimistisch bijwerken, bij fout opnieuw laden)
  const setList = useCallback(<K extends ListKey>(key: K, fn: (list: DataState[K]) => DataState[K]) => {
    setState((s) => ({ ...s, [key]: fn(s[key]) }));
  }, []);

  const upsert = useCallback(async <K extends ListKey>(key: K, row: DataState[K][number] & { id?: string }) => {
    const idKey = key === "timers" ? "habit_id" : "id";
    const full = { ...row } as Record<string, unknown>;
    if (idKey === "id" && !full.id) full.id = crypto.randomUUID();
    setList(key, (list) => {
      const arr = list as unknown as Record<string, unknown>[];
      const i = arr.findIndex((x) => x[idKey] === full[idKey]);
      const next = [...arr];
      if (i >= 0) next[i] = { ...next[i], ...full };
      else next.push(full);
      return next as unknown as DataState[K];
    });
    const { error } = await supabase.from(TABLES[key]).upsert(full);
    if (error) {
      fail(error);
      refresh();
    }
    return full as unknown as DataState[K][number];
  }, [fail, refresh, setList]);

  const patchRow = useCallback(async <K extends ListKey>(key: K, id: string, patch: Record<string, unknown>) => {
    setList(key, (list) =>
      (list as unknown as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) as unknown as DataState[K]);
    const { error } = await supabase.from(TABLES[key]).update(patch).eq("id", id);
    if (error) {
      fail(error);
      refresh();
    }
  }, [fail, refresh, setList]);

  const removeRow = useCallback(async (key: ListKey, id: string, idKey = "id") => {
    setList(key, (list) => (list as unknown as Record<string, unknown>[]).filter((x) => x[idKey] !== id) as never);
    const { error } = await supabase.from(TABLES[key]).delete().eq(idKey, id);
    if (error) {
      fail(error);
      refresh();
    }
  }, [fail, refresh, setList]);

  /** Als upsert/removeRow, maar via de wachtrij: gaat nooit verloren bij slecht bereik. */
  const saveQueued = useCallback(<K extends QueuedKey>(key: K, row: DataState[K][number], ignoreOn?: string) => {
    const table = TABLES[key];
    setState((s) => ({ ...s, [key]: applyOps(s[key] as { id: string }[], table, [{ table, type: "upsert", id: row.id, row: row as unknown as Record<string, unknown> }]) }));
    push({ table, type: "upsert", id: row.id, row: row as unknown as Record<string, unknown>, ignoreOn });
    return row;
  }, [push]);
  const removeQueued = useCallback((key: QueuedKey, id: string) => {
    const op: Op = { table: TABLES[key], type: "delete", id };
    setState((s) => withQueued(s, [op]));
    push(op);
  }, [push]);

  // ── Todo's
  const addTodo = useCallback((t: NewTodo) => {
    const row = {
      id: crypto.randomUUID(), notes: null, category_id: null, priority: 0, due_date: null, due_time: null,
      end_time: null, location: null, done_at: null, archived_at: null, source: "user" as const, external_id: null,
      is_event: false, recurring_id: null, remind_days_before: [], created_at: new Date().toISOString(), ...t,
    };
    return upsert("todos", row as Todo);
  }, [upsert]);

  const updateTodo = useCallback((id: string, patch: Partial<Todo>) => patchRow("todos", id, patch), [patchRow]);

  const toggleTodo = useCallback((todo: Todo) => {
    const done_at = todo.done_at ? null : new Date().toISOString();
    return patchRow("todos", todo.id, { done_at });
  }, [patchRow]);

  const removeTodo = useCallback((todo: Todo) => {
    // automatisch toegevoegde items (F1/Roda/terugkerend) archiveren, anders komen ze bij de volgende sync terug
    if (todo.source !== "user") {
      setList("todos", (l) => l.filter((x) => x.id !== todo.id));
      return supabase.from("todos").update({ archived_at: new Date().toISOString() }).eq("id", todo.id).then(({ error }) => error && fail(error));
    }
    return removeRow("todos", todo.id);
  }, [fail, removeRow, setList]);

  // ── Gewoontes
  const toggleHabit = useCallback(async (habitId: string, date: string) => {
    const existing = state.habitLogs.find((l) => l.habit_id === habitId && l.log_date === date);
    if (existing) return removeRow("habitLogs", existing.id);
    return upsert("habitLogs", { id: crypto.randomUUID(), habit_id: habitId, log_date: date });
  }, [removeRow, state.habitLogs, upsert]);

  const refreshHabitLogs = useCallback(async () => {
    const { data } = await supabase.from("habit_logs").select("id, habit_id, log_date").gte("log_date", addIsoDays(todayIso(), -400)).limit(5000);
    if (data) setState((s) => ({ ...s, habitLogs: data as HabitLog[] }));
  }, []);

  /** Idempotent afvinken (timer klaar, training gelogd): nooit dubbel, ook niet als de server het al deed. */
  const setHabitDone = useCallback(async (habitId: string, date: string) => {
    if (stateRef.current.habitLogs.some((l) => l.habit_id === habitId && l.log_date === date)) return;
    saveQueued("habitLogs", { id: crypto.randomUUID(), habit_id: habitId, log_date: date }, "habit_id,log_date");
    await flush();
    if (!pending.current.length) refreshHabitLogs();
  }, [flush, saveQueued, refreshHabitLogs]);

  const startTimer = useCallback((habit: Habit) => {
    const now = Date.now();
    return upsert("timers", {
      habit_id: habit.id,
      started_at: new Date(now).toISOString(),
      ends_at: new Date(now + (habit.timer_minutes ?? 15) * 60_000).toISOString(),
    });
  }, [upsert]);

  const stopTimer = useCallback((habitId: string) => removeRow("timers", habitId, "habit_id"), [removeRow]);

  const saveHabit = useCallback((h: Partial<Habit> & { name: string }) => upsert("habits", h as Habit), [upsert]);
  const deleteHabit = useCallback((id: string) => removeRow("habits", id), [removeRow]);

  // ── Water
  const addWater = useCallback((ml: number, label: string | null) =>
    upsert("water", { id: crypto.randomUUID(), log_date: todayIso(), ml, label, created_at: new Date().toISOString() }), [upsert]);
  const removeWater = useCallback((id: string) => removeRow("water", id), [removeRow]);

  // ── Pushups
  const addPushups = useCallback((reps: number) =>
    upsert("pushups", { id: crypto.randomUUID(), log_date: todayIso(), reps, created_at: new Date().toISOString() }), [upsert]);
  const removePushup = useCallback((id: string) => removeRow("pushups", id), [removeRow]);

  // ── Fitness (via de wachtrij)
  const createWorkout = useCallback((date: string, extra: Partial<Pick<Workout, "id" | "kind" | "template_id" | "plan_date" | "finished_at" | "notes">> = {}, plans: WorkoutExercise[] = []) => {
    const w = saveQueued("workouts", {
      id: crypto.randomUUID(), workout_date: date, notes: null, finished_at: null, created_at: new Date().toISOString(),
      kind: "kracht", template_id: null, plan_date: null, ...extra,
    });
    for (const p of plans) saveQueued("workoutExercises", p);
    return w as Workout;
  }, [saveQueued]);
  const updateWorkout = useCallback((id: string, patch: Partial<Workout>) => {
    const w = stateRef.current.workouts.find((x) => x.id === id);
    if (w) saveQueued("workouts", { ...w, ...patch });
  }, [saveQueued]);
  const deleteWorkout = useCallback((id: string) => removeQueued("workouts", id), [removeQueued]);
  const saveWorkoutExercise = useCallback((p: WorkoutExercise) => saveQueued("workoutExercises", p), [saveQueued]);
  const saveSet = useCallback((set: Partial<WorkoutSet> & { workout_id: string; exercise_id: string }) =>
    saveQueued("sets", {
      id: crypto.randomUUID(), set_no: 1, weight_kg: null, reps: null, seconds: null, distance_km: null, level: null,
      created_at: new Date().toISOString(), ...set,
    }), [saveQueued]);
  const deleteWorkoutExercise = useCallback((id: string) => removeQueued("workoutExercises", id), [removeQueued]);
  const deleteSet = useCallback((id: string) => removeQueued("sets", id), [removeQueued]);
  const saveExercise = useCallback((e: Partial<Exercise> & { name: string }) =>
    upsert("exercises", { kind: "weight", grp: "kracht", increment_kg: 2.5, active: true, sort: 100, ...e } as Exercise), [upsert]);

  // ── Trainingsplan
  /** Afwijking van het weekschema: verplaatst, andere training of overgeslagen. */
  const savePlanned = useCallback((original_date: string, patch: Partial<Omit<PlannedTraining, "id" | "original_date">>) => {
    const old = stateRef.current.plannedTrainings.find((p) => p.original_date === original_date);
    return saveQueued("plannedTrainings", {
      id: crypto.randomUUID(), planned_date: original_date, template_id: null, status: "gepland", reason: null,
      ...old, ...patch, original_date,
    });
  }, [saveQueued]);
  /** Terug naar het weekschema. */
  const resetPlanned = useCallback((original_date: string) => {
    const old = stateRef.current.plannedTrainings.find((p) => p.original_date === original_date);
    if (old) removeQueued("plannedTrainings", old.id);
  }, [removeQueued]);
  const confirmWeek = useCallback((week_start: string) => {
    if (stateRef.current.trainingWeeks.some((w) => w.week_start === week_start)) return;
    saveQueued("trainingWeeks", { id: crypto.randomUUID(), week_start, created_at: new Date().toISOString() }, "user_id,week_start");
  }, [saveQueued]);
  const unconfirmWeek = useCallback((week_start: string) => {
    const old = stateRef.current.trainingWeeks.find((w) => w.week_start === week_start);
    if (old) removeQueued("trainingWeeks", old.id);
  }, [removeQueued]);
  /** Buitencardio in deze week op een andere dag of met een andere activiteit. */
  const saveCardioWeek = useCallback((week_start: string, patch: Partial<Pick<CardioWeek, "planned_date" | "activity">>) => {
    const old = stateRef.current.cardioWeeks.find((w) => w.week_start === week_start);
    saveQueued("cardioWeeks", { id: crypto.randomUUID(), planned_date: null, activity: null, ...old, ...patch, week_start });
  }, [saveQueued]);
  const saveRule = useCallback((r: Partial<TrainingRule> & { text: string }) =>
    upsert("trainingRules", {
      id: crypto.randomUUID(), shown_at: null, created_at: new Date().toISOString(),
      sort: Math.max(0, ...stateRef.current.trainingRules.map((x) => x.sort)) + 1, ...r,
    }), [upsert]);
  const deleteRule = useCallback((id: string) => removeRow("trainingRules", id), [removeRow]);
  const saveTemplate = useCallback((t: Partial<WorkoutTemplate> & { name: string }) =>
    upsert("templates", {
      place: "sportschool", warmup_minutes: 10, warmup_note: null, active: true, mute_pushups: false,
      sort: Math.max(0, ...stateRef.current.templates.map((x) => x.sort)) + 1, ...t,
    } as WorkoutTemplate), [upsert]);
  const saveTemplateExercise = useCallback((r: Partial<TemplateExercise> & { template_id: string; exercise_id: string }) =>
    upsert("templateExercises", {
      sets: 3, target_low: 8, target_high: 12, rest_seconds: 90, note: null, valid_from: null, valid_until: null,
      sort: Math.max(0, ...stateRef.current.templateExercises.filter((x) => x.template_id === r.template_id).map((x) => x.sort)) + 1, ...r,
    } as TemplateExercise), [upsert]);
  const deleteTemplateExercise = useCallback((id: string) => removeRow("templateExercises", id), [removeRow]);
  const reorderTemplateExercises = useCallback(async (ids: string[]) => {
    const rank = new Map(ids.map((id, i) => [id, i + 1]));
    const changed = stateRef.current.templateExercises.filter((r) => rank.has(r.id) && r.sort !== rank.get(r.id));
    setList("templateExercises", (l) => l.map((r) => (rank.has(r.id) ? { ...r, sort: rank.get(r.id)! } : r)));
    const results = await Promise.all(changed.map((r) => supabase.from("template_exercises").update({ sort: rank.get(r.id) }).eq("id", r.id)));
    const err = results.find((r) => r.error)?.error;
    if (err) {
      fail(err);
      refresh();
    }
  }, [fail, refresh, setList]);

  // ── Verjaardagen, rooster, categorieën
  const saveBirthday = useCallback((b: Partial<Birthday> & { name: string }) =>
    upsert("birthdays", { year: null, is_self: false, notes: null, ...b } as Birthday), [upsert]);
  const deleteBirthday = useCallback((id: string) => removeRow("birthdays", id), [removeRow]);
  const saveSchedule = useCallback((s: Partial<ScheduleItem> & { title: string }) =>
    upsert("schedule", { code: null, location: null, category_id: null, valid_from: null, valid_until: null, ...s } as ScheduleItem), [upsert]);
  const deleteSchedule = useCallback((id: string) => removeRow("schedule", id), [removeRow]);
  const saveCategory = useCallback((c: Category) => upsert("categories", c), [upsert]);

  // ── Terugkerende taken
  const reloadTodos = useCallback(async () => {
    const { data, error } = await supabase.from("todos").select("*").is("archived_at", null).limit(2000);
    if (error) return fail(error);
    setState((s) => ({ ...s, todos: data as Todo[] }));
  }, [fail]);

  const saveRecurring = useCallback(async (r: Partial<RecurringTodo> & { title: string }) => {
    const row = await upsert("recurring", { notes: null, due_time: null, is_event: false, remind_until_day: null, active: true, ...r } as RecurringTodo);
    // toekomstige, nog open exemplaren bijwerken naar de nieuwe instellingen
    await supabase.from("todos").delete().eq("recurring_id", row.id).is("done_at", null).gte("due_date", todayIso());
    await supabase.rpc("generate_my_recurring");
    await reloadTodos();
  }, [reloadTodos, upsert]);

  const deleteRecurring = useCallback(async (id: string) => {
    await supabase.from("todos").delete().eq("recurring_id", id).is("done_at", null).gte("due_date", todayIso());
    await removeRow("recurring", id);
    await reloadTodos();
  }, [reloadTodos, removeRow]);

  // ── Instellingen
  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    setState((s) => (s.settings ? { ...s, settings: { ...s.settings, ...patch } } : s));
    const { error } = await supabase.from("settings").update(patch).eq("user_id", state.settings?.user_id ?? "");
    if (error) fail(error);
  }, [fail, state.settings?.user_id]);

  // ── Awwwards Site of the Day
  /** Opslaan mét cijfer (1–3), "niet mooi" (skipped) of terug naar "te beoordelen". */
  const decideInspiration = useCallback((id: string, status: Inspiration["status"], rating: Inspiration["rating"] = null) =>
    patchRow("inspiration", id, {
      status,
      rating: status === "saved" ? rating : null,
      decided_at: status === "pending" ? null : new Date().toISOString(),
    }), [patchRow]);
  const updateInspiration = useCallback((id: string, patch: Partial<Inspiration>) => patchRow("inspiration", id, patch), [patchRow]);
  const syncAwwwards = useCallback(async () => {
    const { error } = await supabase.functions.invoke("sync-awwwards", { body: {} });
    if (error) return false;
    const { data } = await supabase.from("inspiration").select("*").order("sotd_date", { ascending: false }).limit(2000);
    if (data) setState((s) => ({ ...s, inspiration: data as Inspiration[] }));
    return true;
  }, []);

  // ── Sync F1 / Roda
  const syncEvents = useCallback(async () => {
    const { data, error } = await supabase.functions.invoke("sync-events", { body: {} });
    if (error) {
      fail(error);
      return null;
    }
    await reloadTodos();
    return data as { f1: number; roda: number; oranje: number; upserted: number };
  }, [fail, reloadTodos]);

  // ── Aftellen / sinds
  const saveCountdown = useCallback((c: Partial<Countdown> & { titel: string; datum: string; soort: Countdown["soort"] }) =>
    upsert("countdowns", { emoji: "📅", created_at: new Date().toISOString(), ...c } as Countdown), [upsert]);
  const deleteCountdown = useCallback((id: string) => removeRow("countdowns", id), [removeRow]);

  // ── Projecten
  const reloadProjects = useCallback(async () => {
    try {
      const [projects, projectTasks, projectProgress] = await Promise.all(projectQueries(addIsoDays(todayIso(), -400)));
      setState((s) => ({ ...s, projects, projectTasks, projectProgress }));
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  const syncProjects = useCallback(async (projectId?: string) => {
    const { data, error } = await supabase.functions.invoke("sync-project-todos", { body: projectId ? { project_id: projectId } : {} });
    if (error) {
      fail(error);
      return null;
    }
    await reloadProjects();
    return data as { projecten: number; bijgewerkt: number; ongewijzigd: number; geen_todo: number; fouten: number };
  }, [fail, reloadProjects]);

  const saveProject = useCallback((p: Partial<ProjectSource> & { naam: string }) =>
    upsert("projects", {
      type: "handmatig", repo_owner: null, repo_name: null, categorie: null, kleur: "#3B82F6", focus_deze_week: false, gepauzeerd: false,
      beschrijving: null, standaard_branch: null, todo_pad: null, laatste_sync: null, sync_status: "nieuw", sync_fout: null,
      volgorde: Math.max(0, ...stateRef.current.projects.map((x) => x.volgorde)) + 1, created_at: new Date().toISOString(), ...p,
    } as ProjectSource), [upsert]);

  const updateProject = useCallback((id: string, patch: Partial<ProjectSource>) => patchRow("projects", id, patch), [patchRow]);

  const deleteProject = useCallback(async (id: string) => {
    setState((s) => ({
      ...s, projectTasks: s.projectTasks.filter((t) => t.project_id !== id), projectProgress: s.projectProgress.filter((r) => r.project_id !== id),
    }));
    await removeRow("projects", id);
  }, [removeRow]);

  /** Prioriteit = volgorde in de lijst (slepen). */
  const reorderProjects = useCallback(async (ids: string[]) => {
    const rank = new Map(ids.map((id, i) => [id, i + 1]));
    const changed = stateRef.current.projects.filter((p) => rank.has(p.id) && p.volgorde !== rank.get(p.id));
    if (!changed.length) return;
    setState((s) => ({
      ...s,
      projects: s.projects.map((p) => (rank.has(p.id) ? { ...p, volgorde: rank.get(p.id)! } : p)).sort((a, b) => a.volgorde - b.volgorde),
    }));
    const results = await Promise.all(changed.map((p) => supabase.from("project_sources").update({ volgorde: rank.get(p.id) }).eq("id", p.id)));
    const err = results.find((r) => r.error)?.error;
    if (err) {
      fail(err);
      reloadProjects();
    }
  }, [fail, reloadProjects]);

  /** Eén voortgangsrij per dag, ook voor handmatige projecten (grafiek + "ligt stil"). */
  const recordProgress = useCallback(async (projectId: string, tasks: ProjectTask[]) => {
    const mine = tasks.filter((t) => t.project_id === projectId);
    const afgerond = mine.filter((t) => t.afgerond).length;
    const row = {
      project_id: projectId, datum: todayIso(), afgerond, totaal: mine.length,
      voortgang: mine.length ? Math.round((afgerond / mine.length) * 10000) / 10000 : 0,
    };
    setState((s) => {
      const rest = s.projectProgress.filter((r) => !(r.project_id === projectId && r.datum === row.datum));
      return { ...s, projectProgress: [...rest, { id: crypto.randomUUID(), ...row }] };
    });
    const { error } = await supabase.from("project_progress").upsert(row, { onConflict: "project_id,datum" });
    if (error) fail(error);
  }, [fail]);

  const addProjectTask = useCallback(async (projectId: string, input: string, sectie: string | null = null) => {
    const parsed = parseTaskText(input, todayIso());
    if (!parsed.tekst) return null;
    const mine = stateRef.current.projectTasks.filter((t) => t.project_id === projectId);
    const task: ProjectTask = {
      id: crypto.randomUUID(), project_id: projectId, sectie, afgerond: false, bron: "handmatig",
      volgorde: Math.max(-1, ...mine.map((t) => t.volgorde)) + 1, ...parsed,
    };
    await upsert("projectTasks", task);
    recordProgress(projectId, [...stateRef.current.projectTasks.filter((t) => t.id !== task.id), task]);
    return task;
  }, [recordProgress, upsert]);

  const toggleProjectTask = useCallback(async (task: ProjectTask) => {
    if (task.bron !== "handmatig") return;
    const next = stateRef.current.projectTasks.map((t) => (t.id === task.id ? { ...t, afgerond: !task.afgerond } : t));
    await patchRow("projectTasks", task.id, { afgerond: !task.afgerond });
    recordProgress(task.project_id, next);
  }, [patchRow, recordProgress]);

  const deleteProjectTask = useCallback(async (task: ProjectTask) => {
    if (task.bron !== "handmatig") return;
    const next = stateRef.current.projectTasks.filter((t) => t.id !== task.id);
    await removeRow("projectTasks", task.id);
    recordProgress(task.project_id, next);
  }, [recordProgress, removeRow]);

  return {
    ...state, waiting, refresh, reloadTodos,
    addTodo, updateTodo, toggleTodo, removeTodo,
    toggleHabit, setHabitDone, startTimer, stopTimer, saveHabit, deleteHabit,
    addWater, removeWater, addPushups, removePushup,
    createWorkout, updateWorkout, deleteWorkout, saveWorkoutExercise, deleteWorkoutExercise, saveSet, deleteSet, saveExercise,
    savePlanned, resetPlanned, confirmWeek, unconfirmWeek, saveCardioWeek, saveRule, deleteRule,
    saveTemplate, saveTemplateExercise, deleteTemplateExercise, reorderTemplateExercises,
    saveBirthday, deleteBirthday, saveSchedule, deleteSchedule, saveCategory,
    saveRecurring, deleteRecurring,
    updateSettings, syncEvents, decideInspiration, updateInspiration, syncAwwwards,
    reloadProjects, syncProjects, saveProject, updateProject, deleteProject, reorderProjects,
    addProjectTask, toggleProjectTask, deleteProjectTask, saveCountdown, deleteCountdown,
  };
}

export type DataStore = ReturnType<typeof useDataStore>;
const DataContext = createContext<DataStore | null>(null);

export function DataProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const store = useDataStore(userId);
  return <DataContext.Provider value={store}>{children}</DataContext.Provider>;
}

export function useData(): DataStore {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("useData buiten DataProvider");
  return ctx;
}

export function useCategoryMap() {
  const { categories } = useData();
  return useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
}
