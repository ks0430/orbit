import { describe, expect, it } from "vitest"
import { demoNotes, demoViews } from "./demo"
import { sessions, tagGroups, type Note } from "./notes"
import {
  applyFilter, cleanFilter, cleanView, filterSessionsBy, filterTagGroupsBy, isEmpty, liveViews, matches, mergeView, moveView, nextOrder, NO_FILTER,
  pieces, sameFilter, storedFilter, suggestName, summary, toggleStatus, toggleTag, uniqueName, withSpan, type Filter, type View, type Words,
} from "./views"

const W: Words = { status: { todo: "To do", doing: "Doing", done: "Done" }, none: "No status", important: "Important" }
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime()
let seq = 0
const n = (body: string, more: Partial<Note> = {}, t = at(15, 9, seq)): Note => ({ id: `n${seq++}`, body, created: t, updated: t, ...more })
const f = (x: Partial<Filter>): Filter => ({ ...NO_FILTER, ...x })
const view = (id: string, more: Partial<View> = {}): View => ({ id, name: id, filter: f({ tags: [id] }), order: 0, updated: 1, ...more })

describe("matches: tags any-of × status × star", () => {
  const plain = n("a thought #B点")
  const todo = n("buy milk #home", { status: "todo" })
  const doing = n("scanner work #scanner #b点", { status: "doing", star: true })
  const done = n("done it #Risk", { status: "done" })
  const bare = n("no tags at all")
  const all = [plain, todo, doing, done, bare]

  it("an empty filter lets everything through", () => {
    expect(isEmpty(NO_FILTER)).toBe(true)
    expect(applyFilter(all, NO_FILTER)).toBe(all)
  })
  it("tags: any of them, whatever the case", () => {
    expect(applyFilter(all, f({ tags: ["b点"] }))).toEqual([plain, doing])
    expect(applyFilter(all, f({ tags: ["risk", "HOME"] }))).toEqual([todo, done])
  })
  it("statuses: any of them; No status = a plain thought", () => {
    expect(applyFilter(all, f({ statuses: ["todo", "doing"] }))).toEqual([todo, doing])
    expect(applyFilter(all, f({ statuses: ["none"] }))).toEqual([plain, bare])
  })
  it("star: only the important ones", () => {
    expect(applyFilter(all, f({ star: true }))).toEqual([doing])
  })
  it("the parts together: all of them must hold", () => {
    expect(applyFilter(all, f({ tags: ["B点"], statuses: ["none"] }))).toEqual([plain])
    expect(applyFilter(all, f({ tags: ["B点"], statuses: ["doing"], star: true }))).toEqual([doing])
    expect(applyFilter(all, f({ tags: ["home"], star: true }))).toEqual([])
    expect(matches(done, f({ tags: ["Risk"], statuses: ["done", "todo"] }))).toBe(true)
  })
  it("sessions keep their notes that pass and the count of all", () => {
    const ss = sessions([n("a #x", {}, at(15, 9)), n("b", {}, at(15, 9, 5)), n("c", {}, at(15, 12))])
    const out = filterSessionsBy(ss, f({ tags: ["x"] }))
    expect(out).toHaveLength(1)
    expect(out[0].notes.map((x) => x.body)).toEqual(["a #x"])
    expect(out[0].total).toBe(2)
    expect(filterSessionsBy(ss, NO_FILTER)).toBe(ss)
  })
  it("tag cards: only the filter's tags; the rest of it narrows each card", () => {
    const gs = tagGroups([n("a #x", { status: "todo" }), n("b #x"), n("c #y", { status: "todo" }), n("d")])
    expect(filterTagGroupsBy(gs, f({ tags: ["x"] })).map((g) => g.tag)).toEqual(["x"])
    const todo = filterTagGroupsBy(gs, f({ statuses: ["todo"] }))
    expect(todo.map((g) => [g.tag, g.notes.length, g.counts.todo])).toEqual([["x", 1, 1], ["y", 1, 1]])
  })
})

describe("changing the filter", () => {
  it("toggles a tag (case-insensitive) and a status (kept in their order)", () => {
    expect(toggleTag(f({ tags: ["Risk"] }), "risk").tags).toEqual([])
    expect(toggleTag(f({ tags: ["Risk"] }), "B点").tags).toEqual(["Risk", "B点"])
    expect(toggleStatus(f({ statuses: ["none"] }), "todo").statuses).toEqual(["todo", "none"])
    expect(toggleStatus(f({ statuses: ["todo", "none"] }), "todo").statuses).toEqual(["none"])
  })
  it("the same filter whatever the order or case", () => {
    expect(sameFilter(f({ tags: ["a", "B"], statuses: ["todo", "done"] }), f({ tags: ["b", "A"], statuses: ["done", "todo"] }))).toBe(true)
    expect(sameFilter(f({ tags: ["a"] }), f({ tags: ["a"], star: true }))).toBe(false)
  })
  it("a stored filter, and the tag list kept from before views", () => {
    expect(storedFilter(JSON.stringify({ tags: ["x"], statuses: ["doing"], star: true }), null)).toEqual({ tags: ["x"], statuses: ["doing"], star: true })
    expect(storedFilter(null, JSON.stringify(["work", "Orbit"]))).toEqual({ tags: ["work", "Orbit"], statuses: [], star: false })
    expect(storedFilter("{bad", null)).toEqual(NO_FILTER)
    expect(storedFilter(null, null)).toEqual(NO_FILTER)
  })
  it("cleans what comes from elsewhere", () => {
    expect(cleanFilter({ tags: ["#a", "A", "", 3, "b"], statuses: ["later", "done", "todo"], star: "yes" })).toEqual({ tags: ["a", "b"], statuses: ["todo", "done"], star: false })
    expect(cleanFilter(null)).toEqual(NO_FILTER)
  })
})

describe("words for a filter", () => {
  it("summary: tags, then statuses, then the star", () => {
    expect(summary(f({ tags: ["B点", "Risk", "scanner", "Luk访谈"] }), W)).toBe("B点 · Risk · scanner · Luk访谈")
    expect(summary(f({ statuses: ["todo", "doing"] }), W)).toBe("To do · Doing")
    expect(summary(f({ tags: ["x"], statuses: ["none"], star: true }), W)).toBe("x · No status · ★ Important")
    expect(summary(NO_FILTER, W)).toBe("")
  })
  it("a name offered for a new view", () => {
    expect(suggestName(f({ tags: ["a", "b", "c", "d"] }), W)).toBe("a · b · c")
    expect(suggestName(f({ statuses: ["todo"] }), W)).toBe("To do")
    expect(suggestName(f({ star: true }), W)).toBe("Important")
    expect(suggestName(NO_FILTER, W)).toBe("")
  })
  it("pieces: chips for the tags, pills for the rest", () => {
    expect(pieces(f({ tags: ["x"], statuses: ["done"], star: true }), W)).toEqual([{ key: "t:x", label: "x", tag: "x" }, { key: "s:done", label: "Done" }, { key: "star", label: "★ Important" }])
  })
  it("names stay apart", () => {
    const vs = [view("Trading"), view("Trading 2"), view("Work", { deleted: true })]
    expect(uniqueName("trading", vs)).toBe("trading 3")
    expect(uniqueName("Work", vs)).toBe("Work")
    expect(uniqueName("  ", vs)).toBe("View")
  })
})

describe("the list of views", () => {
  const a = view("a", { order: 0 }), b = view("b", { order: 1 }), c = view("c", { order: 2 }), gone = view("d", { order: -1, deleted: true })
  it("in their order, without the deleted ones", () => {
    expect(liveViews([c, gone, a, b]).map((v) => v.id)).toEqual(["a", "b", "c"])
    expect(nextOrder([a, b, c, gone])).toBe(3)
    expect(nextOrder([])).toBe(0)
  })
  it("up and down: only the ones whose place changes are written", () => {
    const moved = moveView([a, b, c], "c", -1, 99)
    expect(moved.map((v) => [v.id, v.order, v.updated])).toEqual([["c", 1, 99], ["b", 2, 99]])
    expect(moveView([a, b, c], "a", -1, 99)).toEqual([])
    expect(moveView([a, b, c], "c", 1, 99)).toEqual([])
    expect(moveView([a, b, c], "nope", 1, 99)).toEqual([])
  })
  it("orders that clash are sorted out on the first move", () => {
    const x = view("x", { order: 0 }), y = view("y", { order: 0 })
    const moved = moveView([x, y], "y", -1, 5)
    expect(moved.map((v) => [v.id, v.order])).toEqual([["x", 1]]) // y keeps 0, x goes after it
    expect(liveViews([y, ...moved]).map((v) => v.id)).toEqual(["y", "x"])
  })
})

describe("span memory", () => {
  it("remembers the span; the same span changes nothing", () => {
    const v = view("Trading", { span: "month" })
    expect(withSpan(v, "month", 9)).toBe(v)
    expect(withSpan(v, "week", 9)).toMatchObject({ span: "week", updated: 9 })
  })
})

describe("views from the server", () => {
  const local = view("v1", { name: "Trading", updated: 100 })
  it("newer wins", () => {
    expect(mergeView(local, "v1", { name: "Markets", filter: { tags: ["x"] }, order: 3, span: "week", updated: 200 })).toEqual({ id: "v1", name: "Markets", filter: { tags: ["x"], statuses: [], star: false }, order: 3, span: "week", updated: 200 })
    expect(mergeView(local, "v1", { name: "Old", updated: 50 })).toBeNull()
    expect(mergeView(local, "v1", { name: "Same time", updated: 100 })).toBeNull()
    expect(mergeView(undefined, "v2", { name: "New", updated: 1 })?.name).toBe("New")
  })
  it("a delete comes through; a view without a name or a bad row does not", () => {
    expect(mergeView(local, "v1", { deleted: true, updated: 300 })).toMatchObject({ id: "v1", deleted: true })
    expect(mergeView(undefined, "v3", { name: "  ", updated: 5 })).toBeNull()
    expect(mergeView(undefined, "v3", "x")).toBeNull()
    expect(cleanView("v4", { name: "x", span: "year", order: "2", updated: "soon" })).toEqual({ id: "v4", name: "x", filter: NO_FILTER, order: 0, updated: 0 })
  })
})

describe("the demo", () => {
  it("has Trading (left in Month) and To-dos, and both hold notes", () => {
    const [trading, todos] = demoViews()
    expect([trading.name, trading.span, todos.name]).toEqual(["Trading", "month", "To-dos"])
    const notes = demoNotes()
    expect(applyFilter(notes, trading.filter).length).toBeGreaterThan(3)
    expect(applyFilter(notes, todos.filter).length).toBeGreaterThan(0)
  })
})
