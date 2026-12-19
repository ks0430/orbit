import { describe, expect, it } from "vitest"
import {
  addTag, arcLine, countsByDay, dailySeries, stepDate, fallbackTitle, firstLine, markDeleted, monthGrid, notesOnDay, parseTags, removeTag, renameTag,
  sessions, stripTrailingTags, tagAtCursor, tagCounts, toggleGroup, type Note,
  historyOf, isMoved, LOG_MAX, moveToDay, notesInRange, shownAt, sortNotes, tracesBySession, tracesOnDay, withTraces,
  nextStatus, splitTags, filterNotes, filterSessions, filterTagGroups, matchesFilter, toggleFilter, withAutoTags, statusCounts, tagColor, tagGroups, TAG_COLORS, withStatus,
} from "./notes"

const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).getTime()
let seq = 0
const n = (t: number, body = "note"): Note => ({ id: `n${seq++}`, body, created: t, updated: t })

describe("tags", () => {
  it("parses #tags in any script, without duplicates", () => {
    expect(parseTags("找附近有B点的股票 #B点 #scanner #b点")).toEqual(["B点", "scanner"])
    expect(parseTags("risk #risk-mgmt. and #todo")).toEqual(["risk-mgmt", "todo"])
    expect(parseTags("no tags here, C# is a language, a#b")).toEqual([])
    expect(parseTags("#心态 开头")).toEqual(["心态"])
  })
  it("strips trailing tags only", () => {
    expect(stripTrailingTags("我的B有时候和突破重合了！ #insight #B点")).toBe("我的B有时候和突破重合了！")
    expect(stripTrailingTags("look at #scanner today")).toBe("look at #scanner today")
  })
  it("adds, removes and renames", () => {
    expect(addTag("hello", "todo")).toBe("hello #todo")
    expect(addTag("hello #todo", "TODO")).toBe("hello #todo")
    expect(removeTag("a #x b #xy", "x")).toBe("a b #xy")
    expect(renameTag("a #old", "old", "new")).toBe("a #new")
    expect(renameTag("a #old #new", "old", "new")).toBe("a #new")
    expect(renameTag("a #other", "old", "new")).toBe("a #other")
  })
  it("a number is not a tag; nor is anything in code, links or URLs", () => {
    expect(parseTags("PR #87 and #2026plan #12. #3a")).toEqual(["2026plan", "3a"])
    expect(parseTags("`#a` https://example.com/ #b\n```\n#c\n```\n[see #d](https://example.com)")).toEqual(["b"])
    expect(splitTags("PR #87 ok")).toEqual([{ text: "PR #87 ok" }])
    expect(stripTrailingTags("Fixed PR #87")).toBe("Fixed PR #87")
    expect(stripTrailingTags("Fixed PR #87 #web")).toBe("Fixed PR #87")
    expect(stripTrailingTags("Fixed #web #87")).toBe("Fixed #web #87")
    expect(tagAtCursor("PR #87", 6)).toBeNull()
    expect(tagAtCursor("PR #87a", 7)).toEqual({ query: "87a", start: 3 })
    expect(tagAtCursor("`x #ab`", 6)).toBeNull()
    expect(tagAtCursor("```\n#in", 7)).toBeNull()
    expect(tagCounts([n(1, "see #12")])).toEqual([])
  })
  const list = "Trip plan\n- pack\n  - coat  and boots\n\n1. go\n2. stop"
  it("adding a tag keeps lists, quotes and code as they are: the tag gets its own last line", () => {
    expect(addTag(list, "x")).toBe(`${list}\n#x`)
    expect(withAutoTags(list, ["x", "y"])).toBe(`${list}\n#x #y`)
    expect(stripTrailingTags(withAutoTags(list, ["x", "y"]))).toBe(list)
    expect(addTag("> said", "x")).toBe("> said\n#x")
    expect(addTag("```\ncode\n```", "x")).toBe("```\ncode\n```\n#x")
    expect(addTag("- a\n  wrapped", "x")).toBe("- a\n  wrapped\n#x")
    expect(addTag("- a\n\nend", "x")).toBe("- a\n\nend #x")
  })
  it("removing and renaming a tag keeps every other line", () => {
    expect(removeTag(`${list}\n#x`, "x")).toBe(list)
    expect(removeTag(`${list}\n#x #y`, "x")).toBe(`${list}\n#y`)
    expect(removeTag("- a #x\n  - b  c\n- #x d\n- #x\ne", "X")).toBe("- a\n  - b  c\n- d\ne")
    expect(removeTag("#x\n\n- a", "x")).toBe("- a")
    expect(removeTag("a，#x。`#x`", "x")).toBe("a，。`#x`")
    expect(renameTag("- a #old b\n  - c\n\n- d #old", "old", "new")).toBe("- a #new b\n  - c\n\n- d #new")
    expect(renameTag("- a #old\n- b #new", "old", "new")).toBe("- a\n- b #new")
    expect(renameTag("a #old", "old", "OLD")).toBe("a #OLD")
  })
  it("a list item that is only a tag is not a trailing tag", () => {
    expect(stripTrailingTags("- a\n- #x")).toBe("- a\n- #x")
    expect(stripTrailingTags("- a #x")).toBe("- a")
  })
  it("finds the tag being typed", () => {
    expect(tagAtCursor("hello #sca", 10)).toEqual({ query: "sca", start: 6 })
    expect(tagAtCursor("hello #", 7)).toEqual({ query: "", start: 6 })
    expect(tagAtCursor("hello sca", 9)).toBeNull()
    expect(tagAtCursor("中文，#B", 5)).toEqual({ query: "B", start: 3 })
  })
  it("counts tags by use", () => {
    const c = tagCounts([n(at(13, 10, 0), "a #x"), n(at(14, 10, 0), "b #x #y"), n(at(14, 11, 0), "c #X")])
    expect(c.map((t) => [t.tag, t.count, t.days])).toEqual([["x", 3, 2], ["y", 1, 1]])
  })
})

describe("sessions", () => {
  it("splits at a gap of 20 minutes or more", () => {
    const ss = sessions([n(at(14, 10, 31)), n(at(14, 10, 46)), n(at(14, 11, 5)), n(at(14, 11, 25)), n(at(14, 22, 36))])
    // 10:31, 10:46 (15), 11:05 (19) -> one session; 11:25 is exactly 20 later -> new; 22:36 new
    expect(ss.map((s) => s.notes.length)).toEqual([3, 1, 1])
    expect(ss[0].start).toBe(at(14, 10, 31))
    expect(ss[0].end).toBe(at(14, 11, 5))
  })
  it("chains: each gap is measured from the previous note", () => {
    const ss = sessions([n(at(14, 9, 0)), n(at(14, 9, 15)), n(at(14, 9, 30)), n(at(14, 9, 45))])
    expect(ss.length).toBe(1)
  })
  it("ignores deleted notes and sorts input", () => {
    const a = n(at(14, 12, 0)), b = { ...n(at(14, 11, 50)), deleted: true }, c = n(at(14, 11, 0))
    const ss = sessions([a, b, c])
    expect(ss.map((s) => s.notes.map((x) => x.id))).toEqual([[c.id], [a.id]])
  })
  it("titles from the first words, or the given title", () => {
    expect(fallbackTitle([n(0, "开始执行严格的纪律和规则，然后再说 #纪律")])).toBe("开始执行严格的纪律和规则…")
    expect(fallbackTitle([n(0, "tracked three scanners today with potent")])).toBe("tracked three scanners today…")
    expect(fallbackTitle([n(0, "short one")])).toBe("short one")
    expect(fallbackTitle([n(0, "## **Trip** plan\n\n- pack the car today please")])).toBe("Trip plan")
    expect(fallbackTitle([n(0, "- [ ] buy [bread](https://example.com)\n- milk #x")])).toBe("buy bread")
    expect(fallbackTitle([n(0, "https://example.com\nread this")])).toBe("read this")
    expect(fallbackTitle([n(0, "#work")])).toBe("Untitled")
    const a = n(at(14, 1, 0), "x")
    expect(sessions([a], { [a.id]: "AI title" })[0].title).toBe("AI title")
  })
})

describe("a note's first line", () => {
  it("is its first line of plain words, whole", () => {
    expect(firstLine("tracked three scanners today with potent")).toBe("tracked three scanners today with potent")
    expect(firstLine("## **Trip** plan\n\n- pack the car")).toBe("Trip plan")
    expect(firstLine("- [ ] buy [bread](https://example.com)\n- milk")).toBe("buy bread")
    expect(firstLine("\n\n  第一行。第二句\n第二行")).toBe("第一行。第二句")
  })
  it("leaves out trailing tags and bare addresses, keeps tags inside the words", () => {
    expect(firstLine("今日功课：先看 scanners #scanner")).toBe("今日功课：先看 scanners")
    expect(firstLine("#work test the import on staging")).toBe("#work test the import on staging")
    expect(firstLine("https://example.com\nread this #later")).toBe("read this")
  })
  it("a note of tags only keeps them; no words at all is empty", () => {
    expect(firstLine("#work #Orbit")).toBe("#work #Orbit")
    expect(firstLine("   ")).toBe("")
    expect(firstLine("")).toBe("")
  })
})

describe("days, weeks, months", () => {
  const notes = [n(at(13, 23, 50)), n(at(14, 0, 5)), n(at(14, 10, 0)), n(at(15, 9, 0)), n(at(9, 8, 0)), n(at(8, 8, 0))]
  it("puts notes on their local day (a session can cross midnight but days split)", () => {
    expect(notesOnDay(notes, at(14, 12, 0)).length).toBe(2)
    expect(countsByDay(notes).get("2026-12-13")).toBe(1)
  })
  it("month grid starts on Monday", () => {
    const g = monthGrid(at(15, 0, 0)) // Dec 2026 starts on a Tuesday
    expect(g[0][0]).toBeNull()
    expect(new Date(g[0][1]!).getDate()).toBe(1)
    expect(g.flat().filter(Boolean).length).toBe(31)
    expect(g.every((r) => r.length === 7)).toBe(true)
  })
  it("daily series covers each day", () => {
    const s = dailySeries(notes, at(9, 0, 0), at(16, 0, 0))
    expect(s.map((x) => x.count)).toEqual([1, 0, 0, 0, 1, 2, 1])
  })
  it("arc line", () => {
    expect(arcLine([n(at(1, 1, 0), "看完 luk 访谈"), n(at(2, 1, 0), "B点 = 突破")])).toBe("从 “看完 luk 访谈” 到 “B点 = 突破”")
    expect(arcLine([])).toBe("")
  })
})

describe("bulk select + delete", () => {
  it("toggles a group: selects all, or clears all when all are on", () => {
    expect(toggleGroup([], ["a", "b"])).toEqual(["a", "b"])
    expect(toggleGroup(["a"], ["a", "b"])).toEqual(["a", "b"])
    expect(toggleGroup(["x", "a", "b"], ["a", "b"])).toEqual(["x"])
    expect(toggleGroup(["x"], [])).toEqual(["x"])
  })
  it("soft deletes a batch with one stamp and restores it", () => {
    const a = n(at(1, 9, 0)), b = n(at(1, 9, 5)), gone = { ...n(at(1, 9, 9)), deleted: true }
    const del = markDeleted([a, b, gone], true, 500)
    expect(del.map((x) => x.id)).toEqual([a.id, b.id])
    expect(del.every((x) => x.deleted && x.updated === 500 && x.body === "note")).toBe(true)
    const back = markDeleted([a, b], false, 600)
    expect(back.every((x) => x.deleted === false && x.updated === 600)).toBe(true)
  })
})

describe("status", () => {
  it("cycles none → todo → doing → done → none", () => {
    expect(nextStatus(undefined)).toBe("todo")
    expect(nextStatus("todo")).toBe("doing")
    expect(nextStatus("doing")).toBe("done")
    expect(nextStatus("done")).toBeUndefined()
  })
  it("sets and clears the status with a new updated stamp", () => {
    const a = n(at(15, 9, 0))
    const b = withStatus(a, "doing", 99)
    expect(b).toMatchObject({ status: "doing", updated: 99, body: a.body })
    const c = withStatus(b, undefined, 100)
    expect("status" in c).toBe(false)
    expect(c.updated).toBe(100)
  })
  it("counts statuses", () => {
    const ns = [{ ...n(1), status: "todo" as const }, { ...n(2), status: "todo" as const }, { ...n(3), status: "done" as const }, n(4)]
    expect(statusCounts(ns)).toEqual({ todo: 2, doing: 0, done: 1 })
  })
})

describe("tag colours", () => {
  it("is neutral (undefined) until the user picks one", () => {
    for (const t of ["matrak", "Orbit", "B点", "心态", "x"]) expect(tagColor(t)).toBeUndefined()
    expect(tagColor("orbit", {})).toBeUndefined()
  })
  it("uses the colour the user picked, ignoring case; ignores invalid values", () => {
    const states = { matrak: { name: "matrak", color: "#B9707A", updated: 1 } }
    expect(tagColor("Matrak", states)).toBe("#B9707A")
    expect(TAG_COLORS).toContain(tagColor("matrak", states))
    expect(tagColor("other", states)).toBeUndefined()
    expect(tagColor("matrak", { matrak: { name: "matrak", color: "red", updated: 1 } })).toBeUndefined()
    expect(tagColor("matrak", { matrak: { name: "matrak", updated: 1 } })).toBeUndefined()
  })
})

describe("inline tags", () => {
  it("splits leading, middle and trailing tags", () => {
    expect(splitTags("#matrak test")).toEqual([{ text: "#matrak", tag: "matrak" }, { text: " test" }])
    expect(splitTags("foo #x bar")).toEqual([{ text: "foo " }, { text: "#x", tag: "x" }, { text: " bar" }])
    expect(splitTags("plain C# text")).toEqual([{ text: "plain C# text" }])
    expect(splitTags("see #risk-mgmt.")).toEqual([{ text: "see " }, { text: "#risk-mgmt", tag: "risk-mgmt" }, { text: "." }])
    expect(splitTags("").length).toBe(0)
  })
})

describe("tag groups", () => {
  it("one group per tag in first-use order, multi-tag notes in each, untagged last", () => {
    const a = n(at(15, 0, 16), "idea #Orbit")
    const b = { ...n(at(15, 9, 12), "call #matrak #orbit"), status: "todo" as const }
    const c = n(at(15, 9, 30), "plain")
    const d = { ...n(at(15, 11, 40), "#matrak test"), status: "done" as const }
    const e = { ...n(at(15, 12, 0), "gone #matrak"), deleted: true }
    const g = tagGroups([d, c, b, a, e])
    expect(g.map((x) => x.tag)).toEqual(["Orbit", "matrak", null])
    expect(g[0].notes.map((x) => x.id)).toEqual([a.id, b.id])
    expect(g[1].notes.map((x) => x.id)).toEqual([b.id, d.id])
    expect(g[1]).toMatchObject({ start: b.created, end: d.created, counts: { todo: 1, doing: 0, done: 1 } })
    expect(g[2].notes.map((x) => x.id)).toEqual([c.id])
    expect(new Set(g.map((x) => x.id)).size).toBe(3)
  })
})


describe("tag filter", () => {
  const a = n(at(15, 0, 15), "idea #Orbit")
  const b = n(at(15, 0, 20), "plain")
  const c = n(at(15, 0, 25), "game #灵感")
  const d = n(at(15, 0, 30), "#matrak test")
  const e = n(at(15, 21, 2), "colours #orbit #灵感")
  const all = [a, b, c, d, e]
  it("matches any of the ticked tags, case-insensitive; empty = everything", () => {
    expect(filterNotes(all, [])).toBe(all)
    expect(filterNotes(all, ["orbit"]).map((x) => x.id)).toEqual([a.id, e.id])
    expect(filterNotes(all, ["ORBIT", "灵感"]).map((x) => x.id)).toEqual([a.id, c.id, e.id])
    expect(matchesFilter(d, ["matrak"])).toBe(true)
    expect(matchesFilter(b, ["matrak"])).toBe(false)
  })
  it("sessions keep their notes count as total and drop sessions without a match", () => {
    const ss = sessions(all)
    expect(ss.map((s) => s.notes.length)).toEqual([4, 1])
    const f = filterSessions(ss, ["灵感"])
    expect(f.map((s) => [s.notes.length, s.total])).toEqual([[1, 4], [1, 1]])
    expect(filterSessions(ss, ["matrak"]).length).toBe(1)
    expect(filterSessions(ss, [])).toBe(ss)
  })
  it("Tags mode shows only the ticked tags, never No tag", () => {
    const g = tagGroups(all)
    expect(g.map((x) => x.tag)).toEqual(["Orbit", "灵感", "matrak", null])
    expect(filterTagGroups(g, ["orbit", "matrak"]).map((x) => x.tag)).toEqual(["Orbit", "matrak"])
    expect(filterTagGroups(g, [])).toBe(g)
  })
  it("toggles tags in and out", () => {
    expect(toggleFilter([], "Orbit")).toEqual(["Orbit"])
    expect(toggleFilter(["Orbit", "灵感"], "orbit")).toEqual(["灵感"])
  })
  it("appends the filter's tags to a new note, skipping ones already written", () => {
    expect(withAutoTags("Filter works everywhere", ["Orbit", "灵感"])).toBe("Filter works everywhere #Orbit #灵感")
    expect(withAutoTags("#orbit idea", ["Orbit", "灵感"])).toBe("#orbit idea #灵感")
    expect(withAutoTags("text", [])).toBe("text")
  })
})

describe("‹ and ›", () => {
  const day = (m: number, d: number) => new Date(2026, m - 1, d).getTime()
  const today = day(12, 15)
  it("go a day or a week, back and into the days to come", () => {
    expect(stepDate("day", today, -1, today)).toBe(day(12, 14))
    expect(stepDate("day", day(11, 30), 1, today)).toBe(day(12, 1))
    expect(stepDate("day", today, 1, today)).toBe(day(12, 16)) // tomorrow: a note can be written for it
    expect(stepDate("day", day(12, 31), 1, today)).toBe(new Date(2027, 0, 1).getTime())
    expect(stepDate("week", day(12, 5), 1, today)).toBe(day(12, 12))
    expect(stepDate("week", day(12, 12), 1, today)).toBe(day(12, 19))
    expect(stepDate("week", today, 1, today)).toBe(day(12, 22))
    // from a time inside a day: still the start of the day it lands on
    expect(stepDate("day", new Date(2026, 11, 15, 17, 30).getTime(), 1, today)).toBe(day(12, 16))
  })
  it("go a month: its first day, or today in this month", () => {
    expect(stepDate("month", today, -1, today)).toBe(day(11, 1))
    expect(stepDate("month", day(10, 31), 1, today)).toBe(day(11, 1))
    expect(stepDate("month", day(11, 1), 1, today)).toBe(today)
    expect(stepDate("month", today, 1, today)).toBe(new Date(2027, 0, 1).getTime()) // the month to come
    expect(stepDate("month", new Date(2027, 0, 1).getTime(), -1, today)).toBe(today) // and back: today, not the 1st
    expect(stepDate("month", new Date(2027, 0, 31).getTime(), 1, today)).toBe(new Date(2027, 1, 1).getTime())
    expect(stepDate("month", day(1, 5), -1, today)).toBe(new Date(2025, 11, 1).getTime())
  })
})

describe("moving a note to today, and its history", () => {
  const written = at(14, 10, 46), noon = at(15, 12, 0)
  const todo = (): Note => ({ id: "m", body: "Renew the car insurance #car", created: written, updated: written })
  it("old notes have no `at`: they stand where they were written", () => {
    expect(shownAt(todo())).toBe(written)
    expect(isMoved(todo())).toBe(false)
    expect(historyOf(todo())).toEqual([{ t: written, day: true, k: "written" }])
  })
  it("moves to the moment of the move, keeping body, tags, status and when it was written", () => {
    const a = withStatus(todo(), "todo", at(14, 10, 47))
    const b = moveToDay(a, noon)
    expect(b).toMatchObject({ id: "m", body: a.body, status: "todo", created: written, at: noon, updated: noon })
    expect(b.log).toEqual([{ t: at(14, 10, 47), k: "status", s: "todo" }, { t: noon, k: "move", from: written }])
    expect(shownAt(b)).toBe(noon)
    expect(isMoved(b)).toBe(true)
    expect(a.at).toBeUndefined() // the note it was made from is not touched
  })
  it("a note already on that day stays as it is", () => {
    const a = todo()
    expect(moveToDay(a, at(14, 23, 59))).toBe(a)
    const b = moveToDay(a, noon)
    expect(moveToDay(b, at(15, 18, 0))).toBe(b)
  })
  it("status changes are logged, the same status again is not", () => {
    const a = withStatus(todo(), "todo", 5)
    expect(withStatus(a, "todo", 6).log).toEqual(a.log)
    const b = withStatus(withStatus(a, "done", 7), undefined, 8)
    expect(b.status).toBeUndefined()
    expect(b.log).toEqual([{ t: 5, k: "status", s: "todo" }, { t: 7, k: "status", s: "done" }, { t: 8, k: "status" }])
    expect(withStatus(todo(), undefined, 9).log).toBeUndefined() // nothing changed: no log appears
  })
  it("the history: written, each status, each move; the day once per group", () => {
    let x = withStatus(todo(), "todo", at(14, 10, 47))
    x = withStatus(x, "doing", at(14, 16, 40))
    x = moveToDay(x, noon)
    x = withStatus(x, "done", at(15, 12, 5))
    expect(historyOf(x)).toEqual([
      { t: written, day: true, k: "written" },
      { t: at(14, 10, 47), day: false, k: "status", s: "todo" },
      { t: at(14, 16, 40), day: false, k: "status", s: "doing" },
      { t: noon, day: true, k: "move", here: true },
      { t: at(15, 12, 5), day: false, k: "status", s: "done" },
    ])
    // moved again a day later: the earlier move is no longer "here"
    const y = moveToDay(withStatus(x, undefined, at(15, 13, 0)), at(16, 9, 0))
    expect(historyOf(y).slice(3)).toEqual([
      { t: noon, day: true, k: "move", here: false },
      { t: at(15, 12, 5), day: false, k: "status", s: "done" },
      { t: at(15, 13, 0), day: false, k: "status" },
      { t: at(16, 9, 0), day: true, k: "move", here: true },
    ])
  })
  it("the log is capped: old status changes go first, the moves stay", () => {
    let x = moveToDay(todo(), noon)
    for (let i = 0; i < 60; i++) x = withStatus(x, i % 2 ? "todo" : "doing", noon + i + 1)
    expect(x.log).toHaveLength(LOG_MAX)
    expect(x.log![0]).toEqual({ t: noon, k: "move", from: written })
    expect(x.log!.at(-1)).toEqual({ t: noon + 60, k: "status", s: "todo" })
    let y = todo()
    for (let d = 0; d < 50; d++) y = moveToDay(y, new Date(2027, 0, 1 + d, 9).getTime())
    expect(y.log).toHaveLength(LOG_MAX)
    expect(y.log!.at(-1)).toMatchObject({ k: "move", t: new Date(2027, 0, 50, 9).getTime() })
  })
  it("every place in time follows the move: days, order, sessions, counts, tags", () => {
    const a = n(at(15, 9, 0), "first"), b = n(at(15, 11, 50), "last #car")
    const m = moveToDay(todo(), noon)
    const all = [m, a, b]
    expect(notesOnDay(all, at(14, 0, 0))).toEqual([])
    expect(notesOnDay(all, at(15, 0, 0)).map((x) => x.id)).toEqual([a.id, b.id, "m"])
    expect(sortNotes(all).at(-1)!.id).toBe("m")
    const ss = sessions(all)
    expect(ss.map((s) => s.notes.length)).toEqual([1, 2]) // 11:50 and 12:00 are one session
    expect(ss[1].end).toBe(noon)
    expect(countsByDay(all).get("2026-12-14")).toBeUndefined()
    expect(countsByDay(all).get("2026-12-15")).toBe(3)
    expect(notesInRange(all, at(15, 0, 0), at(16, 0, 0))).toHaveLength(3)
    expect(tagCounts(all)[0]).toMatchObject({ tag: "car", count: 2, last: noon, days: 1 })
    expect(tagGroups(all)[0]).toMatchObject({ tag: "car", start: at(15, 11, 50), end: noon })
  })
  it("the old day keeps a trace at the time the note had there", () => {
    const m = moveToDay(todo(), noon)
    const other = n(at(14, 9, 0))
    expect(tracesOnDay([m, other], at(14, 8, 0))).toEqual([{ key: "trace:m", note: m, at: written, to: noon }])
    expect(tracesOnDay([m, other], at(15, 8, 0))).toEqual([]) // not where it stands now
    expect(tracesOnDay([m, other], at(13, 8, 0))).toEqual([])
    expect(tracesOnDay([{ ...m, deleted: true }], at(14, 8, 0))).toEqual([]) // a deleted note takes its traces along
    expect(tracesOnDay([todo()], at(14, 8, 0))).toEqual([])
  })
  it("moved twice: a trace on each earlier day, both lead to where it is now", () => {
    const later = at(16, 9, 30)
    const m = moveToDay(moveToDay(todo(), noon), later)
    expect(tracesOnDay([m], at(14, 0, 0))).toEqual([{ key: "trace:m", note: m, at: written, to: later }])
    expect(tracesOnDay([m], at(15, 0, 0))).toEqual([{ key: "trace:m", note: m, at: noon, to: later }])
    expect(tracesOnDay([m], at(16, 0, 0))).toEqual([])
    expect(notesOnDay([m], at(16, 0, 0))).toHaveLength(1)
  })
  it("notes and traces share one line of time; a trace joins the session it falls in", () => {
    const a = n(at(14, 9, 0)), b = n(at(14, 10, 50)), c = n(at(14, 22, 0))
    const m = moveToDay(todo(), noon)
    const traces = tracesOnDay([a, b, c, m], at(14, 0, 0))
    expect(withTraces([a, b, c], traces).map((x) => x.key)).toEqual([a.id, "trace:m", b.id, c.id])
    expect(withTraces([a, b], []).map((x) => x.note?.id)).toEqual([a.id, b.id])
    const ss = sessions([a, b, c])
    expect([...tracesBySession(ss, traces)].map(([id, x]) => [id, x.length])).toEqual([[a.id, 1]])
    const early = { ...traces[0], at: at(14, 6, 0) }
    expect([...tracesBySession(ss, [early]).keys()]).toEqual([a.id])
    expect(tracesBySession([], traces).size).toBe(0)
  })
})
