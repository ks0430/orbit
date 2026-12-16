import Svg, { Circle, G, Path, Rect } from "react-native-svg"

export type IconName = "search" | "shuffle" | "back" | "more" | "square" | "up" | "chev" | "down" | "close" | "zoom" | "google" | "mail" | "check" | "list" | "sessions" | "chat" | "filter" | "tag" | "bold" | "italic" | "numbers" | "checklist" | "link"

export function Icon({ name, size = 16, color = "#1c1f24", sw = 1.5 }: { name: IconName; size?: number; color?: string; sw?: number }) {
  const p = { stroke: color, strokeWidth: sw, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const }
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      {name === "search" && (<><Circle cx="7" cy="7" r="4.3" {...p} /><Path d="M10.2 10.2 13.5 13.5" {...p} /></>)}
      {name === "shuffle" && (<><Path d="M12.8 8a4.8 4.8 0 1 1-1.6-3.6" {...p} /><Path d="M11.6 1.8 11.4 4.6 8.6 4.4" {...p} /></>)}
      {name === "back" && <Path d="M10 3 5 8l5 5" {...p} />}
      {name === "more" && (<><Circle cx="3.5" cy="8" r="0.9" fill={color} /><Circle cx="8" cy="8" r="0.9" fill={color} /><Circle cx="12.5" cy="8" r="0.9" fill={color} /></>)}
      {name === "square" && <Rect x="3.5" y="3.5" width="9" height="9" rx="1.6" {...p} />}
      {name === "up" && <Path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" {...p} />}
      {name === "chev" && <Path d="M6 3.5 10.5 8 6 12.5" {...p} />}
      {name === "down" && <Path d="M4 6.5 8 10.5l4-4" {...p} />}
      {name === "close" && <Path d="M4 4l8 8M12 4l-8 8" {...p} />}
      {name === "zoom" && (<><Rect x="2.5" y="3" width="11" height="10.5" rx="2" {...p} /><Path d="M2.5 6.5h11M5.5 1.8v2.4M10.5 1.8v2.4" {...p} /></>)}
      {name === "mail" && (<><Rect x="2" y="3.5" width="12" height="9" rx="1.6" {...p} /><Path d="m2.5 4.5 5.5 4 5.5-4" {...p} /></>)}
      {name === "list" && (<><Path d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5" {...p} /><Circle cx="3" cy="4.5" r="0.8" fill={color} /><Circle cx="3" cy="8" r="0.8" fill={color} /><Circle cx="3" cy="11.5" r="0.8" fill={color} /></>)}
      {name === "sessions" && (<><Rect x="2.5" y="2.5" width="11" height="4.5" rx="1.6" {...p} /><Rect x="2.5" y="9" width="11" height="4.5" rx="1.6" {...p} /></>)}
      {name === "chat" && <Path d="M3 4.2c0-.9.7-1.7 1.7-1.7h6.6c1 0 1.7.8 1.7 1.7v4.6c0 .9-.7 1.7-1.7 1.7H7.2L4.4 13v-2.5c-.8-.1-1.4-.8-1.4-1.7Z" {...p} />}
      {/* funnel, symmetric about x=8 and vertically centred (3.4 → 12.6) so it sits in the middle of round buttons */}
      {name === "filter" && <Path d="M2.6 3.4h10.8L9.3 8.3v4.3H6.7V8.3Z" {...p} />}
      {name === "tag" && (<><Path d="M2.8 3.9v3.4c0 .4.2.8.5 1.1l4.6 4.6c.5.5 1.3.5 1.8 0l3.2-3.2c.5-.5.5-1.3 0-1.8L8.3 3.4c-.3-.3-.7-.5-1.1-.5H3.8c-.6 0-1 .4-1 1Z" {...p} /><Circle cx="5.6" cy="5.7" r="0.9" fill={color} /></>)}
      {name === "bold" && <Path d="M4.8 3h3.9a2.4 2.4 0 0 1 0 4.8H4.8ZM4.8 7.8h4.5a2.6 2.6 0 0 1 0 5.2H4.8Z" {...p} />}
      {name === "italic" && <Path d="M7 3h4.6M4.4 13H9M9.4 3 6.6 13" {...p} />}
      {name === "numbers" && <Path d="M7 4.5h6.5M7 11.5h6.5M2.6 3.2l1-.7v4M2.4 10.2c.2-1 1.9-1 1.9.1 0 .8-1.9 1.6-1.9 2.7h2" {...p} />}
      {name === "checklist" && <Path d="M2.2 4.6l1.1 1.1 2-2.3M2.2 11.2l1.1 1.1 2-2.3M8 4.5h5.5M8 11.5h5.5" {...p} />}
      {name === "link" && <G transform="scale(0.66667)"><Path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" {...p} strokeWidth={sw * 1.5} /></G>}
      {name === "check" && <Path d="M3.5 8.5 6.5 11.5 12.5 4.5" {...p} />}
      {name === "google" && (
        <>
          <Path d="M15.2 8.2c0-.6-.1-1.1-.2-1.6H8v3h4a3.5 3.5 0 0 1-1.5 2.3v1.9h2.4c1.5-1.3 2.3-3.3 2.3-5.6Z" fill="#4285F4" />
          <Path d="M8 15.5c2 0 3.7-.7 4.9-1.8l-2.4-1.9c-.7.5-1.5.7-2.5.7-1.9 0-3.6-1.3-4.2-3.1H1.3v1.9A7.4 7.4 0 0 0 8 15.5Z" fill="#34A853" />
          <Path d="M3.8 9.4a4.4 4.4 0 0 1 0-2.8V4.7H1.3a7.4 7.4 0 0 0 0 6.6l2.5-1.9Z" fill="#FBBC05" />
          <Path d="M8 3.5c1.1 0 2.1.4 2.9 1.1l2.1-2.1A7.4 7.4 0 0 0 1.3 4.7l2.5 1.9C4.4 4.8 6.1 3.5 8 3.5Z" fill="#EA4335" />
        </>
      )}
    </Svg>
  )
}
