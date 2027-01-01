import { describe, expect, it } from "vitest"
import { bookFromServer, camFor, cardAt, findQuests, makeBook, mergeTick, minZoom, nameSpots, openCam, opensNext, questAt, questCam, questFromServer, readyOnes, sameTick, shifted, tickFromServer, UNIT, wholeBox, withDone, withStep, type QuestRow, type Tick } from "./quests"
import { demoBefore, demoBook } from "./questDemo"
import { clouds, drawMap } from "./questDraw"
import { ICONS } from "../ui/quests/drawings"

const demo = demoBook()
const ticks = (list: Tick[] = demo.ticks) => new Map(list.map((t) => [t.id, t]))
const book = makeBook(demo.book, demo.quests, ticks())
const area = (id: string) => { const a = book.areas.find((x) => x.name === id)!; return [a.done, a.of] }
const LOOK = { dark: true, bg: "#000000", ink: "#FFFFFF", sub: "#999999", plate: "#111111", plateOff: "#222222", ringOff: "#333333", tick: "#00FF00", tickBack: "#000000", area: { blue: "#0000FF", mint: "#00FFAA", violet: "#8800FF", amber: "#FFAA00", coral: "#FF5544" } }

describe("the example book", () => {
  it("is the one of the approved pictures", () => {
    expect([book.done, book.quests.length]).toEqual([52, 126])
    expect([area("Bases"), area("Trend"), area("Chart collection"), area("Risk"), area("Mindset")]).toEqual([[8, 21], [13, 14], [7, 28], [0, 6], [3, 6]])
    const s8 = book.by.get("s8")!
    expect([s8.state, s8.ticked.size, s8.steps.length, s8.color, s8.form]).toEqual([1, 2, 3, "mint", "gear"])
  })
  it("has icons of the set only, and no quest over another", () => {
    for (const q of demo.quests) { expect(ICONS).toHaveProperty(q.icon); for (const s of q.steps) expect(ICONS).toHaveProperty(s.icon!) }
    for (const a of book.quests) for (const b of book.quests) if (a.id < b.id) expect(Math.hypot(a.x - b.x, a.y - b.y) * UNIT).toBeGreaterThan(a.reach + b.reach)
  })
  it("can be put back as it was before the agent's change", () => expect(demoBefore().map((q) => demo.quests.find((x) => x.id === q.id)!.text !== q.text)).toContain(true))
})

const row = (id: string, needs: string[] = [], more: Partial<QuestRow> = {}): QuestRow => ({ id: `b.${id}`, name: id, area: "a", icon: "book", size: "small", x: 0, y: 0, needs, steps: [], text: "", n: 0, updated: 1, ...more })
const B = { id: "b", name: "B", icon: "book", areas: [{ id: "a", name: "A", color: "blue" as const }], made: 1, updated: 1 }

describe("states", () => {
  it("ready = all it needs is done; done stays done whatever it needs", () => {
    const rows = [row("one"), row("two", ["one"]), row("three", ["one", "two"]), row("four", ["three"])].map((r, n) => ({ ...r, n }))
    const st = (t: Tick[]) => makeBook(B, rows, ticks(t)).quests.map((q) => q.state).join("")
    expect(st([])).toBe("1000")
    expect(st([{ id: "b.one", done: 5, updated: 5 }])).toBe("2100")
    expect(st([{ id: "b.one", done: -6, updated: 6 }])).toBe("1000")
    expect(st([{ id: "b.four", done: 5, updated: 5 }])).toBe("1002") // done early
  })
  it("says what opens next", () => {
    const b = makeBook(B, [row("one"), row("two", ["one"]), row("three", ["one", "two"])], ticks([]))
    expect(opensNext(b, "one").map((q) => q.id)).toEqual(["two"])
  })
  it("a big ready quest is shown first", () => expect(readyOnes(book)[0].id).toBe("s8"))
  it("leaves out a need that is not in the book, and other books' quests", () => {
    const b = makeBook(B, [row("one", ["gone", "one"]), { ...row("x"), id: "other.x" }], ticks([]))
    expect(b.quests.map((q) => [q.id, q.needs, q.state])).toEqual([["one", [], 1]])
  })
})

describe("words and progress are kept apart", () => {
  const t: Tick[] = [{ id: "b.one", steps: { s1: 5, s2: 5 }, updated: 5 }, { id: "b.old", done: 5, updated: 5 }]
  it("new words keep the ticks of the steps that stayed", () => {
    const steps = [{ id: "s1", text: "Same step, said better" }, { id: "s3", text: "New" }]
    const q = makeBook(B, [row("one", [], { steps })], ticks(t)).quests[0]
    expect([[...q.ticked], q.part]).toEqual([["s1"], 0.5])
  })
  it("a quest taken out with something done in it is put aside, one without is just gone", () => {
    const b = makeBook(B, [row("old", [], { aside: true }), row("never", [], { aside: true }), row("one", ["old"])], ticks(t))
    expect([b.quests.map((q) => q.id), b.aside.map((q) => q.id), b.quests[0].state]).toEqual([["one"], ["old"], 1])
  })
})

describe("ticks", () => {
  it("merge field by field, the later word stands", () => {
    const a = withStep(undefined, "b.one", "s1", true, 100), b = withDone(withStep(undefined, "b.one", "s2", true, 120), "b.one", true, 130)
    const both = mergeTick(a, b)
    expect(both).toEqual({ id: "b.one", steps: { s1: 100, s2: 120 }, done: 130, updated: 130 })
    expect(sameTick(mergeTick(b, a), both)).toBe(true)
    expect(mergeTick(both, { id: "b.one", steps: { s1: -99 }, updated: 200 }).steps!.s1).toBe(100)
  })
  it("a second word in the same moment still counts as later", () => expect(withDone(withDone(undefined, "x", true, 50), "x", false, 50).done).toBe(-51))
})

describe("rows from the server", () => {
  it("bad ones are left out, unknown things get a default", () => {
    expect(questFromServer("nobook", {})).toBeNull()
    expect(questFromServer("b.q", { size: "huge", shape: "star", color: "pink", steps: [null, { id: "a", text: "x", icon: "chart" }], needs: ["a", 3], x: "1" })).toMatchObject({ size: "small", x: 0, needs: ["a"], steps: [{ id: "a", text: "x", icon: "chart" }] })
    expect(bookFromServer("b", { name: "B", areas: [{ id: "a", name: "A", color: "pink" }, {}], change: { id: "c", by: "Claude", at: 5, did: "wrote", n: 3 } })).toMatchObject({ areas: [{ id: "a", color: "blue" }], change: { did: "wrote", n: 3 } })
    expect(tickFromServer("b.q", { done: "yes", steps: { a: 5, b: "x" }, updated: 7 })).toEqual({ id: "b.q", steps: { a: 5 }, updated: 7 })
  })
})

describe("the camera", () => {
  const wide = { w: 1351, h: 731 }, phone = { w: 390, h: 735 }
  const at = (c: { x: number; y: number; z: number }, q: { x: number; y: number }, r: { w: number; h: number }) => [(q.x * UNIT - c.x) * c.z + r.w / 2, (q.y * UNIT - c.y) * c.z + r.h / 2]
  it("opens on everything when that reads, else near what is ready", () => {
    expect(openCam(book, wide).z).toBeGreaterThan(0.5)
    const c = openCam(book, phone), [x, y] = at(c, book.by.get("s8")!, phone)
    expect(c.z).toBeGreaterThanOrEqual(0.4)
    expect(x > 40 && x < 350 && y > 80 && y < 650).toBe(true)
  })
  it("an opened quest stands in the free part, one that waits with all it needs", () => {
    const room = { ...wide, right: 372 }, [x, y] = at(questCam(book, book.by.get("s8")!, room, null, 1.25), book.by.get("s8")!, wide)
    expect([Math.round(x), Math.round(y)]).toEqual([Math.round((1351 - 372) / 2), Math.round(731 / 2)])
    const low = { ...phone, bottom: 480 }, w15 = book.by.get("w15")!, c = questCam(book, w15, low, null, 0.95)
    for (const q of [w15, ...w15.needs.map((k) => book.by.get(k)!)]) { const [a, b] = at(c, q, phone); expect(a > 0 && a < 390 && b > 0 && b < 735 - 480).toBe(true) }
  })
  it("the whole map fits at the least zoom", () => expect(minZoom(book, phone)).toBeLessThan(camFor(wholeBox(book), phone, 1, 16).z))
  it("finds the quest under the finger", () => {
    const q = book.by.get("s8")!
    expect(questAt(book, q.x * UNIT + 20, q.y * UNIT, 4)?.id).toBe("s8")
    expect(questAt(book, q.x * UNIT, q.y * UNIT - 90, 4)).toBeNull()
  })
  it("shifts by half of what covers the map", () => expect(shifted({ x: 0, y: 0, z: 2 }, { w: 1, h: 1, right: 100 })).toEqual({ x: 25, y: 0, z: 2 }))
})

describe("the card and the names of a pointed-at quest", () => {
  it("stay in sight and off the quest", () => {
    for (const at of [{ x: 20, y: 20 }, { x: 380, y: 700 }, { x: 200, y: 350 }, { x: 380, y: 30 }]) {
      const c = cardAt(at, 20, { w: 282, h: 200 }, { w: 390, h: 735 }, [])
      expect(c.x >= 10 && c.x + 282 <= 380 && c.y >= 10 && c.y + 200 <= 725).toBe(true)
      expect(at.x + 20 > c.x && at.x - 20 < c.x + 282 && at.y + 20 > c.y && at.y - 20 < c.y + 200).toBe(false)
    }
  })
  it("two names do not stand on each other", () => {
    const [a, b] = nameSpots([{ id: "a", name: "Volume dries up", x: 100, y: 100, r: 10 }, { id: "b", name: "Buy point", x: 130, y: 104, r: 10 }])
    expect(Math.abs(a.y - b.y)).toBeGreaterThan(15)
  })
})

describe("the drawing", () => {
  it("draws only what is in sight, in few shapes", () => {
    const all = drawMap(book, openCam(book, { w: 1351, h: 731 }), 1351, 731, LOOK, {}), near = drawMap(book, { x: 0, y: 0, z: 2 }, 390, 735, LOOK, {})
    expect(all.icons).toHaveLength(126)
    expect(near.icons.length).toBeLessThan(20)
    expect(all.under.length + all.over.length).toBeLessThan(60)
  })
  it("what is about to light up waits for it", () => {
    const b = makeBook(demo.book, demo.quests, ticks([...demo.ticks, { ...demo.ticks.find((t) => t.id.endsWith(".s8"))!, done: 9e12 }])), cam = openCam(b, { w: 1351, h: 731 })
    const off = (hold?: Set<string>) => drawMap(b, cam, 1351, 731, LOOK, { hold }).icons.filter((i) => i.off).length
    const next = opensNext(book, "s8").map((q) => q.id)
    expect(next.length).toBeGreaterThan(0)
    expect(off(new Set(next)) - off()).toBe(next.length)
  })
  it("neighbours of one colour share a cloud", () => expect(clouds(book).filter((c) => c.color === "blue")).toHaveLength(1))
})

it("search looks at names, areas and words", () => {
  expect(findQuests(book, "perfect b").map((q) => q.id)).toEqual(["w15"])
  expect(findQuests(book, "risk").length).toBeGreaterThanOrEqual(6)
  expect(findQuests(book, "zzz")).toEqual([])
})
