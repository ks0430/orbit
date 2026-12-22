/** A PDF inside Orbit (web): the pictures' dark full-screen page (ui/FileViewer), the file's name, close and download,
 *  every page one under the other to scroll through, "Page 3 / 12", and zoom: − / + in the bar, ctrl / ⌘ + wheel (a
 *  trackpad pinch), two fingers on a touch screen, + and − keys. Esc, the x or the system's back close it.
 *  PDF.js is loaded from our own site (public/pdfjs, scripts/pdfjs-assets.js) the first time a PDF is opened. The file's
 *  bytes are fetched first (a plain GET: the file store's CORS allows the app's own addresses; a file kept on this device
 *  is a blob: address) and handed to PDF.js. If any of that fails, the file opens in a new tab as before, with a toast.
 *  Pages are drawn only near the part in sight, again when the zoom settles.
 *  The same viewer is also a page of its own (src/app/pdf.tsx, for the Android app's in-app tab): then `src` gives the
 *  file's addresses, there is no close (the tab's own x closes it), and a PDF that cannot be shown offers a download. */
import { createElement as h, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { ActivityIndicator, Modal, Pressable, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { link, useFileLink } from "../lib/fileLinks"
import { useT } from "../lib/lang"
import type { NoteFile } from "../lib/notes"
import { clampPdfK, drawScale, fitWidth, pageAt, pdfStep, PDF_MAX, PDF_MIN } from "../lib/pdfView"
import { activeWheel } from "../lib/passiveWheel"
import { percent } from "../lib/zoom"
import { isPhone } from "./compact"
import { useModalBar } from "./modalBar"
import { Icon, type IconName } from "./Icon"
import { cjk, inter, NO_RING } from "./theme"
import { useToast } from "./Toast"

const PAGE = "#0E1013", QUIET = "rgba(255,255,255,0.6)"
const GAP = 12, PAD = 16
const BASE = "/pdfjs/"

// ---- PDF.js, as little of it as is used here ----
type Viewport = { width: number; height: number }
type RenderTask = { promise: Promise<void>; cancel: () => void }
type PdfPage = { getViewport: (o: { scale: number }) => Viewport; render: (o: { canvasContext: CanvasRenderingContext2D; viewport: Viewport }) => RenderTask; cleanup?: () => void }
type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage> }
type Loading = { promise: Promise<PdfDoc>; destroy: () => Promise<void> }
type PdfLib = { getDocument: (src: object) => Loading }

let lib: Promise<PdfLib> | null = null
/** PDF.js from /pdfjs/load.js: a module script, so the browser loads it (and its worker) itself, never the bundler */
function pdfjs(): Promise<PdfLib> {
  const w = window as unknown as { __orbitPdfjs?: PdfLib }
  if (w.__orbitPdfjs) return Promise.resolve(w.__orbitPdfjs)
  lib ??= new Promise<PdfLib>((ok, no) => {
    const s = document.createElement("script")
    s.type = "module"
    s.src = `${BASE}load.js`
    s.onload = () => (w.__orbitPdfjs ? ok(w.__orbitPdfjs) : no(new Error("pdfjs")))
    s.onerror = () => no(new Error("pdfjs"))
    document.head.appendChild(s)
  }).catch((e) => { lib = null; throw e })
  return lib
}

type Size = { w: number; h: number }

type Props = {
  file: NoteFile
  /** none = a page of its own (src/app/pdf.tsx): no close button, Esc does nothing */
  onClose?: () => void
  /** the file's addresses when they are known already (the page of its own), instead of asking the API */
  src?: { full: string; download?: string }
}

export function PdfView({ file, onClose, src }: Props) {
  const { t } = useT()
  const toast = useToast()
  const { top, bottom } = useSafeAreaInsets()
  const { width: W } = useWindowDimensions()
  const phone = isPhone(W)
  const asked = useFileLink(file, "download", { fresh: true, off: !!src })
  const dlUrl = src ? src.download ?? src.full : asked.url
  const [failed, setFailed] = useState(false)
  const bar = useModalBar(true, true) // the same rule as every Modal (nothing on the web; kept so the rule holds)
  const [doc, setDoc] = useState<PdfDoc | null>(null)
  const [sizes, setSizes] = useState<Size[]>([])
  const [k, setK] = useState(1)
  const [at, setAt] = useState(0)
  const [room, setRoom] = useState({ w: 0, h: 0 })
  const box = useRef<HTMLDivElement | null>(null)
  const column = useRef<HTMLDivElement | null>(null)
  const kRef = useRef(1)
  kRef.current = k
  /** where to keep still while the zoom changes: a point of the room, and where in the pages it was (0–1) */
  const anchor = useRef<{ rx: number; ry: number; fx: number; fy: number } | null>(null)

  // the file, PDF.js, the document and each page's size
  useEffect(() => {
    let gone = false, task: Loading | null = null, url: string | null = null
    const fail = () => {
      if (gone) return
      if (src) return setFailed(true) // a page of its own: it says so and offers the download
      if (url) window.open(url, "_blank", "noopener,noreferrer")
      toast(url ? t.files.pdfFailed : t.files.unavailable)
      onClose?.()
    }
    ;(async () => {
      url = src ? src.full : await link(file, "full")
      if (gone) return
      if (!url) return fail()
      const [p, bytes] = await Promise.all([pdfjs(), fetch(url).then((r) => { if (!r.ok) throw new Error(`pdf ${r.status}`); return r.arrayBuffer() })])
      if (gone) return
      task = p.getDocument({ data: new Uint8Array(bytes), cMapUrl: `${BASE}cmaps/`, cMapPacked: true, standardFontDataUrl: `${BASE}standard_fonts/`, wasmUrl: `${BASE}wasm/` })
      const d = await task.promise
      if (gone) return
      const all: Size[] = []
      for (let i = 1; i <= d.numPages; i++) { const vp = (await d.getPage(i)).getViewport({ scale: 1 }); all.push({ w: vp.width, h: vp.height }) }
      if (gone) return
      setSizes(all)
      setDoc(d)
    })().catch(fail)
    return () => { gone = true; try { task?.destroy().catch(() => {}) } catch { /* already closed */ } }
  }, [file.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // the room the pages have
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setRoom((r) => (r.w === el.clientWidth && r.h === el.clientHeight ? r : { w: el.clientWidth, h: el.clientHeight })))
    ro.observe(el)
    return () => ro.disconnect()
  }, [doc])

  // one scale for every page: the widest fits the room at zoom 1
  const widest = useMemo(() => Math.max(1, ...sizes.map((s) => s.w)), [sizes])
  const scale = room.w ? (fitWidth(room.w, phone) * k) / widest : 0
  const tops = useMemo(() => {
    let y = PAD
    return sizes.map((s) => { const at = y; y += Math.round(s.h * scale) + GAP; return at })
  }, [sizes, scale])

  /** to zoom k, keeping the point (rx, ry) of the room where it is (the middle when not said) */
  const zoomTo = useCallback((next: number, rx?: number, ry?: number) => {
    const el = box.current, k0 = kRef.current, k1 = clampPdfK(next)
    if (!el || Math.abs(k1 - k0) < 0.001) return
    const x = rx ?? el.clientWidth / 2, y = ry ?? el.clientHeight / 2
    anchor.current = { rx: x, ry: y, fx: (el.scrollLeft + x) / Math.max(1, el.scrollWidth), fy: (el.scrollTop + y) / Math.max(1, el.scrollHeight) }
    setK(k1)
  }, [])
  useLayoutEffect(() => {
    const el = box.current, a = anchor.current
    if (!el || !a) return
    anchor.current = null
    el.scrollLeft = a.fx * el.scrollWidth - a.rx
    el.scrollTop = a.fy * el.scrollHeight - a.ry
  }, [k])

  // the page in sight
  const onScroll = useCallback(() => { const el = box.current; if (el) setAt(pageAt(tops, el.scrollTop, el.clientHeight)) }, [tops])
  useEffect(onScroll, [onScroll])

  // Esc closes, from the first moment (the Modal's own Esc waits for its fade-in); the page under it does not see it
  useEffect(() => {
    if (!onClose) return
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose() } }
    window.addEventListener("keydown", esc, true)
    return () => window.removeEventListener("keydown", esc, true)
  }, [onClose])

  // ctrl / ⌘ + wheel (a trackpad's pinch comes as one), two fingers, the + and − keys
  useEffect(() => {
    const el = box.current
    if (!el || !doc) return
    el.focus({ preventScroll: true })
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      zoomTo(kRef.current * Math.exp(-Math.max(-60, Math.min(60, dy)) / 120), e.clientX - r.left, e.clientY - r.top)
    }
    let pinch: { d: number; k: number; x: number; y: number } | null = null, ratio = 1
    const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return
      const r = el.getBoundingClientRect()
      pinch = { d: dist(e), k: kRef.current, x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top }
      ratio = 1
      const c = column.current
      if (c) c.style.transformOrigin = `${el.scrollLeft + pinch.x - c.offsetLeft}px ${el.scrollTop + pinch.y - c.offsetTop}px`
    }
    const move = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return
      e.preventDefault()
      ratio = clampPdfK(pinch.k * (dist(e) / pinch.d)) / pinch.k
      if (column.current) column.current.style.transform = `scale(${ratio})`
    }
    const end = () => {
      if (!pinch) return
      const p = pinch
      pinch = null
      if (column.current) column.current.style.transform = ""
      zoomTo(p.k * ratio, p.x, p.y)
    }
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const by = e.key === "+" || e.key === "=" ? 1 : e.key === "-" || e.key === "_" ? -1 : 0
      if (!by) return
      e.preventDefault()
      e.stopPropagation()
      zoomTo(pdfStep(kRef.current, by))
    }
    const unwheel = activeWheel(el, wheel) // lib/passiveWheel makes every other wheel listener passive
    el.addEventListener("touchstart", start, { passive: true })
    el.addEventListener("touchmove", move, { passive: false })
    el.addEventListener("touchend", end)
    el.addEventListener("touchcancel", end)
    window.addEventListener("keydown", key, true)
    return () => {
      unwheel()
      el.removeEventListener("touchstart", start)
      el.removeEventListener("touchmove", move)
      el.removeEventListener("touchend", end)
      el.removeEventListener("touchcancel", end)
      window.removeEventListener("keydown", key, true)
    }
  }, [doc, zoomTo])

  const round = (icon: IconName, label: string, onPress: () => void, hookKey: string, off = false) => (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={label} aria-disabled={off} hitSlop={4} {...({ dataSet: { [hookKey]: "1" } } as object)}
      style={({ pressed }) => [{ width: phone ? 38 : 44, height: 44, alignItems: "center", justifyContent: "center", opacity: off ? 0.3 : pressed ? 0.5 : 1 }, NO_RING]}>
      <Icon name={icon} size={icon === "close" || icon === "download" ? 20 : 18} sw={1.8} color="#FFFFFF" />
    </Pressable>
  )
  const n = sizes.length
  return (
    <Modal visible={!bar.held} onShow={bar.onShow} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View {...({ dataSet: { pdfViewer: file.id } } as object)} accessibilityLabel={`${t.files.pdfViewer}: ${file.name}`} style={{ flex: 1, backgroundColor: PAGE, paddingTop: top }}>
        <View style={{ height: phone ? 48 : 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 6, gap: phone ? 0 : 4 }}>
          {onClose && round("close", t.close, onClose, "pdfClose")}
          <Text numberOfLines={1} style={[cjk(500, 14, { color: "#FFFFFF" }), { flex: 1, marginLeft: onClose ? 4 : 12 }]}>{file.name}</Text>
          {round("minus", t.files.zoomOut, () => zoomTo(pdfStep(k, -1)), "pdfZoomOut", !doc || k <= PDF_MIN + 0.001)}
          <Pressable onPress={() => zoomTo(1)} disabled={!doc || Math.abs(k - 1) < 0.01} accessibilityRole="button" accessibilityLabel={t.files.toFit} {...({ dataSet: { pdfZoom: percent(k) } } as object)}
            style={({ pressed }) => [{ minWidth: phone ? 46 : 52, height: 28, paddingHorizontal: 6, borderRadius: 14, backgroundColor: Math.abs(k - 1) >= 0.01 ? "rgba(255,255,255,0.10)" : "transparent", alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text style={inter(500, 12.5, { color: Math.abs(k - 1) >= 0.01 ? "#FFFFFF" : QUIET, fontVariant: ["tabular-nums"] })}>{Math.abs(k - 1) >= 0.01 ? percent(k) : t.files.fit}</Text>
          </Pressable>
          {round("plus", t.files.zoomIn, () => zoomTo(pdfStep(k, 1)), "pdfZoomIn", !doc || k >= PDF_MAX - 0.001)}
          {/* a real link, so the browser saves it under its own name */}
          {/* on the page of its own, in this tab: the download address says "save it", so the page stays */}
          <Pressable {...({ href: dlUrl, hrefAttrs: { download: file.name, target: src ? "_self" : "_blank", rel: "noopener noreferrer" }, dataSet: { pdfDownload: "1" } } as object)} disabled={!dlUrl} accessibilityRole="link" accessibilityLabel={t.files.download}
            style={({ pressed }) => [{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: !dlUrl ? 0.35 : pressed ? 0.5 : 1 }, NO_RING]}>
            <Icon name="download" size={20} sw={1.7} color="#FFFFFF" />
          </Pressable>
        </View>
        <View style={{ flex: 1, minHeight: 0 }}>
          {failed ? (
            <View {...({ dataSet: { pdfFailed: "1" } } as object)} style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, paddingHorizontal: 24 }}>
              <Text style={[cjk(400, 14, { color: QUIET }), { textAlign: "center" }]}>{t.files.pdfPageFailed}</Text>
              {dlUrl && <DownloadButton href={dlUrl} name={file.name} label={t.files.download} />}
            </View>
          ) : !doc ? (
            <View {...({ dataSet: { pdfLoading: "1" } } as object)} style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
              <ActivityIndicator color="#FFFFFF" />
              <Text style={cjk(400, 13, { color: QUIET })}>{t.files.pdfOpening}</Text>
            </View>
          ) : h("div", {
            ref: box, tabIndex: 0, onScroll, "data-pdf-pages": String(n),
            style: { position: "absolute", inset: 0, overflow: "auto", outline: "none", touchAction: "pan-x pan-y", overscrollBehavior: "contain", WebkitOverflowScrolling: "touch" },
          },
            h("div", {
              ref: column,
              style: { display: "flex", flexDirection: "column", alignItems: "center", gap: GAP, padding: `${PAD}px ${phone ? 8 : 24}px ${PAD + bottom + 56}px`, width: "max-content", minWidth: "100%", boxSizing: "border-box", willChange: "transform" },
            }, scale > 0 && sizes.map((s, i) => <PageCanvas key={i} doc={doc} n={i + 1} w={Math.round(s.w * scale)} h={Math.round(s.h * scale)} scale={scale} root={box} />)),
          )}
          {doc && n > 0 && (
            <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: bottom + 14, alignItems: "center" }}>
              <View {...({ dataSet: { pdfPage: `${at + 1}/${n}` } } as object)} style={{ height: 28, paddingHorizontal: 12, borderRadius: 14, backgroundColor: "rgba(20,22,26,0.82)", justifyContent: "center" }}>
                <Text style={inter(500, 12.5, { color: "#FFFFFF", fontVariant: ["tabular-nums"] })}>{t.files.pdfPage(at + 1, n)}</Text>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  )
}

/** a plain "Download" button, a real link (the page of its own: when the PDF cannot be shown, and on a bad link) */
export function DownloadButton({ href, name, label }: { href: string; name: string; label: string }) {
  return (
    <Pressable {...({ href, hrefAttrs: { download: name, target: "_self", rel: "noopener noreferrer" }, dataSet: { pdfFallback: "1" } } as object)} accessibilityRole="link" accessibilityLabel={label}
      style={({ pressed }) => [{ height: 44, paddingHorizontal: 20, borderRadius: 22, backgroundColor: "#FFFFFF", flexDirection: "row", alignItems: "center", gap: 8, opacity: pressed ? 0.7 : 1 }, NO_RING]}>
      <Icon name="download" size={18} sw={1.8} color={PAGE} />
      <Text style={cjk(600, 14, { color: PAGE })}>{label}</Text>
    </Pressable>
  )
}

/** one page: a white sheet of its size at once, its drawing when it comes near the part in sight, drawn again (sharp)
 *  a moment after the zoom settles; the old drawing is stretched meanwhile */
function PageCanvas({ doc, n, w, h: ht, scale, root }: { doc: PdfDoc; n: number; w: number; h: number; scale: number; root: { current: HTMLDivElement | null } }) {
  const holder = useRef<HTMLDivElement | null>(null)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = holder.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: root.current, rootMargin: "1200px 600px" })
    io.observe(el)
    return () => io.disconnect()
  }, [root])
  useEffect(() => {
    if (!near) return
    let task: RenderTask | null = null, gone = false
    const go = setTimeout(async () => {
      try {
        const page = await doc.getPage(n)
        if (gone) return
        const css = page.getViewport({ scale })
        const px = drawScale(css.width, css.height, window.devicePixelRatio)
        const vp = page.getViewport({ scale: scale * px })
        const off = document.createElement("canvas") // drawn aside, then swapped in: no white flash between zooms
        off.width = Math.floor(vp.width)
        off.height = Math.floor(vp.height)
        const ctx = off.getContext("2d")
        if (!ctx) return
        task = page.render({ canvasContext: ctx, viewport: vp })
        await task.promise
        if (gone || !canvas.current) return
        const c = canvas.current
        c.width = off.width
        c.height = off.height
        c.getContext("2d")?.drawImage(off, 0, 0)
        c.dataset.pdfDrawn = String(scale)
      } catch { /* cancelled, or the document closed */ }
    }, canvas.current?.dataset.pdfDrawn ? 160 : 0)
    return () => { gone = true; clearTimeout(go); task?.cancel() }
  }, [near, doc, n, scale])
  return h("div", { ref: holder, "data-pdf-sheet": String(n), style: { width: w, height: ht, flex: "none", background: "#FFFFFF", borderRadius: 2, boxShadow: "0 1px 6px rgba(0,0,0,0.35)", overflow: "hidden" } },
    h("canvas", { ref: canvas, "data-pdf-canvas": String(n), style: { display: "block", width: "100%", height: "100%" } }))
}
