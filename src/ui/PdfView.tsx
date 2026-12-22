/** The apps have no PDF viewer of their own: a PDF opens in the in-app browser sheet (lib/openFile). The web's is
 *  ui/PdfView.web.tsx */
import type { NoteFile } from "../lib/notes"

export function PdfView(_: { file: NoteFile; onClose?: () => void; src?: { full: string; download?: string } }) {
  return null
}
