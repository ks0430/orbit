/** the rich writing box (web, behind the "richEditor" switch) as the composer sees it: Markdown in, Markdown out */
import type { SlashKind } from "../lib/compose"
import type { Classic, Tone } from "../lib/themes"

/** the cursor's line: its words before and after the cursor; `atom` = in code or a link (no #tag or "/" starts there) */
export type RichCaret = { before: string; after: string; collapsed: boolean; atom: boolean }
export type RichFormat = "bold" | "italic" | "bullet" | "number" | "check" | "link"

export type RichFieldHandle = {
  focus(): void
  /** put `text` in place of the `before` characters before the cursor and the `after` ones after it */
  replaceAround(before: number, after: number, text: string): void
  /** a format button: on the selection (or the cursor's line) */
  format(f: RichFormat): void
  /** a "/" command: the "/word" (`n` characters before the cursor) goes and the format is put there */
  slash(kind: SlashKind, n: number): void
}

export type RichFieldProps = {
  /** the note's Markdown, exactly as it is stored */
  value: string
  onChange: (md: string) => void
  placeholder: string
  placeholderColor: string
  label: string
  maxHeight: number
  marginBottom: number
  /** the surface the words stand on */
  tone: Tone
  classic: Classic | null
  weight: 300 | 400
  /** the tags with a colour of their own: lower-case name → the chip's fill and text */
  chips: Record<string, { fill: string; text: string }>
  /** take the focus once it is ready (the plain box had it) */
  focusNow?: boolean
  /** a key, before the editor acts on it. True = it was dealt with (send, a "/" command, a format) */
  onKey: (e: KeyboardEvent) => boolean
  onCaret: (c: RichCaret) => void
  onComposing: (on: boolean) => void
  onFocus: () => void
  onBlur: () => void
}
