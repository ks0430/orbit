/** Opening a note's file (not a picture: those go to the pictures' viewer), in the apps.
 *  A PDF on the file store opens in the in-app browser (expo-web-browser), so closing it is back in Orbit: on iOS the
 *  file itself (its sheet shows PDFs); on Android Orbit's own PDF page (src/app/pdf.tsx, lib/pdfPage) with the file's
 *  address after the "#", because Chrome's in-app tab there cannot show a PDF, it only downloads it.
 *  Anything else, and a file kept on this device only (a file:// address the sheet cannot open), goes to the system as
 *  before. The web's is lib/openFile.web.ts (a PDF opens inside Orbit). */
import { Linking, Platform } from "react-native"
import * as WebBrowser from "expo-web-browser"
import { hasFileStore, link } from "./fileLinks"
import type { NoteFile } from "./notes"
import { openWay, pdfPageUrl } from "./pdfPage"
import { isPdf } from "./pdfView"

export type OpenSays = { unavailable: string; gone: string }

/** open `file`; `say` = a toast when it cannot be had */
export async function openFile(file: NoteFile, say: (s: string) => void, words: OpenSays): Promise<void> {
  // Android, a PDF: its "save it" address too, in the same call to the API (the page's download button)
  // just sent from this device, the apps hold a file:// copy that a browser or another app is not given (Android: "Couldn't
  // open that file", EV0-121): the file store's own address instead, once there is a file store
  const stored = hasFileStore()
  const [url, save] = await Promise.all([link(file, "full", stored), Platform.OS === "android" && isPdf(file) ? link(file, "download", stored) : null])
  if (!url) return say(hasFileStore() ? words.unavailable : words.gone)
  const way = openWay(Platform.OS, file, url)
  if (way !== "system") {
    try {
      const target = way === "page" ? pdfPageUrl({ url, name: file.name, download: save ?? undefined }) : url
      await WebBrowser.openBrowserAsync(target, { toolbarColor: way === "page" ? "#0E1013" : undefined, presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET, controlsColor: "#1C1F24", dismissButtonStyle: "close", enableBarCollapsing: true })
      return
    } catch { /* no in-app browser: the system's, as before */ }
  }
  Linking.openURL(url).catch(() => say(words.unavailable))
}

/** the web takes a plain click on a PDF's link (lib/openFile.web.ts); the apps have no links */
export function pdfClick(_file: NoteFile, _e: unknown): boolean {
  return false
}
