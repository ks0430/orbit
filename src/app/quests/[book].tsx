import { useLocalSearchParams } from "expo-router"
import { QuestBook } from "../../ui/quests/QuestPage"

export default function QuestBookPage() {
  return <QuestBook id={useLocalSearchParams<{ book: string }>().book} />
}
