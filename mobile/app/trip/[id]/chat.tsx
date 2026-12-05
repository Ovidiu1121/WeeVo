import { useLocalSearchParams } from 'expo-router';
import { ChatScreen } from '../../../src/features/chat/ChatScreen';
import { draftFromParam } from '../../../src/features/chat/shareText';

// `?draft=` prefills the input (a link shared from TikTok, see IncomingShare).
export default function TripChat() {
  const params = useLocalSearchParams<{ id: string; draft?: string }>();
  return <ChatScreen tripId={Number(params.id)} incomingDraft={draftFromParam(params.draft)} />;
}
