/** Orbit's own PDF page (src/app/pdf.tsx): the web viewer (ui/PdfView.web) on a page of its own, for the Android app.
 *  Chrome's in-app tab on Android cannot show a PDF (it only downloads it), so the app opens this page in the tab instead,
 *  with the file's signed address in the part after "#": that part is never sent to a server, so the address stays out of
 *  CloudFront's and S3's logs. The page takes only https addresses on Orbit's own file store: it cannot be made to load
 *  anything else. Nothing here touches window or document (the apps import it too). */
import { config } from "./config"
import type { NoteFile } from "./notes"
import { isPdf } from "./pdfView"

const files = config as unknown as { filesBucket?: string; region: string; site: string }

/** the file store's host names: the bucket in the host, this region's endpoint (as the API signs them) */
export const FILE_HOSTS: readonly string[] = files.filesBucket
  ? [`${files.filesBucket}.s3.${files.region}.amazonaws.com`]
  : []

/** an address the page may load: https, on the file store, nothing odd (no user:password@, no other port) */
export function allowedFileUrl(raw: unknown, hosts: readonly string[] = FILE_HOSTS): raw is string {
  if (typeof raw !== "string" || raw.length > 8000) return false
  let u: URL
  try { u = new URL(raw) } catch { return false }
  return u.protocol === "https:" && !u.username && !u.password && (u.port === "" || u.port === "443")
    && hosts.includes(u.hostname.toLowerCase()) && u.pathname.length > 1
}

export type PdfPageArgs = { url: string; name: string; download?: string }

/** the page's address for a file: `site`/pdf#u=…&n=…[&d=…] */
export function pdfPageUrl(a: PdfPageArgs, site: string = files.site): string {
  const p = new URLSearchParams({ u: a.url, n: a.name })
  if (a.download) p.set("d", a.download)
  return `${site.replace(/\/+$/, "")}/pdf#${p.toString()}`
}

/** what the page was asked to show (location.hash), or null when it is not an allowed address. A download address that
 *  is not allowed is dropped (the file's own address downloads too) */
export function readPdfPage(hash: string, hosts: readonly string[] = FILE_HOSTS): PdfPageArgs | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""))
  const url = p.get("u")
  if (!allowedFileUrl(url, hosts)) return null
  const name = (p.get("n") || "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200) || fileName(url)
  const d = p.get("d")
  return { url, name, ...(allowedFileUrl(d, hosts) ? { download: d } : {}) }
}

/** the last part of an address's path, as a name */
function fileName(url: string): string {
  try { return decodeURIComponent(new URL(url).pathname.split("/").pop() || "") || "PDF" } catch { return "PDF" }
}

/** how the apps open a file: "page" = Orbit's PDF page in the in-app tab (Android: its tab cannot show a PDF),
 *  "sheet" = the file itself in the in-app browser sheet (iOS shows PDFs), "system" = handed to the system */
export function openWay(os: string, file: Pick<NoteFile, "name" | "type">, url: string): "page" | "sheet" | "system" {
  if (!isPdf(file) || !/^https:\/\//i.test(url)) return "system"
  if (os === "android") return allowedFileUrl(url) ? "page" : "sheet"
  return "sheet"
}
