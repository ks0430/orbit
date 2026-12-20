/** undo and redo for everything the user changes (pure): each change is one step, a list of rows before and after it.
 *  Kept for as long as the app is open; changes that arrive from other devices are not steps. */
import type { Row } from "./db.types"
import type { DayMark, DayState } from "./marks"
import { shownAt, type Note, type TagState } from "./notes"

export type Data = Note | TagState | DayMark | DayState
/** `before` undefined = the row did not exist yet */
export type Change = { kind: Row["kind"]; id: string; before?: Data; after: Data }
export type Step = { id: number; changes: Change[] }
export type History = { past: Step[]; future: Step[] }
export type What = "add" | "delete" | "restore" | "edit" | "status" | "move" | "tag" | "plan" | "star" | "mark"

export const EMPTY: History = { past: [], future: [] }
export const MAX_STEPS = 100

/** the same content, whenever it was written. Where a note stands (`at`), how long its log is and which files it has
 *  are content too: moving a note to today or taking a file off changes neither its words nor its status */
export function same(a: Data | undefined, b: Data | undefined): boolean {
  const key = (d: any) => JSON.stringify(!d || d.deleted ? null : [d.body, d.status, d.state, d.color, d.merged_into, d.at, d.log?.length || null, d.files?.map((f: { id: string }) => f.id).join() || null, d.timed, d.repeat, d.star, d.name, d.icon, d.from, d.to, d.yearly, d.crossed].map((x) => x ?? null))
  return key(a) === key(b)
}

/** a new change: it can be undone, and what was undone before it can no longer be redone */
export function record(h: History, step: Step): History {
  const changes = step.changes.filter((c) => !same(c.before, c.after))
  return changes.length ? { past: [...h.past, { ...step, changes }].slice(-MAX_STEPS), future: [] } : h
}

export type Move = { history: History; step: Step; rows: { kind: Row["kind"]; id: string; data: Data }[] } | null

/** one step back or forward, and the rows to write for it. A row that has been changed since (on another device) is left
 *  alone; a step with nothing left to do is dropped and the next one is taken. `id` = this step, if it is still the one
 *  next in line or further back (the "Undo" of a message) */
export function move(h: History, dir: "undo" | "redo", now: (kind: Row["kind"], id: string) => Data | undefined, t: number, id?: number): Move {
  const undo = dir === "undo"
  const from = [...(undo ? h.past : h.future)], to = undo ? h.future : h.past
  while (from.length) {
    const i = id == null ? from.length - 1 : from.findIndex((s) => s.id === id)
    if (i < 0) return null
    const last = i === from.length - 1
    const [step] = from.splice(i, 1)
    const rows = step.changes.filter((c) => same(now(c.kind, c.id), undo ? c.after : c.before)).map((c) => {
      const want = undo ? c.before : c.after
      // a row that was not there before is deleted softly, so the deletion reaches the other devices
      const { deleted, ...rest } = want ?? { ...c.after, deleted: true }
      return { kind: c.kind, id: c.id, data: { ...rest, ...(deleted ? { deleted } : {}), updated: t } as Data }
    })
    if (rows.length) {
      const other = last ? [...to, step] : to // out of order: it cannot be redone, the later steps stand on it
      return { history: undo ? { past: from, future: other } : { past: other, future: from }, step, rows }
    }
    if (id != null) return null
  }
  return null
}

/** what a step did, for the words shown after undoing it */
export function what(step: Step): What {
  const c = step.changes[0], a = c.before as Note | undefined, b = c.after as Note
  if (c.kind === "tag") return "tag"
  if (c.kind === "mark" || c.kind === "day") return "mark"
  if (b.deleted) return "delete"
  if (!a) return "add"
  if (a.deleted) return "restore"
  const files = (n: Note) => n.files?.map((f) => f.id).join() ?? ""
  if (a.body !== b.body || files(a) !== files(b)) return "edit"
  // a move writes the note's log ("moved from …"); a date set in "Date & repeat" does not
  if (shownAt(a) !== shownAt(b)) return (a.log?.length || 0) !== (b.log?.length || 0) ? "move" : "plan"
  // a date given to a plain note makes it a to-do as well: that is still the date being set
  if (!a.timed !== !b.timed || JSON.stringify(a.repeat ?? null) !== JSON.stringify(b.repeat ?? null)) return "plan"
  if (a.status !== b.status) return "status"
  return !a.star !== !b.star ? "star" : "status"
}
