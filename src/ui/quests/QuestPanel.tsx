/** One quest (EV0-149): its picture, name and state, a few words, its steps as tiles, what it needs, and the button that
 *  completes it. A panel at the right of wide screens, a sheet from below on phones. */
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, ScrollView, Text, View } from "react-native"
import Animated from "react-native-reanimated"
import Svg, { G, Path } from "react-native-svg"
import { useT } from "../../lib/lang"
import { tickPath } from "../../lib/questDraw"
import type { Book, Quest, Step } from "../../lib/quests"
import { alpha } from "../../lib/themes"
import { Icon } from "../Icon"
import { tip } from "../NoteTray"
import { cjk, NO_RING } from "../theme"
import { QuestPicture, StepPicture } from "./Art"
import { onArea, useQuestLook, type QuestLook } from "./look"

const web = Platform.OS === "web"

export function QuestPanel({ book, q, onStep, onComplete, onBack, onNeed, onClose, sheet, still, bottom }: {
  book: Book; q: Quest; onStep: (step: string, on: boolean) => void; onComplete: () => void; /** a done quest: not done after all */ onBack: () => void
  onNeed: (id: string) => void; onClose: () => void; /** phones */ sheet?: { max: number }; still: boolean; bottom: number
}) {
  const look = useQuestLook(), { t } = useT()
  const pad = sheet ? 20 : 24
  const done = q.state === 2
  const y0 = useRef<number | null>(null)
  const pull = sheet ? { // pulled down by its head, it closes
    onStartShouldSetResponder: () => true, onMoveShouldSetResponder: () => true,
    onResponderGrant: (e: any) => { y0.current = e.nativeEvent.pageY }, onResponderRelease: (e: any) => { if (e.nativeEvent.pageY - (y0.current ?? e.nativeEvent.pageY) > 36) onClose() },
  } : null
  return (
    <View {...({ dataSet: { quest: q.id, state: String(q.state) } } as object)} accessibilityRole={web ? ("complementary" as any) : undefined} accessibilityLabel={q.name} style={sheet ? { maxHeight: sheet.max } : { flex: 1 }}>
      <View {...pull} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingTop: sheet ? 22 : 24, paddingHorizontal: pad, paddingBottom: 4 }}>
        <QuestPicture q={q} size={60} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={cjk(600, 19, { color: look.ink, lineHeight: 25 })}>{q.name}</Text>
          <Text {...({ dataSet: { queststate: "1" } } as object)} style={cjk(400, 13, { color: q.state === 1 ? look.area[q.color] : look.sub, marginTop: 2, lineHeight: 18 })}>{stateWord(t, q)}</Text>
        </View>
        <Pressable {...tip(t.close)} {...({ dataSet: { questbtn: "close" } } as object)} onPress={onClose} accessibilityRole="button" accessibilityLabel={t.close} hitSlop={10} style={({ pressed }) => [{ width: 32, height: 32, marginRight: -8, alignSelf: "flex-start", alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Icon name="close" size={18} sw={1.7} color={look.sub} />
        </Pressable>
      </View>
      <ScrollView style={sheet ? { flexGrow: 0, flexShrink: 1 } : { flex: 1 }} contentContainerStyle={{ paddingHorizontal: pad, paddingTop: 12, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
        {!!q.text && <Text selectable style={cjk(400, 15, { color: look.ink, lineHeight: 22.5 })}>{q.text}</Text>}
        {q.steps.length > 0 && <><Sub>{t.quests.steps}</Sub><StepTiles key={q.id} q={q} onStep={onStep} still={still} /></>}
        {q.needs.length > 0 && <>
          <Sub>{t.quests.needs(q.needs.length, q.needs.filter((k) => book.by.get(k)!.state === 2).length)}</Sub>
          {q.needs.map((k) => <NeedRow key={k} q={book.by.get(k)!} onPress={() => onNeed(k)} />)}
        </>}
      </ScrollView>
      <View style={{ paddingHorizontal: pad, paddingTop: 12, paddingBottom: bottom }}>
        <CompleteButton q={q} look={look} onPress={onComplete} still={still} />
        {done && (
          <Pressable onPress={onBack} accessibilityRole="button" {...({ dataSet: { questbtn: "notdone" } } as object)} hitSlop={{ bottom: 8 }} style={({ pressed }) => [{ alignSelf: "center", paddingTop: 12, paddingHorizontal: 12, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text style={cjk(400, 13, { color: look.sub })}>{t.quests.notDone}</Text>
          </Pressable>
        )}
      </View>
    </View>
  )
}
export const stateWord = (t: ReturnType<typeof useT>["t"], q: { state: number }) => [t.quests.later, t.quests.ready, t.quests.isDone][q.state]

function Sub({ children }: { children: ReactNode }) {
  return <Text style={cjk(400, 12.5, { color: useQuestLook().sub, marginTop: 14, marginBottom: 4, lineHeight: 18 })}>{children}</Text>
}

/** one line of "Needs": its picture, its name, done or how far; a tap goes there */
export function NeedRow({ q, onPress, line = 42 }: { q: Quest; onPress?: () => void; line?: number }) {
  const look = useQuestLook(), { t } = useT()
  const body = <>
    <QuestPicture q={q} size={32} />
    <Text numberOfLines={1} style={cjk(500, 14.5, { color: look.ink, flex: 1, lineHeight: 20 })}>{q.name}</Text>
    {q.state === 2 ? <Icon name="check" size={16} sw={2.2} color={look.tick} /> : <Text style={cjk(500, 12.5, { color: q.state ? look.area[q.color] : look.sub })}>{stateWord(t, q)}</Text>}
  </>
  const box = { flexDirection: "row", alignItems: "center", gap: 11, minHeight: line } as const
  if (!onPress) return <View style={box}>{body}</View>
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${q.name}, ${stateWord(t, q)}`} {...({ dataSet: { need: q.id } } as object)} style={({ pressed }) => [box, { opacity: pressed ? 0.5 : 1 }, NO_RING]}>{body}</Pressable>
}

// ---- the steps ----
const firstOpen = (q: Quest) => { const i = q.steps.findIndex((s) => !q.ticked.has(s.id)); return i < 0 ? q.steps.length - 1 : i }
/** a tile for each step; the chosen one's words stand under them with "Tick". A tap on a tile only chooses it; after a
 *  tick has popped in, the next step that is not done is chosen */
function StepTiles({ q, onStep, still }: { q: Quest; onStep: (step: string, on: boolean) => void; still: boolean }) {
  const look = useQuestLook(), { t } = useT(), c = look.area[q.color]
  const [chosen, choose] = useState(() => q.steps[firstOpen(q)].id)
  /** ticked just now: its tick pops in */
  const [fresh, setFresh] = useState<string | null>(null)
  const at = Math.max(0, q.steps.findIndex((s) => s.id === chosen)), step = q.steps[at], on = q.ticked.has(step.id)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const qNow = useRef(q)
  qNow.current = q
  const press = () => {
    clearTimeout(timer.current)
    onStep(step.id, !on)
    setFresh(on ? null : step.id)
    if (!on) timer.current = setTimeout(() => {
      const { steps, ticked } = qNow.current, open = (s: Step) => !ticked.has(s.id)
      const next = steps.slice(at + 1).find(open) ?? steps.find(open)
      if (next) choose(next.id)
    }, still ? 0 : 420)
  }
  return (
    <View {...({ dataSet: { steps: String(q.steps.length) } } as object)}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 4, marginBottom: 12 }}>
        {q.steps.map((s) => {
          const done = q.ticked.has(s.id), sel = s.id === step.id
          return (
            <Pressable key={s.id} {...tip(s.text)} {...({ dataSet: { step: s.id, done: done ? "1" : "0", on: sel ? "1" : "0" } } as object)} onPress={() => { clearTimeout(timer.current); choose(s.id) }}
              accessibilityRole="button" accessibilityLabel={t.quests.step(s.text, done)} accessibilityState={{ selected: sel }} aria-pressed={sel}
              style={({ pressed }) => [{ width: 72, height: 72, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: sel ? alpha(c, 0.12) : look.soft, borderWidth: 1.5, borderColor: sel ? c : "transparent", opacity: pressed ? 0.7 : 1 }]}>
              <StepPicture icon={s.icon} done={done} color={c} size={52} />
              {done && <Pop run={!still && fresh === s.id} look={look} />}
            </Pressable>
          )
        })}
      </View>
      {/* as high for one line as for two: nothing under it moves from step to step */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}>
        <Text {...({ dataSet: { stepwords: "1" } } as object)} style={cjk(400, 15, { color: on ? look.sub : look.ink, flex: 1, lineHeight: 21 })}>{step.text}</Text>
        <Pressable onPress={press} accessibilityRole="button" accessibilityLabel={`${on ? t.quests.untick : t.quests.tick}: ${step.text}`} {...({ dataSet: { questbtn: "tick" } } as object)} hitSlop={6}
          style={({ pressed }) => [{ minWidth: 60, alignItems: "center", borderRadius: 10, paddingVertical: 7, paddingHorizontal: 13, borderWidth: 1.5, borderColor: on ? look.hair : alpha(c, 0.45), opacity: pressed ? 0.5 : 1 }]}>
          <Text style={cjk(on ? 500 : 600, 13.5, { color: on ? look.sub : look.ink, lineHeight: 18 })}>{on ? t.quests.untick : t.quests.tick}</Text>
        </Pressable>
      </View>
    </View>
  )
}
/** the green tick at a tile's picture */
function Pop({ run, look }: { run: boolean; look: QuestLook }) {
  const d = tickPath(52)
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 8.5, top: 8.5 }, run ? ({ animationName: { from: { transform: [{ scale: 0 }] }, "70%": { transform: [{ scale: 1.15 }] }, to: { transform: [{ scale: 1 }] } }, animationDuration: 320, animationTimingFunction: "ease-out" } as object) : null]}>
      <Svg width={52} height={52} viewBox="-60 -60 120 120" style={{ overflow: "visible" }}>
        <G fill="none" strokeLinecap="round" strokeLinejoin="round"><Path d={d} stroke={look.tickBack} strokeWidth={17.7} /><Path d={d} stroke={look.tick} strokeWidth={8.3} /></G>
      </Svg>
    </Animated.View>
  )
}

/** drawn like the quests: an outline in the area's colour that fills with the steps; full = ready to press; done = a hair
 *  and a green tick. It can be pressed at any time */
function CompleteButton({ q, look, onPress, still }: { q: Quest; look: QuestLook; onPress: () => void; still: boolean }) {
  const { t } = useT(), c = look.area[q.color], n = q.ticked.size, of = q.steps.length
  const done = q.state === 2, full = !done && n === of
  const ink = full ? onArea(c, look) : look.ink
  return (
    <Pressable onPress={done ? undefined : onPress} disabled={done} accessibilityRole="button" accessibilityLabel={done ? t.quests.isDone : of ? `${t.quests.complete}, ${n}/${of}` : t.quests.complete}
      {...({ dataSet: { questbtn: "complete", look: done ? "done" : full ? "full" : "part" } } as object)}
      style={({ pressed }) => ({ height: 50, borderRadius: 12, overflow: "hidden", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, borderWidth: 1.5, borderColor: done ? look.hair : full ? c : alpha(c, 0.45), backgroundColor: full ? c : "transparent", opacity: pressed ? 0.75 : 1 })}>
      {!done && !full && <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${(n / of) * 100}%`, backgroundColor: alpha(c, 0.2) }, { transitionProperty: "width", transitionDuration: still ? 0 : 320, transitionTimingFunction: "ease-out" } as object]} />}
      <Icon name="check" size={18} sw={2.4} color={done ? look.tick : full ? ink : look.sub} />
      <Text style={cjk(600, 15.5, { color: ink, lineHeight: 22 })}>{done ? t.quests.isDone : t.quests.complete}</Text>
      {!done && !full && <Text style={cjk(500, 13, { position: "absolute", right: 16, color: look.sub, fontVariant: ["tabular-nums"] })}>{n}/{of}</Text>}
    </Pressable>
  )
}
