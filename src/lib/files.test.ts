import { afterEach, describe, expect, it } from "vitest"
import { demoNotes } from "./demo"
import {
  admit, cleanFiles, cleanType, FILE_MAX_BYTES, fileId, fileLine, FILES_MAX, drawsHeic, fit, isFileId, isHeic, isPicture, jpegName, keepsAsIs, kindText, NAME_MAX, pastedName, PICTURE_MAX, safeName, sameFiles,
  setDrawsHeic, sizeText, splitFiles, squares, thumbCrop, typeOf, uploadAs, type NoteFile,
} from "./files"
import { EMPTY, move, record, same, what } from "./history"
import { fallbackTitle, type Note } from "./notes"
import { clamp, squareInStage, swipeTo } from "./viewing"

const A = "3f2b8c1e-5d47-4a9e-9b21-0c7e5a1d2f30", B = "7a1c2d3e-4f50-4617-8829-3a4b5c6d7e8f"
const pic: NoteFile = { id: A, name: "coast-02.jpg", type: "image/jpeg", size: 345678, w: 2000, h: 1500, thumb: true }
const pdf: NoteFile = { id: B, name: "Water bill Q4.pdf", type: "application/pdf", size: 212 * 1024 }
const idN = (n: number) => `${n.toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`

describe("file ids", () => {
  it("are uuids", () => {
    expect(isFileId(fileId())).toBe(true)
    let seed = 1
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const ids = Array.from({ length: 50 }, () => fileId(rnd))
    expect(ids.every(isFileId)).toBe(true)
    expect(new Set(ids).size).toBe(50)
    expect(ids[0][14]).toBe("4")
    expect("89ab").toContain(ids[0][19])
  })
  it("nothing else is one", () => {
    for (const bad of ["", "abc", A.toUpperCase(), `${A}\n`, `../${A}`, A.slice(1), null, 5, undefined]) expect(isFileId(bad)).toBe(false)
  })
})

describe("names", () => {
  it("plain names stay", () => {
    for (const n of ["Water bill Q4.pdf", "coast-02.jpg", "笔记 2026.png", "a", "résumé (final).docx"]) expect(safeName(n)).toBe(n)
  })
  it("no folders, no control or invisible characters", () => {
    expect(safeName("../../etc/passwd")).toBe("passwd")
    expect(safeName("C:\\Users\\me\\scan.pdf")).toBe("scan.pdf")
    expect(safeName("a/b/")).toBe("file")
    expect(safeName("..hidden")).toBe("hidden")
    expect(safeName("a\u0000b\nc\td.txt")).toBe("abcd.txt")
    expect(safeName("in\u202evoice\u200b.pdf")).toBe("invoice.pdf")
    expect(safeName("a\u2028b\u2029c")).toBe("abc")
    expect(safeName("  spaced .txt  ")).toBe("spaced .txt")
  })
  it("never empty, never not a string", () => {
    for (const v of ["", "   ", "...", "/", "\u0000", null, 7, [], {}, undefined]) expect(safeName(v)).toBe("file")
  })
  it("long names keep their ending", () => {
    const n = safeName("x".repeat(300) + ".pdf")
    expect([...n].length).toBe(NAME_MAX)
    expect(n.endsWith(".pdf")).toBe(true)
    expect([...safeName("y".repeat(300))].length).toBe(NAME_MAX)
    expect([...safeName("图".repeat(300) + ".jpeg")].length).toBe(NAME_MAX)
  })
  it("the thumb keeps its name to itself", () => {
    expect(safeName("thumb.jpg")).toBe("_thumb.jpg")
    expect(safeName("my thumb.jpg")).toBe("my thumb.jpg")
  })
  it("cleaning twice changes nothing", () => {
    for (const n of ["a/b\\c.txt", "thumb.jpg", "x".repeat(300) + ".pdf", "e\u200d\u0301.txt", " . .a. . ", "\u202egnp.exe", "z".repeat(119) + " .p", "q".repeat(130) + ". pdf", "名".repeat(200)]) {
      const once = safeName(n)
      expect(safeName(once)).toBe(once)
      expect([...once].length).toBeGreaterThan(0)
      expect([...once].length).toBeLessThanOrEqual(NAME_MAX)
    }
  })
})

describe("a note's file list", () => {
  it("keeps what it knows", () => {
    expect(cleanFiles([{ ...pic, url: "https://evil", key: "u/x" }, pdf])).toEqual([pic, pdf])
  })
  it("drops what is wrong", () => {
    const ok = { id: A, name: "a.txt", type: "text/plain", size: 5 }
    expect(cleanFiles([ok, "x", null, 3, [], { id: "nope", name: "a", size: 1 }, { id: B, size: 1 }, { id: B, name: 5, size: 1 }, { id: B, name: "big", size: FILE_MAX_BYTES + 1 }, { id: B, name: "none", size: 0 },
      { id: B, name: "x", size: "12" }, { id: B, name: "half", size: 1.5 }, { ...ok }])).toEqual([ok])
    for (const bad of [null, undefined, "files", 5, {}, { id: A }]) expect(cleanFiles(bad)).toEqual([])
  })
  it("cleans each part", () => {
    expect(cleanFiles([{ id: A, name: "../x/evil\u0000.png", type: "IMAGE/PNG; q=1", size: 9, w: 10, h: -3, thumb: "yes" }])).toEqual([{ id: A, name: "evil.png", type: "application/octet-stream", size: 9 }])
    expect(cleanFiles([{ id: A, name: "p.png", type: " Image/PNG ", size: 9, w: 10, h: 20, thumb: 1 }])).toEqual([{ id: A, name: "p.png", type: "image/png", size: 9, w: 10, h: 20 }])
  })
  it("at most ten", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ id: idN(i), name: `${i}.txt`, type: "text/plain", size: 1 }))
    const got = cleanFiles(many)
    expect(got.length).toBe(FILES_MAX)
    expect(got.map((f) => f.name)).toEqual(many.slice(0, 10).map((f) => f.name))
  })
  it("the same files in the same order", () => {
    expect(sameFiles(undefined, [])).toBe(true)
    expect(sameFiles([pic, pdf], [{ ...pic, name: "renamed.jpg" }, pdf])).toBe(true)
    expect(sameFiles([pic, pdf], [pdf, pic])).toBe(false)
    expect(sameFiles([pic, pdf], [pic])).toBe(false)
    expect(sameFiles([pic], undefined)).toBe(false)
  })
  it("the sample notes' files are clean as they are", () => {
    const withFiles = demoNotes().filter((n) => n.files?.length)
    expect(withFiles.length).toBe(5) // the coast walk, the water bill, and three for the Files tab (charts, a CSV, a sheet)
    for (const n of withFiles) expect(cleanFiles(n.files)).toEqual(n.files)
    expect(splitFiles(withFiles[0].files).pictures.length).toBe(5)
  })
})

describe("what kind of file", () => {
  it("types", () => {
    expect(cleanType(" Application/PDF ")).toBe("application/pdf")
    for (const bad of ["", "text/html; charset=utf-8", "nonsense", "a/b\r\nx: y", null, 3, "/", "a/"]) expect(cleanType(bad)).toBe("application/octet-stream")
    expect(typeOf("a.PDF", "")).toBe("application/pdf")
    expect(typeOf("photo.HEIC")).toBe("image/heic")
    expect(typeOf("notes.md", "text/markdown")).toBe("text/markdown")
    expect(typeOf("x.png", "image/jpeg")).toBe("image/jpeg") // the device knows best
    expect(typeOf("mystery")).toBe("application/octet-stream")
  })
  it("pictures are what every browser draws", () => {
    for (const t of ["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif", "image/bmp", "image/svg+xml"]) expect(isPicture({ type: t })).toBe(true)
    for (const t of ["image/heic", "image/tiff", "application/pdf", "video/mp4", "image/", "text/plain"]) expect(isPicture({ type: t })).toBe(false)
    expect(keepsAsIs("image/gif")).toBe(true)
    expect(keepsAsIs("image/svg+xml")).toBe(true)
    expect(keepsAsIs("image/png")).toBe(false) // only when it has see-through parts, which the canvas finds out
    expect(keepsAsIs("image/jpeg")).toBe(false)
  })
  it("pictures and the rest", () => {
    const heic: NoteFile = { id: idN(3), name: "IMG_1.HEIC", type: "image/heic", size: 5 }
    expect(splitFiles([pdf, pic, heic])).toEqual({ pictures: [pic], others: [pdf, heic] })
    expect(splitFiles(undefined)).toEqual({ pictures: [], others: [] })
  })
  it("kind", () => {
    expect(kindText(pdf)).toBe("PDF")
    expect(kindText({ name: "photo.JPEG", type: "image/jpeg" })).toBe("JPG")
    expect(kindText({ name: "report.final.docx", type: "x/y" })).toBe("DOCX")
    expect(kindText({ name: "README", type: "text/plain" })).toBe("PLAIN")
    expect(kindText({ name: "noending", type: "image/svg+xml" })).toBe("SVG")
    expect(kindText({ name: "blob", type: "application/octet-stream" })).toBe("FILE")
    expect(kindText({ name: "archive.tar.gz", type: "application/gzip" })).toBe("GZ")
    expect(kindText({ name: "odd.a-very-long-ending", type: "application/x-thing" })).toBe("THING")
    expect(kindText({ name: "文件.pdf", type: "application/pdf" })).toBe("PDF")
  })
  it("size", () => {
    expect(sizeText(0)).toBe("0 B")
    expect(sizeText(999)).toBe("999 B")
    expect(sizeText(1000)).toBe("1 KB")
    expect(sizeText(1024)).toBe("1 KB")
    expect(sizeText(212 * 1024)).toBe("212 KB")
    expect(sizeText(1024 * 1024 - 1)).toBe("1 MB")
    expect(sizeText(1024 * 1024)).toBe("1 MB")
    expect(sizeText(1.4 * 1024 * 1024)).toBe("1.4 MB")
    expect(sizeText(9.96 * 1024 * 1024)).toBe("10 MB")
    expect(sizeText(FILE_MAX_BYTES)).toBe("25 MB")
    expect(sizeText(3.25 * 1024 * 1024 * 1024)).toBe("3.3 GB")
    expect(sizeText(NaN)).toBe("")
    expect(fileLine(pdf)).toBe("PDF · 212 KB")
  })
})

describe("limits", () => {
  const f = (name: string, size: number) => ({ name, size })
  it("25 MB a file", () => {
    const got = admit(0, [f("ok.pdf", FILE_MAX_BYTES), f("big.bin", FILE_MAX_BYTES + 1), f("small.txt", 3)])
    expect(got.ok.map((x) => x.name)).toEqual(["ok.pdf", "small.txt"])
    expect(got.tooBig).toEqual(["big.bin"])
    expect(got.tooMany).toBe(0)
  })
  it("10 files a note", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => f(`${i}.txt`, 1))
    expect(admit(0, eleven).ok.length).toBe(10)
    expect(admit(0, eleven).tooMany).toBe(1)
    expect(admit(10, [f("one-more.txt", 1)])).toEqual({ ok: [], tooBig: [], tooMany: 1 })
    expect(admit(8, eleven).ok.map((x) => x.name)).toEqual(["0.txt", "1.txt"])
    expect(admit(8, eleven).tooMany).toBe(9)
    expect(admit(9, [f("a", 1)]).ok.length).toBe(1)
  })
  it("a picture that will be made smaller is not judged by its size on disk; a file too big takes no place", () => {
    const got = admit(9, [f("big.bin", FILE_MAX_BYTES + 1), f("huge-photo.jpg", 40 * 1024 * 1024), f("late.txt", 1)], (x) => x.name.endsWith(".jpg"))
    expect(got.ok.map((x) => x.name)).toEqual(["huge-photo.jpg"])
    expect(got.tooBig).toEqual(["big.bin"])
    expect(got.tooMany).toBe(1)
  })
})

describe("squares in a note", () => {
  it("up to three, then +N on the third", () => {
    expect(squares(0)).toEqual({ shown: 0, more: 0 })
    expect(squares(1)).toEqual({ shown: 1, more: 0 })
    expect(squares(3)).toEqual({ shown: 3, more: 0 })
    expect(squares(4)).toEqual({ shown: 3, more: 1 })
    expect(squares(5)).toEqual({ shown: 3, more: 2 })
    expect(squares(10)).toEqual({ shown: 3, more: 7 })
  })
})

describe("shrinking a picture", () => {
  it("the long side comes down to 2000, the shape stays", () => {
    expect(fit(4000, 3000)).toEqual({ w: 2000, h: 1500, k: 0.5 })
    expect(fit(3000, 4000)).toEqual({ w: 1500, h: 2000, k: 0.5 })
    expect(fit(4032, 3024)).toMatchObject({ w: 2000, h: 1500 })
    expect(fit(8000, 500)).toMatchObject({ w: 2000, h: 125 })
    expect(fit(20000, 3)).toMatchObject({ w: 2000, h: 1 }) // never under a pixel
    const { w, h } = fit(5123, 3777)
    expect(Math.max(w, h)).toBe(PICTURE_MAX)
    expect(Math.abs(w / h - 5123 / 3777)).toBeLessThan(0.002)
  })
  it("a small picture is left alone", () => {
    expect(fit(2000, 1500)).toEqual({ w: 2000, h: 1500, k: 1 })
    expect(fit(640, 480)).toEqual({ w: 640, h: 480, k: 1 })
    expect(fit(1, 1)).toEqual({ w: 1, h: 1, k: 1 })
    expect(fit(0, 0)).toEqual({ w: 1, h: 1, k: 1 })
    expect(fit(100, 50, 160)).toEqual({ w: 100, h: 50, k: 1 })
    expect(fit(320, 100, 160)).toMatchObject({ w: 160, h: 50 })
  })
  it("the small square is the middle of the picture", () => {
    expect(thumbCrop(4000, 3000)).toEqual({ sx: 500, sy: 0, side: 3000, out: 400 })
    expect(thumbCrop(3000, 4000)).toEqual({ sx: 0, sy: 500, side: 3000, out: 400 })
    expect(thumbCrop(400, 400)).toEqual({ sx: 0, sy: 0, side: 400, out: 400 })
    expect(thumbCrop(200, 120)).toEqual({ sx: 40, sy: 0, side: 120, out: 120 }) // never enlarged
    expect(thumbCrop(1, 1)).toEqual({ sx: 0, sy: 0, side: 1, out: 1 })
  })
  it("names", () => {
    expect(jpegName("scan.png")).toBe("scan.jpg")
    expect(jpegName("photo.JPG")).toBe("photo.JPG")
    expect(jpegName("photo.jpeg")).toBe("photo.jpeg")
    expect(jpegName("noending")).toBe("noending.jpg")
    expect(jpegName("a.b.webp")).toBe("a.b.jpg")
    expect(pastedName("image/png", new Date(2026, 11, 15, 12, 0, 5).getTime())).toBe("Pasted 2026-12-15 12.00.05.png")
    expect(pastedName("image/jpeg", new Date(2026, 0, 2, 3, 4, 5).getTime())).toBe("Pasted 2026-01-02 03.04.05.jpg")
    expect(safeName(pastedName("image/png", 0))).toBe(pastedName("image/png", 0))
  })
})

describe("files and the rest of a note", () => {
  const t = new Date(2026, 11, 15, 12).getTime()
  const note: Note = { id: "n1", body: "Water bill arrived", created: t, updated: t, files: [pdf] }
  it("taking a file off is a change (it can be undone); the same files are not", () => {
    const { files, ...bare } = note
    expect(same(note, bare)).toBe(false)
    expect(same(note, { ...note, updated: t + 5 })).toBe(true)
    expect(same(note, { ...note, files: [pdf, pic] })).toBe(false)
    expect(same(bare, { ...bare, files: [] })).toBe(true)
    const h = record(EMPTY, { id: 1, changes: [{ kind: "note", id: "n1", before: note, after: { ...bare, updated: t + 1 } }] })
    expect(h.past.length).toBe(1)
    expect(what(h.past[0])).toBe("edit")
    // undo brings the file back
    const back = move(h, "undo", () => ({ ...bare, updated: t + 1 }), t + 2)
    expect((back!.rows[0].data as Note).files).toEqual([pdf])
  })
  it("a note of files alone is called by its first file", () => {
    expect(fallbackTitle([{ ...note, body: "" }])).toBe("Water bill Q4.pdf")
    expect(fallbackTitle([{ ...note, body: "#bills" }])).toBe("Water bill Q4.pdf")
    expect(fallbackTitle([note])).toBe("Water bill arrived")
    expect(fallbackTitle([{ id: "x", body: "", created: t, updated: t }])).toBe("Untitled")
  })
})

describe("the viewer", () => {
  it("stops at the first and the last picture", () => {
    expect(clamp(-1, 5)).toBe(0)
    expect(clamp(2, 5)).toBe(2)
    expect(clamp(5, 5)).toBe(4)
    expect(clamp(3, 0)).toBe(0)
    expect(clamp(NaN, 5)).toBe(0)
  })
  it("the small square waits where the middle of the picture will be", () => {
    // 1200×900 in a 390×600 room: fitted 390×292.5, so the square is 292.5 wide, centred
    expect(squareInStage(390, 600, 1200, 900)).toEqual({ left: 48.75, top: 153.75, side: 292.5 })
    // a tall picture in a wide room: fitted 450×600, the square is 450
    expect(squareInStage(1000, 600, 900, 1200)).toEqual({ left: 275, top: 75, side: 450 })
    expect(squareInStage(500, 500, 800, 800)).toEqual({ left: 0, top: 0, side: 500 })
    for (const [W, H, w, h] of [[390, 600, 1200, 900], [1000, 600, 900, 1200], [320, 480, 4000, 300]]) {
      const s = squareInStage(W, H, w, h)!, k = Math.min(W / w, H / h)
      // never outside the fitted picture
      expect(s.left).toBeGreaterThanOrEqual((W - w * k) / 2 - 1e-9)
      expect(s.top).toBeGreaterThanOrEqual((H - h * k) / 2 - 1e-9)
      expect(s.side).toBeLessThanOrEqual(Math.min(w * k, h * k) + 1e-9)
    }
    expect(squareInStage(0, 600, 1200, 900)).toBeNull()
    expect(squareInStage(390, 600)).toBeNull()
    expect(squareInStage(390, 600, 0, 900)).toBeNull()
  })
  it("a swipe: sideways for the next one, down to close", () => {
    expect(swipeTo(-80, 5)).toBe(1)
    expect(swipeTo(80, -10)).toBe(-1)
    expect(swipeTo(-30, 0)).toBe(0)
    expect(swipeTo(-60, 70)).toBe(0) // neither one nor the other
    expect(swipeTo(10, 120)).toBe("close")
    expect(swipeTo(0, 0)).toBe(0)
    expect(swipeTo(5, -200)).toBe(0)
  })
})

describe("HEIC photos (EV0-123)", () => {
  afterEach(() => setDrawsHeic(false))
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"
  const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1"
  const OLD_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1"
  const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"
  const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"
  const OLD_MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15"
  const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
  const MAC_FIREFOX = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0"
  const WIN_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
  const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

  it("knows a HEIC photo by its type or its name", () => {
    for (const t of ["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"]) expect(isHeic({ type: t })).toBe(true)
    expect(isHeic({ name: "IMG_4526.HEIC", type: "application/octet-stream" })).toBe(true)
    expect(isHeic({ name: "a.heif", type: "" })).toBe(true)
    expect(isHeic({ name: "IMG_4526.jpg", type: "image/jpeg" })).toBe(false)
    expect(isHeic({ name: "heic", type: "text/plain" })).toBe(false)
    expect(isHeic({ type: "image/heicx" })).toBe(false)
  })
  it("a new HEIC upload is always turned into a JPEG; other pictures and files as before", () => {
    expect(uploadAs({ name: "IMG_4526.heic", type: "image/heic" })).toBe("jpeg")
    expect(uploadAs({ name: "IMG_4526.HEIC", type: typeOf("IMG_4526.HEIC", "") })).toBe("jpeg") // Chrome gives no type
    expect(uploadAs({ name: "IMG_4526.HEIC", type: "image/jpeg" })).toBe("jpeg") // the name says HEIC: read it, never keep it
    expect(uploadAs({ name: "x.heif", type: "image/heif" })).toBe("jpeg")
    expect(uploadAs({ name: "coast.jpg", type: "image/jpeg" })).toBe("picture")
    expect(uploadAs({ name: "a.gif", type: "image/gif" })).toBe("picture")
    expect(uploadAs({ name: "a.pdf", type: "application/pdf" })).toBe("file")
    expect(uploadAs({ name: "a.tiff", type: "image/tiff" })).toBe("file")
    setDrawsHeic(true) // the same where the device draws HEIC
    expect(uploadAs({ name: "IMG_4526.heic", type: "image/heic" })).toBe("jpeg")
    expect(jpegName("IMG_4526.HEIC")).toBe("IMG_4526.jpg")
  })
  it("Apple devices draw HEIC, others do not", () => {
    expect(drawsHeic("ios")).toBe(true)
    expect(drawsHeic("android")).toBe(false)
    for (const ua of [IPHONE, IPHONE_CHROME, IPAD, MAC_SAFARI]) expect(drawsHeic("web", ua)).toBe(true)
    for (const ua of [OLD_IPHONE, OLD_MAC_SAFARI, MAC_CHROME, MAC_FIREFOX, WIN_CHROME, ANDROID, ""]) expect(drawsHeic("web", ua)).toBe(false)
  })
  it("an old HEIC file shows as a picture only where the device draws it", () => {
    const heic: NoteFile = { id: idN(3), name: "IMG_4526.heic", type: "image/heic", size: 2_000_000 }
    const odd: NoteFile = { id: idN(4), name: "IMG_4527.HEIC", type: "application/octet-stream", size: 5 }
    expect(isPicture(heic)).toBe(false)
    expect(splitFiles([pic, heic])).toEqual({ pictures: [pic], others: [heic] })
    setDrawsHeic(true)
    expect(isPicture(heic)).toBe(true)
    expect(isPicture(odd)).toBe(true)
    expect(isPicture({ type: "image/heic" })).toBe(true)
    expect(isPicture({ type: "application/pdf", name: "a.pdf" })).toBe(false)
    expect(splitFiles([pdf, pic, heic])).toEqual({ pictures: [pic, heic], others: [pdf] })
  })
})
