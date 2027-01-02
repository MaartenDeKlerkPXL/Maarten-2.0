// Voor Opdrachten (Shortcuts): "Run Script" ververst de kaart, bijvoorbeeld elke ochtend.
import { Intent, Script } from "scripting"
import { load, reloadWidgets } from "./card"
import { showCard } from "./live_activity"

async function main() {
  const card = await load()
  const ok = await showCard(card, true)
  reloadWidgets()
  Script.exit(Intent.text(ok ? "De kaart staat op je vergrendelscherm" : "De kaart kon niet starten"))
}

main()
