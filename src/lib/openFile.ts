/** Opening a note's file (not a picture: those go to the pictures' viewer), in the apps.
 *  A PDF on the file store opens in the in-app browser sheet (expo-web-browser), so closing it is back in Orbit.
 *  Anything else, and a file kept on this device only (a file:// address the sheet cannot open), goes to the system as
 *  before. The web's is lib/openFile.web.ts (a PDF opens inside Orbit). */
import { Linking } from "react-native"
import * as WebBrowser from "expo-web-browser"
import { hasFileStore, link } from "./fileLinks"
import type { NoteFile } from "./notes"
import { isPdf } from "./pdfView"

export type OpenSays = { unavailable: string; gone: string }

/** open `file`; `say` = a toast when it cannot be had */
export async function openFile(file: NoteFile, say: (s: string) => void, words: OpenSays): Promise<void> {
  const url = await link(file, "full")
  if (!url) return say(hasFileStore() ? words.unavailable : words.gone)
  if (isPdf(file) && /^https:\/\//i.test(url)) {
    try {
      await WebBrowser.openBrowserAsync(url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET, controlsColor: "#1C1F24", dismissButtonStyle: "close", enableBarCollapsing: true })
      return
    } catch { /* no in-app browser: the system's, as before */ }
  }
  Linking.openURL(url).catch(() => say(words.unavailable))
}

/** the web takes a plain click on a PDF's link (lib/openFile.web.ts); the apps have no links */
export function pdfClick(_file: NoteFile, _e: unknown): boolean {
  return false
}
