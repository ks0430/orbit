import { describe, expect, it } from "vitest"
import infra from "../../infra.json"
import { allowedFileUrl, FILE_HOSTS, openWay, pdfPageUrl, readPdfPage } from "./pdfPage"

const HOST = `${infra.filesBucket}.s3.${infra.region}.amazonaws.com`
const SIGNED = `https://${HOST}/u/abc/f1/Water%20bill%20Q4.pdf?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=abc123&X-Amz-Expires=3600`
const pdf = { name: "Water bill Q4.pdf", type: "application/pdf" }

describe("the PDF page: which addresses it takes", () => {
  it("takes the file store's own host, as the API signs it", () => {
    expect(FILE_HOSTS).toEqual([HOST])
    expect(allowedFileUrl(SIGNED)).toBe(true)
    expect(allowedFileUrl(`https://${HOST.toUpperCase()}/u/a/b/c.pdf`)).toBe(true)
  })
  it("refuses anything else", () => {
    for (const bad of [
      `http://${HOST}/u/a/b/c.pdf`, // not https
      `https://evil.example.com/u/a/b/c.pdf`,
      `https://${HOST}.evil.example.com/c.pdf`, // our host as a prefix
      `https://evil.example.com/${HOST}/c.pdf`,
      `https://s3.${infra.region}.amazonaws.com/${infra.filesBucket}/c.pdf`, // path style: not how the API signs
      `https://other-bucket.s3.${infra.region}.amazonaws.com/c.pdf`,
      `https://user:pw@${HOST}/c.pdf`,
      `https://${HOST}:8443/c.pdf`,
      `https://${HOST}/`,
      `javascript:alert(1)`,
      `data:application/pdf;base64,AAAA`,
      `blob:https://${HOST}/x`,
      "", "not a url", null, undefined, 42,
    ]) expect(allowedFileUrl(bad), String(bad)).toBe(false)
  })
})

describe("the PDF page's address", () => {
  it("puts the signed address after the #, so no server sees it, and reads it back", () => {
    const page = pdfPageUrl({ url: SIGNED, name: "Water bill Q4.pdf", download: SIGNED + "&response-content-disposition=attachment" }, "https://example.cloudfront.net/")
    const u = new URL(page)
    expect(u.origin + u.pathname).toBe("https://example.cloudfront.net/pdf")
    expect(u.search).toBe("")
    expect(page.indexOf("#")).toBeLessThan(page.indexOf(HOST))
    expect(readPdfPage(u.hash)).toEqual({ url: SIGNED, name: "Water bill Q4.pdf", download: SIGNED + "&response-content-disposition=attachment" })
  })
  it("uses the live site by default", () => {
    expect(pdfPageUrl({ url: SIGNED, name: "a.pdf" }).startsWith(`${infra.site}/pdf#`)).toBe(true)
  })
  it("says no to a foreign address, drops a foreign download one, names a file without a name", () => {
    expect(readPdfPage("#u=" + encodeURIComponent("https://evil.example.com/x.pdf") + "&n=x.pdf")).toBeNull()
    expect(readPdfPage("")).toBeNull()
    expect(readPdfPage("#n=x.pdf")).toBeNull()
    const r = readPdfPage("#u=" + encodeURIComponent(SIGNED) + "&d=" + encodeURIComponent("https://evil.example.com/x.pdf"))
    expect(r).toEqual({ url: SIGNED, name: "Water bill Q4.pdf" })
    expect(readPdfPage("#u=" + encodeURIComponent(SIGNED) + "&n=%0Abad%07name.pdf")?.name).toBe("badname.pdf")
  })
})

describe("how the apps open a file", () => {
  it("Android: a PDF on the file store goes to Orbit's PDF page (its tab cannot show PDFs)", () => {
    expect(openWay("android", pdf, SIGNED)).toBe("page")
    expect(openWay("android", { name: "scan.PDF", type: "application/octet-stream" }, SIGNED)).toBe("page")
  })
  it("iOS keeps the in-app browser sheet on the file itself", () => {
    expect(openWay("ios", pdf, SIGNED)).toBe("sheet")
  })
  it("a file on this device, or not a PDF, goes to the system as before", () => {
    expect(openWay("android", pdf, "file:///data/x.pdf")).toBe("system")
    expect(openWay("ios", pdf, "file:///data/x.pdf")).toBe("system")
    expect(openWay("android", { name: "a.txt", type: "text/plain" }, SIGNED)).toBe("system")
  })
  it("Android, an https PDF somewhere the page does not take: the tab, as before", () => {
    expect(openWay("android", pdf, "https://elsewhere.example.com/a.pdf")).toBe("sheet")
  })
})
