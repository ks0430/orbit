/** The PDF viewer's place in the app (web only; the apps open PDFs in the in-app browser, lib/openFile). It stays empty
 *  until a PDF is opened, then loads the viewer (ui/PdfView.web) and, through it, PDF.js: neither is in the main bundle. */
import { useEffect, useState, type ComponentType } from "react"
import { Platform } from "react-native"
import type { NoteFile } from "../lib/notes"
import { closePdf, usePdf } from "../lib/pdfView"
import { useBackCloses } from "../lib/webHistory"

type View = ComponentType<{ file: NoteFile; onClose: () => void }>

export function PdfViewer() {
  const file = usePdf()
  const [View, setView] = useState<View | null>(null)
  const want = Platform.OS === "web" && !!file
  useBackCloses(want, closePdf)
  useEffect(() => {
    if (!want || View) return
    let gone = false
    import("./PdfView").then((m) => { if (!gone) setView(() => m.PdfView as View) }).catch(() => {})
    return () => { gone = true }
  }, [want, View])
  if (!want || !View || !file) return null
  return <View key={file.id} file={file} onClose={closePdf} />
}
