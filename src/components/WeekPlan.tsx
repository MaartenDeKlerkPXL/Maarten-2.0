import { useMemo, useState, type ReactNode } from "react";
import { CalendarClock, CalendarX, Check, ChevronLeft, ChevronRight, House, Lock, Play, RotateCcw } from "lucide-react";
import { useData } from "../lib/store";
import { haptic, useToday } from "../lib/hooks";
import { addIsoDays, fmt } from "../lib/dates";
import {
  isDone, occurrences, occurrenceStatus, SKIP_REASONS, strengthWorkouts, weekGoal, weekKey, type Occurrence, type OccurrenceStatus,
} from "../lib/fitness";
import { Field, Segmented } from "./ui";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";
import { useNextTraining } from "./TrainingPlan";
import { useRule } from "./TrainingRules";

const day = (d: string) => fmt(d, "EEEE d MMMM");

function Action({ icon, title, text, onClick, primary }: { icon: ReactNode; title: string; text?: string; onClick: () => void; primary?: boolean }) {
  return (
    <button onClick={onClick} className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition active:scale-[0.98] ${primary ? "border-accent bg-accent text-white" : "border-line bg-surface-2"}`}>
      <span className={primary ? "" : "text-accent-2"}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        {text && <span className={`block text-xs ${primary ? "text-white/80" : "text-muted"}`}>{text}</span>}
      </span>
    </button>
  );
}

type View = "menu" | "move" | "skip" | "geen-zin" | "excused" | "counts";

/** Alles wat je met een geplande training kunt: verplaatsen, thuis doen of overslaan met een reden. */
export function TrainingSheet({ training: o, start: view0 = "menu", onClose }: { training: Occurrence; start?: View; onClose: () => void }) {
  const data = useData();
  const { workouts, sets, exercises, templates, plannedTrainings, savePlanned, resetPlanned } = data;
  const toast = useToast();
  const today = useToday();
  const { start, startHome, running } = useNextTraining();
  const [view, setView] = useState<View>(view0);
  const [reason, setReason] = useState<string>("");
  const [until, setUntil] = useState(o.date);
  const noExcuse = useRule("geen_zin", "Geen zin is geen reden om over te slaan.");
  const done = useMemo(() => strengthWorkouts(workouts, sets, exercises), [workouts, sets, exercises]);
  const homeTemplate = [...templates].sort((a, b) => a.sort - b.sort).find((t) => t.active && t.place === "thuis");
  const past = o.lastDay < today; // niet meer te doen, wel nog af te melden
  const now = o.date <= today && !past; // vandaag of nog in te halen
  const canHome = o.template.place !== "thuis" && (now || !!homeTemplate);
  const changed = plannedTrainings.some((p) => p.original_date === o.original);

  const close = (message?: string) => {
    haptic(10);
    if (message) toast.show(message);
    onClose();
  };
  const move = (date: string) => {
    if (date === o.original && !changed) return close();
    savePlanned(o.original, { planned_date: date, status: "gepland", reason: null });
    close(`${o.template.name} staat nu op ${day(date)}.`);
  };
  const home = () => {
    if (now) {
      onClose();
      return startHome(o);
    }
    savePlanned(o.original, { planned_date: o.date, template_id: homeTemplate!.id, status: "gepland", reason: null });
    close(`${day(o.date)} doe je de thuistraining.`);
  };
  const skip = (why: string, to = o.date) => {
    const list = [o, ...occurrences(data, addIsoDays(o.date, 1), to).filter((x) => x.original !== o.original && !isDone(x, done))];
    for (const x of list) savePlanned(x.original, { planned_date: x.date, status: "overgeslagen", reason: why });
    const excused = SKIP_REASONS.find((r) => r.value === why)?.excused;
    close(excused ? `${list.length > 1 ? `${list.length} trainingen` : o.template.name} afgemeld. Dit breekt je reeks niet.` : "Overgeslagen. De volgende sla je niet over.");
  };

  const alternatives = !past && (
    <>
      {canHome && <Action icon={<House className="size-5" />} title="Thuistraining" text={now ? "Nu thuis, telt gewoon mee" : `Op ${fmt(o.date, "EEEE")} thuis, telt gewoon mee`} onClick={home} />}
      <Action icon={<CalendarClock className="size-5" />} title="Verplaatsen" text="Een andere dag is geen gemiste training" onClick={() => setView("move")} />
    </>
  );
  const back = (to: View) => view !== view0 && (
    <button onClick={() => setView(to)} className="-ml-1 mb-3 inline-flex min-h-11 items-center gap-0.5 text-sm font-medium text-accent-2"><ChevronLeft className="size-4" /> Terug</button>
  );

  // verplaatsen: tien dagen vanaf vandaag, of vanaf het begin van die week
  const from = [today, weekKey(o.date)].sort()[1];
  const days = Array.from({ length: 10 }, (_, i) => addIsoDays(from, i)).filter((d) => d !== o.date || o.skipped);
  const others = new Map(occurrences(data, from, addIsoDays(from, 10)).filter((x) => x.original !== o.original && !x.skipped).map((x) => [x.date, x.template.name]));

  return (
    <Sheet open onClose={onClose} title={o.template.name}>
      <p className="-mt-1 mb-4 text-sm text-muted first-letter:uppercase">
        {day(o.date)}{o.moved && ` · volgens schema ${fmt(o.original, "EEEE d MMMM")}`}{o.skipped && ` · overgeslagen: ${o.reason}`}
      </p>
      {view === "menu" && (
        <div className="space-y-2">
          {o.skipped && !past ? (
            <Action primary icon={<RotateCcw className="size-5" />} title="Toch doen" onClick={() => { savePlanned(o.original, { status: "gepland", reason: null }); close(`${o.template.name} staat weer gepland.`); }} />
          ) : (
            now && !running && <Action primary icon={<Play className="size-5" fill="currentColor" />} title={`Start ${o.template.name}`} onClick={() => { onClose(); start(o); }} />
          )}
          {alternatives}
          {(!o.skipped || past) && <Action icon={<CalendarX className="size-5" />} title={past ? "Reden opgeven" : "Overslaan"} text={past ? "Was je ziek, geblesseerd of op vakantie?" : "Met een reden"} onClick={() => setView("skip")} />}
          {changed && !o.skipped && !past && <Action icon={<RotateCcw className="size-5" />} title="Terug naar het schema" onClick={() => { resetPlanned(o.original); close("Teruggezet naar je schema."); }} />}
        </div>
      )}
      {view === "move" && (
        <>
          {back(view0 === "skip" ? "skip" : "menu")}
          <p className="mb-2 text-sm font-medium">Naar welke dag?</p>
          <div className="grid grid-cols-2 gap-2">
            {days.map((d) => (
              <button key={d} onClick={() => move(d)} className="min-h-14 rounded-2xl border border-line bg-surface-2 px-3 py-2 text-left active:scale-[0.97]">
                <span className="block text-sm font-semibold first-letter:uppercase">{d === today ? "Vandaag" : fmt(d, "EEEE d MMM")}</span>
                {others.has(d) && <span className="block text-xs text-amber-300">Ook {others.get(d)}</span>}
              </button>
            ))}
          </div>
        </>
      )}
      {view === "skip" && (
        <>
          {back("menu")}
          <p className="mb-2 text-sm font-medium">Waarom lukt het niet?</p>
          <div className="grid grid-cols-2 gap-2">
            {SKIP_REASONS.map((r) => (
              <button key={r.value} onClick={() => { setReason(r.value); setView(r.excused ? "excused" : "counts"); }} className="btn btn-ghost min-h-14 text-[15px]">{r.label}</button>
            ))}
            <button onClick={() => setView("geen-zin")} className="btn btn-ghost min-h-14 text-[15px]">Geen zin</button>
          </div>
        </>
      )}
      {view === "geen-zin" && (
        <>
          {back("skip")}
          <p className="mb-4 rounded-2xl border border-accent/30 bg-accent/10 p-4 font-display text-xl font-bold leading-snug">{noExcuse}</p>
          <div className="space-y-2">
            {past ? <Action primary icon={<Check className="size-5" />} title="Oké" text="De volgende sla je niet over" onClick={() => close()} /> : now && !running
              ? <Action primary icon={<Play className="size-5" fill="currentColor" />} title={`Start ${o.template.name}`} text="Komen is genoeg, het hoeft niet zwaar" onClick={() => { onClose(); start(o); }} />
              : <Action primary icon={<Check className="size-5" />} title="Ik ga gewoon" onClick={() => close()} />}
            {alternatives}
          </div>
        </>
      )}
      {view === "excused" && (
        <>
          {back("skip")}
          <p className="mb-4 text-sm text-muted">{reason === "vakantie" ? "Fijne vakantie." : "Beterschap."} Dit telt niet als gemist en breekt je reeks niet.</p>
          <Field label="Tot en met" hint="Alle trainingen tot en met deze dag meld je in één keer af.">
            <input type="date" className="input" min={o.date} value={until} onChange={(e) => setUntil(e.target.value)} />
          </Field>
          <button onClick={() => skip(reason, until > o.date ? until : o.date)} className="btn btn-primary mt-4 w-full py-3.5">Afmelden</button>
        </>
      )}
      {view === "counts" && (
        <>
          {back("skip")}
          <p className="mb-4 text-sm text-muted">Overslaan om deze reden telt als een gemiste training.{!past && " Verplaatsen of thuis trainen niet."}</p>
          <div className="space-y-2">
            {alternatives}
            <Action icon={<CalendarX className="size-5" />} title={past ? "Reden bewaren" : "Toch overslaan"} text="De volgende sla je dan niet over" onClick={() => skip(reason)} />
          </div>
        </>
      )}
    </Sheet>
  );
}

const STATUS: Record<OccurrenceStatus, { label: string; className: string }> = {
  gedaan: { label: "Gedaan", className: "bg-emerald-400/10 text-emerald-300" },
  vandaag: { label: "Vandaag", className: "bg-accent/15 text-accent-3" },
  inhalen: { label: "Inhalen", className: "bg-amber-400/15 text-amber-300" },
  gemist: { label: "Gemist", className: "bg-red-400/10 text-red-300" },
  overgeslagen: { label: "Overgeslagen", className: "bg-red-400/10 text-red-300" },
  vrij: { label: "Afgemeld", className: "bg-surface-3 text-muted" },
  gepland: { label: "Gepland", className: "bg-surface-3 text-muted" },
};

/** Weekoverzicht: trainingen bekijken, verplaatsen en de week vastzetten. */
export function WeekPlan() {
  const data = useData();
  const { workouts, sets, exercises, trainingPeriods, trainingWeeks, trainingSchedule, confirmWeek, unconfirmWeek } = data;
  const today = useToday();
  const done = useMemo(() => strengthWorkouts(workouts, sets, exercises), [workouts, sets, exercises]);
  const week = weekKey(today);
  const list = (start: string) => occurrences(data, start, addIsoDays(start, 6));
  const isOpen = (o: Occurrence) => ["vandaag", "inhalen", "gepland"].includes(occurrenceStatus(o, done, today));
  // is deze week klaar (meestal op zondag na de training), dan gaat het over de volgende
  const [choice, setChoice] = useState<"vorige" | "deze" | "volgende" | null>(null);
  const shown = choice ?? (list(week).some(isOpen) ? "deze" : "volgende");
  const start = addIsoDays(week, { vorige: -7, deze: 0, volgende: 7 }[shown]);
  const items = list(start);
  const [selected, setSelected] = useState<Occurrence | null>(null);
  if (!trainingSchedule.length) return null;
  const confirmed = trainingWeeks.some((w) => w.week_start === start);
  const goal = weekGoal(trainingPeriods, start, items.length);

  return (
    <section className="card card-pad mb-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="section-title">Weekplanning</h2>
        <span className="text-xs text-faint">{fmt(start, "d MMM")} – {fmt(addIsoDays(start, 6), "d MMM")} · doel {goal}×</span>
      </div>
      <Segmented options={[{ value: "vorige", label: "Vorige" }, { value: "deze", label: "Deze week" }, { value: "volgende", label: "Volgende" }]} value={shown} onChange={setChoice} />
      <div className="mt-2 divide-y divide-line">
        {items.length === 0 && <p className="py-4 text-sm text-muted">Geen trainingen gepland.</p>}
        {items.map((o) => {
          const status = occurrenceStatus(o, done, today);
          const s = STATUS[status];
          const fixed = status === "gedaan";
          return (
            <button key={o.original} disabled={fixed} onClick={() => setSelected(o)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
              <span className="w-12 shrink-0 text-sm text-muted">
                <span className="block font-semibold text-text first-letter:uppercase">{fmt(o.date, "EEEEEE")}</span>
                {fmt(o.date, "d MMM")}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{o.template.name}</span>
                {(o.moved || o.reason) && <span className="block truncate text-xs text-faint">{[o.moved && `verplaatst van ${fmt(o.original, "EEEE")}`, o.skipped && o.reason].filter(Boolean).join(" · ")}</span>}
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${s.className}`}>{s.label}</span>
              {fixed ? <span className="size-4" /> : <ChevronRight className="size-4 shrink-0 text-faint" />}
            </button>
          );
        })}
      </div>
      {shown !== "vorige" && items.some(isOpen) && (confirmed ? (
        <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl bg-emerald-400/10 py-1 pl-4 pr-1 text-sm font-medium text-emerald-300">
          <span className="flex items-center gap-2"><Lock className="size-4" /> Deze week staat vast</span>
          <button onClick={() => unconfirmWeek(start)} className="min-h-11 px-3 text-xs text-muted">Losmaken</button>
        </div>
      ) : (
        <button onClick={() => { haptic([10, 30, 10]); confirmWeek(start); }} className="btn btn-ghost mt-2 w-full py-3"><Lock className="size-4" /> Zet {shown === "volgende" ? "volgende week" : "deze week"} vast</button>
      ))}
      {selected && <TrainingSheet training={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}
