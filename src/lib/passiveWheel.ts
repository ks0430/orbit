/**
 * web: every 'wheel' / 'mousewheel' listener is passive. react-native-gesture-handler adds a non-passive wheel listener
 * for each GestureDetector, which makes Chrome wait for the main thread on every wheel event (uneven trackpad scrolling).
 * The app never calls preventDefault on wheel, except the picture viewer's zoom (ui/Zoom), which asks for its own
 * listener with `activeWheel` (a wheel or a trackpad pinch there zooms the picture, not the page). Import first (side
 * effect), before any gesture handler mounts.
 */
const W = typeof document !== "undefined" && typeof EventTarget !== "undefined" ? EventTarget.prototype : null
if (W && !(W as any).__orbitPassiveWheel) {
  const add = W.addEventListener
  ;(W as any).__orbitAdd = add
  W.addEventListener = function (this: EventTarget, type: string, cb: any, opts?: boolean | AddEventListenerOptions) {
    if (type === "wheel" || type === "mousewheel") {
      const o: AddEventListenerOptions = typeof opts === "object" && opts ? { ...opts } : { capture: !!opts }
      o.passive = true
      return add.call(this, type, cb, o)
    }
    return add.call(this, type, cb, opts)
  }
  ;(W as any).__orbitPassiveWheel = true
}

/** a wheel listener that may call preventDefault; returns the remover */
export function activeWheel(el: EventTarget, cb: (e: WheelEvent) => void): () => void {
  const add: typeof EventTarget.prototype.addEventListener = (W as any)?.__orbitAdd ?? el.addEventListener
  add.call(el, "wheel", cb as EventListener, { passive: false })
  return () => el.removeEventListener("wheel", cb as EventListener)
}
