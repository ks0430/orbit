/** a chat's round picture (EV0-142): its photo, else an emoji or a letter on a colour (lib/chats: faceOf). "Me" is the
 *  light sphere. A photo that cannot be had (not signed in, offline) leaves the colour and the letter behind it */
import { memo } from "react"
import { Platform, Text, View } from "react-native"
import { faceOf, type Chat } from "../../lib/chats"
import { inkOn } from "../../lib/themes"
import { Picture } from "../Files"
import { Orb } from "../Orb"
import { cjk } from "../theme"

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
