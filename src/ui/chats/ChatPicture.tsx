/** a chat's round picture (EV0-142): its photo, else an emoji or a letter on a colour (lib/chats: faceOf). "Me" is the
 *  light sphere, "Tucked away" up to four small ones on a quiet ground (EV0-144). A photo that cannot be had (not signed in, offline) leaves the colour and the letter behind it */
import { memo } from "react"
import { Platform, Text, View } from "react-native"
import { faceOf, type Chat } from "../../lib/chats"
import { inkOn } from "../../lib/themes"
import { Picture } from "../Files"
import { Orb } from "../Orb"
import { useTheme } from "../ThemeProvider"
import { cjk } from "../theme"
import { softOf } from "./tones"

export const ChatPicture = memo(function ChatPicture({ chat, size }: { chat: Chat; size: number }) {
  if (chat.me) return <View aria-hidden style={{ width: size, height: size }}><Orb size={size} opacity={1} /></View>
  const f = faceOf(chat)
  return (
    <View aria-hidden pointerEvents="none" {...({ dataSet: { face: f.file ? "photo" : f.emoji ? "emoji" : "letter" } } as object)}
      style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: f.color }}>
      {f.emoji && !f.file ? <Text selectable={false} allowFontScaling={false} style={{ fontSize: size * 0.5, lineHeight: size * (Platform.OS === "web" ? 0.62 : 0.66), textAlign: "center" }}>{f.emoji}</Text>
        : <Text selectable={false} allowFontScaling={false} style={cjk(600, size * 0.42, { color: inkOn(f.color), lineHeight: size * 0.56 })}>{f.letter}</Text>}
      {f.file && <Picture key={f.file.id} file={f.file} variant={f.file.thumb ? "thumb" : "full"} />}
    </View>
  )
})

export function TuckedPicture({ chats, size }: { chats: readonly Chat[]; size: number }) {
  const th = useTheme()
  const one = Math.round(size * 0.32), gap = size * 0.05
  return (
    <View aria-hidden pointerEvents="none" {...({ dataSet: { face: "tucked" } } as object)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: softOf(th), alignItems: "center", justifyContent: "center" }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap, width: chats.length > 1 ? 2 * one + gap : one }}>
        {chats.slice(0, 4).map((c) => <ChatPicture key={c.id} chat={c} size={one} />)}
      </View>
    </View>
  )
}
