/** which pictures the full-screen viewer shows (ui/FileViewer), and which of them: set by a tap on a picture in a note.
 *  One viewer for the whole app, so this is kept here, outside the notes' own drawing. */
import { useSyncExternalStore } from "react"
import type { NoteFile } from "./notes"

/** a note's pictures, the one to begin with, and a line about the note ("Weekend by the coast · Tue 15 Dec") */
export type Viewing = { files: NoteFile[]; index: number; caption: string }

let now: Viewing | null = null
const watchers = new Set<() => void>()
const set = (v: Viewing | null) => { now = v; watchers.forEach((f) => f()) }

export const openViewer = (v: Viewing) => { if (v.files.length) set({ ...v, index: clamp(v.index, v.files.length) }) }
export const closeViewer = () => set(null)
/** to the next (1) or the one before (-1); it stops at the first and the last */
export const stepViewer = (by: number) => { if (now) set({ ...now, index: clamp(now.index + by, now.files.length) }) }
export const showInViewer = (index: number) => { if (now) set({ ...now, index: clamp(index, now.files.length) }) }
export const useViewing = () => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f) } }, () => now, () => null)

export const clamp = (i: number, n: number): number => Math.max(0, Math.min(Math.max(0, n - 1), Math.round(i) || 0))

/** a finger let go after moving this far: the next picture (1), the one before (-1), close (a pull down), or nothing.
 *  Mostly sideways for a step, mostly downwards to close */
export function swipeTo(dx: number, dy: number): 1 | -1 | "close" | 0 {
  if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.2) return dx < 0 ? 1 : -1
  if (dy >= 90 && dy > Math.abs(dx) * 1.5) return "close"
  return 0
}

/** where the small square goes while the whole picture is on its way: the square is the middle of the picture, so it is
 *  drawn exactly where that middle will be (a square as tall as the fitted picture's short side, centred). The whole
 *  picture then covers it. Null when the picture's size or the room is not known. */
export function squareInStage(roomW: number, roomH: number, w?: number, h?: number): { left: number; top: number; side: number } | null {
  if (!(roomW > 0 && roomH > 0) || !w || !h || !(w > 0 && h > 0)) return null
  const k = Math.min(roomW / w, roomH / h)
  const side = Math.min(w * k, h * k)
  return { left: (roomW - side) / 2, top: (roomH - side) / 2, side }
}
