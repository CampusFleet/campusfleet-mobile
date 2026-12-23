// /chat?c=<id> on the web: one chat thread. ChatThreadScreen sets the header title to the group name.
import { useLocalSearchParams } from "expo-router";
import { ChatThreadScreen } from "@/features/shared/chat/ChatThreadScreen";

export default function Route() {
  const { conversationId } = useLocalSearchParams<{ conversationId: string }>();
  return <ChatThreadScreen conversationId={String(conversationId || "")} />;
}
