import { describe, expect, it } from "vitest"
import {
  asList, chatGives, chatOf, chatPath, chatRows, dayIndex, dayTime, faceOf, fillFrom, inChat, keepsNew, lastLine, lastPart, listFor, mainRows, ME, meChat, messages, newer, nextTurn, older,
  ownTag, partAt, PICTURE_COLORS, plannedFor, rowTime, said, saidAt, showsGroup, showsLine, tagFor, timeOver, timesOf, TIME_GAP, tuckedRows, tuckedTodos, withTimes, type Chat, type FileWords,
} from "./chats"
import { demoChats, demoNotes, demoViews } from "./demo"
import { startOfDay, type Note } from "./notes"
import { cleanPicture, cleanView, matches, mergeView, NO_FILTER, placed, type Filter, type View } from "./views"

const at = (d: number, h = 9, m = 0) => new Date(2026, 11, d, h, m).getTime()
let seq = 0
const n = (body: string, t: number, more: Partial<Note> = {}): Note => ({ id: `n${String(seq++).padStart(4, "0")}`, body, created: t, updated: t, ...more })
const f = (x: Partial<Filter>): Filter => ({ ...NO_FILTER, ...x })
const chat = (id: string, more: Partial<Chat> = {}): Chat => ({ id, name: id, filter: f({ tags: [id] }), picture: null, pinned: false, ...more })
const W: FileWords = { photo: (k) => (k === 1 ? "Photo" : `${k} photos`), file: (k) => `${k} files`, empty: "No notes yet" }
const NOW = at(15, 12)
const jpg = (k: number) => ({ id: `d0000000-0000-4000-8000-${String(k).padStart(12, "0")}`, name: `p${k}.jpg`, type: "image/jpeg", size: 10 })

describe("the list", () => {
  it("Me first, then pinned, then the newest note; empty ones last in the order of the views", () => {
    const notes = said([n("a #old", at(10)), n("b #new", at(14)), n("c #pin", at(8)), n("d #pin2", at(9)), n("gone #z", at(15), { deleted: true })])
    const chats = [chat("z"), chat("old"), chat("pin", { pinned: true }), chat("y"), chat("new"), chat("pin2", { pinned: true }), meChat("Me")]
    expect(chatRows(notes, chats).map((r) => r.chat.id)).toEqual([ME, "pin2", "pin", "new", "old", "z", "y"])
  })
  it("counts notes and open to-dos, and finds the last note whatever order they come in", () => {
    const notes = said([n("late #a", at(14), { status: "done" }), n("x #A", at(12), { status: "todo" }), n("y #a", at(13), { status: "doing" }), n("no", at(15))])
    const [r] = chatRows(notes, [chat("a")])
    expect([r.count, r.todos, r.last?.body, r.at]).toEqual([3, 2, "late #a", at(14)])
  })
  it("the same notes as lib/views matches, for the demo's views and a few more", () => {
    const notes = demoNotes()
    for (const x of [...demoViews().map((v) => v.filter), f({ star: true }), f({ statuses: ["none"], tags: ["b点"] }), f({ statuses: ["todo", "done"] }), NO_FILTER])
      expect(notes.filter(inChat(x))).toEqual(notes.filter((m) => matches(m, x)))
  })
  it("the last note as one plain line; a photo or a file says so", () => {
    expect(lastLine(n("**Two** days\nmore", 1), W)).not.toContain("**")
    expect(lastLine(n("", 1, { files: [jpg(1)] }), W)).toBe("Photo")
    expect(lastLine(n("#travel", 1, { files: [jpg(1), jpg(2)] }), W)).toBe("2 photos")
    expect(lastLine(n("", 1, { files: [{ ...jpg(1), type: "application/pdf", name: "bill.pdf" }] }), W)).toBe("bill.pdf")
    expect(lastLine(n("", 1, { files: [{ ...jpg(1), type: "application/pdf" }, jpg(2)] }), W)).toBe("2 files")
    expect(lastLine(n("walk #travel", 1, { files: [jpg(1)] }), W)).toContain("walk")
    expect(lastLine(null, W)).toBe("No notes yet")
  })
  it("the time: today, this week, earlier, another year", () => {
    expect(rowTime(at(15, 11, 46), NOW, "en")).toBe("11:46")
    expect(rowTime(at(14), NOW, "en")).toBe("Mon")
    expect(rowTime(at(13), NOW, "en")).toBe("Sun")
    expect(rowTime(at(12), NOW, "en")).toBe("12 Dec")
    expect(rowTime(at(12), NOW, "zh")).toBe("12月12日")
    expect(rowTime(new Date(2025, 11, 12).getTime(), NOW, "en")).toBe("12 Dec 2025")
    expect(rowTime(new Date(2025, 11, 12).getTime(), NOW, "zh")).toBe("2025年12月12日")
    expect(rowTime(null, NOW, "en")).toBe("")
  })
})

describe("one chat", () => {
  it("a note stands where it was said", () => {
    expect(saidAt(n("x", at(13), { at: at(20) }))).toBe(at(13))
    expect(saidAt(n("x", at(13), { at: at(10) }))).toBe(at(10))
    expect(saidAt(n("x", at(13), { at: at(15), log: [{ t: at(15), k: "move", from: at(13) }] }))).toBe(at(15))
    expect(plannedFor(n("x", at(13), { at: at(20) }))).toBe(at(20))
    expect(plannedFor(n("x", at(13), { at: at(13, 18) }))).toBeNull()
    expect(plannedFor(n("x", at(13)))).toBeNull()
  })
  it("due reminders come at the time they were due; done, later and plain ones do not", () => {
    const due = n("ring #a", at(13), { at: at(15, 10), timed: true, alert: "day" })
    const notes = said([due, n("later #a", at(13, 10), { at: at(16, 10), timed: true, alert: "day" }), n("did #a", at(13, 11), { at: at(15, 8), timed: true, alert: "day", status: "done" }), n("new #a", at(15, 11)), n("other", at(13), { at: at(15, 9), alert: "day" })])
    const m = messages(notes, f({ tags: ["a"] }), NOW)
    expect(m.filter((x) => x.k === "due")).toEqual([{ key: `due:${due.id}`, t: at(15, 10), k: "due", note: due }])
    expect(m.map((x) => x.t)).toEqual([...m.map((x) => x.t)].sort((a, b) => a - b))
    expect(m.at(-1)?.k).toBe("note")
  })
  it("a reminder set for a moment already past stands right after its note", () => {
    const x = n("late", at(15, 11), { at: at(15, 8), timed: true, alert: "day" })
    expect(messages([x], NO_FILTER, NOW).map((i) => i.k)).toEqual(["note", "due"])
  })
  it("the drawn part: the end first, more above, and back down", () => {
    expect(lastPart(100, 40)).toEqual({ from: 60, to: null })
    expect(older({ from: 60, to: null }, 40)).toEqual({ from: 20, to: null })
    expect(older({ from: 20, to: null }, 40).from).toBe(0)
    const top = { from: 0, to: null }
    expect(older(top)).toBe(top)
    expect(partAt(50, 200, 40)).toEqual({ from: 37, to: 90 })
    expect(partAt(190, 200, 40).to).toBeNull()
    expect(newer({ from: 0, to: 90 }, 200, 40).to).toBe(130)
    expect(newer({ from: 0, to: 170 }, 200, 40).to).toBeNull()
  })
  it("the first screenful: enough messages to fill it, never fewer than two, never more than a page", () => {
    const from = (notes: Note[], px: number, w = 270, end = notes.length) => { const m = messages(notes, NO_FILTER, NOW); return fillFrom(m, timesOf(m), end, px, w) }
    const short = said(Array.from({ length: 100 }, (_, i) => n("ok", at(10, 9, i)))), long = said(Array.from({ length: 100 }, (_, i) => n("words and more words ".repeat(60), at(10, 9, i))))
    expect(from(long, 800)).toBe(98)
    expect(from(short, 800)).toBeLessThan(90)
    expect(from(short, 800)).toBeGreaterThan(80)
    expect(from(short, 90000)).toBe(60)
    expect(from(short, 200, 270, 50)).toBeLessThan(50)
    expect(from(short.slice(0, 1), 800)).toBe(0)
    expect(from([], 800)).toBe(0)
    // Chinese letters are wider, and a wider bubble has fewer lines
    expect(from(said(Array.from({ length: 100 }, (_, i) => n("等待回调再看成交量".repeat(9), at(10, 9, i)))), 800)).toBeGreaterThan(from(said(Array.from({ length: 100 }, (_, i) => n("wait here".repeat(9), at(10, 9, i)))), 800))
    expect(from(long, 1600, 1000)).toBeLessThan(from(long, 1600, 270))
  })
  it("a day picked: its first message, the next one, or the last", () => {
    const m = messages(said([n("a", at(10)), n("b", at(12)), n("c", at(12, 11))]), NO_FILTER, NOW)
    expect([dayIndex(m, at(12)), dayIndex(m, at(11)), dayIndex(m, at(20)), dayIndex([], at(1))]).toEqual([1, 1, 2, -1])
  })
  it("the next turn: a reminder, or midnight", () => {
    expect(nextTurn([], NOW)).toBe(startOfDay(at(16)))
    expect(nextTurn([n("x", at(13), { at: at(15, 18), timed: true, alert: "day" })], NOW)).toBe(at(15, 18))
  })
})

describe("writing and pictures", () => {
  it("gives the first tag, the only status, the star", () => {
    expect(chatGives(f({ tags: ["a", "b"], statuses: ["todo"], star: true }))).toEqual({ tags: ["a"], status: "todo", star: true })
    expect(chatGives(f({ statuses: ["none"] }))).toEqual({ tags: [], star: false })
    expect(chatGives(f({ statuses: ["todo", "doing"] }))).toEqual({ tags: [], star: false })
    expect([keepsNew(f({ statuses: ["todo", "doing"] })), keepsNew(f({ statuses: ["todo", "none"] })), keepsNew(f({ statuses: ["todo"] }))]).toEqual([false, true, true])
    expect([ownTag(f({ tags: ["a"] })), ownTag(f({ tags: ["a", "b"] })), ownTag(NO_FILTER)]).toEqual(["a", null, null])
  })
  it("a picture by itself", () => {
    expect(faceOf(chat("travel", { name: "travel" }))).toMatchObject({ letter: "T" })
    expect(faceOf(chat("x", { name: "🌊 Coast" }))).toMatchObject({ emoji: "🌊", letter: "C" })
    expect(faceOf(chat("x", { name: "To-dos", filter: f({ statuses: ["todo"] }) })).emoji).toBe("✅")
    expect(faceOf(chat("x", { name: "Key", filter: f({ star: true }) })).emoji).toBe("⭐")
    expect(faceOf(chat("x", { name: "心态", picture: { color: "#3F4A5E" } }))).toEqual({ letter: "心", color: "#3F4A5E" })
    expect(PICTURE_COLORS).toContain(faceOf(chat("abc")).color)
    expect(faceOf(chat("abc")).color).toBe(faceOf(chat("abc", { name: "other" })).color)
  })
  it("a tag by the name, a line of what it shows, the addresses", () => {
    expect([tagFor("Home & bills"), tagFor("旅行"), tagFor("2026"), tagFor("  ")]).toEqual(["home-bills", "旅行", null, null])
    const words = { status: { todo: "To do", doing: "Doing", done: "Done" }, none: "No status", important: "Important" }
    expect(showsLine(f({ tags: ["a", "b"], statuses: ["done", "todo"], star: true }), words)).toBe("#a #b · To do · Done · ★ Important")
    expect([chatPath("a/b")]).toEqual(["/chats/a%2Fb"])
  })
})

describe("the view's new fields", () => {
  const old = { name: "Travel", filter: { tags: ["travel"], statuses: [], star: false }, order: 1, updated: 5 }
  const mine: View = { ...cleanView("v", old)!, picture: { emoji: "🌊", color: "#DCE7DC" }, pinned: true }
  it("a view without them stays without them, and is a chat all the same", () => {
    const v = cleanView("v", old)!
    expect("picture" in v || "pinned" in v).toBe(false)
    expect(chatOf(v)).toMatchObject({ id: "v", name: "Travel", picture: null, pinned: false })
  })
  it("keeps good ones, drops bad ones", () => {
    expect(cleanView("v", { ...old, picture: { emoji: "🌊", color: "#dce7dc", x: 1 }, pinned: true })).toMatchObject({ picture: { emoji: "🌊", color: "#DCE7DC" }, pinned: true })
    expect(cleanPicture({ emoji: "hello", color: "red", file: { id: "no" } })).toBeNull()
    expect(cleanPicture({ file: jpg(1) })?.file?.name).toBe("p1.jpg")
    expect(cleanView("v", { ...old, pinned: "yes" })!.pinned).toBeUndefined()
  })
  it("a newer row from an older app keeps the picture and the pin here", () => {
    expect(mergeView(mine, "v", { ...old, name: "Trips", updated: 9 })).toMatchObject({ name: "Trips", picture: mine.picture, pinned: true })
  })
  it("one that says so takes them off; an older row changes nothing", () => {
    expect(mergeView(mine, "v", { ...old, updated: 9, picture: null, pinned: false })).toMatchObject({ picture: null, pinned: false })
    expect(mergeView(mine, "v", { ...old, updated: 5 })).toBeNull()
    // our own version back, with what another device had set
    const plain = cleanView("v", { ...old, updated: 9 })!
    expect(mergeView(plain, "v", { ...old, updated: 9, picture: { emoji: "🏠" }, pinned: true })).toMatchObject({ picture: { emoji: "🏠" }, pinned: true })
    expect(mergeView(plain, "v", { ...old, updated: 9 })).toBeNull()
  })
})

describe("the demo's chats", () => {
  const more = demoChats()
  const notes = said([...new Map([...demoNotes(), ...more.notes].map((x) => [x.id, x])).values()])
  const views = [...new Map([...demoViews(), ...more.views].map((v) => [v.id, v])).values()]
  it("every chat has notes and a picture, Travel is kept at the top, one reminder is due", () => {
    const rows = chatRows(notes, [meChat("Me"), ...views.map(chatOf)])
    expect(rows.slice(0, 2).map((r) => r.chat.id)).toEqual([ME, "demo-travel"])
    expect(rows.every((r) => r.count > 0)).toBe(true)
    expect(rows.filter((r) => !r.chat.me).every((r) => r.chat.picture)).toBe(true)
    const due = messages(notes, rows[1].chat.filter, NOW).filter((x) => x.k === "due")
    expect(due.map((x) => x.key)).toEqual(["due:ctrain"])
  })
})

describe("tucked away (EV0-144)", () => {
  const view = (more: Partial<View> = {}): View => ({ id: "v", name: "V", filter: f({ tags: ["v"] }), order: 0, updated: 100, ...more })
  it("the list and the group share the chats out; Me is first in the group, the rest by the newest note", () => {
    const notes = said([n("a #a", at(10)), n("b #b", at(14)), n("c #c", at(12))])
    const rows = chatRows(notes, [meChat("Me", true), chat("a", { tucked: true }), chat("b", { tucked: true }), chat("c")])
    expect(tuckedRows(rows).map((r) => r.chat.id)).toEqual([ME, "b", "a"])
    expect(mainRows(rows).map((r) => r.chat.id)).toEqual(["c"])
    expect(rows[0].chat.pinned).toBe(false)
    expect(meChat("Me").pinned).toBe(true)
  })
  it("the number: a note in two of its chats counts once, done ones and Me's do not", () => {
    const notes = said([n("x #a #b", at(10), { status: "todo" }), n("y #b", at(11), { status: "doing" }), n("z #a", at(12), { status: "done" }), n("only me", at(13), { status: "todo" })])
    const rows = chatRows(notes, [meChat("Me", true), chat("a", { tucked: true }), chat("b", { tucked: true })])
    expect(tuckedTodos(notes, rows)).toBe(2)
    expect(tuckedTodos(notes, rows.filter((r) => r.chat.me))).toBe(0)
    expect(tuckedTodos(notes, [])).toBe(0)
  })
  it("tucking takes the pin off, a pin brings it back; pinned by an app that does not know it: in the list", () => {
    expect(placed(view({ pinned: true }), { tucked: true })).toEqual({ tucked: true, pinned: false })
    expect(placed(view({ tucked: true }), { pinned: true })).toEqual({ tucked: false, pinned: true })
    expect(placed(view(), { pinned: true })).toEqual({ pinned: true })
    expect(placed(view({ tucked: true }), { tucked: false, pinned: true })).toEqual({ tucked: false, pinned: true }) // Undo
    expect(placed(view({ tucked: true }), {})).toEqual({})
    expect(chatOf(view({ tucked: true })).tucked).toBe(true)
    expect(chatOf(view({ tucked: true, pinned: true })).tucked).toBe(false)
    // and taking that pin off does not tuck it away
    expect(placed(view({ tucked: true, pinned: true }), { pinned: false })).toEqual({ tucked: false, pinned: false })
  })
  it("a row that does not mention it says nothing about it", () => {
    const row = { name: "V", filter: { tags: ["v"] }, order: 0 }
    expect(cleanView("v", { ...row, updated: 1, tucked: true })?.tucked).toBe(true)
    expect(cleanView("v", { ...row, updated: 1, tucked: "yes" })).not.toHaveProperty("tucked")
    expect(mergeView(view({ tucked: true }), "v", { ...row, updated: 200 })?.tucked).toBe(true)
    expect(mergeView(view({ tucked: true }), "v", { ...row, updated: 200, tucked: false })?.tucked).toBe(false)
    expect(mergeView(view(), "v", { ...row, updated: 100, tucked: true })).toEqual(view({ tucked: true }))
    expect(mergeView(view({ tucked: false }), "v", { ...row, updated: 100, tucked: true })).toBeNull()
  })
  it("the list beside the chat, and its address", () => {
    expect([showsGroup(undefined, false, true), showsGroup(undefined, true, true), showsGroup("main", true, true), showsGroup("tucked", false, true)]).toEqual([false, true, false, true])
    expect(showsGroup("tucked", false, false)).toBe(false) // nothing in it
    expect(showsGroup("else", true, true)).toBe(true)
    expect([listFor(true, true), listFor(false, false), listFor(true, false), listFor(false, true)]).toEqual([undefined, undefined, "tucked", "main"])
    expect([asList("main"), asList(["tucked"]), asList(undefined)]).toEqual(["main", undefined, undefined])
  })
})

describe("the times between the messages (EV0-145)", () => {
  const of = (...ts: number[]) => messages(said(ts.map((t) => n("x", t))), NO_FILTER, NOW)
  const marks = (...ts: number[]) => timesOf(of(...ts)).map((x) => (x ? (x.first ? "day" : "time") : ""))
  it("one for messages within five minutes of it, a new one after more than that", () => {
    expect(marks(at(13, 10), at(13, 10, 4), at(13, 10, 5), at(13, 10, 6), at(13, 10, 9))).toEqual(["day", "", "", "time", ""])
    expect(marks(at(13, 10), at(13, 10) + TIME_GAP + 1)).toEqual(["day", "time"])
  })
  it("a chain four minutes apart: counted from the last time shown, not from the last message", () => {
    expect(marks(...[0, 4, 8, 12, 16].map((m) => at(13, 10, m)))).toEqual(["day", "", "time", "", "time"])
  })
  it("midnight starts anew, however close", () => {
    expect(marks(at(13, 23, 59), at(14, 0, 1), at(14, 0, 3))).toEqual(["day", "day", ""])
  })
  it("a reminder is a message like the others", () => {
    const due = n("ring", at(13, 8), { at: at(15, 9), timed: true, alert: "day" })
    const t = (more: number) => timesOf(messages(said([due, n("after", at(15, 9, more))]), NO_FILTER, NOW))
    expect(t(3)).toEqual([{ first: true, clock: true }, { first: true, clock: true }, null])
    expect(t(6)[2]).toEqual({ first: false, clock: true })
  })
  it("a note given a day by hand has no clock time, and the next one that has gets its own", () => {
    const m = messages(said([n("by hand", at(14), { at: startOfDay(at(12)) }), n("late", at(12, 0, 2)), n("b", at(12, 0, 4))]), NO_FILTER, NOW)
    expect(timesOf(m)).toEqual([{ first: true, clock: false }, { first: false, clock: true }, null])
  })
  it("the drawn part has the whole chat's times, wherever it begins", () => {
    const m = of(...Array.from({ length: 60 }, (_, i) => at(13, 10) + i * 4 * 60_000)), times = timesOf(m), all = withTimes(m, times)
    for (let from = 0; from < 60; from += 7) {
      const part = withTimes(m, times, from)
      expect(part).toEqual(all.slice(all.length - part.length))
    }
    expect(withTimes(m, times, 1, 3).map((x) => x.k)).toEqual(["note", "time", "note"])
    expect([timeOver(times, 0), timeOver(times, 1), timeOver(times, 2), timeOver(times, 3)]).toEqual([0, 0, 2, 2])
    expect(timesOf([])).toEqual([])
  })
  it("its words", () => {
    expect([dayTime(at(15, 9), NOW, "en"), dayTime(at(14, 22, 55), NOW, "en"), dayTime(at(13, 18, 20), NOW, "en"), dayTime(at(13), NOW, "en", false)]).toEqual(["Today 09:00", "Yesterday 22:55", "Sun 13 Dec 18:20", "Sun 13 Dec"])
    expect([dayTime(at(15, 9), NOW, "zh"), dayTime(at(14, 22, 55), NOW, "zh"), dayTime(at(13, 18, 20), NOW, "zh")]).toEqual(["今天 09:00", "昨天 22:55", "12月13日 周日 18:20"])
  })
})
