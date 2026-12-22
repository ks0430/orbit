/** Which PDF the web app's PDF viewer shows (ui/PdfViewer → ui/PdfView.web), and the small sums it needs: its zoom
 *  steps, the page in sight, how sharp a page is drawn. One viewer for the whole app, like the pictures' (lib/viewing). */
import { useSyncExternalStore } from "react"
import type { NoteFile } from "./notes"

/** a PDF, by its type or (a type the device did not know) its name */
export const isPdf = (f: Pick<NoteFile, "name" | "type">): boolean => f.type === "application/pdf" || /\.pdf$/i.test(f.name ?? "")

let now: NoteFile | null = null
const watchers = new Set<() => void>()
const set = (f: NoteFile | null) => { now = f; watchers.forEach((w) => w()) }
export const openPdf = (f: NoteFile) => set(f)
export const closePdf = () => set(null)
export const usePdf = () => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f) } }, () => now, () => null)

/** the zoom: 1 = the page as wide as the room allows (up to READ_W); − and + go along these */
export const PDF_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]
export const PDF_MIN = PDF_STEPS[0], PDF_MAX = PDF_STEPS[PDF_STEPS.length - 1]
/** a page fitted is never wider than this on a wide screen: a letter reads like a letter, not a poster */
export const READ_W = 900
export const clampPdfK = (k: number) => (Number.isFinite(k) ? Math.max(PDF_MIN, Math.min(PDF_MAX, k)) : 1)

/** the next step up (1) or down (-1) from k, from wherever a pinch left it */
export function pdfStep(k: number, by: 1 | -1): number {
  if (by > 0) return PDF_STEPS.find((s) => s > k + 0.01) ?? PDF_MAX
  return [...PDF_STEPS].reverse().find((s) => s < k - 0.01) ?? PDF_MIN
}

/** a page's width at zoom 1: the room less a margin, never wider than READ_W */
export const fitWidth = (roomW: number, phone: boolean) => Math.max(120, Math.min(READ_W, roomW - (phone ? 16 : 48)))

/** the page in sight (0-based): the last one whose top is above the middle of the room. `tops` = each page's top, in order */
export function pageAt(tops: number[], scrollTop: number, roomH: number): number {
  const mid = scrollTop + roomH / 2
  let i = 0
  while (i + 1 < tops.length && tops[i + 1] <= mid) i++
  return i
}

/** how many device pixels per CSS pixel a page is drawn at: the screen's own, less for a huge page, so a canvas stays
 *  under `maxPixels` (phones refuse bigger ones and show nothing) */
export function drawScale(cssW: number, cssH: number, dpr: number, maxPixels = 16_000_000): number {
  const want = Math.max(1, dpr || 1)
  const area = cssW * cssH
  if (!(area > 0)) return want
  return Math.max(0.5, Math.min(want, Math.sqrt(maxPixels / area)))
}
