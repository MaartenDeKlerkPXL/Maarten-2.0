import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, CalendarDays, Check, ChevronLeft, ChevronRight, Dumbbell, Plus, Trash2 } from "lucide-react";
import { useData } from "../lib/store";
import { useToday } from "../lib/hooks";
import { navigate } from "../lib/router";
import { addIsoDays, DOW_LONG, fmt, iso, parseIso, weekStart } from "../lib/dates";
import { describeTarget, isDone, occurrences, parseNum, periodOn, strengthWorkouts, templateItems } from "../lib/fitness";
import type { Exercise, TemplateExercise, WorkoutTemplate } from "../lib/types";
import { Sheet } from "../components/Sheet";
import { Empty, Field, Segmented, Toggle } from "../components/ui";
import { Stepper } from "../components/Stepper";
import { PlaceBadge } from "../components/TrainingPlan";

function Back({ to, label }: { to: string; label: string }) {
  return (
    <button onClick={() => navigate(to)} className="-ml-1 mb-2 inline-flex items-center gap-0.5 py-1 text-sm font-medium text-accent-2">
      <ChevronLeft className="size-4" /> {label}
    </button>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Komende weken: welke training op welke dag, met weekdoel en opbouw. */
function Upcoming() {
  const data = useData();
  const { workouts, sets, exercises } = data;
  const today = useToday();
  const [weeks, setWeeks] = useState(4);
  const first = iso(weekStart(parseIso(today)));
  const done = useMemo(() => strengthWorkouts(workouts, sets, exercises), [workouts, sets, exercises]);
  const rows = Array.from({ length: weeks }, (_, i) => addIsoDays(first, i * 7)).map((start) => ({
    start,
    items: occurrences(data, start, addIsoDays(start, 6)),
    period: periodOn(data.trainingPeriods, addIsoDays(start, 6)),
  }));
  return (
    <section>
      <h2 className="section-title mb-3">Komende weken</h2>
      <div className="card divide-y divide-line overflow-hidden">
        {rows.map(({ start, items, period }) => (
          <div key={start} className="px-4 py-3">
            <p className="mb-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-faint">
              <span>{fmt(start, "d MMM")} – {fmt(addIsoDays(start, 6), "d MMM")}</span>
              {period && <span>doel {period.week_goal}×</span>}
            </p>
            {items.length === 0 && <p className="text-sm text-muted">Geen trainingen</p>}
            {items.map((o) => {
              const ok = isDone(o, done);
              const past = !ok && o.lastDay < today;
              return (
                <button key={o.original} onClick={() => navigate(`/fitness/schema/${o.template.id}`)} className={`flex w-full items-center gap-3 py-1.5 text-left text-sm ${past || o.skipped ? "opacity-50" : ""}`}>
                  <span className="w-24 shrink-0 text-muted first-letter:uppercase">{fmt(o.date, "EEEEEE d MMM")}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {o.template.name}
                    {o.skipped && <span className="font-normal text-faint"> · {o.reason}</span>}
                    {o.moved && <span className="font-normal text-faint"> · was {fmt(o.original, "EEEEEE")}</span>}
                  </span>
                  {ok ? <Check className="size-4 text-success" aria-label="Gedaan" /> : <span className="text-xs text-faint">{templateItems(data, exercises, o.template.id, o.original).length} oef.</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <button onClick={() => setWeeks(weeks + 4)} className="btn btn-ghost mt-2 w-full text-xs">Toon 4 weken meer</button>
    </section>
  );
}

function WeekPattern() {
  const { trainingSchedule, templates } = useData();
  const today = useToday();
  const slots = trainingSchedule.filter((s) => !s.valid_until || s.valid_until >= today).sort((a, b) => a.weekday - b.weekday);
  if (!slots.length) return null;
  return (
    <section>
      <h2 className="section-title mb-3">Vaste dagen</h2>
      <div className="card divide-y divide-line overflow-hidden">
        {slots.map((s) => (
          <div key={s.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <span className="w-24 shrink-0 font-medium">{cap(DOW_LONG[s.weekday - 1])}</span>
            <span className="min-w-0 flex-1">
              {templates.find((t) => t.id === s.template_id)?.name ?? "?"}
              <span className="block text-xs text-faint">
                {[
                  s.fallback_weekday && `lukt het niet: ${DOW_LONG[s.fallback_weekday - 1]}`,
                  s.valid_from > today && `vanaf ${fmt(s.valid_from, "d MMM yyyy")}`,
                  s.valid_until && `tot en met ${fmt(s.valid_until, "d MMM yyyy")}`,
                ].filter(Boolean).join(" · ")}
              </span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function TrainingSchema() {
  const data = useData();
  const { templates, exercises, saveTemplate } = data;
  const today = useToday();
  const add = async () => {
    const t = await saveTemplate({ name: "Nieuwe training" });
    navigate(`/fitness/schema/${t.id}`);
  };
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <Back to="/fitness" label="Fitness" />
        <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight">Trainingsschema</h1>
      </header>
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="section-title">Trainingen</h2>
          <button onClick={add} className="inline-flex items-center gap-1 py-1 text-xs font-medium text-accent-2"><Plus className="size-3.5" /> Nieuwe training</button>
        </div>
        <div className="card divide-y divide-line overflow-hidden">
          {templates.length === 0 && <Empty icon={<CalendarDays className="size-5" />} title="Nog geen trainingen" text="Maak een training en voeg er oefeningen aan toe." />}
          {templates.map((t) => (
            <button key={t.id} onClick={() => navigate(`/fitness/schema/${t.id}`)} className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.03] ${t.active ? "" : "opacity-50"}`}>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t.name}</span>
                <span className="block truncate text-xs text-muted">{templateItems(data, exercises, t.id, today).map((i) => i.exercise.name).join(", ") || "Nog geen oefeningen"}</span>
              </span>
              <PlaceBadge place={t.place} />
              <ChevronRight className="size-4 shrink-0 text-faint" />
            </button>
          ))}
        </div>
      </section>
      {data.trainingSchedule.length > 0 && <Upcoming />}
      <WeekPattern />
    </div>
  );
}

// ───────────── Sjabloon bewerken ─────────────
function RowEditor({ row, ex, onClose }: { row: TemplateExercise; ex: Exercise; onClose: () => void }) {
  const { saveTemplateExercise, deleteTemplateExercise } = useData();
  const [open, setOpen] = useState(row.target_low == null && row.target_high == null);
  const [f, setF] = useState({
    sets: String(row.sets), low: String(row.target_low ?? ""), high: String(row.target_high ?? ""), rest: String(row.rest_seconds),
    note: row.note ?? "", from: row.valid_from ?? "", until: row.valid_until ?? "",
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const unit = ex.kind === "time" ? "sec" : "reps";
  const save = () => {
    const low = open ? null : parseNum(f.low);
    const high = open ? null : parseNum(f.high);
    const pair = [low, high].filter((n): n is number => !!n).sort((a, b) => a - b);
    saveTemplateExercise({
      ...row,
      sets: Math.min(10, Math.max(1, parseNum(f.sets) ?? row.sets)),
      target_low: pair[0] ?? null,
      target_high: pair[pair.length - 1] ?? null,
      rest_seconds: Math.min(600, parseNum(f.rest) ?? 90),
      note: f.note.trim() || null,
      valid_from: f.from || null,
      valid_until: f.until && f.from && f.until < f.from ? f.from : f.until || null,
    });
    onClose();
  };
  return (
    <Sheet
      open onClose={onClose} title={ex.name}
      footer={
        <div className="flex gap-2">
          <button className="btn btn-danger" onClick={() => { deleteTemplateExercise(row.id); onClose(); }}><Trash2 className="size-4" /> Weghalen</button>
          <button className="btn btn-primary ml-auto flex-1" onClick={save}>Opslaan</button>
        </div>
      }
    >
      <div className="space-y-5">
        {ex.instructions && <p className="rounded-2xl bg-surface-2 p-3.5 text-sm leading-relaxed text-muted">{ex.instructions}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Field group label="Sets"><Stepper full value={f.sets} step={1} onChange={(sets) => set({ sets })} /></Field>
          <Field group label="Rust (seconden)"><Stepper full value={f.rest} step={15} onChange={(rest) => set({ rest })} /></Field>
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium">Zoveel als netjes lukt</p>
          <Toggle checked={open} onChange={setOpen} label="Zoveel als netjes lukt" />
        </div>
        {!open && (
          <div className="grid grid-cols-2 gap-3">
            <Field group label={`Van (${unit})`}><Stepper full value={f.low} step={ex.kind === "time" ? 5 : 1} onChange={(low) => set({ low })} /></Field>
            <Field group label={`Tot (${unit})`}><Stepper full value={f.high} step={ex.kind === "time" ? 5 : 1} onChange={(high) => set({ high })} /></Field>
          </div>
        )}
        <Field label="Notitie"><input className="input" value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="Bijv. per been" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Geldig vanaf"><input type="date" className="input px-2.5" value={f.from} onChange={(e) => set({ from: e.target.value })} /></Field>
          <Field label="Tot en met"><input type="date" className="input px-2.5" value={f.until} onChange={(e) => set({ until: e.target.value })} /></Field>
        </div>
        <p className="text-xs text-faint">Weghalen verandert alleen het schema. Wat je al gelogd hebt blijft staan.</p>
      </div>
    </Sheet>
  );
}

const GROUPS: { grp: Exercise["grp"]; label: string }[] = [
  { grp: "kracht", label: "Krachttraining" }, { grp: "core", label: "Core & conditie" }, { grp: "thuis", label: "Thuis" },
];

function AddExercise({ template, used, onClose }: { template: WorkoutTemplate; used: Set<string>; onClose: () => void }) {
  const { exercises, saveTemplateExercise } = useData();
  const groups = template.place === "thuis" ? [...GROUPS].reverse() : GROUPS;
  const add = (e: Exercise) => {
    saveTemplateExercise({
      template_id: template.id, exercise_id: e.id,
      ...(e.kind === "time" ? { target_low: 20, target_high: 30 } : e.kind === "cardio" ? { sets: 1, target_low: null, target_high: null } : {}),
    });
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title="Oefening toevoegen">
      <div className="space-y-5">
        {groups.map(({ grp, label }) => {
          const list = exercises.filter((e) => e.active && e.grp === grp && !used.has(e.id));
          if (!list.length) return null;
          return (
            <div key={grp}>
              <p className="section-title mb-2">{label}</p>
              <div className="overflow-hidden rounded-2xl border border-line">
                {list.map((e) => (
                  <button key={e.id} onClick={() => add(e)} className="flex w-full items-center justify-between gap-3 border-b border-line px-4 py-3 text-left font-medium last:border-0 hover:bg-white/[0.03]">
                    {e.name} <Plus className="size-4 text-accent-2" />
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

export function TemplatePage({ id }: { id: string }) {
  const { templates, templateExercises, exercises, saveTemplate, reorderTemplateExercises } = useData();
  const today = useToday();
  const template = templates.find((t) => t.id === id);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [warmup, setWarmup] = useState<string | null>(null);

  if (!template) {
    return <div><Back to="/fitness/schema" label="Schema" /><div className="card"><Empty icon={<Dumbbell className="size-5" />} title="Training niet gevonden" /></div></div>;
  }
  const rows = templateExercises.filter((r) => r.template_id === id && exercises.some((e) => e.id === r.exercise_id)).sort((a, b) => a.sort - b.sort);
  const exOf = (r: TemplateExercise) => exercises.find((e) => e.id === r.exercise_id)!;
  const current = rows.find((r) => r.id === editing);
  const move = (i: number, dir: -1 | 1) => {
    const ids = rows.map((r) => r.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    reorderTemplateExercises(ids);
  };
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header>
        <Back to="/fitness/schema" label="Schema" />
        <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight">{template.name}</h1>
      </header>

      <section>
        <h2 className="section-title mb-3">Oefeningen</h2>
        <div className="card divide-y divide-line overflow-hidden">
          {rows.length === 0 && <p className="p-6 text-center text-sm text-muted">Nog geen oefeningen.</p>}
          {rows.map((r, i) => {
            const ex = exOf(r);
            const expired = !!r.valid_until && r.valid_until < today;
            const window = [r.valid_from && r.valid_from > today && `vanaf ${fmt(r.valid_from, "d MMM")}`, r.valid_until && `tot en met ${fmt(r.valid_until, "d MMM")}`].filter(Boolean).join(" · ");
            return (
              <div key={r.id} className={`flex items-center gap-1 pr-2 ${expired ? "opacity-50" : ""}`}>
                <button onClick={() => setEditing(r.id)} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left">
                  <span className="w-5 shrink-0 text-center text-xs font-bold tabular text-faint">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{ex.name}</span>
                    <span className="block text-xs text-muted">{r.sets} × {describeTarget(ex, r)} · {r.rest_seconds} sec rust{r.note ? ` · ${r.note}` : ""}</span>
                    {window && <span className="block text-xs text-faint">{window}</span>}
                  </span>
                </button>
                <button disabled={i === 0} onClick={() => move(i, -1)} className="grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-surface-2 disabled:opacity-25" aria-label={`${ex.name} omhoog`}><ArrowUp className="size-4" /></button>
                <button disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-surface-2 disabled:opacity-25" aria-label={`${ex.name} omlaag`}><ArrowDown className="size-4" /></button>
              </div>
            );
          })}
        </div>
        <button onClick={() => setAdding(true)} className="btn btn-ghost mt-2 w-full py-3"><Plus className="size-4" /> Oefening toevoegen</button>
      </section>

      <section className="card card-pad space-y-4">
        <Field label="Naam">
          <input
            className="input" value={name ?? template.name} onChange={(e) => setName(e.target.value)}
            onBlur={() => { if (name?.trim() && name.trim() !== template.name) saveTemplate({ ...template, name: name.trim() }); setName(null); }}
          />
        </Field>
        <Field group label="Plek">
          <Segmented options={[{ value: "sportschool", label: "Sportschool" }, { value: "thuis", label: "Thuis" }]} value={template.place} onChange={(place) => saveTemplate({ ...template, place })} />
        </Field>
        <Field group label="Warming-up (minuten)">
          <Stepper full value={String(template.warmup_minutes)} step={1} onChange={(v) => saveTemplate({ ...template, warmup_minutes: Math.min(60, parseNum(v) ?? 0) })} />
        </Field>
        <Field label="Soort warming-up">
          <input
            className="input" value={warmup ?? template.warmup_note ?? ""} placeholder="Bijv. fietsen of stevig wandelen" onChange={(e) => setWarmup(e.target.value)}
            onBlur={() => { if (warmup !== null && warmup.trim() !== (template.warmup_note ?? "")) saveTemplate({ ...template, warmup_note: warmup.trim() || null }); setWarmup(null); }}
          />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm">Geen pushup-melding<span className="block text-xs text-faint">op dagen met deze training</span></span>
          <Toggle checked={template.mute_pushups} onChange={(v) => saveTemplate({ ...template, mute_pushups: v })} label="Geen pushup-melding op dagen met deze training" />
        </div>
      </section>

      {current && <RowEditor key={current.id} row={current} ex={exOf(current)} onClose={() => setEditing(null)} />}
      {adding && <AddExercise template={template} used={new Set(rows.map((r) => r.exercise_id))} onClose={() => setAdding(false)} />}
    </div>
  );
}
