// iOS start dit bestand als je op een bolletje tikt.
import { showCard } from "./live_activity"
import { screen } from "./tick"

screen.show = (card) => showCard(card, false)

export { TickIntent } from "./tick"
