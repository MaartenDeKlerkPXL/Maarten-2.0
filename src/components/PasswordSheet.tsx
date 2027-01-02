import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";
import { Field } from "./ui";

const MIN = 8;

function PasswordInput({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void; id: string; name: string; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...rest} className="input pr-12" type={show ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Verberg wachtwoord" : "Toon wachtwoord"} className="absolute inset-y-0 right-0 grid w-12 place-items-center text-muted">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

/** Nieuw wachtwoord kiezen terwijl je ingelogd bent. Het huidige is alleen nodig als de server erom vraagt. */
export function PasswordSheet({ email, onClose }: { email: string; onClose: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [current, setCurrent] = useState("");
  const [needsCurrent, setNeedsCurrent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < MIN) return setError(`Kies minstens ${MIN} tekens.`);
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password, ...(needsCurrent && { current_password: current }) });
    setBusy(false);
    if (!error) {
      toast.show("Je wachtwoord is gewijzigd");
      return onClose();
    }
    const text = `${error.code ?? ""} ${error.message}`;
    if (/current.?password/i.test(text)) {
      setError(needsCurrent ? "Je huidige wachtwoord klopt niet." : "Vul ook je huidige wachtwoord in.");
      setNeedsCurrent(true);
    } else if (/reauthenticat/i.test(text)) setError("Log eerst uit en weer in, en wijzig het dan meteen.");
    else if (/same_password|should be different/i.test(text)) setError("Dit is al je wachtwoord.");
    else if (/weak_password|password should/i.test(text)) setError("Dit wachtwoord is te makkelijk te raden. Maak het langer.");
    else if (/fetch|network/i.test(text)) setError("Geen verbinding. Probeer het zo opnieuw.");
    else setError(error.message);
  };

  return (
    <Sheet open onClose={onClose} title="Wachtwoord wijzigen">
      <form onSubmit={submit} className="space-y-4">
        {/* zo weet je wachtwoordbeheer bij welk account dit hoort */}
        <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
        {needsCurrent && (
          <Field label="Huidig wachtwoord"><PasswordInput id="current-password" name="current-password" autoComplete="current-password" value={current} onChange={setCurrent} /></Field>
        )}
        <Field label="Nieuw wachtwoord" hint={`Minstens ${MIN} tekens. Een paar losse woorden is makkelijk te onthouden.`}>
          <PasswordInput id="new-password" name="new-password" autoComplete="new-password" value={password} onChange={setPassword} />
        </Field>
        {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        <p className="text-xs text-muted">Op je andere apparaten log je daarna één keer opnieuw in.</p>
        <button className="btn btn-primary min-h-13 w-full" disabled={busy || !password}>
          {busy && <Loader2 className="size-4 animate-spin" />} Opslaan
        </button>
      </form>
    </Sheet>
  );
}
