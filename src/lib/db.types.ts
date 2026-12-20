import type { Note, TagState } from "./notes"
import type { DayMark, DayState } from "./marks"
import type { View } from "./views"

export type Row = { kind: "note"; id: string; data: Note; dirty: boolean } | { kind: "tag"; id: string; data: TagState; dirty: boolean }
  | { kind: "view"; id: string; data: View; dirty: boolean } | { kind: "mark"; id: string; data: DayMark; dirty: boolean }
  | { kind: "day"; id: string; data: DayState; dirty: boolean }

/** local store, one namespace per account ("local", "demo", "u:<sub>") */
export interface DB {
  load(ns: string): Promise<{ rows: Row[]; meta: Record<string, string> }>
  put(ns: string, rows: Row[]): Promise<void>
  setMeta(ns: string, key: string, value: string): Promise<void>
  clear(ns: string): Promise<void>
}
