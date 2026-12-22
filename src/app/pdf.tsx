/** /pdf#u=<file address>&n=<name>[&d=<download address>]: one PDF, full screen, in the web viewer (ui/PdfView.web).
 *  For the Android app: Chrome's in-app tab cannot show a PDF, so the app opens this page in it (lib/openFile, lib/pdfPage).
 *  No sign-in, no notes: the root layout gives this page only the language, the look and the safe area (src/app/_layout). Only an
 *  address on Orbit's own file store is taken; anything else says so. The tab's own x closes it. */
import { useEffect, useState } from "react"
import { Platform, Text, View } from "react-native"
import { useT } from "../lib/lang"
import { readPdfPage, type PdfPageArgs } from "../lib/pdfPage"
import { PdfView } from "../ui/PdfView"
import { cjk } from "../ui/theme"

const PAGE = "#0E1013"
const web = Platform.OS === "web" && typeof window !== "undefined"

export default function PdfPage() {
  const { t } = useT()
  const [args] = useState<PdfPageArgs | null>(() => (web ? readPdfPage(window.location.hash) : null))
  const title = args?.name ?? "Orbit"

  // the tab's title is the file's name (the language's own title would come back: it is kept), the page dark
  useEffect(() => {
    if (!web) return
    const el = document.documentElement
    el.style.setProperty("--page", PAGE)
    el.style.colorScheme = "dark"
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAGE)
    const keep = () => { if (document.title !== title) document.title = title }
    keep()
    const mo = new MutationObserver(keep)
    mo.observe(document.head, { childList: true, subtree: true, characterData: true })
    return () => mo.disconnect()
  }, [title])

  if (!args) {
    return (
      <View {...({ dataSet: { pdfBad: "1" } } as object)} style={{ flex: 1, backgroundColor: PAGE, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text style={[cjk(400, 14, { color: "rgba(255,255,255,0.6)" }), { textAlign: "center" }]}>{t.files.pdfBadLink}</Text>
      </View>
    )
  }
  return (
    <View style={{ flex: 1, backgroundColor: PAGE }}>
      <PdfView file={{ id: "pdf-page", name: args.name, type: "application/pdf", size: 0 }} src={{ full: args.url, download: args.download }} />
    </View>
  )
}
