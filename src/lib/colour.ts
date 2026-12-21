/** colour maths for tag colours (pure): hex ↔ rgb / hsl, WCAG contrast, and pushing a colour until it reads well */
export const isHex = (s: string) => /^#[0-9a-f]{6}$/i.test(s)
/** "5b7db1" / "#5B7DB1" / " #5b7db1 " → "#5B7DB1"; anything else → null */
export function normalizeHex(s: string): string | null {
  const t = s.trim().replace(/^#?/, "#")
  return isHex(t) ? t.toUpperCase() : null
}

export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
export const toHex = (c: number[]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase()
/** mixed toward black by f */
export const shade = (c: string, f: number) => toHex(rgb(c).map((v) => v * (1 - f)))
/** mixed toward white by f */
export const lighten = (c: string, f: number) => toHex(rgb(c).map((v) => v + (255 - v) * f))

/** h 0–360, s / l 0–100 */
export function hslToHex(h: number, s: number, l: number): string {
  const S = s / 100, L = l / 100
  const k = (n: number) => (n + h / 30) % 12
  const a = S * Math.min(L, 1 - L)
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return toHex([f(0), f(8), f(4)].map((v) => v * 255))
}
export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = rgb(hex).map((v) => v / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  const l = (max + min) / 2
  let h = 0
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  return { h: (h * 60 + 360) % 360, s: s * 100, l: l * 100 }
}

/** WCAG relative luminance and contrast ratio (1–21) */
export function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const x = luminance(a), y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** the surfaces tag colours sit on: the light glass cards and the dark panel */
export const LIGHT_BG = "#F2F4F7"
export const DARK_BG = "#1C1F24"

/** c pushed toward black (on a light bg) or white (on a dark bg) in small steps until it has `min` contrast */
export function readable(c: string, bg: string, min = 4.5): string {
  const dark = luminance(bg) < 0.4
  let out = c
  for (let f = 0; f <= 1.0001 && contrast(out, bg) < min; f += 0.05) out = dark ? lighten(c, f) : shade(c, f)
  return out
}
/** white or ink text on a filled chip of colour c, whichever reads better */
export const textOn = (c: string) => (contrast("#FFFFFF", c) >= Math.min(3, contrast(DARK_BG, c)) ? "#FFFFFF" : DARK_BG)

/** h 0–360, s / v 0–100 (HSV: the colour picker's square is s across, v down) */
export function hsvToHex(h: number, s: number, v: number): string {
  const S = Math.max(0, Math.min(100, s)) / 100, V = Math.max(0, Math.min(100, v)) / 100
  const H = (((h % 360) + 360) % 360) / 60
  const f = (n: number) => { const k = (n + H) % 6; return V - V * S * Math.max(0, Math.min(k, 4 - k, 1)) }
  return toHex([f(5), f(3), f(1)].map((x) => x * 255))
}
export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const [r, g, b] = rgb(hex).map((x) => x / 255)
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
  let h = 0
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: (h * 60 + 360) % 360, s: max ? (d / max) * 100 : 0, v: max * 100 }
}
