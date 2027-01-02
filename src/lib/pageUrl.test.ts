import { describe, expect, it } from "vitest"
import { CHAT_FILES_KEYS, decodeChatFiles, decodePage, encodeChatFiles, encodePage, pageQuery, readDate, readQuery, saysPage, type PageNow } from "./pageUrl"

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime()
const today = at(2026, 12, 15)
const base: PageNow = { scope: "day", date: today, month: at(2026, 12, 1), view: "list", allView: "coming", saved: null, edited: false, filter: { tags: [], statuses: [], star: false } }
const q = (p: Partial<PageNow>) => pageQuery(encodePage({ ...base, ...p }, today))
const read = (s: string) => decodePage(readQuery(s), today)

describe("encodePage", () => {
  it("leaves the defaults out", () => {
    expect(q({})).toBe("")
    expect(q({ scope: "week" })).toBe("scope=week")
    expect(q({ scope: "week", date: at(2026, 12, 18) })).toBe("scope=week") // the same week
    expect(q({ scope: "month" })).toBe("scope=month")
  })
  it("Day is named while a bare address opens the chats", () => {
    expect(pageQuery(encodePage(base, today, true))).toBe("scope=day")
    expect(pageQuery(encodePage({ ...base, scope: "week" }, today, true))).toBe("scope=week")
  })
  it("the date, by the span", () => {
    expect(q({ date: at(2026, 12, 9) })).toBe("date=2026-12-09")
    expect(q({ scope: "week", date: at(2026, 12, 9) })).toBe("scope=week&date=2026-12-09")
    expect(q({ scope: "month", month: at(2027, 1, 1) })).toBe("scope=month&date=2027-01")
    expect(q({ scope: "all", date: at(2026, 12, 9) })).toBe("scope=all")
    expect(q({ scope: "files", date: at(2026, 12, 9) })).toBe("scope=files")
  })
  it("the layout only where it shows", () => {
    expect(q({ view: "chat" })).toBe("view=chat")
    expect(q({ scope: "week", view: "chat", allView: "list" })).toBe("scope=week")
    expect(q({ scope: "all", view: "chat", allView: "list" })).toBe("scope=all&view=list")
  })
  it("the filter, and a saved view (its filter only when changed)", () => {
    const filter = { tags: ["travel", "B点"], statuses: ["todo" as const, "none" as const], star: true }
    expect(q({ filter })).toBe("tag=travel&tag=B%E7%82%B9&status=todo&status=none&star=1")
    expect(q({ filter, saved: "v1" })).toBe("saved=v1")
    expect(q({ filter, saved: "v1", edited: true })).toBe("saved=v1&tag=travel&tag=B%E7%82%B9&status=todo&status=none&star=1")
  })
  it("has every key, so a key that went is cleared", () => {
    expect(Object.keys(encodePage(base, today)).sort()).toEqual(["date", "saved", "scope", "star", "status", "tag", "view"])
  })
})

describe("decodePage", () => {
  it("gives back what was written", () => {
    for (const p of [{}, { date: at(2026, 12, 9), view: "sessions" as const }, { scope: "week" as const, date: at(2027, 3, 1) }, { scope: "all" as const, allView: "list" as const },
      { scope: "month" as const, date: at(2027, 1, 1), month: at(2027, 1, 1) }, { filter: { tags: ["B点", "a.b-c_d"], statuses: ["todo" as const], star: true } }, { saved: "v1" }]) {
      const s = q(p), d = read(s)
      expect(q({ ...d, month: at(new Date(d.date ?? today).getFullYear(), new Date(d.date ?? today).getMonth() + 1, 1), date: d.date ?? today, view: d.view ?? "list", allView: d.allView ?? "coming", filter: d.filter ?? base.filter })).toBe(s)
    }
  })
  it("nothing said: Day, today, List", () => {
    expect(read("")).toEqual({ scope: "day", date: today, view: "list", saved: null, filter: null })
    expect(saysPage(readQuery("?demo=1&from=recap&session=x"))).toBe(false)
    expect(saysPage(readQuery("?date=2026-12-01"))).toBe(true)
  })
  it("what makes no sense is dropped", () => {
    expect(read("?scope=year&date=2026-13-45&view=grid&status=late&star=yes&tag=&tag=%20")).toEqual({ scope: "day", date: today, view: "list", saved: null, filter: null })
    expect(read(`?saved=${"x".repeat(200)}`).saved).toBeNull()
    expect(read("?scope=week&scope=month").scope).toBe("week")
    expect(read("?scope=toString").scope).toBe("day")
    expect(read(`?${Array.from({ length: 90 }, (_, i) => `tag=t${i}`).join("&")}`).filter!.tags).toHaveLength(40)
    expect(() => read("?tag=%E0%A4%A&date=%")).not.toThrow()
  })
  it("dates: old links, months, real days only", () => {
    expect(readDate("2026-1-5", today)).toBe(at(2026, 1, 5))
    expect(readDate("2027-02", today)).toBe(at(2027, 2, 1))
    expect(readDate("2026-12", today)).toBe(today)
    for (const bad of ["2026-02-30", "0001-01-01", "9999-01-01", "2026", "x", undefined]) expect(readDate(bad, today)).toBeNull()
  })
})

describe("a chat's files (EV0-155)", () => {
  const out = (f: Parameters<typeof encodeChatFiles>[0]) => pageQuery(encodeChatFiles(f), CHAT_FILES_KEYS)
  const back = (s: string) => decodeChatFiles(readQuery(s))
  it("the type, the tags once for each, those without", () => {
    expect(out(null)).toBe("")
    expect(out({ kind: "all", tags: [], untagged: false })).toBe("files=all")
    expect(out({ kind: "pdf", tags: ["Sea", "B点"], untagged: true })).toBe("files=pdf&tags=Sea&tags=B%E7%82%B9&notag=1")
    expect(Object.keys(encodeChatFiles(null))).toEqual([...CHAT_FILES_KEYS]) // so what went is cleared
  })
  it("there and back", () => {
    for (const f of [null, { kind: "all", tags: [], untagged: false }, { kind: "excel", tags: ["Sea", "hut"], untagged: true }] as const) expect(back(out(f as never))).toEqual(f)
  })
  it("what is not known is dropped; without `files` it is the messages", () => {
    expect(back("files=nonsense&tags=a&tags=A&tags=&notag=yes&demo=1")).toEqual({ kind: "all", tags: ["a"], untagged: false })
    expect(back("tags=a&list=main")).toBeNull()
  })
})
