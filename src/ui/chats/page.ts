/** what the chats' frame (app/chats/_layout) gives its pages */
import { createContext, useContext } from "react"

type Page = { /** opens the sheet of a chat ("" = a new one) */ edit: (id: string) => void; /** how wide the chat itself is */ width: number; /** the list beside it shows "Tucked away" */ group: boolean }
export const ChatsPage = createContext<Page>({ edit: () => {}, width: 0, group: false })
export const useChatsPage = () => useContext(ChatsPage)
