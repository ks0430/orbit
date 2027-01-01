/** Quest books (EV0-149, pure): what a book is, what Evelyn did in it, and the two put together.
 *  The words (rows "book" and "quest") come from the server, where an agent writes them; the progress (rows "tick") is the
 *  reader's own. They are kept apart, so nothing written to a book can lose or change a tick: a quest's id ties them.
 *  Places are in grid units; the server gives every quest one (api/quests.py), and it stays. */
import type { QuestIcon } from "../ui/quests/drawings"

export const QUESTS = "/quests"
export const COLORS = ["blue", "mint", "violet", "amber", "coral"] as const
export type AreaColor = (typeof COLORS)[number]
export type QuestShape = "circle" | "square" | "pentagon" | "hexagon" | "gear"
export type QuestSize = "tiny" | "small" | "big"
export type Area = { id: string; name: string; color: AreaColor; /** where its name stands; absent = beside its quests */ x?: number; y?: number }
/** the agent change that can be undone next */
export type Change = { id: string; by: string; at: number; did: "wrote" | "changed" | "removed"; n: number }
export type Step = { id: string; text: string; icon?: string }

export type BookRow = { id: string; name: string; icon: string; areas: Area[]; made: number; change?: Change; /** put away whole by an agent */ aside?: boolean; updated: number; deleted?: boolean }
/** `id` = "<book>.<quest>" */
export type QuestRow = {
  id: string; name: string; area: string; icon: string; size: QuestSize; shape?: QuestShape; color?: AreaColor; x: number; y: number
  needs: string[]; steps: Step[]; text: string; /** its lines show only while it is pointed at */ hidden?: boolean; /** its place in the book's order */ n: number
  /** taken out of the book by an agent; kept for what was done in it */ aside?: boolean; updated: number; deleted?: boolean
}
/** what was done: a time (ms) = done then, minus a time = undone then. So two devices' changes merge field by field */
export type Tick = { id: string; done?: number; steps?: Record<string, number>; updated: number; deleted?: boolean }

export const rowId = (book: string, quest: string) => `${book}.${quest}`
export const bookOf = (id: string) => id.slice(0, id.indexOf("."))
export const questOf = (id: string) => id.slice(id.indexOf(".") + 1)

// ---- rows from the server ----
const str = (v: unknown) => (typeof v === "string" ? v : "")
const num = (v: unknown, d = 0) => (typeof v === "number" && isFinite(v) ? v : d)
const color = (v: unknown): AreaColor | undefined => (COLORS as readonly unknown[]).includes(v) ? (v as AreaColor) : undefined
const SIZES = ["tiny", "small", "big"], SHAPES = ["circle", "square", "pentagon", "hexagon", "gear"]

export function bookFromServer(id: string, d: any): BookRow | null {
  if (!id || !d || typeof d !== "object") return null
  const c = d.change
  return {
    id, name: str(d.name), icon: str(d.icon), made: num(d.made), updated: num(d.updated), deleted: d.deleted === true, ...(d.aside === true ? { aside: true } : {}),
    areas: (Array.isArray(d.areas) ? d.areas : []).filter((a: any) => a && str(a.id)).map((a: any): Area => ({ id: a.id, name: str(a.name), color: color(a.color) ?? "blue", ...(typeof a.x === "number" && typeof a.y === "number" ? { x: a.x, y: a.y } : {}) })),
    ...(c && str(c.id) ? { change: { id: c.id, by: str(c.by), at: num(c.at), did: c.did === "wrote" || c.did === "removed" ? c.did : "changed", n: num(c.n) } } : {}),
  }
}
export function questFromServer(id: string, d: any): QuestRow | null {
  if (!id.includes(".") || !d || typeof d !== "object") return null
  return {
    id, name: str(d.name), area: str(d.area), icon: str(d.icon), size: SIZES.includes(d.size) ? d.size : "small", x: num(d.x), y: num(d.y), n: num(d.n), text: str(d.text),
    needs: (Array.isArray(d.needs) ? d.needs : []).filter((x: unknown) => typeof x === "string"),
    steps: (Array.isArray(d.steps) ? d.steps : []).filter((s: any) => s && str(s.id)).map((s: any): Step => ({ id: s.id, text: str(s.text), ...(str(s.icon) ? { icon: s.icon } : {}) })),
    ...(SHAPES.includes(d.shape) ? { shape: d.shape } : {}), ...(color(d.color) ? { color: color(d.color) } : {}),
    ...(d.hidden === true ? { hidden: true } : {}), ...(d.aside === true ? { aside: true } : {}), updated: num(d.updated), deleted: d.deleted === true,
  }
}
export function tickFromServer(id: string, d: any): Tick | null {
  if (!id.includes(".") || !d || typeof d !== "object") return null
  const steps = Object.fromEntries(Object.entries(d.steps && typeof d.steps === "object" ? d.steps : {}).filter(([, v]) => typeof v === "number")) as Record<string, number>
  return { id, ...(typeof d.done === "number" ? { done: d.done } : {}), ...(Object.keys(steps).length ? { steps } : {}), updated: num(d.updated) }
}

// ---- ticks ----
const later = (a?: number, b?: number) => (a == null ? b : b == null ? a : Math.abs(b) > Math.abs(a) ? b : a)
/** two devices' progress on one quest: for each thing what was said last */
export function mergeTick(a: Tick | undefined, b: Tick): Tick {
  if (!a) return b
  const steps: Record<string, number> = { ...a.steps }
  for (const [k, v] of Object.entries(b.steps ?? {})) steps[k] = later(steps[k], v)!
  const done = later(a.done, b.done)
  return { id: b.id, ...(done != null ? { done } : {}), ...(Object.keys(steps).length ? { steps } : {}), updated: Math.max(a.updated, b.updated) }
}
/** the same progress? */
export const sameTick = (a: Tick, b: Tick) => {
  const x = a.steps ?? {}, y = b.steps ?? {}
  return a.done === b.done && Object.keys(x).length === Object.keys(y).length && Object.keys(x).every((k) => x[k] === y[k])
}
const said = (was: number | undefined, on: boolean, now: number) => { const t = Math.max(now, Math.abs(was ?? 0) + 1); return on ? t : -t }
export const withStep = (t: Tick | undefined, id: string, step: string, on: boolean, now: number): Tick =>
  ({ ...(t ?? {}), id, steps: { ...t?.steps, [step]: said(t?.steps?.[step], on, now) }, updated: Math.max(now, (t?.updated ?? 0) + 1) })
export const withDone = (t: Tick | undefined, id: string, on: boolean, now: number): Tick =>
  ({ ...(t ?? {}), id, done: said(t?.done, on, now), updated: Math.max(now, (t?.updated ?? 0) + 1) })

// ---- the two together ----
/** 2 done, 1 ready (all it needs is done), 0 later */
export type State = 0 | 1 | 2
export type Quest = Omit<QuestRow, "id" | "updated" | "deleted" | "color"> & {
  id: string; color: AreaColor; state: State; doneAt?: number
  /** the steps that are done, by id */ ticked: Set<string>; /** its steps done, 0 to 1 */ part: number
  /** how big it is drawn, in px at 100% */ r: number; big: boolean; /** how far it reaches with its outer ring */ reach: number; form: QuestShape
}
export type AreaNow = Area & { x: number; y: number; done: number; of: number }
export type Book = { id: string; name: string; icon: string; change?: Change; quests: Quest[]; by: Map<string, Quest>; areas: AreaNow[]; done: number; /** taken out by an agent, but something was done in them */ aside: Quest[]; box: Box }
export type Box = { x0: number; y0: number; x1: number; y1: number }

/** px of one grid unit at 100% */
export const UNIT = 66
export const RADIUS: Record<QuestSize, number> = { tiny: 14, small: 21, big: 33 }
const FORM: Record<string, QuestShape> = { flag: "square", target: "gear", chart: "gear", trophy: "gear", pick: "gear", cup: "pentagon", heart: "pentagon", shield: "hexagon", crown: "hexagon", pole: "hexagon", peak: "hexagon", gem: "hexagon" }

function quest(r: QuestRow, t: Tick | undefined, area: Area | undefined): Quest {
  const { updated: _u, deleted: _d, color, ...rest } = r
  const big = r.size === "big", ticked = new Set(r.steps.filter((s) => (t?.steps?.[s.id] ?? 0) > 0).map((s) => s.id))
  return {
    ...rest, id: questOf(r.id), color: color ?? area?.color ?? "blue", state: (t?.done ?? 0) > 0 ? 2 : 0, ...((t?.done ?? 0) > 0 ? { doneAt: t!.done } : {}), ticked, part: r.steps.length ? ticked.size / r.steps.length : 0,
    r: RADIUS[r.size], big, reach: RADIUS[r.size] * (big ? 1.3 : 1), form: big ? r.shape ?? FORM[r.icon] ?? "circle" : "circle",
  }
}
export function makeBook(b: BookRow, rows: QuestRow[], ticks: Map<string, Tick>): Book {
  const areas = new Map(b.areas.map((a) => [a.id, a]))
  const all = rows.filter((r) => !r.deleted && bookOf(r.id) === b.id).sort((x, y) => x.n - y.n || (x.id < y.id ? -1 : 1))
  const quests: Quest[] = [], aside: Quest[] = []
  for (const r of all) {
    const q = quest(r, ticks.get(r.id), areas.get(r.area))
    if (!r.aside) quests.push(q)
    else if (q.state === 2 || q.ticked.size) aside.push(q)
  }
  const by = new Map(quests.map((q) => [q.id, q]))
  for (const q of quests) q.needs = q.needs.filter((k) => k !== q.id && by.has(k))
  for (const q of quests) if (q.state !== 2 && q.needs.every((k) => by.get(k)!.state === 2)) q.state = 1
  const box = boxOf(quests)
  return { id: b.id, name: b.name, icon: b.icon, change: b.change, quests, by, aside, done: quests.filter((q) => q.state === 2).length, box,
    areas: b.areas.map((a) => {
      const mine = quests.filter((q) => q.area === a.id)
      return { ...a, ...labelAt(a, mine, quests), done: mine.filter((q) => q.state === 2).length, of: mine.length }
    }).filter((a) => a.of > 0) }
}
export function boxOf(qs: readonly { x: number; y: number; reach: number }[]): Box {
  if (!qs.length) return { x0: -1, y0: -1, x1: 1, y1: 1 }
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const q of qs) {
    const r = q.reach / UNIT
    b.x0 = Math.min(b.x0, q.x - r); b.y0 = Math.min(b.y0, q.y - r); b.x1 = Math.max(b.x1, q.x + r); b.y1 = Math.max(b.y1, q.y + r)
  }
  return b
}
/** where an area's name stands (its middle): where the agent put it, else the first free side of its quests */
export function labelAt(a: Area, mine: Quest[], all: Quest[]): { x: number; y: number } {
  if (a.x != null && a.y != null) return { x: a.x, y: a.y }
  const b = boxOf(mine), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, half = 0.9 + [...a.name].length * 0.11
  const spots = [[cx, b.y0 - 0.55], [cx, b.y1 + 0.6], [b.x0 + half, b.y0 - 0.55], [b.x1 - half, b.y0 - 0.55], [b.x0 - half - 0.1, cy], [b.x1 + half + 0.1, cy], [cx, b.y0 - 1.2], [cx, b.y1 + 1.3]]
  const free = ([x, y]: number[]) => all.every((q) => { const r = q.reach / UNIT + 0.05; return Math.abs(q.x - x) > half + r || Math.abs(q.y - y) > 0.25 + r })
  const [x, y] = spots.find(free) ?? spots[0]
  return { x, y }
}

/** the ready quest to show first: a big one, else the first of the book */
export const readyOnes = (b: Book): Quest[] => { const r = b.quests.filter((q) => q.state === 1); return [...r.filter((q) => q.big), ...r.filter((q) => !q.big)] }
/** what becomes ready once this one is done */
export const opensNext = (b: Book, id: string): Quest[] => b.quests.filter((q) => q.state === 0 && q.needs.includes(id) && q.needs.every((k) => k === id || b.by.get(k)?.state === 2))

/** what is heard (public/sounds, the web) */
export type Sound = "open" | "step1" | "step2" | "step3" | "done" | "next"
/** the nth step of a quest: one higher each time, then it stays */
export const stepSound = (n: number): Sound => (n <= 1 ? "step1" : n === 2 ? "step2" : "step3")

/** a name on the map in at most two lines */
export function nameLines(name: string): string[] {
  const w = name.split(" ")
  if (name.length < 13 || w.length < 2 || name.includes("·")) return [name]
  const at = Math.ceil(w.length / 2)
  return [w.slice(0, at).join(" "), w.slice(at).join(" ")]
}
/** the names of a pointed-at quest and those it needs: under each, or over it where another name or quest is in the way.
 *  px; `y` = the first line's base */
export function nameSpots(list: { id: string; name: string; x: number; y: number; r: number }[]): { id: string; lines: string[]; x: number; y: number }[] {
  const wide = (s: string) => [...s].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e80 ? 12.5 : 6.9), 0)
  const taken = list.map((a) => ({ id: a.id, x0: a.x - a.r, x1: a.x + a.r, y0: a.y - a.r, y1: a.y + a.r }))
  return list.map((a) => {
    const lines = nameLines(a.name), w = Math.max(...lines.map(wide)) / 2 + 2, h = lines.length * 15
    const box = (y: number) => ({ id: a.id, x0: a.x - w, x1: a.x + w, y0: y - 11, y1: y - 11 + h })
    const hits = (y: number) => { const b = box(y); return taken.filter((o) => o.id !== a.id && o.x0 < b.x1 && o.x1 > b.x0 && o.y0 < b.y1 && o.y1 > b.y0).length }
    const spots = [a.y + a.r + 17, a.y - a.r - h + 5, a.y + a.r + 33], y = spots.reduce((m, s) => (hits(s) < hits(m) ? s : m))
    taken.push({ ...box(y), id: `${a.id} name` })
    return { id: a.id, lines, x: a.x, y }
  })
}
export function findQuests(b: Book, q: string): Quest[] {
  const s = q.trim().toLowerCase()
  const areas = new Map(b.areas.map((a) => [a.id, a.name.toLowerCase()]))
  return s ? b.quests.filter((x) => x.name.toLowerCase().includes(s) || (areas.get(x.area) ?? "").includes(s) || x.text.toLowerCase().includes(s)) : b.quests
}

// ---- the camera ----
/** the spot of the map (px at 100%) in the middle of the window, and how big */
export type Cam = { x: number; y: number; z: number }
export const Z_MAX = 2.4
export type Room = { w: number; h: number; /** what stands over the map's edges: the panel at the right, the sheet below */ right?: number; bottom?: number }
/** the camera that shows a box (grid units) in the free part of the room */
export function camFor(b: Box, room: Room, most = 1, pad = 40): Cam {
  const w = Math.max(60, room.w - (room.right ?? 0) - 2 * pad), h = Math.max(60, room.h - (room.bottom ?? 0) - 2 * pad)
  const z = Math.min(most, w / ((b.x1 - b.x0) * UNIT), h / ((b.y1 - b.y0) * UNIT))
  return shifted({ x: ((b.x0 + b.x1) / 2) * UNIT, y: ((b.y0 + b.y1) / 2) * UNIT, z }, room)
}
/** the camera with its spot in the middle of the free part */
export const shifted = (c: Cam, room: Room): Cam => ({ x: c.x + (room.right ?? 0) / 2 / c.z, y: c.y + (room.bottom ?? 0) / 2 / c.z, z: c.z })
/** everything, with room for the areas' names */
export const wholeBox = (b: Book): Box => b.areas.reduce((o, a) => ({ x0: Math.min(o.x0, a.x - 1.3), y0: Math.min(o.y0, a.y - 0.3), x1: Math.max(o.x1, a.x + 1.3), y1: Math.max(o.y1, a.y + 0.3) }), b.box)
export const minZoom = (b: Book, room: Room) => Math.min(0.5, camFor(wholeBox(b), room, 1, 16).z * 0.8)
/** the map opens on what is ready: all of it where that stays readable, else around the first ready quest */
export function openCam(b: Book, room: Room): Cam {
  const all = camFor(wholeBox(b), room, 1, 34), first = readyOnes(b)[0]
  if (all.z >= 0.5 || !first) return all
  const z = Math.min(0.6, Math.max(all.z, 0.4))
  return { x: first.x * UNIT - (room.w * 0.14) / z, y: first.y * UNIT + (room.h * 0.1) / z, z }
}
export function questAt(b: Book, x: number, y: number, slack: number): Quest | null {
  let best: Quest | null = null, d = Infinity
  for (const q of b.quests) {
    const k = Math.hypot(q.x * UNIT - x, q.y * UNIT - y) - q.reach
    if (k < slack && k < d) { best = q; d = k }
  }
  return best
}
/** where the small card of a pointed-at quest stands (px in the room): beside it, in sight, over as few of the quests it
 *  needs as can be. `at` = the quest, `r` = how far it reaches, `keep` = what should stay in sight */
export function cardAt(at: { x: number; y: number }, r: number, size: { w: number; h: number }, room: { w: number; h: number }, keep: { x: number; y: number }[]): { x: number; y: number } {
  const { w, h } = size, g = r + 14, e = 10
  const fit = (x: number, y: number) => ({ x: Math.max(e, Math.min(room.w - w - e, x)), y: Math.max(e, Math.min(room.h - h - e, y)) })
  const spots = [fit(at.x + g, at.y - h + 10), fit(at.x - g - w, at.y - h + 10), fit(at.x + g, at.y - 30), fit(at.x - g - w, at.y - 30), fit(at.x - w / 2, at.y - g - h), fit(at.x - w / 2, at.y + g + 26)]
  const over = (c: { x: number; y: number }, p: { x: number; y: number }, m: number) => p.x > c.x - m && p.x < c.x + w + m && p.y > c.y - m && p.y < c.y + h + m
  const cost = (c: { x: number; y: number }) => (over(c, at, r) ? 10 : 0) + keep.filter((p) => over(c, p, 22)).length
  return spots.reduce((a, b) => (cost(b) < cost(a) ? b : a))
}
/** the camera for an opened quest: one that waits stands with everything it needs, any other stands near */
export function questCam(b: Book, q: Quest, room: Room, now: number | null, near: number): Cam {
  if (q.state === 0 && q.needs.length) {
    const c = camFor(boxOf([q, ...q.needs.map((k) => b.by.get(k)!)]), { w: room.w, h: room.h, right: room.right, bottom: room.bottom }, near, 54)
    if (c.z >= minZoom(b, room)) return c
  }
  const z = now != null && now >= near * 0.75 && now <= near * 1.5 ? now : near
  return shifted({ x: q.x * UNIT, y: q.y * UNIT, z }, room)
}
