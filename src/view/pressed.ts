// Whether a button — a popup's option, a card's quick action, the Esc label — is drawn pressed: the button held down,
// or just pressed, sends its command, or its key is the one down (`BuildCompositionInput.pressed`).

import type { BuildCommand } from "../build/types.ts"
import type { BuildCompositionInput } from "./build.ts"

export function isPressed(input: Pick<BuildCompositionInput, "pressed">, command: BuildCommand, hotkey: string, enterRow = false): boolean {
  const pressed = input.pressed
  if (pressed === undefined) return false
  if (JSON.stringify(pressed.command) === JSON.stringify(command)) return true
  if (pressed.label === hotkey) return true
  return enterRow && pressed.label === "enter"
}
