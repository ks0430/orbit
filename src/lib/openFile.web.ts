/** Opening a note's file (not a picture: those go to the pictures' viewer), on the web: a PDF opens inside Orbit
 *  (lib/pdfView → ui/PdfView.web), anything else in a new tab. The apps' is lib/openFile.ts (in-app browser sheet). */
import { hasFileStore, link } from "./fileLinks"
import type { NoteFile } from "./notes"
import { isPdf, openPdf } from "./pdfView"

export type OpenSays = { unavailable: string; gone: string }

/** open `file`; `say` = a toast when it cannot be had */
export async function openFile(file: NoteFile, say: (s: string) => void, words: OpenSays): Promise<void> {
  if (isPdf(file)) return openPdf(file)
  const url = await link(file, "full")
  if (!url) return say(hasFileStore() ? words.unavailable : words.gone)
  window.open(url, "_blank", "noopener,noreferrer")
}

type Click = { button?: number; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean; preventDefault?: () => void; stopPropagation?: () => void }
/** a plain left click on a PDF's link opens the viewer instead of the link (a middle click, ctrl / ⌘ / shift click
 *  still open it the browser's way). True when it was taken */
export function pdfClick(file: NoteFile, e: Click): boolean {
  if (!isPdf(file)) return false
  if ((e.button ?? 0) !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return false
  e.preventDefault?.()
  e.stopPropagation?.()
  openPdf(file)
  return true
}
