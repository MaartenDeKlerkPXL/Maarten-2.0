// Gegevens van de kaart: ophalen, afvinken en bewaren op de telefoon.
// De sleutel komt bij het koppelen uit het dashboard en staat alleen in de sleutelhanger van dit script.
import { Script, Widget } from "scripting"

declare const Keychain: any
declare const Storage: any

const API = "https://kocljptisexuwwpcsidd.supabase.co/rest/v1/rpc/tick_card"
const API_KEY = "sb_publishable_oAYXOBXwPPkGCYFF9S9HRQ_NKTWq4Ve" // publieke sleutel, staat ook in de app

export type Item = { kind: "todo" | "habit"; id: string; title: string; done: boolean; late: boolean; time: string | null }
export type Card = { day: string; items: Item[]; note?: string }
export type Tick = { day: string; kind: string; id: string; done: boolean }

export const SCRIPT = "Afvinkkaart"
export const EMPTY: Card = { day: "", items: [], note: "Nog niet gekoppeld" }

export const isPaired = () => !!Keychain.get("key")
export const pair = (key: string) => Keychain.set("key", key)
export const saved = (): Card => Storage.get("card") ?? EMPTY
export const save = (card: Card) => { Storage.set("card", card); return card }

async function call(body: object): Promise<Card> {
  const res = await fetch(API, {
    method: "POST",
    headers: { apikey: API_KEY, "content-type": "application/json" },
    body: JSON.stringify({ p_key: Keychain.get("key"), ...body }),
    timeout: 12,
  })
  if (res.status === 401 || res.status === 403) throw new Error("Koppel opnieuw in het dashboard")
  if (!res.ok) throw new Error("Even geen verbinding")
  return await res.json()
}

/** Lijst van vandaag. Zonder verbinding blijft de laatste lijst staan, met een melding erbij. */
export async function load(): Promise<Card> {
  if (!isPaired()) return EMPTY
  try {
    return save(await call({}))
  } catch (e) {
    return { ...saved(), note: note(e) }
  }
}

/** Direct zichtbaar, nog niet opgeslagen. */
export const withTick = (card: Card, t: Tick): Card =>
  ({ day: card.day, items: card.items.map((i) => (i.id === t.id ? { ...i, done: t.done } : i)) })

/** Opslaan in het dashboard. Lukt dat niet, dan gaat het bolletje terug zoals het was. */
export async function tick(t: Tick): Promise<Card> {
  try {
    return save(await call({ p_day: t.day, p_kind: t.kind, p_id: t.id, p_done: t.done }))
  } catch (e) {
    return { ...save(withTick(saved(), { ...t, done: !t.done })), note: note(e) }
  }
}

const note = (e: unknown) => (e instanceof Error && /^(Koppel|Even)/.test(e.message) ? e.message : "Even geen verbinding")

/** Past niet alles, dan gaan eerst de afgevinkte eruit. De volgorde blijft gelijk, zodat bolletjes niet verspringen. */
export function fit(items: Item[], max: number): { shown: Item[]; more: number } {
  const drop = new Set<string>()
  for (const i of items.filter((x) => x.done).reverse()) if (items.length - drop.size > max) drop.add(i.id)
  const shown = items.filter((i) => !drop.has(i.id)).slice(0, max)
  return { shown, more: items.filter((i) => !i.done && !shown.includes(i)).length }
}

const DAYS = ["Zondag", "Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag"]
export const dayName = (day: string) => (day ? DAYS[new Date(day + "T12:00:00").getDay()] : "Vandaag")
export const runUrl = () => Script.createRunSingleURLScheme(SCRIPT)
export const reloadWidgets = () => Widget.reloadAll()
