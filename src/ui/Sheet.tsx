import { useRef, type ReactNode } from "react"
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { alpha, sheetTone, type Theme } from "../lib/themes"
import { usePhone } from "./compact"
import { Enter } from "./Enter"
import { Glass, LIVE_BLUR, Panel } from "./Glass"
import { useWebKeyboardBox } from "./Screen"
import { useOnBox, useTheme } from "./ThemeProvider"
import { cjk, EDGE, NO_RING } from "./theme"
import { useModalBar } from "./modalBar"

/** the colours on a sheet or menu panel */
export const useSheetTone = () => sheetTone(useTheme())

/** the two glass themes' panel under a sheet or menu */
export function Frosted({ children, ...box }: { children: ReactNode; radius: number; style?: StyleProp<ViewStyle> }) {
  const th = useTheme()
  return th.classic ? <Panel {...box}>{children}</Panel> : <Glass dark={th.dark} {...box}>{children}</Glass>
}

/** a sheet from the bottom: full width on phones (drag the handle down or tap outside to close), a floating panel on
 *  wide screens. The page fades to its own colour behind it (glass without a live blur has something solid
 *  behind it, `backing`: Classic fades the page only a little). `typing` = there is a field to type in on it: it stands
 *  clear of the keyboard */
export function Sheet({ open, onClose, children, typing, over }: { open: boolean; onClose: () => void; children: ReactNode; typing?: boolean; /** stands over the sheet and the dimmed page */ over?: ReactNode }) {
  const bottom = useSafeAreaInsets().bottom
  const H = useWindowDimensions().height
  const phone = usePhone()
  const { t } = useT()
  const th = useTheme(), handle = useOnBox().ring // the handle is on the panel
  const bar = useModalBar(open) // iOS: the clock stands on the dimmed page
  const y0 = useRef<number | null>(null)
  const glass = th.surface === "glass"
  const body = (
    <>
      {phone && (
        <View accessibilityLabel={t.close} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
          onResponderGrant={(e) => { y0.current = e.nativeEvent.pageY }}
          onResponderRelease={(e) => { const d = e.nativeEvent.pageY - (y0.current ?? e.nativeEvent.pageY); if (d > 24 || Math.abs(d) < 4) onClose() }}
          style={{ position: "absolute", left: 0, right: 0, top: 0, height: 28, alignItems: "center", zIndex: 2 }}>
          <View style={{ width: 36, height: 4, marginTop: 10, borderRadius: 2, backgroundColor: handle, opacity: 0.8 }} />
        </View>
      )}
      <ScrollView style={{ maxHeight: H * (phone ? 0.88 : 0.8), flexGrow: 0 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: phone ? 30 : 24, paddingHorizontal: EDGE, paddingBottom: phone ? bottom + 22 : 20 }}>
        {children}
      </ScrollView>
    </>
  )
  const box: StyleProp<ViewStyle> = phone ? { borderTopLeftRadius: 30, borderTopRightRadius: 30 } : { borderRadius: 28 }
  return (
    <Modal visible={open && !bar.held} onShow={bar.onShow} transparent animationType="none" onRequestClose={onClose}>
      <Enter duration={200} style={{ flex: 1, backgroundColor: th.dim }}>
        <Stand clear={!!typing}>
          {/* a tap anywhere beside the sheet closes it: above it, and on wide screens left and right of it too */}
          <Pressable style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }, NO_RING]} onPress={onClose} accessibilityLabel={t.close} />
          <View pointerEvents="none" style={{ flex: 1 }} />
          <Enter dy={40} duration={260} layer={false} style={phone ? null : { width: 420, maxWidth: "92%", alignSelf: "center", marginBottom: 28 }}>
            {glass ? <Frosted radius={phone ? 30 : 28} style={[phone ? { marginHorizontal: 8, marginBottom: 8 } : null, backing(th)]}>{body}</Frosted>
              : <View style={[box, { backgroundColor: th.sheet, overflow: "hidden", boxShadow: th.dark ? "0px 0px 0px 1px rgba(255,255,255,0.08)" : phone ? "0px -14px 50px rgba(16,17,20,0.10)" : "0px 14px 50px rgba(16,17,20,0.14)" }]}>{body}</View>}
          </Enter>
        </Stand>
        {over}
      </Enter>
    </Modal>
  )
}

const STAND = { flex: 1, justifyContent: "flex-end" } as const
/** where a sheet stands: at the bottom of the screen; `clear` = above the keyboard while that is up (a sheet is not
 *  part of the page, which makes room for the keyboard itself: ui/Screen) */
function Stand({ clear, children }: { clear: boolean; children: ReactNode }) {
  if (!clear) return <View style={STAND}>{children}</View>
  return Platform.OS === "web" ? <WebStand>{children}</WebStand> : <KeyboardAvoidingView behavior="padding" style={STAND}>{children}</KeyboardAvoidingView>
}
function WebStand({ children }: { children: ReactNode }) {
  const kb = useWebKeyboardBox(), H = useWindowDimensions().height
  return <View style={[STAND, kb && { paddingBottom: Math.max(0, H - kb.top - kb.h) }]}>{children}</View>
}

/** a small panel near what was tapped (wide screens, the colour picker) */
export function Popover({ open, onClose, at, width, origin, children, pad = 20, light }: {
  open: boolean; onClose: () => void; at: ViewStyle; width: number; origin: string; children: ReactNode; pad?: number; /** a softer shadow */ light?: boolean
}) {
  const th = useTheme()
  const bar = useModalBar(open) // iOS: the clock stands on the dimmed page
  const { t } = useT()
  const H = useWindowDimensions().height
  const body = <ScrollView style={{ maxHeight: H - Number(at.top ?? 0) - 24, flexGrow: 0 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: pad, paddingVertical: pad * 0.7 }}>{children}</ScrollView>
  return (
    <Modal visible={open && !bar.held} onShow={bar.onShow} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={[{ flex: 1 }, NO_RING]} onPress={onClose} accessibilityLabel={t.close}>
        <Enter duration={160} style={{ flex: 1, backgroundColor: th.classic ? THIN : alpha(th.page, 0.5) }} />
      </Pressable>
      <Enter scale={0.97} dy={-6} duration={200} layer={false} style={[{ position: "absolute", width, transformOrigin: origin }, at]}>
        {th.surface === "glass" ? <Frosted radius={22} style={backing(th)}>{body}</Frosted>
          : <View style={{ borderRadius: 22, backgroundColor: th.sheet, overflow: "hidden", boxShadow: th.dark ? "0px 0px 0px 1px rgba(255,255,255,0.10), 0px 16px 50px rgba(0,0,0,0.5)" : light ? "0px 0px 0px 0.5px rgba(16,17,20,0.06), 0px 10px 30px rgba(16,17,20,0.07)" : "0px 0px 0px 0.5px rgba(16,17,20,0.08), 0px 16px 50px rgba(16,17,20,0.13)" }}>{body}</View>}
      </Enter>
    </Modal>
  )
}

/** Classic: a menu only dims the page a little */
const THIN = "rgba(20,22,26,0.10)"
/** Clear Glass without a live blur: something solid behind a panel that stands on words, so they do not shine through
 *  (Classic: as light or dark as its boxes, or their own colour) */
export const backing = (t: Theme) => (LIVE_BLUR ? null : { backgroundColor: t.classic?.fill ?? ((t.classic?.panel.dark ?? t.dark) ? "#16191D" : "#F3F5F8") })

/** phones: a panel that drops from under the top bar (the calendar) */
export function Drop({ open, onClose, top, children }: { open: boolean; onClose: () => void; top: number; children: ReactNode }) {
  const th = useTheme()
  const bar = useModalBar(open) // iOS: the clock stands on the dimmed page
  const { t } = useT()
  const H = useWindowDimensions().height
  const glass = th.surface === "glass"
  const body = <ScrollView style={{ maxHeight: H - top - 24, flexGrow: 0 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: glass ? 12 : 18, paddingTop: 8, paddingBottom: 10 }}>{children}</ScrollView>
  return (
    <Modal visible={open && !bar.held} onShow={bar.onShow} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={[{ flex: 1 }, NO_RING]} onPress={onClose} accessibilityLabel={t.close}>
        <Enter duration={200} style={{ flex: 1, backgroundColor: th.classic ? THIN : th.dim }} />
      </Pressable>
      <Enter dy={-18} duration={260} layer={false} style={{ position: "absolute", left: 0, right: 0, top }}>
        {glass ? <Frosted radius={26} style={[{ marginHorizontal: 8 }, backing(th)]}>{body}</Frosted>
          : <View style={{ borderBottomLeftRadius: 26, borderBottomRightRadius: 26, backgroundColor: th.sheet, overflow: "hidden", boxShadow: th.dark ? "0px 10px 30px rgba(0,0,0,0.35)" : "0px 10px 30px rgba(16,17,20,0.06)" }}>{body}</View>}
      </Enter>
    </Modal>
  )
}

/** one line of a sheet or menu: a word, and something quiet at the right */
export function Row({ label, onPress, on, danger, right, left, role = "button", compact, checked, onLongPress, height }: {
  label: ReactNode; onPress?: () => void; on?: boolean; danger?: boolean; right?: ReactNode; left?: ReactNode; role?: "button" | "checkbox" | "radio"; compact?: boolean; checked?: boolean; onLongPress?: () => void
  /** at least this high (a line of its own for a finger) */ height?: number
}) {
  const th = useTheme()
  const { font } = useT()
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={!onPress} accessibilityRole={role} accessibilityState={role === "button" ? { selected: !!on } : { checked: checked ?? !!on }}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: height ?? (compact ? 38 : 43), opacity: pressed ? 0.45 : 1 }, NO_RING]}>
      {left}
      {typeof label === "string" ? <Text numberOfLines={1} style={font(on ? 600 : 400, compact ? 15 : 17, { color: danger ? th.danger : th.ink, flexShrink: 1 })}>{label}</Text> : label}
      <View style={{ flex: 1, minWidth: 12 }} />
      {typeof right === "string" ? <Text numberOfLines={1} style={font(400, compact ? 13 : 14, { color: sheetTone(th).sub, flexShrink: 1 })}>{right}</Text> : right}
    </Pressable>
  )
}

export function SheetTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const th = useTheme()
  const { lang } = useT()
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2, marginBottom: 8, gap: 12 }}>
      <Text numberOfLines={1} style={cjk(600, 24, { color: th.ink, letterSpacing: lang === "zh" ? 0 : -0.48, flexShrink: 1 })}>{children}</Text>
      {right}
    </View>
  )
}

export function Divider({ gap = 12 }: { gap?: number }) {
  return <View style={{ height: 1, backgroundColor: useTheme().hair, marginVertical: gap }} />
}
