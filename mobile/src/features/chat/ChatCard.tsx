import { router } from 'expo-router';
import { Text } from '../../Typography';
import { StyleSheet, View } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { icons, PillButton, SectionCard, text } from '../../design';
import { useSession } from '../../session';
import { ErrorText } from '../../ui';
import { localClock, previewText } from './chatText';
import { useMessages } from './useMessages';

/** Chat section of the trip screen: the last message, then the way into the chat and the TikTok feed. */
export function ChatCard({ trip }: { trip: TripDetail }) {
  const { session } = useSession();
  const messages = useMessages(trip.id);
  const last = messages.data?.at(-1);

  return (
    <SectionCard icon={icons.chat} title="Chat">
      {messages.isPending && <Text style={text.small}>Loading…</Text>}
      {messages.isError && <ErrorText>{errorMessage(messages.error)}</ErrorText>}
      {messages.data && !last && <Text style={text.body}>No messages yet. Write the first one and send TikTok links with ideas.</Text>}
      {last && session && (
        <View style={local.preview}>
          <Text numberOfLines={2} style={[text.body, local.previewText]}>{previewText(last, session.user.id)}</Text>
          <Text style={text.small}>{localClock(last.created_at)}</Text>
        </View>
      )}
      <View style={local.buttons}>
        <PillButton title="Chat" icon={icons.chat} onPress={() => router.push(`/trip/${trip.id}/chat`)} style={local.button} />
        <PillButton title="TikTok feed" icon={icons.play} variant="outline" onPress={() => router.push(`/trip/${trip.id}/feed`)} style={local.button} />
      </View>
    </SectionCard>
  );
}

const local = StyleSheet.create({
  preview: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  previewText: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: { flexGrow: 1, flexBasis: 130 },
});
