/** what the chats' frame (app/chats/_layout) gives its pages */
import { createContext, useContext } from "react"

type Page = { /** opens the sheet of a chat ("" = a new one) */ edit: (id: string) => void; /** how wide the chat itself is */ width: number }
export const ChatsPage = createContext<Page>({ edit: () => {}, width: 0 })
export const useChatsPage = () => useContext(ChatsPage)
