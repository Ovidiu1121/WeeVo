import { router } from 'expo-router';
import { Text } from '../../Typography';
import { StyleSheet, View } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';
import { Button, Card, ErrorText, Muted } from '../../ui';
import { localClock, previewText } from './chatText';
import { useMessages } from './useMessages';

/** Chat section of the trip screen: the last message, then the way into the chat and the TikTok feed. */
export function ChatCard({ trip }: { trip: TripDetail }) {
  const { session } = useSession();
  const messages = useMessages(trip.id);
  const last = messages.data?.at(-1);

  return (
    <Card>
      <Text accessibilityRole="header" style={local.title}>Chat</Text>
      {messages.isPending && <Muted>Loading…</Muted>}
      {messages.isError && <ErrorText>{errorMessage(messages.error)}</ErrorText>}
      {messages.data && !last && <Muted>No messages yet. Write the first one and send TikTok links with ideas.</Muted>}
      {last && session && (
        <View style={local.preview}>
          <Text numberOfLines={2} style={local.previewText}>{previewText(last, session.user.id)}</Text>
          <Text style={local.time}>{localClock(last.created_at)}</Text>
        </View>
      )}
      <View style={local.buttons}>
        <View style={local.button}>
          <Button title="Chat" onPress={() => router.push(`/trip/${trip.id}/chat`)} />
        </View>
        <View style={local.button}>
          <Button title="TikTok feed" variant="secondary" onPress={() => router.push(`/trip/${trip.id}/feed`)} />
        </View>
      </View>
    </Card>
  );
}

const local = StyleSheet.create({
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  preview: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  previewText: { flex: 1, color: colors.ink, fontSize: 15, lineHeight: 21 },
  time: { color: colors.muted, fontSize: 13, lineHeight: 21 },
  buttons: { flexDirection: 'row', gap: 8 },
  button: { flex: 1 },
});
