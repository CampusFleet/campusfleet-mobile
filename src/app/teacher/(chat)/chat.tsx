// /chat on the web: the user's groups (bus, class, campus).
import { Stack } from "expo-router";
import { ChatListScreen } from "@/features/shared/chat/ChatListScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Chat" }} />
      <ChatListScreen />
    </>
  );
}
