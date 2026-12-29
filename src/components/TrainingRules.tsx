import { useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, ScrollText, Trash2 } from "lucide-react";
import { useData } from "../lib/store";
import type { TrainingRule } from "../lib/types";
import { Sheet } from "./Sheet";

/** Eigen regel voor een bepaald moment, of de tekst die de app anders laat zien. */
export function useRule(at: NonNullable<TrainingRule["shown_at"]>, fallback: string) {
  return useData().trainingRules.find((r) => r.shown_at === at)?.text ?? fallback;
}

function RuleEditor({ rule, first, last, onMove }: { rule: TrainingRule; first: boolean; last: boolean; onMove: (d: 1 | -1) => void }) {
  const { saveRule, deleteRule } = useData();
  const [text, setText] = useState(rule.text);
  return (
    <div className="rounded-2xl border border-line bg-surface-2 p-2">
      <textarea
        rows={2} maxLength={300} value={text} aria-label="Regel" className="input resize-none border-0 bg-transparent"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => (text.trim() ? text.trim() !== rule.text && saveRule({ ...rule, text: text.trim() }) : setText(rule.text))}
      />
      <div className="flex items-center">
        {rule.shown_at && <span className="min-w-0 flex-1 pl-3 text-xs text-faint">{rule.shown_at === "geen_zin" ? "Zie je ook bij “Geen zin”" : "Zie je ook na een gemiste training"}</span>}
        <span className="ml-auto flex">
          <button disabled={first} onClick={() => onMove(-1)} className="grid size-11 place-items-center text-muted disabled:opacity-25" aria-label="Omhoog"><ArrowUp className="size-4" /></button>
          <button disabled={last} onClick={() => onMove(1)} className="grid size-11 place-items-center text-muted disabled:opacity-25" aria-label="Omlaag"><ArrowDown className="size-4" /></button>
          <button onClick={() => confirm("Deze regel verwijderen?") && deleteRule(rule.id)} className="grid size-11 place-items-center text-muted hover:text-danger" aria-label="Regel verwijderen"><Trash2 className="size-4" /></button>
        </span>
      </div>
    </div>
  );
}

function RulesSheet({ onClose }: { onClose: () => void }) {
  const { trainingRules, saveRule } = useData();
  const rules = [...trainingRules].sort((a, b) => a.sort - b.sort);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const move = (i: number, d: 1 | -1) => {
    const a = rules[i];
    const b = rules[i + d];
    saveRule({ ...a, sort: b.sort });
    saveRule({ ...b, sort: a.sort });
  };
  return (
    <Sheet open onClose={onClose} title="Mijn regels">
      {!editing ? (
        <>
          {rules.length === 0 && <p className="py-4 text-sm text-muted">Je hebt nog geen regels. Voeg je eerste toe.</p>}
          <ol className="space-y-3">
            {rules.map((r, i) => (
              <li key={r.id} className="flex gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent/15 text-sm font-bold tabular text-accent-3">{i + 1}</span>
                <span className="pt-0.5 text-[17px] font-medium leading-snug">{r.text}</span>
              </li>
            ))}
          </ol>
          <button onClick={() => setEditing(true)} className="btn btn-ghost mt-5 w-full py-3"><Pencil className="size-4" /> Aanpassen</button>
        </>
      ) : (
        <div className="space-y-2">
          {rules.map((r, i) => <RuleEditor key={r.id} rule={r} first={i === 0} last={i === rules.length - 1} onMove={(d) => move(i, d)} />)}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) saveRule({ text: draft.trim() });
              setDraft("");
            }}
          >
            <input className="input flex-1" maxLength={300} placeholder="Nieuwe regel" aria-label="Nieuwe regel" value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button className="btn btn-ghost size-12 p-0" aria-label="Regel toevoegen"><Plus className="size-4" /></button>
          </form>
          <button onClick={() => setEditing(false)} className="btn btn-primary mt-3 w-full py-3">Klaar</button>
        </div>
      )}
    </Sheet>
  );
}

/** Altijd met één tik te openen, ook tijdens een training. */
export function RulesButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-ghost h-11 shrink-0 whitespace-nowrap px-3.5"><ScrollText className="size-4" /> Regels</button>
      {open && <RulesSheet onClose={() => setOpen(false)} />}
    </>
  );
}
