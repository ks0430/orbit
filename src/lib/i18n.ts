/**
 * UI language: English or 中文, one at a time. All UI strings + date labels per language.
 * Pure (no React / storage): unit-tested in i18n.test.ts. The provider + useT() live in lang.tsx.
 * Never used for the user's own text (notes, tag names).
 */

import type { What } from "./history"
import type { Repeat } from "./notes"

export type Lang = "en" | "zh"

const WHAT_EN: Record<What, string> = { add: "new note", delete: "delete", restore: "restore", edit: "edit", status: "status", move: "move", tag: "tag change", plan: "date & repeat", star: "important" }
const WHAT_ZH: Record<What, string> = { add: "新笔记", delete: "删除", restore: "恢复", edit: "修改", status: "状态", move: "移动", tag: "标签设置", plan: "日期与重复", star: "重要" }

/** zh* (zh-CN, zh-Hans, zh-TW…) → "zh", anything else → "en" (first preferred language wins) */
export function detectLang(locales: readonly (string | undefined | null)[]): Lang {
  const first = locales.find((l) => !!l)
  return first && /^zh\b/i.test(first) ? "zh" : "en"
}

/** the device's / browser's languages, best first */
export function deviceLocales(): string[] {
  const out: string[] = []
  if (typeof navigator !== "undefined") {
    if (Array.isArray(navigator.languages)) out.push(...navigator.languages)
    if (navigator.language) out.push(navigator.language)
  }
  try { out.push(Intl.DateTimeFormat().resolvedOptions().locale) } catch {}
  return out
}

export const htmlLang = (l: Lang) => (l === "zh" ? "zh-Hans" : "en")

// ---- dates ----
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const WEEKDAYS_ZH = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"]
const WD_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]

const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`

export const dates = {
  /** "Tuesday" / "星期二" */
  weekday: (l: Lang, t: number) => (l === "zh" ? WEEKDAYS_ZH : WEEKDAYS)[new Date(t).getDay()],
  /** one letter per weekday, Sunday first: S M T W T F S / 日 一 二 … */
  letters: (l: Lang) => (l === "zh" ? ["日", "一", "二", "三", "四", "五", "六"] : ["S", "M", "T", "W", "T", "F", "S"]),
  /** "15 Dec" / "12月15日" */
  dayMonth: (l: Lang, t: number) => {
    const d = new Date(t)
    return l === "zh" ? `${d.getMonth() + 1}月${d.getDate()}日` : `${d.getDate()} ${MONTHS[d.getMonth()]}`
  },
  /** phone top bar: "Today" / "今天", otherwise "Tue 15 Dec" / "12月15日 周二" */
  dayBar: (l: Lang, t: number, isToday: boolean) =>
    isToday ? (l === "zh" ? "今天" : "Today") : l === "zh" ? `${dates.dayMonth(l, t)} ${WD_ZH[new Date(t).getDay()]}` : `${WEEKDAYS[new Date(t).getDay()].slice(0, 3)} ${dates.dayMonth(l, t)}`,
  /** day title, small line: "Today · Tuesday" / "今天 · 星期二" (or just the weekday) */
  daySmall: (l: Lang, t: number, isToday: boolean) => (isToday ? `${l === "zh" ? "今天" : "Today"} · ${dates.weekday(l, t)}` : dates.weekday(l, t)),
  /** web top row, small line: "Today · Tue" / "今天 · 周二" (or just "Tue" / "周二") */
  dayShort: (l: Lang, t: number, isToday: boolean) => {
    const wd = l === "zh" ? WD_ZH[new Date(t).getDay()] : WEEKDAYS[new Date(t).getDay()].slice(0, 3)
    return isToday ? `${l === "zh" ? "今天" : "Today"} · ${wd}` : wd
  },
  /** "December" / "12月" */
  month: (l: Lang, t: number) => (l === "zh" ? `${new Date(t).getMonth() + 1}月` : MONTHS_LONG[new Date(t).getMonth()]),
  /** "2026" / "2026年" */
  year: (l: Lang, t: number) => (l === "zh" ? `${new Date(t).getFullYear()}年` : String(new Date(t).getFullYear())),
  /** "December 2026" / "2026年12月" */
  monthYear: (l: Lang, t: number) => (l === "zh" ? `${dates.year(l, t)}${dates.month(l, t)}` : `${dates.month(l, t)} ${dates.year(l, t)}`),
  /** "Dec 2026" / "2026年12月" (a narrow bar) */
  monthYearShort: (l: Lang, t: number) => (l === "zh" ? dates.monthYear(l, t) : `${MONTHS[new Date(t).getMonth()]} ${new Date(t).getFullYear()}`),
  /** "Tue" / "周二" */
  weekdayShort: (l: Lang, t: number) => (l === "zh" ? WD_ZH[new Date(t).getDay()] : WEEKDAYS[new Date(t).getDay()].slice(0, 3)),
  /** a day with its date: "Tue 15 Dec" / "12月15日 周二", today "Today · Tue 15 Dec" / "今天 · 12月15日 周二" */
  dayFull: (l: Lang, t: number, isToday: boolean) => `${isToday ? (l === "zh" ? "今天 · " : "Today · ") : ""}${dates.dayBar(l, t, false)}`,
  /** a day inside its week: "Mon 14" / "14日 周一", today "Today · Tue 15" / "今天 · 15日 周二" */
  dayInWeek: (l: Lang, t: number, isToday: boolean) => {
    const d = new Date(t), day = l === "zh" ? `${d.getDate()}日 ${WD_ZH[d.getDay()]}` : `${WEEKDAYS[d.getDay()].slice(0, 3)} ${d.getDate()}`
    return isToday ? `${l === "zh" ? "今天" : "Today"} · ${day}` : day
  },
  /** "9 – 15 Dec", "28 Nov – 4 Dec" / "12月9日 – 15日", "11月28日 – 12月4日" */
  range: (l: Lang, from: number, toInclusive: number) => {
    const a = new Date(from), b = new Date(toInclusive)
    const same = a.getMonth() === b.getMonth()
    if (l === "zh") return same ? `${dates.dayMonth(l, from)} – ${b.getDate()}日` : `${dates.dayMonth(l, from)} – ${dates.dayMonth(l, toInclusive)}`
    return same ? `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]}` : `${dates.dayMonth(l, from)} – ${dates.dayMonth(l, toInclusive)}`
  },
  /** note sheet title: "Tue 15 Dec · 21:33" / "12月15日 周二 · 21:33" */
  stamp: (l: Lang, t: number) => {
    const d = new Date(t)
    return l === "zh" ? `${dates.dayMonth(l, t)} ${WD_ZH[d.getDay()]} · ${hm(d)}` : `${WEEKDAYS[d.getDay()].slice(0, 3)} ${dates.dayMonth(l, t)} · ${hm(d)}`
  },
  /** review list: the month only when it isn't the current one. "Tue 15 · 21:33" / "15日 周二 · 21:33" */
  stampShort: (l: Lang, t: number, now: number) => {
    const d = new Date(t)
    if (d.getMonth() !== new Date(now).getMonth()) return dates.stamp(l, t)
    return l === "zh" ? `${d.getDate()}日 ${WD_ZH[d.getDay()]} · ${hm(d)}` : `${WEEKDAYS[d.getDay()].slice(0, 3)} ${d.getDate()} · ${hm(d)}`
  },
  /** search results: "15 Dec · 21:33" / "12月15日 · 21:33" */
  dayTime: (l: Lang, t: number) => `${dates.dayMonth(l, t)} · ${hm(new Date(t))}`,
  /** Coming up: the day in two short lines. Tomorrow: "Tomorrow" over "Wed 16"; this month: "Fri 18"; later: "Thu 28"
   *  over "Jan" (another year: "Jan 2028"). 中文: "明天" / "16日 周三"; "18日 周五"; "28日 周四" / "1月" ("2028年1月") */
  coming: (l: Lang, t: number, today: number): { main: string; sub?: string } => {
    const d = new Date(t), now = new Date(today)
    const day = l === "zh" ? `${d.getDate()}日 ${WD_ZH[d.getDay()]}` : `${WEEKDAYS[d.getDay()].slice(0, 3)} ${d.getDate()}`
    if (new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() === new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) return { main: l === "zh" ? "明天" : "Tomorrow", sub: day }
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return { main: day }
    const year = d.getFullYear() !== now.getFullYear()
    return { main: day, sub: l === "zh" ? `${year ? `${d.getFullYear()}年` : ""}${d.getMonth() + 1}月` : `${MONTHS[d.getMonth()]}${year ? ` ${d.getFullYear()}` : ""}` }
  },
  /** the All page's lists: "Sat 19 Dec" / "12月19日 周六" (`short`: "19 Dec" / "12月19日"), with the year when it is not this one */
  listDay: (l: Lang, t: number, today: number, short: boolean): { main: string; sub?: string } => {
    const y = new Date(t).getFullYear()
    return { main: short ? dates.dayMonth(l, t) : dates.dayBar(l, t, false), ...(y !== new Date(today).getFullYear() ? { sub: l === "zh" ? `${y}年` : String(y) } : {}) }
  },
}

// ---- strings ----
const en = {
  brand: "ORBIT",
  appName: "Orbit",
  menuItems: { timeline: "Notes", board: "Board", recap: "Recap" },
  menu: "Menu",
  settings: "Settings",
  signedIn: "Signed in",
  sync: { syncing: "syncing…", offline: "offline", error: "sign in again", synced: "synced" },
  signOut: "Sign out",
  signOutBlocked: "Some notes haven't synced yet. Try again when online.",
  demo: "Demo data · not saved",
  signInToSync: "Sign in to sync",
  localOnly: "Notes are on this device only",
  // appearance
  appearance: "Appearance",
  language: "Language",
  account: "Account",
  onThisDevice: "this device",
  demoShort: "demo",
  via: { google: "Google", email: "Email", password: "Email" },
  syncNow: "Sync now",
  signInAgain: "Sign in again",
  themes: { eclipse: "Eclipse", saturn: "Saturn", pearl: "Pearl", moon: "Moon", blackhole: "Black hole", ink: "Ink", molecule: "Molecule", reaction: "Reaction", crystal: "Crystal", ferrofluid: "Magnetic fluid", soapfilm: "Soap film", snow: "Snow", glass: "Clear Glass", classic: "Classic", "classic-grey": "Classic Grey" },
  space: "Space",
  chemistry: "Chemistry",
  glass: "Glass",
  background: "Background",
  bgModes: { theme: "Theme", colour: "Colour", photo: "Photo" },
  bgTheme: "The theme's own page colour.",
  pageColour: (c: string) => `Page colour ${c}`,
  choosePhoto: "Choose a photo",
  changePhoto: "Change photo",
  removePhoto: "Remove",
  photoNote: "Kept on this device only.",
  photoFailed: "Couldn't open that photo",
  blur: "Blur",
  dim: "Dim",
  boxes: { title: "Boxes", auto: "Auto", autoLabel: "Auto: the boxes follow the background", colour: (c: string) => `Box colour ${c}` },
  showElement: "Show the element",
  richEditor: "Rich writing box (beta)",
  richEditorNote: "Formats as you type. Web only for now.",
  trayOpen: "Open a note's options with",
  trayOpens: { swipe: "Swipe left", press: "Long press" },
  trayOpenNote: "Long press a note to open its options. To copy its words, use Copy there.",
  // timeline
  views: { list: "List", sessions: "Sessions", tags: "Tags", chat: "Chat" },
  scopes: { day: "Day", week: "Week", month: "Month", all: "All" },
  span: "Day, week, month or all",
  today: "Today",
  thisWeek: "This week",
  calendar: "Calendar",
  back1: { day: "Day before", week: "Week before", month: "Month before" },
  next1: { day: "Next day", week: "Next week", month: "Next month" },
  changeView: "Change view",
  emptyToday: "Nothing yet today. Write a thought below.",
  emptyDay: "No thoughts on this day.",
  emptyFuture: "Nothing planned for this day yet. Write below to plan ahead.",
  planFor: (day: string) => `Plan for ${day}…`,
  goToday: "Go to today",
  tomorrow: "Tomorrow",
  addForDay: "Add a note for this day",
  nothingPlanned: "Nothing planned for this day.",
  // a note's date, time and repeat; the star
  dateRepeat: "Date & repeat",
  important: "Important",
  anyTime: "Any time",
  repeats: "Repeats",
  plan: {
    day: "Day", time: "Time", repeat: "Repeat", pickDay: "Pick a day…", setTime: "Set a time…", hour: "Hour", minute: "Minute", earlier: "Earlier", later: "Later",
    never: "Never", week: "Weekly", month: "Monthly", quarter: "Every 3 months", year: "Yearly", other: "Other…", every: "Every", remove: "Remove",
    unit: (u: "day" | "week" | "month", n: number) => (n === 1 ? u : `${u}s`),
    less: "Fewer", more: "More",
    setFor: (day: string) => `Set for ${day}`, removed: "Date and repeat removed", nextOn: (day: string) => `Done. Next one: ${day}`,
  },
  // reminder alerts (lib/alerts): the sheet's ALERT row, the phone's notification, the email switch
  alert: {
    label: "Alert", none: "No alert", day: "On the day", "1h": "1 hour before", "1d": "1 day before", "1w": "1 week before",
    rings: (when: string) => `Rings ${when}`,
    morning: "No time set, so it rings at 9:00",
    needsTime: "“1 hour before” needs a time",
    passed: "That moment has passed: set a later day or alert",
    blocked: "Notifications are off for Orbit in your phone's settings. The email still comes.",
    blockedWeb: "This browser blocks Orbit's notifications. The email still comes.",
    email: "Email me reminders",
    emailOn: "On the day it rings, to your sign-in email",
    emailOff: "Off",
    emailPending: "Confirm the email from Amazon Web Services in your inbox first",
    emailNone: "Your email address has to be confirmed once",
    emailSend: "Send it",
    emailSent: "Sent: open it and click the link",
    emailLocal: "Sign in to get reminders by email",
    emailFail: "Could not reach the server",
    dueToday: "Due today", todayAt: (t: string) => `Today at ${t}`, tomorrow: "Due tomorrow", tomorrowAt: (t: string) => `Tomorrow at ${t}`,
    onAt: (day: string, t: string) => `${day} at ${t}`, inDays: (n: number) => `in ${n} days`,
    repeats: (line: string) => `repeats ${line.charAt(0).toLowerCase()}${line.slice(1)}`,
    done: "Done", later: "Tomorrow", open: "Open", channel: "Reminders", untitled: "Reminder",
    movedTomorrow: "Moved to tomorrow",
    short: (k: "day" | "1h" | "1d" | "1w") => `alert ${({ day: "on the day", "1h": "1 hour before", "1d": "1 day before", "1w": "1 week before" })[k]}`,
  },
  /** "Every 3 months", "Weekly", "Every 2 weeks" */
  repeatLine: (r: Repeat) => {
    const n = r.n && r.n > 1 ? r.n : 1
    if (r.every === "quarter") return `Every ${3 * n} months`
    if (n === 1) return { day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" }[r.every]
    return `Every ${n} ${r.every}s`
  },
  // the All page
  comingUp: "Coming up",
  open: "Open",
  everything: "Everything",
  showMoreRows: "Show more",
  allEmpty: "Nothing here yet.",
  openMonth: (label: string, n: number) => `${label}, ${n} notes: open the month`,
  search: "Search",
  closeSearch: "Close search",
  searchPlaceholder: "Search thoughts",
  nothingFound: "Nothing found",
  selected: (n: number) => `${n} selected`,
  selectThoughts: "Select thoughts",
  cancel: "Cancel",
  cancelSelection: "Cancel selection",
  delete: "Delete",
  deleteN: (n: number) => `Delete ${n}`,
  edit: "Edit",
  copy: "Copy",
  select: "Select notes",
  selectText: "Select text",
  selectTextNote: "Select the part you need, then copy it.",
  copyAll: "Copy all",
  newTag: "tag",
  more: "More",
  noteOptions: "Note options",
  markDone: "Mark as done",
  markUndone: "Not done",
  done: "Done",
  close: "Close",
  noteEdited: "Note edited",
  noteDeleted: "Note deleted",
  deletedN: (n: number) => `Deleted ${n}`,
  copied: "Copied",
  undo: "Undo",
  redo: "Redo",
  undoLast: "Undo the last change",
  undid: (w: What) => `Undone: ${WHAT_EN[w]}`,
  redid: (w: What) => `Redone: ${WHAT_EN[w]}`,
  // files and pictures on a note (lib/files.ts)
  files: {
    attach: "Attach a file",
    addFile: "Add file",
    sheetTitle: "Add to this note",
    photos: "Photos",
    photosNote: "From your library, several at once",
    camera: "Take a photo",
    file: "File",
    fileNote: "PDF, documents, anything up to 25 MB",
    drop: "Drop to attach",
    remove: (name: string) => `Remove ${name}`,
    retry: (name: string) => `Try ${name} again`,
    uploading: (name: string) => `Uploading ${name}`,
    waiting: "Waiting for the files to finish uploading",
    tooBig: (name: string) => `${name} is over 25 MB`,
    tooBigN: (n: number) => `${n} files are over 25 MB`,
    tooMany: "A note holds up to 10 files",
    offline: "You're offline. Attaching needs a connection.",
    failed: (name: string) => `${name} didn't upload. Tap it to try again.`,
    failedPlain: (name: string) => `${name} didn't upload. Try again in a moment.`,
    signIn: "Sign in again to attach files",
    notSetUp: "Files aren't set up on the server yet",
    fixFirst: "Remove or retry the file that didn't upload",
    deviceOnly: "Not signed in: files stay here only until this page is closed",
    gone: "This file was only kept until the page was closed",
    unavailable: "Couldn't open that file. Try again in a moment.",
    adding: (n: number) => (n === 1 ? "Uploading 1 file…" : `Uploading ${n} files…`),
    added: (n: number) => (n === 1 ? "File added" : `${n} files added`),
    open: (name: string) => `Open ${name}`,
    picture: (name: string, i: number, n: number) => `${name}, picture ${i} of ${n}`,
    nOfM: (i: number, n: number) => `${i} of ${n}`,
    more: (n: number) => `${n} more`,
    download: "Download",
    previous: "Previous picture",
    next: "Next picture",
    viewer: "Pictures",
    names: (n: number) => (n === 1 ? "1 file" : `${n} files`),
  },
  // a note moved to today: the button, the label it keeps ("from Mon 14 Dec"), its history, the trace on the old day
  moveToToday: "Move to today",
  movedToToday: "Moved to today",
  movedTo: (day: string) => `Moved to ${day}`,
  fromDay: (day: string) => `from ${day}`,
  noteHistory: "History",
  history: { written: "Written", movedHere: "Moved here", noStatus: "No status" },
  // composer
  writePlaceholder: "Write a thought…",
  write: "Write a thought",
  editing: "Editing",
  cancelEdit: "Cancel edit",
  save: "Save",
  send: "Send",
  format: { toggle: "Formatting", bold: "Bold", italic: "Italic", bullet: "Bullet list", number: "Numbered list", check: "Checklist", link: "Link" },
  // "/" in the writing box, and making a new tag
  slash: { title: "Title", bullet: "Bullet list", number: "Numbered list", check: "Checklist", quote: "Quote", code: "Code block", divider: "Divider", bold: "Bold", italic: "Italic", link: "Link" },
  slashMenu: "Formats",
  newTagOr: "or type a new name",
  newTagType: "type a name for a new tag",
  newTagNamed: (t: string) => `New tag #${t}`,
  // rows
  noTagsHint: "No tags yet: type #tag in a note",
  addTag: (t: string) => `Add tag ${t}`,
  openDay: (label: string) => `Open ${label}`,
  dayNotes: (day: number, n: number) => `${day}: ${n} notes`,
  nMore: (n: number) => `+${n} more`,
  thoughtsUnit: "thoughts",
  untitled: "Untitled",
  // status, tags mode, tag colours
  noTag: "No tag",
  nDone: (n: number) => `${n} done`,
  showMore: "Show all",
  showLess: "Show less",
  nNotes: (n: number) => `${n} ${n === 1 ? "note" : "notes"}`,
  status: { todo: "To do", doing: "Doing", done: "Done" },
  statusNone: "None",
  statusLabel: "Status",
  tagsLabel: "Tags",
  statusNext: (s: string) => `${s}, tap for the next status`,
  statusCount: (k: "todo" | "doing" | "done", n: number) => `${n} ${k === "todo" ? "to do" : k}`,
  colour: "Colour",
  colourFor: (t: string, c: string) => `${t} colour: ${c}`,
  colourNames: ["blue", "sage", "sand", "rose", "lavender", "teal", "slate"],
  colourDefault: "grey (default)",
  colourCustom: "custom",
  colourMore: "Custom colour…",
  hue: "Hue",
  hexInvalid: "Use #RRGGBB",
  pickColour: (t: string) => `Colour for ${t}`,
  filterTags: "Filter by tag",
  clearFilter: "Clear the tag filter",
  allTags: "All tags",
  all: "All",
  filterFoot: "Shows notes with any of the ticked tags. Hold a tag to pick its colour.",
  filterEmpty: "No notes with these tags here.",
  // the filter and saved views (lib/views)
  saved: {
    views: "Views", allNotes: "All notes", newView: "New view", edit: "Edit", editViews: "Edit views", editView: "Edit view",
    filter: "Filter", clear: "Clear", tagsAny: "Tags · any of", statusLabel: "Status", only: "Only", noStatus: "No status",
    saveAs: "Save as a view…", saveTo: (name: string) => `Save to “${name}”`, saveAsNew: "Save as a new view…", save: "Save", done: "Done", cancel: "Cancel",
    name: "Name", namePlaceholder: "Name of the view", deleteView: "Delete view", deleted: (name: string) => `Deleted “${name}”`, savedAs: (name: string) => `Saved as “${name}”`,
    up: (name: string) => `Move ${name} up`, down: (name: string) => `Move ${name} down`,
    moreTags: (n: number) => `${n} more`, fewerTags: "Fewer",
    hint: (tags: number, statuses: number, star: boolean) => [tags ? `${tags} ${tags === 1 ? "tag" : "tags"}` : "", statuses ? `${statuses} ${statuses === 1 ? "status" : "statuses"}` : "", star ? "important" : ""].filter(Boolean).join(" · "),
    changed: "changed",
    emptyDay: (name: string) => `Nothing in ${name} on this day.`,
    emptyAll: (name: string) => `Nothing in ${name} yet.`,
    emptyFilter: "Nothing here matches the filter.",
    inView: (name: string) => `in ${name}`,
    filtered: "filtered",
    noViews: "No saved views yet. Pick a filter and save it as a view.",
    filterOn: "Filter (on)",
  },
  adds: "adds",
  skipAutoTag: (t: string) => `Don't add ${t} to this note`,
  nOfM: (n: number, m: number) => `${n} of ${m} notes`,
  nSessions: (n: number) => `${n} ${n === 1 ? "session" : "sessions"}`,
  // recap
  thoughts: (n: number) => `${n} thoughts`,
  copyRecap: "Copy recap",
  recapCopied: "Recap copied",
  notesPerDay: "Notes per day",
  noTagsIn: (scope: "week" | "month") => `No #tags in this ${scope} yet.`,
  recapText: (label: string, n: number, tags: string[]) => `${label}: ${n} thoughts. Top tags: ${tags.join(", ") || "none"}.`,
  tagCount: (t: string, n: number) => `${t} ${n}`,
  topTags: "Top tags",
  thisMonth: "This month",
  readDay: (label: string, n: number) => `${label}, ${n} ${n === 1 ? "thought" : "thoughts"}`,
  // board
  last7: "last 7 days",
  allTime: "all time",
  tags: (n: number) => `${n} ${n === 1 ? "tag" : "tags"}`,
  shuffle: "Shuffle",
  boardEmpty: "Add #tags to your thoughts and they gather here as bubbles.",
  bubble: (t: string, n: number) => `${t}: ${n} notes`,
  // review
  back: "Back",
  days: (n: number) => `${n} ${n === 1 ? "day" : "days"}`,
  notesDays: (n: number, d: number) => `${n === 1 ? "note" : "notes"} · ${d} ${d === 1 ? "day" : "days"}`,
  showKey: "Show key notes",
  showAll: "Show all notes",
  showAllN: (n: number) => `Show all ${n}`,
  noNotesWithTag: "No notes with this tag.",
  keep: "Keep",
  merge: "Merge",
  archive: "Archive",
  mergeInto: (t: string) => `Merge ${t} into…`,
  noOtherTags: "No other tags yet.",
  kept: (t: string) => `Kept ${t}`,
  archived: (t: string) => `Archived ${t}`,
  mergedInto: (t: string) => `Merged into ${t}`,
  // about-line (a local summary of a tag / month)
  about: (a: string) => `About “${a}”`,
  fromTo: (a: string, b: string) => `From “${a}” to “${b}”`,
  // login
  tagline: "Small thoughts, kept in orbit.",
  google: "Continue with Google",
  emailCode: "Use an email code",
  codeSentTo: (e: string) => `Code sent to ${e}`,
  signIn: "Sign in",
  sendCode: "Send code",
  deviceOnly: "Only on this device",
  signingIn: "Signing in…",
  signInFailed: (e: string) => `Sign-in failed: ${e}`,
  errors: {
    generic: "Something went wrong",
    googleSetup: "Google sign-in is being set up. Use an email code for now.",
    enterEmail: "Enter your email address",
    confirmedNewCode: "Email confirmed. We sent a new code to sign in.",
    noEmailCodes: "Email codes are not available for this account",
    badCode: "That code didn't work",
  },
}

export type Strings = typeof en

const zh: Strings = {
  brand: "念环",
  appName: "念环",
  menuItems: { timeline: "念头", board: "泡泡", recap: "回顾" },
  menu: "菜单",
  settings: "设置",
  signedIn: "已登录",
  sync: { syncing: "同步中…", offline: "离线", error: "请重新登录", synced: "已同步" },
  signOut: "退出登录",
  signOutBlocked: "还有念头没同步，联网后再试。",
  demo: "演示数据 · 不会保存",
  signInToSync: "登录以同步",
  localOnly: "念头只保存在这台设备上",
  appearance: "外观",
  language: "语言",
  account: "账号",
  onThisDevice: "仅此设备",
  demoShort: "演示",
  via: { google: "Google", email: "邮箱", password: "邮箱" },
  syncNow: "立即同步",
  signInAgain: "重新登录",
  themes: { eclipse: "日食", saturn: "土星", pearl: "珍珠", moon: "月", blackhole: "黑洞", ink: "墨", molecule: "分子", reaction: "反应", crystal: "晶体", ferrofluid: "磁流体", soapfilm: "皂膜", snow: "雪晶", glass: "清透", classic: "经典", "classic-grey": "经典灰" },
  space: "太空",
  chemistry: "化学",
  glass: "玻璃",
  background: "背景",
  bgModes: { theme: "主题", colour: "颜色", photo: "照片" },
  bgTheme: "使用主题自带的底色。",
  pageColour: (c) => `底色 ${c}`,
  choosePhoto: "选一张照片",
  changePhoto: "换一张",
  removePhoto: "移除",
  photoNote: "只保存在这台设备上。",
  photoFailed: "打不开这张照片",
  blur: "模糊",
  dim: "变淡",
  boxes: { title: "卡片颜色", auto: "自动", autoLabel: "自动：卡片跟随背景", colour: (c) => `卡片颜色 ${c}` },
  showElement: "显示主题元素",
  richEditor: "所见即所得输入（测试版）",
  richEditorNote: "边写边显示格式。目前只在网页版。",
  trayOpen: "打开笔记选项的方式",
  trayOpens: { swipe: "左滑", press: "长按" },
  trayOpenNote: "长按笔记打开选项；要复制文字，用选项里的「复制」。",
  views: { list: "列表", sessions: "分段", tags: "标签", chat: "对话" },
  scopes: { day: "日", week: "周", month: "月", all: "全部" },
  span: "日、周、月或全部",
  today: "今天",
  thisWeek: "本周",
  calendar: "日历",
  back1: { day: "前一天", week: "前一周", month: "上个月" },
  next1: { day: "后一天", week: "后一周", month: "下个月" },
  changeView: "切换视图",
  emptyToday: "今天还没有念头，在下面写下一个吧。",
  emptyDay: "这一天没有念头。",
  emptyFuture: "这一天还没有计划，在下面写下一条吧。",
  planFor: (day) => `写下 ${day} 的计划…`,
  goToday: "回到今天",
  tomorrow: "明天",
  addForDay: "为这一天添加一条",
  nothingPlanned: "这一天还没有计划。",
  dateRepeat: "日期与重复",
  important: "重要",
  anyTime: "任意时间",
  repeats: "重复",
  plan: {
    day: "日期", time: "时间", repeat: "重复", pickDay: "选一天…", setTime: "设定时间…", hour: "小时", minute: "分钟", earlier: "提前", later: "推后",
    never: "不重复", week: "每周", month: "每月", quarter: "每 3 个月", year: "每年", other: "其他…", every: "每", remove: "移除",
    unit: (u) => (u === "day" ? "天" : u === "week" ? "周" : "个月"),
    less: "减少", more: "增加",
    setFor: (day) => `已定在 ${day}`, removed: "已移除日期与重复", nextOn: (day) => `已完成。下一次：${day}`,
  },
  alert: {
    label: "提醒", none: "不提醒", day: "当天", "1h": "提前 1 小时", "1d": "提前 1 天", "1w": "提前 1 周",
    rings: (when) => `提醒时间：${when}`,
    morning: "未设时间，当天 9:00 提醒",
    needsTime: "“提前 1 小时”需要先设时间",
    passed: "这个时间已过，请选更晚的日期或提醒",
    blocked: "手机设置里关闭了 Orbit 的通知。邮件提醒照常发送。",
    blockedWeb: "此浏览器阻止了 Orbit 的通知。邮件提醒照常发送。",
    email: "用邮件提醒我",
    emailOn: "提醒当天发到你登录用的邮箱",
    emailOff: "关闭",
    emailPending: "请先在收件箱里确认 Amazon Web Services 发来的邮件",
    emailNone: "你的邮箱需要先确认一次",
    emailSend: "发送确认邮件",
    emailSent: "已发送：打开邮件并点击链接",
    emailLocal: "登录后可收到邮件提醒",
    emailFail: "无法连接服务器",
    dueToday: "今天到期", todayAt: (t) => `今天 ${t}`, tomorrow: "明天到期", tomorrowAt: (t) => `明天 ${t}`,
    onAt: (day, t) => `${day} ${t}`, inDays: (n) => `${n} 天后`,
    repeats: (line) => `${line}重复`,
    done: "完成", later: "明天", open: "打开", channel: "提醒", untitled: "提醒",
    movedTomorrow: "已移到明天",
    short: (k) => `${({ day: "当天", "1h": "提前 1 小时", "1d": "提前 1 天", "1w": "提前 1 周" })[k]}提醒`,
  },
  repeatLine: (r) => {
    const n = r.n && r.n > 1 ? r.n : 1
    if (r.every === "quarter") return `每 ${3 * n} 个月`
    if (n === 1) return { day: "每天", week: "每周", month: "每月", year: "每年" }[r.every]
    return `每 ${n} ${{ day: "天", week: "周", month: "个月", year: "年" }[r.every]}`
  },
  comingUp: "即将到来",
  open: "未完成",
  everything: "全部念头",
  showMoreRows: "显示更多",
  allEmpty: "这里还没有内容。",
  openMonth: (label, n) => `${label}，${n} 条：打开这个月`,
  search: "搜索",
  closeSearch: "关闭搜索",
  searchPlaceholder: "搜索念头",
  nothingFound: "没有找到",
  selected: (n) => `已选 ${n} 条`,
  selectThoughts: "选择念头",
  cancel: "取消",
  cancelSelection: "取消选择",
  delete: "删除",
  deleteN: (n) => `删除 ${n} 条`,
  edit: "编辑",
  copy: "复制",
  select: "多选",
  selectText: "选择文字",
  selectTextNote: "选中需要的部分，再复制。",
  copyAll: "复制全部",
  newTag: "标签",
  more: "更多",
  noteOptions: "笔记选项",
  markDone: "标为完成",
  markUndone: "取消完成",
  done: "完成",
  close: "关闭",
  noteEdited: "已修改",
  noteDeleted: "已删除",
  deletedN: (n) => `已删除 ${n} 条`,
  copied: "已复制",
  undo: "撤销",
  redo: "重做",
  undoLast: "撤销上一步",
  undid: (w) => `已撤销：${WHAT_ZH[w]}`,
  redid: (w) => `已重做：${WHAT_ZH[w]}`,
  files: {
    attach: "添加附件",
    addFile: "添加文件",
    sheetTitle: "添加到这条笔记",
    photos: "照片",
    photosNote: "从相册选择，可多选",
    camera: "拍照",
    file: "文件",
    fileNote: "PDF、文档等，单个不超过 25 MB",
    drop: "松开即可添加",
    remove: (name) => `移除 ${name}`,
    retry: (name) => `重新上传 ${name}`,
    uploading: (name) => `正在上传 ${name}`,
    waiting: "等待文件上传完成",
    tooBig: (name) => `${name} 超过 25 MB`,
    tooBigN: (n) => `${n} 个文件超过 25 MB`,
    tooMany: "一条笔记最多 10 个文件",
    offline: "当前离线，添加附件需要联网。",
    failed: (name) => `${name} 上传失败，点它重试。`,
    failedPlain: (name) => `${name} 上传失败，请稍后再试。`,
    signIn: "请重新登录后再添加文件",
    notSetUp: "服务器还没有开通文件功能",
    fixFirst: "请先移除或重试上传失败的文件",
    deviceOnly: "未登录：文件只保留到关闭此页面为止",
    gone: "这个文件只保留到页面关闭为止",
    unavailable: "暂时打不开这个文件，请稍后再试。",
    adding: (n) => `正在上传 ${n} 个文件…`,
    added: (n) => `已添加 ${n} 个文件`,
    open: (name) => `打开 ${name}`,
    picture: (name, i, n) => `${name}，第 ${i} 张，共 ${n} 张`,
    nOfM: (i, n) => `${i} / ${n}`,
    more: (n) => `还有 ${n} 张`,
    download: "下载",
    previous: "上一张",
    next: "下一张",
    viewer: "图片",
    names: (n) => `${n} 个文件`,
  },
  moveToToday: "移到今天",
  movedToToday: "移到了今天",
  movedTo: (day) => `移到了 ${day}`,
  fromDay: (day) => `来自 ${day}`,
  noteHistory: "记录",
  history: { written: "写下", movedHere: "移到这里", noStatus: "无状态" },
  writePlaceholder: "写下一个念头…",
  write: "写下一个念头",
  editing: "编辑中",
  cancelEdit: "取消编辑",
  save: "保存",
  send: "发送",
  format: { toggle: "格式", bold: "加粗", italic: "斜体", bullet: "项目符号", number: "编号列表", check: "待办清单", link: "链接" },
  slash: { title: "标题", bullet: "项目符号", number: "编号列表", check: "待办清单", quote: "引用", code: "代码块", divider: "分割线", bold: "加粗", italic: "斜体", link: "链接" },
  slashMenu: "格式",
  newTagOr: "或直接输入新名字",
  newTagType: "直接输入新标签的名字",
  newTagNamed: (t) => `新标签 #${t}`,
  noTagsHint: "还没有标签：在念头里写 #标签",
  addTag: (t) => `添加标签 ${t}`,
  openDay: (label) => `打开 ${label}`,
  dayNotes: (day, n) => `${day}日：${n} 条`,
  nMore: (n) => `还有 ${n} 条`,
  thoughtsUnit: "条念头",
  untitled: "未命名",
  noTag: "无标签",
  nDone: (n: number) => `${n} 条已完成`,
  showMore: "展开全部",
  showLess: "收起",
  nNotes: (n: number) => `${n} 条`,
  status: { todo: "待办", doing: "进行中", done: "完成" },
  statusNone: "无",
  statusLabel: "状态",
  tagsLabel: "标签",
  statusNext: (s: string) => `${s}，点一下换到下一个状态`,
  statusCount: (k: "todo" | "doing" | "done", n: number) => `${n} ${k === "todo" ? "待办" : k === "doing" ? "进行中" : "完成"}`,
  colour: "颜色",
  colourFor: (t: string, c: string) => `${t} 的颜色：${c}`,
  colourNames: ["蓝", "灰绿", "沙", "玫瑰", "薰衣草", "青", "石板灰"],
  colourDefault: "灰色（默认）",
  colourCustom: "自定义",
  colourMore: "自定义颜色…",
  hue: "色相",
  hexInvalid: "格式：#RRGGBB",
  pickColour: (t: string) => `${t} 的颜色`,
  filterTags: "按标签筛选",
  clearFilter: "清除标签筛选",
  allTags: "全部标签",
  all: "全部",
  filterFoot: "显示带有任一勾选标签的念头。长按标签可以选颜色。",
  filterEmpty: "这里没有带这些标签的念头。",
  saved: {
    views: "视图", allNotes: "全部念头", newView: "新建视图", edit: "编辑", editViews: "编辑视图", editView: "编辑视图",
    filter: "筛选", clear: "清除", tagsAny: "标签 · 任一", statusLabel: "状态", only: "只看", noStatus: "无状态",
    saveAs: "存为视图…", saveTo: (name) => `保存到“${name}”`, saveAsNew: "存为新视图…", save: "保存", done: "完成", cancel: "取消",
    name: "名称", namePlaceholder: "视图名称", deleteView: "删除视图", deleted: (name) => `已删除“${name}”`, savedAs: (name) => `已存为“${name}”`,
    up: (name) => `把 ${name} 上移`, down: (name) => `把 ${name} 下移`,
    moreTags: (n) => `还有 ${n} 个`, fewerTags: "收起",
    hint: (tags, statuses, star) => [tags ? `${tags} 个标签` : "", statuses ? `${statuses} 种状态` : "", star ? "重要" : ""].filter(Boolean).join(" · "),
    changed: "已改动",
    emptyDay: (name) => `这一天在“${name}”里没有念头。`,
    emptyAll: (name) => `“${name}”里还没有念头。`,
    emptyFilter: "这里没有符合筛选的念头。",
    inView: (name) => `在“${name}”中`,
    filtered: "已筛选",
    noViews: "还没有保存的视图。选好筛选条件后可以存为视图。",
    filterOn: "筛选（已开启）",
  },
  adds: "会加上",
  skipAutoTag: (t: string) => `这条不加 ${t}`,
  nOfM: (n: number, m: number) => `${m} 条中的 ${n} 条`,
  nSessions: (n) => `${n} 段`,
  thoughts: (n) => `${n} 条念头`,
  copyRecap: "复制回顾",
  recapCopied: "回顾已复制",
  notesPerDay: "每天的念头",
  noTagsIn: (scope) => (scope === "week" ? "这周还没有 #标签。" : "这个月还没有 #标签。"),
  recapText: (label, n, tags) => `${label}：${n} 条念头。常用标签：${tags.join("、") || "无"}。`,
  tagCount: (t, n) => `${t} ${n}`,
  topTags: "常用标签",
  thisMonth: "本月",
  readDay: (label, n) => `${label}，${n} 条`,
  last7: "最近 7 天",
  allTime: "全部",
  tags: (n) => `${n} 个标签`,
  shuffle: "重新排列",
  boardEmpty: "给念头加上 #标签，它们就会在这里聚成泡泡。",
  bubble: (t, n) => `${t}：${n} 条`,
  back: "返回",
  days: (n) => `${n} 天`,
  notesDays: (_n, d) => `条念头 · ${d} 天`,
  showKey: "只看关键念头",
  showAll: "显示全部念头",
  showAllN: (n) => `显示全部 ${n} 条`,
  noNotesWithTag: "这个标签下没有念头。",
  keep: "保留",
  merge: "合并",
  archive: "归档",
  mergeInto: (t) => `把 ${t} 合并到…`,
  noOtherTags: "还没有其他标签。",
  kept: (t) => `已保留 ${t}`,
  archived: (t) => `已归档 ${t}`,
  mergedInto: (t) => `已合并到 ${t}`,
  about: (a) => `关于 “${a}”`,
  fromTo: (a, b) => `从 “${a}” 到 “${b}”`,
  tagline: "零碎的念头，按时间收拢。",
  google: "使用 Google 继续",
  emailCode: "用邮箱收验证码",
  codeSentTo: (e) => `验证码已发送至 ${e}`,
  signIn: "登录",
  sendCode: "发送验证码",
  deviceOnly: "只在这台设备上使用",
  signingIn: "正在登录…",
  signInFailed: (e) => `登录失败：${e}`,
  errors: {
    generic: "出了点问题",
    googleSetup: "Google 登录还在设置中，请先用邮箱验证码。",
    enterEmail: "请输入邮箱地址",
    confirmedNewCode: "邮箱已确认，我们发送了新的登录验证码。",
    noEmailCodes: "这个账号不能使用邮箱验证码",
    badCode: "验证码不对",
  },
}

export const STRINGS: Record<Lang, Strings> = { en, zh }

/** an English error message from the auth code → the same message in the current language (unknown ones stay as they are) */
export function translateError(l: Lang, msg: string): string {
  const k = (Object.keys(en.errors) as (keyof Strings["errors"])[]).find((x) => en.errors[x] === msg)
  return k ? STRINGS[l].errors[k] : msg
}
