/** native: expo-sqlite (one table of rows, one of meta) */
import * as SQLite from "expo-sqlite"
import type { DB, Row } from "./db.types"

let dbp: Promise<SQLite.SQLiteDatabase> | null = null
function open() {
  dbp ??= (async () => {
    const db = await SQLite.openDatabaseAsync("orbit.db")
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS rows (ns TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, dirty INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (ns, kind, id));
      CREATE TABLE IF NOT EXISTS meta (ns TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL, PRIMARY KEY (ns, k));
    `)
    return db
  })()
  return dbp
}

export const db: DB = {
  async load(ns) {
    const d = await open()
    const rows = await d.getAllAsync<{ kind: "note" | "tag"; id: string; data: string; dirty: number }>("SELECT kind, id, data, dirty FROM rows WHERE ns = ?", ns)
    const meta = await d.getAllAsync<{ k: string; v: string }>("SELECT k, v FROM meta WHERE ns = ?", ns)
    return {
      rows: rows.map((r) => ({ kind: r.kind, id: r.id, data: JSON.parse(r.data), dirty: !!r.dirty }) as Row),
      meta: Object.fromEntries(meta.map((m) => [m.k, m.v])),
    }
  },
  async put(ns, rows) {
    const d = await open()
    await d.withTransactionAsync(async () => {
      for (const r of rows)
        await d.runAsync("INSERT OR REPLACE INTO rows (ns, kind, id, data, dirty) VALUES (?, ?, ?, ?, ?)", ns, r.kind, r.id, JSON.stringify(r.data), r.dirty ? 1 : 0)
    })
  },
  async setMeta(ns, k, v) {
    const d = await open()
    await d.runAsync("INSERT OR REPLACE INTO meta (ns, k, v) VALUES (?, ?, ?)", ns, k, v)
  },
  async clear(ns) {
    const d = await open()
    await d.runAsync("DELETE FROM rows WHERE ns = ?", ns)
    await d.runAsync("DELETE FROM meta WHERE ns = ?", ns)
  },
}
