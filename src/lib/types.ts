export type Source = "user" | "f1" | "roda" | "recurring" | "oranje";

export interface Settings {
  user_id: string;
  display_name: string;
  timezone: string;
  morning_time: string;
  reminder_time: string;
  todo_reminder_minutes: number;
  event_reminder_minutes: number;
  birthday_days_before: number;
  archive_after_days: number;
  water_goal_ml: number;
  water_reminders: boolean;
  water_start: string;
  water_end: string;
  pushup_start_date: string;
  pushup_start_target: number;
  pushup_step: number;
  pushup_goal: number;
  pushup_current_target: number;
  oranje_push: boolean;
  project_week_push: boolean;
  training_eve_push: boolean;
  week_plan_push: boolean;
  missed_training_push: boolean;
  pushup_push: boolean;
  /** week van de eerste conditietest, daarna elke 4 weken; leeg = geen test */
  fitness_test_start: string | null;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  color: string;
  sort: number;
}

export interface Todo {
  id: string;
  title: string;
  notes: string | null;
  category_id: string | null;
  priority: number;
  due_date: string | null;
  due_time: string | null;
  end_time: string | null;
  location: string | null;
  done_at: string | null;
  archived_at: string | null;
  source: Source;
  external_id: string | null;
  is_event: boolean;
  recurring_id: string | null;
  remind_days_before: number[];
  created_at: string;
}

export interface ScheduleItem {
  id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  title: string;
  code: string | null;
  location: string | null;
  category_id: string | null;
  valid_from: string | null;
  valid_until: string | null;
}

export interface Habit {
  id: string;
  name: string;
  emoji: string;
  color: string;
  frequency: "daily" | "weekly";
  target_per_week: number;
  planned_days: number[];
  backup_days: number[];
  timer_minutes: number | null;
  url: string | null;
  sort: number;
  active: boolean;
}

export interface HabitLog {
  id: string;
  habit_id: string;
  log_date: string;
}

export interface HabitTimer {
  habit_id: string;
  started_at: string;
  ends_at: string;
}

export interface Birthday {
  id: string;
  name: string;
  day: number;
  month: number;
  year: number | null;
  is_self: boolean;
  notes: string | null;
}

export interface WaterLog {
  id: string;
  log_date: string;
  ml: number;
  label: string | null;
  created_at: string;
}

export interface RecurringTodo {
  id: string;
  title: string;
  notes: string | null;
  category_id: string | null;
  frequency: "monthly" | "weekly";
  day_of_month: number | null;
  weekday: number | null;
  due_time: string | null;
  is_event: boolean;
  remind_until_day: number | null;
  active: boolean;
}

export type ExerciseKind = "weight" | "assist" | "reps" | "time" | "cardio";

export interface Exercise {
  id: string;
  name: string;
  kind: ExerciseKind;
  /** thuis = zonder apparaten · cardio = losse cardio (buiten/roeien), geen warming-up */
  grp: "warmup" | "kracht" | "core" | "thuis" | "cardio";
  increment_kg: number;
  /** vaste gewichten op de machine (de +/- springt hiertussen); null = vrije stappen */
  weight_steps: number[] | null;
  /** korte uitleg van de uitvoering */
  instructions: string | null;
  /** waar deze (warming-up)oefening kan; null = overal */
  place: "sportschool" | "thuis" | null;
  /** herhalingen tellen mee voor het pushup-dagdoel */
  counts_as_pushups: boolean;
  sort: number;
  active: boolean;
}

export type WorkoutKind = "kracht" | "thuis" | "cardio" | "conditietest";

export interface Workout {
  id: string;
  workout_date: string;
  notes: string | null;
  finished_at: string | null;
  created_at: string;
  kind: WorkoutKind;
  template_id: string | null;
  /** dag volgens het weekschema waar deze training bij hoort (ook als je hem eerder of later doet) */
  plan_date: string | null;
}

export interface TrainingRule {
  id: string;
  sort: number;
  text: string;
  /** waar de app deze regel zelf laat zien */
  shown_at: "na_missen" | "geen_zin" | null;
  created_at: string;
}

/** Een week die je hebt vastgezet; week_start is een maandag. */
export interface TrainingWeek {
  id: string;
  week_start: string;
  created_at: string;
}

export type CardioActivity = "wandelen" | "fietsen" | "roeien";

/** Vaste dag voor buitencardio. */
export interface CardioSchedule {
  id: string;
  weekday: number;
  valid_from: string;
  valid_until: string | null;
}

/** Afwijking voor één week (week_start is een maandag): andere dag of andere activiteit. */
export interface CardioWeek {
  id: string;
  week_start: string;
  planned_date: string | null;
  activity: CardioActivity | "conditietest" | null;
}

/** Klaargezette oefening in een training. Telt pas mee als er sets zijn afgevinkt (workout_sets). */
export interface WorkoutExercise {
  id: string;
  workout_id: string;
  exercise_id: string;
  replaces_id: string | null;
  sort: number;
  sets: number;
  target_low: number | null;
  target_high: number | null;
  rest_seconds: number;
  note: string | null;
  /** zelf aangepast gewicht; null = het advies */
  weight_kg: number | null;
  weight_choice: "vandaag" | "vanaf_nu" | null;
  created_at: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  place: "sportschool" | "thuis";
  warmup_minutes: number;
  warmup_note: string | null;
  sort: number;
  active: boolean;
  /** op dagen met deze training geen pushup-melding */
  mute_pushups: boolean;
}

export interface TemplateExercise {
  id: string;
  template_id: string;
  exercise_id: string;
  sort: number;
  sets: number;
  /** herhalingen, of seconden bij oefeningen op tijd; null = zoveel als netjes lukt */
  target_low: number | null;
  target_high: number | null;
  rest_seconds: number;
  note: string | null;
  valid_from: string | null;
  valid_until: string | null;
}

export interface TrainingSchedule {
  id: string;
  template_id: string;
  weekday: number;
  fallback_weekday: number | null;
  valid_from: string;
  valid_until: string | null;
}

export interface TrainingPeriod {
  id: string;
  valid_from: string;
  valid_until: string | null;
  week_goal: number;
  /** maximum aantal sets per oefening in deze periode (rustig opbouwen) */
  max_sets: number | null;
}

/** Afwijking van het weekschema: verplaatst, andere training of overgeslagen. */
export interface PlannedTraining {
  id: string;
  original_date: string;
  planned_date: string;
  template_id: string | null;
  status: "gepland" | "overgeslagen";
  reason: string | null;
}

export interface WorkoutSet {
  id: string;
  workout_id: string;
  exercise_id: string;
  set_no: number;
  weight_kg: number | null;
  reps: number | null;
  seconds: number | null;
  distance_km: number | null;
  level: number | null;
  created_at: string;
}

export interface PushupLog {
  id: string;
  log_date: string;
  reps: number;
  created_at: string;
}

export interface Inspiration {
  id: string;
  sotd_date: string;
  name: string;
  url: string | null;
  awwwards_url: string | null;
  image_url: string | null;
  description: string | null;
  categories: string[];
  tags: string[];
  technologies: string[];
  status: "pending" | "saved" | "skipped";
  rating: 1 | 2 | 3 | null;
  note: string | null;
  decided_at: string | null;
}

export interface ProjectSource {
  id: string;
  type: "github" | "handmatig";
  repo_owner: string | null;
  repo_name: string | null;
  naam: string;
  categorie: string | null;
  kleur: string;
  /** prioriteit: lager = belangrijker (sleepbaar) */
  volgorde: number;
  focus_deze_week: boolean;
  gepauzeerd: boolean;
  beschrijving: string | null;
  standaard_branch: string | null;
  todo_pad: string | null;
  laatste_sync: string | null;
  sync_status: "nieuw" | "ok" | "geen_todo" | "fout";
  sync_fout: string | null;
  created_at: string;
}

export interface ProjectTask {
  id: string;
  project_id: string;
  sectie: string | null;
  tekst: string;
  afgerond: boolean;
  prioriteit: number;
  tags: string[];
  deadline: string | null;
  volgorde: number;
  bron: "github" | "handmatig";
}

export interface ProjectProgress {
  id: string;
  project_id: string;
  datum: string;
  voortgang: number;
  afgerond: number;
  totaal: number;
}

export interface Countdown {
  id: string;
  titel: string;
  emoji: string;
  datum: string;
  /** "tot": aftellen op de voorpagina · "sinds": optellen op Doelen */
  soort: "tot" | "sinds";
  created_at: string;
}
