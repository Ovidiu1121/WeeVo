import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useMemo, useState } from 'react';
import { Text } from '../../Typography';
import { FlatList, KeyboardAvoidingView, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '../../api';
import { toIsoDate } from '../../dates';
import { useSession } from '../../session';
import { colors } from '../../theme';
import { findTikTokUrl } from '../../tiktok';
import { Button, ErrorText, Muted } from '../../ui';
import { chatDayLabel } from '../itinerary/planText';
import { acceptProposal, dismissProposal, messagesKey, readMessages, sendMessage } from './api';
import { chatRows, isAssistant, localClock, mergeMessages, PAGE_SIZE, type ChatMessage, type ChatRow } from './chatText';
import { MAX_DRAFT_LENGTH, withDraft } from './shareText';
import { useMessages } from './useMessages';
import { useRefetchOnFocus } from './useRefetchOnFocus';

/** `incomingDraft`: text to put in the input, e.g. a link shared from TikTok (the route's `?draft=`). */
export function ChatScreen({ tripId, incomingDraft = '' }: { tripId: number; incomingDraft?: string }) {
  const { session } = useSession();
  const myId = session?.user.id ?? -1;
  const client = useQueryClient();
  const headerHeight = useHeaderHeight();
  const messages = useMessages(tripId);
  useRefetchOnFocus(messages.refetch);

  const [noOlder, setNoOlder] = useState(false);
  const older = useMutation({
    mutationFn: (beforeId: number) => readMessages(tripId, beforeId),
    onSuccess: page => {
      if (page.length < PAGE_SIZE) setNoOlder(true);
      client.setQueryData<ChatMessage[]>(messagesKey(tripId), old => mergeMessages(page, old ?? []));
    },
  });

  const [draft, setDraft] = useState(incomingDraft);
  useEffect(() => {
    if (!incomingDraft) return;
    setDraft(current => withDraft(current, incomingDraft));
    // Drop the param once used, so the same link shared again later fills the input again.
    try {
      router.setParams({ draft: undefined });
    } catch {
      // not focused anymore: nothing to clean up
    }
  }, [incomingDraft]);
  const send = useMutation({
    mutationFn: (text: string) => sendMessage(tripId, text),
    onSuccess: message => {
      setDraft('');
      client.setQueryData<ChatMessage[]>(messagesKey(tripId), old => mergeMessages(old ?? [], [message]));
    },
  });
  const text = draft.trim();

  const all = messages.data;
  // Newest first: the inverted list keeps the newest message at the bottom, next to the input.
  const rows = useMemo(() => (all ? chatRows(all, myId).reverse() : []), [all, myId]);
  const today = toIsoDate(new Date());
  const canLoadOlder = !noOlder && (all?.length ?? 0) >= PAGE_SIZE;

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={local.screen}>
      <Stack.Screen options={{ title: 'Chat' }} />
      <KeyboardAvoidingView style={local.screen} behavior="padding" keyboardVerticalOffset={headerHeight}>
        {messages.isPending ? (
          <View style={local.center}><Muted>Loading messages…</Muted></View>
        ) : messages.isError && !all ? (
          <View style={local.center}>
            <ErrorText>{errorMessage(messages.error)}</ErrorText>
            <Button title="Try again" variant="secondary" onPress={() => void messages.refetch()} />
          </View>
        ) : rows.length === 0 ? (
          <View style={local.center}>
            <Muted>No messages yet. Write the first one!</Muted>
          </View>
        ) : (
          <FlatList
            inverted
            data={rows}
            keyExtractor={row => String(row.message.id)}
            renderItem={({ item }) => <MessageRow row={item} tripId={tripId} today={today} />}
            contentContainerStyle={local.list}
            keyboardShouldPersistTaps="handled"
            ListFooterComponent={
              canLoadOlder ? (
                <View style={local.older}>
                  {older.isError && <ErrorText>{errorMessage(older.error)}</ErrorText>}
                  <Button
                    title="Older messages"
                    variant="secondary"
                    busy={older.isPending}
                    onPress={() => all?.[0] && older.mutate(all[0].id)}
                  />
                </View>
              ) : undefined
            }
          />
        )}
        <View style={local.composer}>
          {send.isError && <ErrorText>{errorMessage(send.error)}</ErrorText>}
          <View style={local.inputRow}>
            <TextInput
              accessibilityLabel="Message"
              placeholder="Write a message…"
              placeholderTextColor="#8A9A90"
              multiline
              maxLength={MAX_DRAFT_LENGTH}
              value={draft}
              onChangeText={value => {
                setDraft(value);
                if (send.isError) send.reset();
              }}
              editable={!send.isPending}
              style={local.input}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send message"
              accessibilityState={{ disabled: !text || send.isPending, busy: send.isPending }}
              disabled={!text || send.isPending}
              onPress={() => send.mutate(text)}
              style={({ pressed }) => [local.send, (!text || send.isPending) && local.inactive, pressed && local.pressed]}
            >
              <Text style={local.sendText}>{send.isPending ? '…' : 'Send'}</Text>
            </Pressable>
          </View>
          <Text style={local.hint}>Send a TikTok link and it shows up in the feed for everyone.</Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function MessageRow({ row, tripId, today }: { row: ChatRow; tripId: number; today: string }) {
  const { message, mine } = row;
  if (isAssistant(message)) {
    return (
      <View>
        {row.newDay && <Text style={local.day}>{chatDayLabel(row.newDay, today)}</Text>}
        <AssistantCard message={message} tripId={tripId} />
      </View>
    );
  }
  const hasClip = findTikTokUrl(message.text) !== null;
  return (
    <View>
      {row.newDay && <Text style={local.day}>{chatDayLabel(row.newDay, today)}</Text>}
      <View style={[local.bubbleWrap, mine ? local.mineWrap : local.theirsWrap]}>
        {row.showName && <Text style={local.name}>{message.user?.name}</Text>}
        <View style={[local.bubble, mine ? local.mine : local.theirs]}>
          <Text selectable style={[local.text, mine && local.mineText]}>{message.text}</Text>
          <View style={local.meta}>
            {hasClip && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="The clip is in the feed. Open the TikTok feed"
                hitSlop={10}
                onPress={() => router.push(`/trip/${tripId}/feed`)}
                style={({ pressed }) => [local.chip, pressed && local.pressed]}
              >
                <Text style={local.chipText}>in feed</Text>
              </Pressable>
            )}
            <Text style={[local.time, mine && local.mineTime]}>{localClock(message.created_at)}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

/** The AI assistant's card (brief 16.2): the proposal with "Start poll" / "Not now"; once accepted "Poll started". */
function AssistantCard({ message, tripId }: { message: ChatMessage; tripId: number }) {
  const client = useQueryClient();
  const payload = message.payload;
  const status = payload?.status ?? 'open';
  const patch = (change: Partial<NonNullable<ChatMessage['payload']>>) =>
    client.setQueryData<ChatMessage[]>(messagesKey(tripId), old =>
      old?.map(m => (m.id === message.id && m.payload ? { ...m, payload: { ...m.payload, ...change } } : m))
    );
  const start = useMutation({
    mutationFn: () => acceptProposal(tripId, message.id),
    onSuccess: poll => patch({ status: 'accepted', poll_id: poll.id }),
  });
  const dismiss = useMutation({
    mutationFn: () => dismissProposal(tripId, message.id),
    onSuccess: () => patch({ status: 'dismissed' }),
  });
  if (status === 'dismissed') return <Text style={local.dismissed}>WeeVo AI: poll proposal dismissed</Text>;
  const pollId = payload?.poll_id ?? null;
  return (
    <View style={local.card}>
      <Text style={local.cardLabel}>WeeVo AI</Text>
      <Text selectable style={local.cardText}>{message.text}</Text>
      {status === 'accepted' ? (
        <View style={local.cardButtons}>
          <Text style={local.started}>Poll started</Text>
          {pollId !== null && (
            <View style={local.cardButton}>
              <Button title="Open poll" variant="secondary" onPress={() => router.push(`/trip/${tripId}/polls/${pollId}`)} />
            </View>
          )}
        </View>
      ) : (
        <>
          {(start.isError || dismiss.isError) && <ErrorText>{errorMessage(start.error ?? dismiss.error)}</ErrorText>}
          <View style={local.cardButtons}>
            <View style={local.cardButton}>
              <Button title="Start poll" busy={start.isPending} onPress={() => start.mutate()} />
            </View>
            <View style={local.cardButton}>
              <Button title="Not now" variant="secondary" busy={dismiss.isPending} onPress={() => dismiss.mutate()} />
            </View>
          </View>
        </>
      )}
    </View>
  );
}

const local = StyleSheet.create({
  card: { alignSelf: 'stretch', backgroundColor: colors.card, borderColor: colors.accent, borderWidth: 2, borderRadius: 18, padding: 14, gap: 8, marginVertical: 4 },
  cardLabel: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  cardText: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  cardButtons: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardButton: { flex: 1 },
  started: { flex: 1, color: colors.ink, fontSize: 15, fontWeight: '700' },
  dismissed: { alignSelf: 'center', color: colors.muted, fontSize: 13, marginVertical: 4 },
  screen: { flex: 1, backgroundColor: colors.paper },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, gap: 12 },
  list: { paddingHorizontal: 12, paddingVertical: 12, gap: 6 },
  older: { paddingBottom: 8, gap: 6 },
  day: { alignSelf: 'center', color: colors.muted, fontSize: 13, fontWeight: '600', marginVertical: 8 },
  bubbleWrap: { maxWidth: '82%', gap: 2 },
  mineWrap: { alignSelf: 'flex-end' },
  theirsWrap: { alignSelf: 'flex-start' },
  name: { color: colors.muted, fontSize: 13, fontWeight: '700', marginLeft: 12, marginTop: 6 },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, gap: 4 },
  mine: { backgroundColor: colors.ink, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: colors.card, borderColor: colors.rule, borderWidth: 1, borderBottomLeftRadius: 6 },
  text: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  mineText: { color: colors.paper },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  chip: { backgroundColor: colors.accent, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  time: { color: colors.muted, fontSize: 12 },
  mineTime: { color: colors.rule },
  composer: { borderTopColor: colors.rule, borderTopWidth: 1, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, gap: 4 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 140,
    backgroundColor: colors.card,
    borderColor: colors.rule,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: colors.ink,
    fontSize: 16,
  },
  send: { minHeight: 48, minWidth: 48, borderRadius: 24, paddingHorizontal: 18, backgroundColor: colors.ink, justifyContent: 'center', alignItems: 'center' },
  sendText: { color: colors.paper, fontSize: 16, fontWeight: '700' },
  inactive: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  hint: { color: colors.muted, fontSize: 13, paddingHorizontal: 4 },
});
