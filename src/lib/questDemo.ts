/** The demo's quest book (?demo=1, EV0-149): 126 quests of general trading words in the hand-laid arrangement of the
 *  design (EV0-148, round 11). Also what the tests measure the map with. */
import { questOf, rowId, type AreaColor, type BookRow, type QuestRow, type QuestShape, type QuestSize, type Tick } from "./quests"

const BOOK = "trading-path"
type Made = { id: string; icon: string; size: QuestSize; x: number; y: number; needs: string[]; name: string; area: string; text: string; steps: [string, string][]; st: 0 | 1 | 2; shape?: QuestShape; color?: AreaColor; hidden?: true }

const AREAS: [string, string, number, number, AreaColor][] = [
  ["basics", "Basics", 1.5, 1.6, "blue"], ["tools", "Tools", 1.6, 3.45, "blue"], ["candles", "Candles", 1.05, -3.3, "blue"], ["trend", "Trend", 8.1, -3.4, "violet"],
  ["bases", "Bases", 9, 3.45, "mint"], ["setups", "Setups", 6.2, 9.35, "mint"], ["risk", "Risk", 22.3, -2.6, "amber"], ["mindset", "Mindset", 25.3, 2.45, "coral"],
  ["charts", "Chart collection", 23.5, 6.88, "violet"], ["practise", "Practise", 23.2, 1.3, "amber"], ["master", "Master", 31.3, 0, "coral"],
]
/** the three things to do in a quest, by what it is about */
const LEARN: [string, string][] = [["Read the chapter", "book"], ["Write it in your own words", "pencil"], ["Mark it on three charts", "mark"]]
const FIND: [string, string][] = [["Look through ten charts", "lens"], ["Keep the three best", "mark"], ["Note what they share", "scroll"]]
const WORK: [string, string][] = [["Work out the numbers", "calc"], ["Write the rule down", "pencil"], ["Keep to it for a week", "days"]]
const CARD: [string, string][] = [["Find the chart", "lens"], ["Mark the important days", "mark"], ["Say why it worked, or not", "pencil"]]

function make(): Made[] {
  const out: Made[] = []
  const q = (id: string, icon: string, size: QuestSize, x: number, y: number, needs: string, name: string, area: string, text = "", st: 0 | 1 | 2 = 2, steps = LEARN, more: Partial<Made> = {}) =>
    void out.push({ id, icon, size, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, needs: needs ? needs.split(" ") : [], name, area, text, steps, st, ...more })
  // the main path
  q("s0", "flag", "big", 0, 0, "", "Begin here", "basics", "How this book works: learn one thing, do its steps, then follow the line.")
  q("s1", "book", "small", 2, 0, "s0", "How markets move", "basics", "Prices move in phases. Learn to name the one you are in.")
  q("s2", "up", "small", 3.5, 0, "s1", "What a candle says", "basics", "Open, high, low and close: who was in charge that day?")
  q("s3", "chart", "big", 5.6, 0, "s2", "Price and volume", "basics", "Price says what happened, volume says how many meant it.")
  q("s4", "peak", "small", 8.2, 0, "s3", "Four stages", "trend", "Basing, rising, topping, falling. Only one of them is for buying.")
  q("s5", "wave", "small", 10.2, 0, "s4", "Moving averages", "trend", "The average price of the last days, drawn as a line.")
  q("s6", "bars", "small", 11.8, 0, "s5", "Volume", "trend", "Learn what a normal day looks like, so a big one stands out.")
  q("s7", "compass", "small", 13.4, 0, "s6", "Relative strength", "trend", "Is it stronger than the market? The leaders are.")
  q("s8", "target", "big", 16.2, 0, "s7", "Buy point · B点", "practise", "Buy as the price leaves the base on strong volume, not before. Learn to see that moment.", 1,
    [["Write the rule in your own words", "pencil"], ["Mark the B点 on 10 past charts", "mark"], ["Find one that failed, and say why", "fail"]], { color: "mint" })
  q("s9", "shield", "big", 18.8, 0, "s8", "Stop loss · 止损", "risk", "Know where you are wrong before you buy.", 0, WORK)
  q("s10", "scale", "small", 20.6, 0, "s9", "Position size", "risk", "How many shares fit the risk you chose.", 0, WORK)
  q("s11", "pick", "big", 23.2, 0, "s10", "Three trades by hand", "practise", "Plan three trades on paper, from the base to the exit.", 0, WORK)
  q("s12", "scroll", "small", 25.6, 0, "s11", "Trade journal", "practise", "Why you bought, why you sold, and how it felt.", 0, WORK)
  q("s13", "days", "small", 27.2, 0, "s12", "Weekly review", "practise", "One quiet hour with last week's charts.", 0, WORK)
  q("s14", "gearw", "small", 29.2, 0, "s13", "Fix one mistake", "master", "Pick the one that costs the most, and only that one.", 0, WORK)
  // candles: a small lattice
  for (const [id, icon, name, x, y, needs] of [["k1", "up", "Long green", 3, -1.7, "s2"], ["k2", "down", "Long red", 4, -1.7, "s2"], ["k3", "doji", "Doji", 3, -2.7, "k1 k2"], ["k4", "up", "Hammer", 4, -2.7, "k2"],
    ["k5", "down", "Gap down", 3, -3.7, "k3 k4"], ["k6", "up", "Gap up", 4, -3.7, "k4"], ["k7", "gem", "Read 50 candles", 3.5, -4.9, "k5 k6"]] as [string, string, string, number, number, string][])
    q(id, icon, "small", x, y, needs, name, "candles", id === "k7" ? "Fifty candles, one line each: who won the day?" : `Learn to know a ${name.toLowerCase()} candle at a glance.`, 2, id === "k7" ? FIND : LEARN)
  q("p1", "lens", "small", 4.7, 1.5, "s3", "Gaps", "basics", "Where the price jumped, and whether it came back.")
  q("p2", "chart", "small", 6.6, 1.5, "s3", "Support", "basics", "A price where buyers came back before.")
  q("p3", "up", "tiny", 4.2, 2.5, "p1", "Three gaps up", "basics", "Find three gaps up that held.", 2, FIND)
  q("p4", "down", "tiny", 5.2, 2.5, "p1", "Three gaps down", "basics", "Find three gaps down that were filled.", 2, FIND)
  // trend
  q("m1", "wave", "small", 10.2, -1.5, "s5", "10 and 21 day", "trend", "The fast lines: how strong leaders rest.")
  q("m2", "wave", "small", 10.2, -2.6, "m1", "50 day", "trend", "Where big funds often add.")
  q("m3", "wave", "small", 10.2, -3.7, "m2", "200 day", "trend", "The long trend: above it, or leave it.")
  q("m4", "peak", "small", 10.2, -5, "m3", "Trend template", "trend", "Eight checks for a healthy rising trend.")
  q("v1", "drop", "small", 11.8, -1.5, "s6", "Volume dries up", "trend", "Sellers run out: small days on little volume.")
  q("v2", "bars", "small", 11.8, -2.6, "v1", "Pocket pivot", "trend", "More volume than any down day of the last ten.")
  q("v3", "rocket", "small", 12.9, -2.05, "v1", "Volume surge", "trend", "The day everyone sees it.")
  q("r1", "lens", "small", 13.4, -1.1, "s7", "RS line", "trend", "The price against the market, in one line.")
  q("r2", "peak", "small", 14.4, -2.1, "r1", "New high first", "trend", "The line makes a new high before the price does.")
  q("r3", "gem", "small", 14.4, -3.4, "r2", "Find 5 leaders", "trend", "Five names that held up when the market fell.", 1, FIND)
  // tools: a 3 by 3 block
  ;([["lens", "Scan list"], ["bell", "Alerts"], ["gearw", "Chart setup"], ["pencil", "Mark a chart"], ["days", "Market hours"], ["scroll", "Watch list"], ["coin", "Fees"], ["scale", "Risk sheet"], ["book", "Word list"]] as const).forEach(([icon, name], k) =>
    q(`t${k}`, icon, "small", 0.3 + (k % 3) * 1.25, 4.6 + Math.floor(k / 3) * 1.25, k === 1 ? "t0 t2" : k === 4 ? "t1" : "", name, "tools", `Set up once, used every day: ${name.toLowerCase()}.`, k === 6 || k === 8 ? 0 : k === 7 ? 1 : 2, WORK))
  // bases: a big one, five kinds, three things to do of each
  const three = [[-0.62, 0.95], [0.62, 0.95], [0, 1.57]]
  q("b0", "cup", "big", 12.4, 3.7, "s6", "Bases", "bases", "A base is a rest in a rise. Every good buy starts from one.")
  ;([["cup", "Cup with handle", "A round rest, then a small shake."], ["dbl", "Double bottom", "Two lows; the second one frightens people out."], ["flat", "Flat base", "Hardly moves for five weeks or more."], ["vcp", "VCP", "Each swing smaller than the last."], ["pole", "High tight flag", "Doubles fast, then barely gives back."]] as const).forEach(([icon, name, text], k) => {
    const x = 7.6 + k * 2.4, y = 5.7
    q(`b${k + 1}`, icon, "small", x, y, "b0", name, "bases", text, k < 2 ? 2 : k === 2 ? 1 : 0)
    three.forEach(([dx, dy], j) => q(`b${k + 1}${j}`, ["lens", "pencil", "target"][j], "tiny", x + dx, y + dy, `b${k + 1}`, ["Find 3", "Mark them", "Name the B点"][j], "bases",
      [`Three past charts of this kind: ${name.toLowerCase()}.`, "Draw the lines: the left side, the low, the edge.", "Where would you have bought, to the cent?"][j], k === 0 || (k === 1 && j < 2) ? 2 : k === 1 ? 1 : 0, FIND))
  })
  // setups
  ;([["rocket", "Breakout", "Out of the base on strong volume."], ["wave", "Pullback", "Back to a rising line, and it holds."], ["vcp", "VCP entry", "Out of the tightest part."], ["doji", "Shakeout", "Under the low and back up at once."]] as const).forEach(([icon, name, text], k) => {
    const x = 8.8 + k * 2.4, y = 9.3
    q(`e${k}`, icon, "small", x, y, k ? `e${k - 1}` : "b1", name, "setups", text, 0)
    three.forEach(([dx, dy], j) => q(`e${k}${j}`, ["lens", "pencil", "pick"][j], "tiny", x + dx, y + dy, `e${k}`, ["Find 3", "Mark them", "Plan one"][j], "setups", "Small work that makes it stick.", 0, FIND))
  })
  // risk, above the path
  q("q1", "coin", "small", 18.8, -1.5, "s9", "1% rule", "risk", "No single trade costs more than one part in a hundred.", 0, WORK)
  q("q2", "scale", "small", 18.8, -2.6, "q1", "R and reward", "risk", "Count wins in multiples of what you risked.", 0, WORK)
  q("q3", "shield", "small", 20.1, -2.6, "q2", "Move the stop", "risk", "When, how far, and never down.", 0, WORK)
  q("q4", "glass", "small", 20.1, -4, "q3", "When to sell", "risk", "Into strength, or when the line breaks.", 0, WORK)
  q("h0", "heart", "big", 22.4, 3.7, "", "Mindset · 心态", "mindset", "The chart is half of it. This is the other half.")
  ;([["glass", "Wait for it", 2, "Most days there is nothing to do."], ["drop", "No chasing", 2, "Too late is too late. There will be another."], ["scroll", "Keep the rule", 1, "Above all on the day you don't want to."], ["heart", "After a loss", 0, "Smaller, slower, and no trade to get even."], ["days", "Rest day", 0, "One day a week without charts."]] as const).forEach(([icon, name, st, text], k) => {
    const a = Math.PI * (0.06 + 0.22 * k)
    q(`h${k + 1}`, icon, "small", 22.4 + Math.cos(a) * 2.7, 3.7 + Math.sin(a) * 2.2, "h0", name, "mindset", text, st, WORK)
  })
  // the end
  q("z1", "scroll", "small", 28.6, -1.4, "s14", "Best trades", "master", "What did your best five have in common?", 0, FIND)
  q("z2", "lens", "small", 29.8, -1.4, "s14", "Worst trades", "master", "And your worst five?", 0, FIND)
  q("z3", "crown", "big", 29.2, -3.5, "z1 z2", "30 days on plan", "master", "Thirty trading days without one trade off the plan.", 0, WORK)
  q("z4", "coin", "small", 28.6, 1.4, "s14", "Costs", "master", "Fees and slippage of a month, added up.", 0, WORK)
  q("z5", "bars", "small", 29.8, 1.4, "s14", "Win rate", "master", "How often, how much, and what that makes.", 0, WORK)
  q("z6", "trophy", "big", 29.2, 3.3, "z4 z5", "Real money, small", "master", "The smallest size that still feels real.", 0, WORK)
  // the chart collection: a block whose lines show only when pointed at
  const wall = ["cup", "dbl", "flat", "vcp", "pole", "up", "down", "doji", "drop", "bars", "rocket", "wave", "peak", "compass", "lens", "gem", "target", "shield", "coin", "pencil", "chart", "bell", "glass", "days", "scroll", "book", "crown", "trophy"]
  const names = ["Strong cup", "Deep W", "Tight flat", "Three squeezes", "Fast flag", "Big green day", "Heavy red day", "Quiet day", "Dry volume", "Huge volume", "Day one", "First pullback", "Stage 2 start", "Leader", "Hidden base", "Perfect B点", "Exact entry", "Saved by a stop", "Small loss", "Marked well", "Late entry", "Alert hit", "Held 3 weeks", "Before earnings", "Written up", "From a book", "Top of the month", "Best of the year"]
  wall.forEach((icon, k) => {
    const c = k % 10, w = Math.floor(k / 10), st = [0, 1, 2, 5, 8, 9, 12].includes(k) ? 2 : [3, 6, 10, 11, 13].includes(k) ? 1 : 0
    q(`w${k}`, icon, "small", 19.4 + c * 0.92, 7.7 + w * 1.06 + (c % 2) * 0.53, k === 15 ? "b1 v1 s8" : k === 11 ? "b1 m1" : k >= 4 && !st ? "b0 s8" : "b0", names[k], "charts",
      k === 15 ? "Find a cup with handle that broke out at the B点 on double its usual volume." : "One real chart for the collection, with its date.", st, CARD, { hidden: true })
  })
  return out
}

/** the book, its quests, and what was done in it so far. `at` = when that was */
export function demoBook(at = new Date(2026, 11, 14, 20).getTime()): { book: BookRow; quests: QuestRow[]; ticks: Tick[] } {
  const all = make(), by = new Map(all.map((q) => [q.id, q])), ticks: Tick[] = []
  const quests = all.map((q, n): QuestRow => {
    const { st, steps, id, hidden, ...rest } = q, row = rowId(BOOK, id)
    const ready = st === 1 || (!st && q.needs.every((k) => by.get(k)!.st === 2))
    const did = st === 2 ? 3 : id === "s8" ? 2 : ready ? [1, 2, 0][Math.floor(((q.x + q.y) * 10) % 3) || 0] ?? 1 : 0
    if (did) ticks.push({ id: row, ...(st === 2 ? { done: at - (all.length - n) * 3_600_000 } : {}), steps: Object.fromEntries(["a", "b", "c"].slice(0, did).map((k) => [k, at - n * 60_000])), updated: at })
    return { ...rest, id: row, n, ...(hidden ? { hidden } : {}), steps: steps.map(([text, icon], i) => ({ id: "abc"[i], text, icon })), updated: at }
  })
  return { quests, ticks, book: { id: BOOK, name: "Trading path", icon: "chart", made: at, updated: at, areas: AREAS.map(([id, name, x, y, color]) => ({ id, name, x, y, color })), change: { id: "demo", by: "Claude", at, did: "changed", n: 3 } } }
}
/** before "Claude" changed it: three charts of the collection had only the usual words (the demo's Undo) */
export const demoBefore = (): QuestRow[] => demoBook().quests.filter((q) => ["w15", "w16", "w17"].includes(questOf(q.id))).map((q) => ({ ...q, text: "One real chart for the collection, with its date." }))
