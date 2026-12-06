import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Text } from '../../Typography';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { endpoints, errorMessage } from '../../api';
import { toIsoDate } from '../../dates';
import { useSession } from '../../session';
import { Icon, icons, Pill, PillButton, Title } from '../../design';
import { Back } from '../../TripChrome';
import { colors, fonts, layout } from '../../theme';
import { findTikTokUrl } from '../../tiktok';
import { ErrorText, Muted } from '../../ui';
import { chatDayLabel } from '../itinerary/planText';
import { acceptProposal, dismissProposal, messagesKey, readMessages, sendMessage, thinkingKey } from './api';
import { chatRows, isAssistant, localClock, mergeMessages, PAGE_SIZE, type ChatMessage, type ChatRow } from './chatText';
import { MAX_DRAFT_LENGTH, withDraft } from './shareText';
import { useMessages } from './useMessages';
import { useRefetchOnFocus } from './useRefetchOnFocus';

/** `incomingDraft`: text to put in the input, e.g. a link shared from TikTok (the route's `?draft=`). */
export function ChatScreen({ tripId, incomingDraft = '' }: { tripId: number; incomingDraft?: string }) {
  const { session } = useSession();
  const myId = session?.user.id ?? -1;
  const client = useQueryClient();
  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => endpoints.trip(tripId) });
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

  // "WeeVo AI is thinking…" while the assistant reads a message; gone after 20 s even if the end event is missed.
  const thinkingSince = useQuery<number | null>({ queryKey: thinkingKey(tripId), queryFn: () => null, staleTime: Infinity }).data ?? null;
  const [, tick] = useState(0);
  useEffect(() => {
    if (thinkingSince === null) return;
    const timer = setTimeout(() => tick(n => n + 1), THINKING_MAX_MS - (Date.now() - thinkingSince) + 50);
    return () => clearTimeout(timer);
  }, [thinkingSince]);
  const thinking = thinkingSince !== null && Date.now() - thinkingSince < THINKING_MAX_MS;

  const all = messages.data;
  // Newest first: the inverted list keeps the newest message at the bottom, next to the input.
  const rows = useMemo(() => (all ? chatRows(all, myId).reverse() : []), [all, myId]);
  const today = toIsoDate(new Date());
  const canLoadOlder = !noOlder && (all?.length ?? 0) >= PAGE_SIZE;

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={local.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={local.header}>
        <Back to={`/trip/${tripId}`} />
        <Title size="md" subtitle={trip.data ? `${trip.data.destination} • ${trip.data.member_count === 1 ? '1 member' : `${trip.data.member_count} members`}` : undefined}>Group chat</Title>
      </View>
      {/* The screen starts at the top of the window (no native header), so no extra keyboard offset. */}
      <KeyboardAvoidingView style={local.screen} behavior="padding" keyboardVerticalOffset={0}>
        {messages.isPending ? (
          <View style={local.center}><Muted>Loading messages…</Muted></View>
        ) : messages.isError && !all ? (
          <View style={local.center}>
            <ErrorText>{errorMessage(messages.error)}</ErrorText>
            <PillButton title="Try again" variant="outline" onPress={() => void messages.refetch()} />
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
            ListHeaderComponent={thinking ? <ThinkingBubble /> : undefined}
            ListFooterComponent={
              canLoadOlder ? (
                <View style={local.older}>
                  {older.isError && <ErrorText>{errorMessage(older.error)}</ErrorText>}
                  <PillButton
                    title="Older messages"
                    variant="soft"
                   
                    busy={older.isPending}
                    onPress={() => all?.[0] && older.mutate(all[0].id)}
                    style={local.olderButton}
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
              placeholderTextColor={colors.muted}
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
              {send.isPending ? <ActivityIndicator color={colors.ink} /> : <Icon name="send" size={20} />}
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
                <Pill tone="peach" icon={icons.play}>in feed</Pill>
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
const THINKING_MAX_MS = 20_000;

function ThinkingBubble() {
  return (
    <View style={local.thinking} accessibilityLiveRegion="polite">
      <Pill tone="lavender" icon={icons.sparkles}>WeeVo AI</Pill>
      <ActivityIndicator size="small" color={colors.accent} />
      <Text style={local.thinkingText}>is thinking…</Text>
    </View>
  );
}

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
      <Pill tone="lavender" icon={icons.sparkles}>WeeVo AI</Pill>
      <Text selectable style={local.cardText}>{message.text}</Text>
      {status === 'accepted' ? (
        <View style={local.cardButtons}>
          <Text style={local.started}>Poll started</Text>
          {pollId !== null && (
            <PillButton title="Open poll" variant="outline" onPress={() => router.push(`/trip/${tripId}/polls/${pollId}`)} style={local.cardButton} />
          )}
        </View>
      ) : (
        <>
          {(start.isError || dismiss.isError) && <ErrorText>{errorMessage(start.error ?? dismiss.error)}</ErrorText>}
          <View style={local.cardButtons}>
            <PillButton title="Not now" variant="outline" busy={dismiss.isPending} disabled={start.isPending} onPress={() => dismiss.mutate()} style={local.cardButton} />
            <PillButton title="Start poll" busy={start.isPending} disabled={dismiss.isPending} onPress={() => start.mutate()} style={local.cardButton} />
          </View>
        </>
      )}
    </View>
  );
}

const local = StyleSheet.create({
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  thinkingText: { color: colors.muted, fontSize: 14 },
  card: { alignSelf: 'stretch', backgroundColor: colors.card, borderColor: colors.rule, borderWidth: 1, borderRadius: layout.radius, padding: 16, gap: 10, marginVertical: 6 },
  cardText: { color: colors.ink, fontSize: 15, lineHeight: 22 },
  cardButtons: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardButton: { flex: 1 },
  started: { flex: 1, color: colors.ink, fontSize: 15, fontFamily: fonts.heading },
  dismissed: { alignSelf: 'center', color: colors.muted, fontSize: 13, marginVertical: 4 },
  screen: { flex: 1, backgroundColor: colors.paper },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: layout.gutter, paddingTop: 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.selected },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, gap: 12 },
  list: { paddingHorizontal: 16, paddingVertical: 12, gap: 6 },
  older: { paddingBottom: 8, gap: 6, alignItems: 'center' },
  olderButton: { alignSelf: 'center' },
  day: { alignSelf: 'center', color: colors.muted, fontSize: 12, fontWeight: '600', marginVertical: 8, backgroundColor: colors.notice,
    borderRadius: layout.pill, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 3 },
  bubbleWrap: { maxWidth: '82%', gap: 2 },
  mineWrap: { alignSelf: 'flex-end' },
  theirsWrap: { alignSelf: 'flex-start' },
  name: { color: colors.muted, fontSize: 12, fontWeight: '600', marginLeft: 14, marginTop: 6 },
  bubble: { borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10, gap: 4 },
  mine: { backgroundColor: colors.ink, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: colors.selected, borderBottomLeftRadius: 6 },
  text: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  mineText: { color: colors.paper },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  chip: { minHeight: 28, justifyContent: 'center' },
  time: { color: colors.muted, fontSize: 11 },
  mineTime: { color: colors.lavender },
  composer: { borderTopColor: colors.selected, borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6, gap: 4, backgroundColor: colors.paper },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 140,
    fontFamily: fonts.body,
    backgroundColor: colors.card,
    borderColor: colors.rule,
    borderWidth: 1.5,
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 12,
    color: colors.ink,
    fontSize: 15,
  },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, justifyContent: 'center', alignItems: 'center' },
  inactive: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  hint: { color: colors.muted, fontSize: 12, paddingHorizontal: 6 },
});
