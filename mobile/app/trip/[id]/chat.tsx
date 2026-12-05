import { useLocalSearchParams } from 'expo-router';
import { ChatScreen } from '../../../src/features/chat/ChatScreen';

export default function TripChat() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  return <ChatScreen tripId={id} />;
}
