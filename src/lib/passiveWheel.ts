/**
 * web: every 'wheel' / 'mousewheel' listener is passive. react-native-gesture-handler adds a non-passive wheel listener
 * for each GestureDetector, which makes Chrome wait for the main thread on every wheel event (uneven trackpad scrolling).
 * The app never calls preventDefault on wheel. Import first (side effect), before any gesture handler mounts.
 */
const W = typeof document !== "undefined" && typeof EventTarget !== "undefined" ? EventTarget.prototype : null
if (W && !(W as any).__orbitPassiveWheel) {
  const add = W.addEventListener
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
export {}
