import { describe, expect, it } from "vitest"
import { demoNotes } from "./demo"
import { byDay, columns, counts, gather, isFileKind, isFileOrder, noteWords, ofKind, page, sortItems } from "./gallery"
import { stripWindow } from "./viewing"
import type { Note, NoteFile } from "./notes"

const id = (n: number) => `${n.toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`
const pic = (n: number, name = `p${n}.jpg`): NoteFile => ({ id: id(n), name, type: "image/jpeg", size: 1000, thumb: true })
const doc = (n: number, name = `d${n}.pdf`): NoteFile => ({ id: id(n), name, type: "application/pdf", size: 2000 })
const at = (day: number, h: number) => new Date(2026, 11, day, h).getTime()
const note = (nid: string, t: number, body: string, files?: NoteFile[], more: Partial<Note> = {}): Note => ({ id: nid, body, created: t, updated: t, files, ...more })

const notes: Note[] = [
  note("a", at(14, 9), "Breakout scan #scanner", [pic(1), pic(2), doc(3, "Scan results.csv")]),
  note("b", at(15, 10), "Sector heat map #sectors", [pic(4)]),
  note("c", at(15, 8), "plain words, no files"),
  note("d", at(13, 22), "Weekly review", [doc(5, "Weekly review.pdf")]),
  note("e", at(15, 11), "gone", [pic(6)], { deleted: true }),
  // written on the 10th, moved to the 15th: it stands on the 15th
  note("f", at(10, 9), "moved one", [pic(7)], { at: at(15, 7) }),
]

describe("gather", () => {
  it("takes every file of the live notes, newest note first, a note's files in their order", () => {
    const items = gather(notes)
    expect(items.map((i) => i.file.id)).toEqual([id(4), id(7), id(1), id(2), id(3), id(5)])
    expect(items.find((i) => i.file.id === id(6))).toBeUndefined()
  })
  it("knows what else the note holds", () => {
    const items = gather(notes)
    expect(items.find((i) => i.file.id === id(1))!.others).toBe(1) // one more picture
    expect(items.find((i) => i.file.id === id(3))!.others).toBe(0) // the note's only file
    expect(items.find((i) => i.file.id === id(4))!.others).toBe(0)
  })
  it("search: the note's words take all its files, a file's name only that file", () => {
    expect(gather(notes, "BREAKOUT").map((i) => i.file.id)).toEqual([id(1), id(2), id(3)])
    expect(gather(notes, " results ").map((i) => i.file.id)).toEqual([id(3)])
    expect(gather(notes, "weekly").map((i) => i.file.id)).toEqual([id(5)])
    expect(gather(notes, "nothing like it")).toEqual([])
    expect(gather(notes, "files")).toEqual([]) // "no files" is in a note without any
  })
  it("search reads a note's plain words (no Markdown marks)", () => {
    const n = note("m", at(12, 9), "**bold** move", [pic(9)])
    expect(gather([n], "bold move")).toHaveLength(1)
  })
})

describe("kinds, counts, order", () => {
  const items = gather(notes)
  it("counts each kind", () => expect(counts(items)).toEqual({ all: 6, pictures: 4, files: 2 }))
  it("keeps one kind", () => {
    expect(ofKind(items, "pictures").every((i) => i.picture)).toBe(true)
    expect(ofKind(items, "files").map((i) => i.file.name)).toEqual(["Scan results.csv", "Weekly review.pdf"])
    expect(ofKind(items, "all")).toHaveLength(6)
  })
  it("oldest first turns the notes round, not a note's own files", () => {
    expect(sortItems(items, "old").map((i) => i.file.id)).toEqual([id(5), id(1), id(2), id(3), id(7), id(4)])
    expect(sortItems(sortItems(items, "old"), "new").map((i) => i.file.id)).toEqual(items.map((i) => i.file.id))
  })
  it("the same moment: by note id, never jumping", () => {
    const t = at(15, 9)
    const two = [note("y", t, "", [pic(20)]), note("x", t, "", [pic(21)])]
    expect(gather(two).map((i) => i.note.id)).toEqual(["y", "x"])
    expect(sortItems(gather(two), "old").map((i) => i.note.id)).toEqual(["x", "y"])
  })
  it("reads kinds and orders that were kept", () => {
    expect(isFileKind("pictures")).toBe(true)
    expect(isFileKind("videos")).toBe(false)
    expect(isFileOrder("old")).toBe(true)
    expect(isFileOrder(null)).toBe(false)
  })
})

describe("days and pages", () => {
  const items = gather(notes)
  it("groups by the day the note stands on: pictures and files apart", () => {
    const days = byDay(items)
    expect(days.map((d) => d.key)).toEqual(["2026-12-15", "2026-12-14", "2026-12-13"])
    expect(days[0].pictures.map((i) => i.note.id)).toEqual(["b", "f"])
    expect(days[1].pictures).toHaveLength(2)
    expect(days[1].files.map((i) => i.file.name)).toEqual(["Scan results.csv"])
    expect(days[2].pictures).toHaveLength(0)
    expect(days[0].day).toBe(new Date(2026, 11, 15).getTime())
  })
  it("a page is the first so many items", () => {
    expect(page(items, 3).flatMap((d) => [...d.pictures, ...d.files])).toHaveLength(3)
    expect(page(items, 3).map((d) => d.key)).toEqual(["2026-12-15", "2026-12-14"])
    expect(page(items, 0)).toEqual([])
    expect(page(items, 99).flatMap((d) => [...d.pictures, ...d.files])).toHaveLength(6)
  })
})

describe("columns", () => {
  it("as many ~200 px tiles as fit, within limits", () => {
    expect(columns(1048, 200, 16)).toBe(4)
    expect(columns(1100, 200, 16)).toBe(5)
    expect(columns(0, 200, 16)).toBe(2)
    expect(columns(358, 110, 4, 3, 3)).toBe(3)
    expect(columns(5000, 100, 8, 2, 8)).toBe(8)
  })
})

describe("the demo", () => {
  it("has pictures and files to show, some in the Trading view's tags", () => {
    const c = counts(gather(demoNotes()))
    expect(c.pictures).toBeGreaterThanOrEqual(8)
    expect(c.files).toBeGreaterThanOrEqual(2)
    expect(gather(demoNotes()).some((i) => /#(B点|scanner|Risk)/.test(i.note.body))).toBe(true)
  })
})

describe("the viewer", () => {
  it("a note's title and the words after it, without trailing tags", () => {
    expect(noteWords(note("w", 1, "Sector heat map, week 51\nEnergy and **semis** lead again. #sectors #agent"))).toEqual({ title: "Sector heat map, week 51", rest: "Energy and semis lead again." })
    expect(noteWords(note("w", 1, "one line #tag"))).toEqual({ title: "one line", rest: "" })
    expect(noteWords(note("w", 1, ""))).toEqual({ title: "", rest: "" })
  })
  it("the strip shows the pictures near the one in sight", () => {
    expect(stripWindow(3, 10)).toEqual([0, 10])
    expect(stripWindow(0, 131)).toEqual([0, 25])
    expect(stripWindow(60, 131)).toEqual([48, 73])
    expect(stripWindow(130, 131)).toEqual([106, 131])
  })
})
