import { useCallback, useEffect, useState } from "react";
import { Download, Link2, ListChecks, Loader2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { fmt } from "../lib/dates";
import { useToast } from "./Toast";

const SCRIPT = "Afvinkkaart"; // naam in scripting/script.json
const STORE_URL = "https://apps.apple.com/app/id6479691128";
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Laat de app Scripting het script ophalen dat bij deze versie van het dashboard hoort. */
const importUrl = () => {
  const zip = new URL(`${import.meta.env.BASE_URL}afvinkkaart.zip`, location.origin).href;
  return `scripting://import_scripts?urls=${encodeURIComponent(JSON.stringify([zip]))}`;
};

interface CardKey {
  created_at: string;
  last_used_at: string | null;
}

function Step({ n, title, hint, children }: { n: number; title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3 first:pt-0">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent/15 text-xs font-semibold text-accent-2">{n}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted">{hint}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** Kaart met bolletjes op het vergrendelscherm, via de iPhone-app Scripting (zie docs/AFVINKKAART.md). */
export function TickCardSettings() {
  const toast = useToast();
  const [key, setKey] = useState<CardKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [openUrl, setOpenUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("card_keys").select("created_at, last_used_at").maybeSingle();
    setKey(data as CardKey | null);
  }, []);
  useEffect(() => {
    load();
    const onShow = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load]);

  // De sleutel gaat rechtstreeks naar de telefoon; de database krijgt alleen de hash.
  const pair = async () => {
    setBusy(true);
    const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
    const key_hash = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))));
    const { data } = await supabase.auth.getSession();
    const { error } = await supabase.from("card_keys").upsert(
      { user_id: data.session?.user.id, key_hash, created_at: new Date().toISOString(), last_used_at: null }, { onConflict: "user_id" },
    );
    setBusy(false);
    if (error) return toast.show("Koppelen lukte niet. Probeer het zo opnieuw.", "error");
    const url = `scripting://run_single/${SCRIPT}?koppel=${secret}`;
    setOpenUrl(url);
    load();
    location.href = url;
  };

  const unpair = async () => {
    if (!confirm("De kaart loskoppelen? Hij kan je lijst dan niet meer lezen of afvinken.")) return;
    const { error } = await supabase.from("card_keys").delete().not("user_id", "is", null);
    if (error) return toast.show("Loskoppelen lukte niet.", "error");
    setKey(null);
    setOpenUrl(null);
    toast.show("Losgekoppeld");
  };

  return (
    <section className="card card-pad">
      <h2 className="section-title mb-3 flex items-center gap-2"><ListChecks className="size-3.5" />Afvinkkaart</h2>
      <p className="mb-3 text-sm text-muted">Je taken en gewoontes van vandaag als bolletjes op je vergrendelscherm. Doe dit op je iPhone, van boven naar beneden.</p>
      <div className="divide-y divide-line">
        <Step n={1} title="App Scripting" hint="Gratis in de App Store">
          <a className="btn btn-ghost px-3 py-2 text-xs" href={STORE_URL} target="_blank" rel="noreferrer"><Download className="size-3.5" /> Installeren</a>
        </Step>
        <Step n={2} title="Kaart toevoegen" hint="Opent Scripting: kies Import">
          <a className="btn btn-ghost px-3 py-2 text-xs" href={importUrl()}><ListChecks className="size-3.5" /> Toevoegen</a>
        </Step>
        <Step n={3} title="Koppelen en starten" hint={key ? (key.last_used_at ? `Gekoppeld, laatst gebruikt ${fmt(new Date(key.last_used_at), "d MMM HH:mm")}` : "Wacht op je telefoon") : "Nog niet gekoppeld"}>
          <button className={`btn ${key ? "btn-ghost" : "btn-primary"} px-3 py-2 text-xs`} disabled={busy} onClick={pair}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Link2 className="size-3.5" />} {key ? "Opnieuw" : "Koppelen"}
          </button>
        </Step>
      </div>
      {openUrl && !key?.last_used_at && (
        <a className="btn btn-primary mt-2 min-h-11 w-full" href={openUrl}>Opende Scripting niet? Tik hier</a>
      )}
      {key?.last_used_at && (
        <div className="mt-2 flex gap-2">
          <a className="btn btn-primary min-h-11 flex-1" href={`scripting://run_single/${SCRIPT}`}>Zet op vergrendelscherm</a>
          <button className="btn btn-ghost min-h-11 px-3 text-xs" onClick={unpair}>Loskoppelen</button>
        </div>
      )}
      <p className="mt-3 text-xs text-faint">iOS haalt zo'n kaart na 8 tot 12 uur zelf weg. Iedereen die je vergrendelscherm ziet, kan de titels lezen.</p>
    </section>
  );
}
