// Openen = kaart op het vergrendelscherm zetten. Het dashboard geeft bij het koppelen eenmalig de sleutel mee.
import { LiveActivity, Script } from "scripting"
import { isPaired, load, pair, reloadWidgets } from "./card"
import { showCard } from "./live_activity"

declare const Dialog: any

async function main() {
  const key = Script.queryParameters?.koppel
  if (typeof key === "string" && /^[0-9a-f]{64}$/.test(key)) pair(key)
  if (!isPaired()) {
    return Dialog.alert({ title: "Nog niet gekoppeld", message: "Open je dashboard, ga naar Meer, Instellingen, Afvinkkaart en tik op Koppelen." })
  }
  const card = await load()
  reloadWidgets()
  if (!(await LiveActivity.areActivitiesEnabled())) {
    return Dialog.alert({ title: "Live Activities staan uit", message: "Zet ze aan: iPhone Settings, Apps, Scripting, Live Activities." })
  }
  const ok = await showCard(card, true)
  await Dialog.alert(
    card.note ? { title: card.note, message: "De kaart toont de laatst bekende lijst." }
      : ok ? { title: "Je kaart staat klaar", message: "Vergrendel je telefoon om hem te zien." }
      : { title: "Dat lukte niet", message: "Sluit Scripting, open het opnieuw en probeer het nog eens." },
  )
}

main().catch((e) => Dialog.alert({ title: "Er ging iets mis", message: String(e) })).finally(() => Script.exit())
