/**
 * Sample notes for the demo (web ?demo=1) and screenshots: trading-learning thoughts like the mockups,
 * 6 – 15 Dec 2026 (its "today" is Tue 15 Dec), and a few things planned for the days after: appointments with a time,
 * bills that repeat (with reminder alerts), two important notes. Never synced (the "demo" namespace has no account).
 */
import type { DayMark, DayState } from "./marks"
import type { Note, NoteFile, Status } from "./notes"
import type { View } from "./views"

type K = [day: number, time: string, body: string, status?: Status]
/** one structured note: shows headings, lists, a checklist, a quote and a link */
const RICH = `## Weekend by the coast
Two slow days, **no rush**.

- Ask the cabin for a late checkout, so Sunday morning stays free and nobody has to pack before breakfast
- Pack light: one bag each
  - rain jacket
  - 充电器和雨伞
- **午饭**：路上买，不做计划

Before we go
- [x] Check the tyres
- [ ] Download the offline map

1. Leave at *8:30*
2. Coffee on the way
3. Swim if it is warm

> Less planning, more walking.

Notes from [the walking guide](https://example.com/guide) #travel`

const KEY: K[] = [
  [14, "10:31", "开始执行严格的纪律"],
  [14, "10:38", "这个日记是现在最有用的感觉！"],
  [14, "10:46", "怎么样才算一个完整的突破图形"],
  [14, "22:35", "今日功课：先看 scanners #scanner"],
  [14, "22:36", "跟踪学习了三个 scanner"],
  [14, "22:40", "找附近有B点的股票跟踪 #B点"],
  [14, "23:14", "墨尔本时间 1:30 开盘，盯盘 TAT"],
  [14, "23:31", "我的B有时候和突破重合了！ #insight #B点"],
  [13, "15:12", "那我的b点是不是也可以按照这个逻辑来看… #B点"],
  [13, "23:15", "我们的b点不是突破点，很多都回踩b了 #B点"],
  [15, "00:16", "手动加 tag 太麻烦了，mcp 连上 ai 后自动加 tag #Orbit", "doing"],
  [15, "00:17", "以及上传图片视频等等 #Orbit"],
  [15, "00:27", "中文还是适合九宫格 #Orbit", "done"],
  [15, "00:30", "Oh my God it's so good #Orbit"],
  [15, "00:31", "睡前再看一眼 watchlist"],
  [15, "09:12", "#work test the import on staging", "todo"],
  [15, "10:05", "ask about the #work review page", "todo"],
  [15, "11:28", RICH],
  [15, "11:40", "reader as a tool #work #Orbit"],
  [15, "10:36", "早上复盘：昨晚的 B点 两只都没破 #B点"],
  [15, "10:41", "止损放在 B点 下面一点 #Risk"],
  [15, "10:44", "今天不追高 #心态"],
]

const POOL: [string, string?][] = [
  ["看完 luk 访谈，最重要的是耐心", "Luk访谈"],
  ["Luk 说只做最强的板块", "Luk访谈"],
  ["访谈里提到的 VCP 收缩要看成交量", "Luk访谈"],
  ["Luk: 先保住本金，再谈收益", "Luk访谈"],
  ["Luk 每天只看 20 只票", "Luk访谈"],
  ["仓位不要超过 25%", "Risk"],
  ["连续亏三次就停一天", "Risk"],
  ["止损要在下单前就定好", "Risk"],
  ["别因为错过了就乱买", "心态"],
  ["今天心很急，先不下单", "心态"],
  ["接受小亏，才能等到大赚", "心态"],
  ["potent 找出前一天涨的最好的票", "scanner"],
  ["scanner 加了一个成交量放大的条件", "scanner"],
  ["突破当天量要至少 1.5 倍", "B点"],
  ["B点 前面要有一段整理", "B点"],
  ["回踩 B点 不破就是好信号", "B点"],
  ["记得更新 watchlist", "todo"],
  ["周末把这周的交易都复盘一遍", "todo"],
  ["整理一下 Minervini 第三章的笔记", "todo"],
  ["看了一下大盘，还在 50 日线上面"],
  ["这周的成交量整体偏小"],
  ["半导体板块又强了"],
  ["突破失败的票都有一个共同点：量不够"],
  ["要多看周线，不要只盯日线"],
  ["记录一下今天的情绪：平静"],
  ["相对强度高的票回调也浅"],
  ["财报前不要重仓"],
]

const fid = (n: number) => `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`
export const DEMO_PICTURES: NoteFile[] = [1, 2, 3, 4, 5].map((n) => ({ id: fid(n), name: `coast-0${n}.jpg`, type: "image/jpeg", size: [412, 356, 388, 371, 405][n - 1] * 1024, w: 1600, h: 1200, thumb: true }))
export const DEMO_PDF: NoteFile = { id: fid(9), name: "Water bill Q4.pdf", type: "application/pdf", size: 212 * 1024 }
/** the Files tab has something on several days: charts on trading notes (drawn as charts, lib/fileIO), a CSV, a sheet */
const chart = (n: number, name: string, size: number): NoteFile => ({ id: fid(n), name, type: "image/png", size: size * 1024, w: 1600, h: 1000, thumb: true })
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
const demoFile = (n: number, name: string, type: string, kb: number): NoteFile => ({ id: fid(n), name, type, size: kb * 1024, ...(type === "image/jpeg" ? { w: 1600, h: 1200, thumb: true } : {}) })
const DEMO_MORE: [id: string, day: number, time: string, body: string, files: NoteFile[]][] = [
  ["kfiles3", 14, "22:38", "Scanner 截图：今天成交量放大的三只 #scanner", [chart(10, "chart-scan-1.png", 318), chart(11, "chart-scan-2.png", 296), chart(12, "chart-scan-3.png", 301), { id: fid(13), name: "Scan results 14 Dec.csv", type: "text/csv", size: 48 * 1024 }]],
  ["kfiles4", 11, "21:30", "Risk check: open positions vs 1R #Risk", [chart(14, "chart-risk.png", 244), { id: fid(15), name: "positions.xlsx", type: XLSX, size: 36 * 1024 }]],
  ["kfiles5", 8, "20:10", "B点 回踩的例子，量缩得很干净 #B点", [chart(16, "chart-pullback.png", 287)]],
]

/** day -> sessions as [start hour, notes in the session] */
const FILL: Record<number, [number, number][]> = {
  6: [[20.5, 5], [22.8, 4]],
  7: [[9.4, 6], [13.2, 12], [21.5, 10], [23.1, 6]],
  8: [[22.4, 6]],
  10: [[22.9, 8], [23.8, 7]],
  11: [[22.6, 3], [23.2, 10]],
  12: [[23.7, 2]],
  13: [[11.7, 7], [14.8, 32], [16.3, 28], [23.2, 4]],
}

/** a small deterministic random, so the screenshots are stable */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

export function demoNotes(): Note[] {
  const out: Note[] = []
  const at = (day: number, h: number, m: number) => new Date(2026, 11, day, h, m).getTime()
  for (const [day, t, body, status] of KEY) {
    const [h, m] = t.split(":").map(Number)
    out.push({ id: `k${day}${t.replace(":", "")}`, body, created: at(day, h, m), updated: at(day, h, m), ...(status ? { status } : {}) })
  }
  const r = rng(7)
  for (const [d, ss] of Object.entries(FILL)) {
    const day = Number(d)
    for (const [start, count] of ss) {
      let t = at(day, Math.floor(start), Math.round((start % 1) * 60))
      for (let i = 0; i < count; i++) {
        const [text, tag] = POOL[Math.floor(r() * POOL.length)]
        const body = tag && !text.includes("#") ? `${text} #${tag}` : text
        out.push({ id: `f${day}-${start}-${i}`, body, created: t, updated: t })
        t += Math.round(30 + r() * 150) * 1000
      }
    }
  }
  // one note that was moved: written on the 14th, a to-do a minute later, begun in the afternoon, moved to the 15th at noon
  const written = at(14, 10, 42), moved = at(15, 12, 0)
  out.push({
    id: "kmoved", body: "Renew the car insurance", created: written, updated: moved, status: "doing", at: moved,
    log: [{ t: at(14, 10, 43), k: "status", s: "todo" }, { t: at(14, 16, 40), k: "status", s: "doing" }, { t: moved, k: "move", from: written }],
  })
  // two notes with files: a few pictures, and a PDF. Their bytes are drawn when the demo starts (lib/fileIO: seedDemoFiles)
  out.push({ id: "kfiles1", body: "Photos from the coast walk #travel", created: at(15, 11, 46), updated: at(15, 11, 46), files: DEMO_PICTURES })
  out.push({ id: "kfiles2", body: "Water bill arrived, due 22 Dec #bills", created: at(15, 11, 52), updated: at(15, 11, 52), files: [DEMO_PDF] })
  for (const [id, day, t, body, files] of DEMO_MORE) {
    const [h, m] = t.split(":").map(Number)
    out.push({ id, body, created: at(day, h, m), updated: at(day, h, m), files })
  }
  // what is planned (lib/plan): written on the 15th at 08:50 for a day to come, at that day's start unless a time was set
  const wrote = at(15, 8, 50)
  const plan = (id: string, day: number, body: string, more: Partial<Note> = {}, month = 11) => {
    const t = more.timed ? more.at! : new Date(2026, month, day).getTime()
    out.push({ id, body, created: wrote, updated: wrote, status: "todo", ...more, at: t })
  }
  plan("pdentist", 16, "Dentist check-up #health", { timed: true, at: at(16, 10, 30), alert: "1h" })
  plan("pcabin", 18, "Call the cabin about checkout #travel")
  plan("pwater", 22, "Water bill #bills", { repeat: { every: "quarter" }, alert: "day" })
  // the phone bill comes every month: December's was ticked on the 1st, the next one stands on the 28th
  out.push({ id: "pphone", body: "Phone bill #bills", created: at(1, 9, 5), updated: at(1, 9, 6), status: "done", at: new Date(2026, 11, 1).getTime(), repeat: { every: "month" }, log: [{ t: at(1, 9, 6), k: "status", s: "done" }] })
  plan("pphone~20261228", 28, "Phone bill #bills", { repeat: { every: "month" }, created: at(1, 9, 6), updated: at(1, 9, 6) })
  plan("pblood", 30, "Blood test (fasting) #health", { timed: true, at: at(30, 8, 15), alert: "1d" })
  // two important ones: a thought from last week, and a plain note for the weekend (no status: a plan is not always a to-do)
  out.push({ id: "pstar", body: "Position size ≤ 1R, whatever the setup #Risk", created: at(10, 9, 15), updated: at(10, 9, 15), star: true })
  const coast = new Date(2026, 11, 19).getTime()
  out.push({ id: "pcoast", body: "Leave at 8:30 for the coast #travel", created: wrote, updated: wrote, at: coast, star: true })
  out.push({ id: "pyear", body: "Year recap: what worked, what to drop #insight", created: wrote, updated: wrote, at: new Date(2026, 11, 31).getTime() })
  // the 13th's two key notes sit inside its sessions
  return out
}

/** the demo's two saved views (lib/views): "Trading" (left in Month) and "To-dos" */
export function demoViews(): View[] {
  const t = new Date(2026, 11, 15, 9).getTime()
  return [
    { id: "demo-trading", name: "Trading", filter: { tags: ["B点", "Risk", "scanner", "Luk访谈"], statuses: [], star: false }, span: "month", order: 0, updated: t },
    { id: "demo-todos", name: "To-dos", filter: { tags: [], statuses: ["todo", "doing"], star: false }, order: 1, updated: t },
  ]
}

/** the demo's day marks (lib/marks): the Xmas break across the year's end in the default green, Christmas and a few
 *  one-day ones, two of them past (crossed off by themselves), one an emoji, one in a colour of its own */
export function demoMarks(): DayMark[] {
  const t = new Date(2026, 11, 10, 9).getTime()
  return [
    { id: "dm-break", name: "Xmas break", icon: "tree", from: "2026-12-24", to: "2027-01-03", updated: t },
    { id: "dm-xmas", name: "Christmas", icon: "gift", from: "2026-12-25", yearly: true, updated: t },
    { id: "dm-mum", name: "Mum’s birthday", icon: "cake", color: "#B9707A", from: "2026-12-12", yearly: true, updated: t },
    { id: "dm-gym", name: "Gym", icon: "gym", from: "2026-12-08", updated: t },
    { id: "dm-work", name: "Last work day", icon: "work", from: "2026-12-18", updated: t },
    { id: "dm-blood", name: "Blood test", icon: "medical", color: "#5B7DB1", from: "2026-12-30", updated: t },
    { id: "dm-nye", name: "New Year’s Eve", icon: "🥂", from: "2026-12-31", updated: t },
  ]
}
/** days crossed off (or back) by hand: none to start with, the past ones are crossed by themselves */
export function demoDays(): DayState[] {
  return []
}

/** the Chats look (EV0-142): a few more notes, one of them with a reminder that was due this morning, and chats with a
 *  picture each. Only there while the look is on, so the demo without it stays as it is */
export function demoChats(): { notes: Note[]; views: View[] } {
  const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime()
  const note = (id: string, t: number, body: string, more: Partial<Note> = {}): Note => ({ id, body, created: t, updated: t, ...more })
  const view = (id: string, order: number, name: string, tags: string[], picture: View["picture"], more: Partial<View> = {}): View => ({ id, name, filter: { tags, statuses: [], star: false }, order, picture, updated: at(15, 9, 1), ...more })
  const [trading, todos] = demoViews()
  // the long formatted note goes by another tag here, so "Travel" opens on short messages
  const rich = demoNotes().find((n) => n.body === RICH)
  return {
    notes: [
      ...(rich ? [{ ...rich, body: rich.body.replace("#travel", "#weekend") }] : []),
      note("cless", at(15, 11, 32), "Less planning, more walking. #travel"),
      note("cwalk", at(12, 10, 12), "Coast walk on Tuesday if it stays dry #travel"),
      note("ctrain", at(13, 18, 20), "Book the train before prices go up #travel", { status: "todo", at: at(15, 9), timed: true, alert: "day" }),
      note("cseat", at(13, 18, 21), "Window seat, left side for the sea #travel"),
      note("cidea", at(9, 21, 5), "A box by the door for keys and post #ideas"),
      // the files of one chat (EV0-155): several types and tags in "Ideas", and two more types in "Trading"
      note("cshelf", at(8, 19, 30), "Shelf sizes for the hallway #ideas #home", { files: [demoFile(20, "hallway-1.jpg", "image/jpeg", 298), demoFile(21, "hallway-2.jpg", "image/jpeg", 305), demoFile(22, "Shelf plan.pdf", "application/pdf", 164), demoFile(23, "sizes.xlsx", XLSX, 21)] }),
      note("cgarden", at(7, 18, 15), "Herbs that like the shade #ideas #balcony", { files: [demoFile(24, "herbs.jpg", "image/jpeg", 341), demoFile(25, "Planting guide.pdf", "application/pdf", 1290)] }),
      note("clamp", at(6, 20, 40), "The lamp from the market, a picture to remember it #ideas", { files: [demoFile(26, "lamp.jpg", "image/jpeg", 276)] }),
      note("creview", at(9, 20, 30), "Weekly review: one page, the same questions each time #Risk", { files: [demoFile(27, "Weekly review.pdf", "application/pdf", 96), demoFile(28, "Questions.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 18)] }),
      note("cnook", at(12, 16, 40), "A reading corner by the window #ideas"),
    ],
    views: [
      { ...trading, picture: { emoji: "📈", color: "#DCE7DC" }, updated: at(15, 9, 1) },
      { ...todos, picture: { emoji: "✅", color: "#E3E3F4" }, updated: at(15, 9, 1) },
      view("demo-travel", 2, "Travel", ["travel"], { file: DEMO_PICTURES[0] }, { pinned: true }),
      view("demo-home", 3, "Home & bills", ["bills"], { emoji: "🏠", color: "#F3E3D3" }),
      view("demo-mind", 4, "心态", ["心态"], { color: "#3F4A5E" }),
      view("demo-ideas", 5, "Ideas", ["ideas"], { emoji: "💡", color: "#F5EDC9" }),
    ],
  }
}
