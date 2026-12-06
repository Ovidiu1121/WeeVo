import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Text } from '../../Typography';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { useSession } from '../../session';
import { colors, fonts } from '../../theme';
import { Back } from '../../TripChrome';
import { Badge, Button, Card, ErrorText, Heading, Muted, Screen } from '../../ui';
import { Chip } from '../expenses/Chip';
import { formatMoney, toCents } from '../expenses/money';
import { digestKey, markSeen, readDigest, type Digest } from './api';
import { sinceLabel, tomorrowChipLabel } from './digestText';

/** "What you missed": what happened since your last visit, at the top of the trip screen. Shown only when there's
 * news; it stays until you tap "Got it" (opening the trip doesn't count as having read it). */
export function DigestCard({ trip }: { trip: TripDetail }) {
  const userId = useSession().session?.user.id;
  return userId === undefined ? null : <Summary compact key={`${trip.id}-${userId}`} tripId={trip.id} userId={userId} />;
}

function digestSummary(data: Digest) {
  const parts: string[] = [];
  if (data.decisions.length) parts.push(`${data.decisions.length} new decision${data.decisions.length === 1 ? '' : 's'}`);
  if (data.open_polls.length) parts.push(`${data.open_polls.length} open vote${data.open_polls.length === 1 ? '' : 's'}`);
  if (data.counts.new_expenses) parts.push('a balance update');
  return parts.join(', ') || data.lines[0] || 'View trip updates';
}

function Summary({ tripId, userId, compact = false }: { tripId: number; userId: number; compact?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const client = useQueryClient();
  const key = digestKey(tripId, userId);
  const digest = useQuery({ queryKey: key, queryFn: () => readDigest(tripId), staleTime: 60_000 });
  const seen = useMutation({
    mutationFn: () => markSeen(tripId),
    onSuccess: () => {
      client.setQueryData<Digest>(key, old => (old ? { ...old, has_news: false } : old));
      void client.invalidateQueries({ queryKey: key, exact: true });
    },
  });

  const data = digest.data;
  if (compact) {
    const summary = data?.has_news ? digestSummary(data) : 'View trip updates';
    return <Pressable accessibilityRole="button" accessibilityLabel={`What you missed: ${summary}`} onPress={() => router.push(`/trip/${tripId}/digest`)}
      style={({ pressed }) => pressed && { opacity: 0.85 }}>
      <View style={styles.home}>
        <Image accessible={false} pointerEvents="none" resizeMode="stretch" source={require('../../../assets/weevo/wave.png')} style={styles.wave} />
        <View style={styles.homeHead}><Text style={styles.homeTitle}>What you missed</Text><Ionicons name="arrow-forward" size={26} color={colors.ink} accessible={false} /></View>
        <Text style={styles.homeText}>{summary}</Text>
      </View>
    </Pressable>;
  }
  if (digest.isError) return <ErrorText>{String(digest.error.message)}</ErrorText>;
  if (!data) return <Muted>Loading updates…</Muted>;
  if (!data.has_news) return <Card tone="peach"><Heading>What you missed</Heading><Muted>You’re up to date.</Muted></Card>;

  const owe = toCents(data.money.owe) > 0;
  const owed = toCents(data.money.owed_to_you) > 0;
  const tomorrow = data.tomorrow ? tomorrowChipLabel(data.tomorrow) : null;

  return (
    <View style={{gap: 16}} accessibilityLabel="What you missed">
      <View style={{alignItems: 'flex-end'}}><Badge tone="peach">{sinceLabel(data.since)}</Badge></View>
      <Pressable accessibilityRole="button" accessibilityState={{expanded}} style={{marginTop: 40}} onPress={() => setExpanded(!expanded)}><Card tone="peach"><Heading>What you missed</Heading>
        {expanded ? data.lines.map((line, index) => <Muted key={index}>{line}</Muted>) : <Muted>{digestSummary(data)}</Muted>}</Card></Pressable>
      <View style={{gap: 10}}>
        {(owe || owed) && <Pressable accessibilityRole="button" onPress={() => router.push(`/trip/${tripId}/expenses`)}><Card tone="lavender"><Text style={styles.first}>{owe ? `You owe ${formatMoney(data.money.owe)}` : `You get ${formatMoney(data.money.owed_to_you)}`}</Text></Card></Pressable>}
        {data.decisions.length > 0 && <Muted>Decisions made</Muted>}
        {data.decisions.map(item => <Pressable key={item.poll_id} onPress={() => router.push(`/trip/${tripId}/polls/${item.poll_id}`)}><Card><Text style={styles.first}>{item.winner_label ?? item.question}</Text><Muted>{item.question}</Muted></Card></Pressable>)}
        {data.open_polls.length > 0 && <Muted>Still open</Muted>}
        {data.open_polls.map(poll => <Pressable key={poll.poll_id} accessibilityRole="button" onPress={() => router.push(`/trip/${tripId}/polls/${poll.poll_id}`)}>
          <Card><Text style={styles.first}>{poll.question}</Text><Muted>Open vote</Muted></Card></Pressable>)}
        {tomorrow && <Chip label={tomorrow} onPress={() => router.push(`/trip/${tripId}/itinerary`)} />}
        {seen.isError && <ErrorText>{errorMessage(seen.error)}</ErrorText>}
        <Button title="Got it" busy={seen.isPending} onPress={() => seen.mutate()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The home card (design 01): peach, the squiggle in the top-right corner, a forward arrow.
  home: { overflow: 'hidden', backgroundColor: colors.peach, borderRadius: 24, paddingHorizontal: 20, paddingTop: 22, paddingBottom: 20, gap: 8, minHeight: 92 },
  wave: { position: 'absolute', top: 0, right: 0, width: 100, height: 30 },
  homeHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  homeTitle: { flex: 1, color: colors.ink, fontSize: 21, lineHeight: 28, fontFamily: fonts.heading },
  homeText: { color: colors.ink, fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: colors.card, borderColor: colors.ink, borderWidth: 1.5, borderRadius: 18, overflow: 'hidden' },
  header: { backgroundColor: colors.accent, paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  title: { color: colors.ink, fontSize: 20, fontFamily: fonts.heading, fontWeight: 'bold' },
  since: { color: colors.muted, fontSize: 14 },
  body: { padding: 16, gap: 10 },
  line: { color: colors.ink, fontSize: 16, lineHeight: 23 },
  first: { color: colors.ink, fontWeight: '700' },
});

export function DigestScreen() {
  const tripId = Number(useLocalSearchParams<{id:string}>().id);
  const userId = useSession().session?.user.id;
  return <Screen full><Stack.Screen options={{headerShown: false}} /><Back to={`/trip/${tripId}`} />
    {userId != null && <Summary tripId={tripId} userId={userId} />}</Screen>;
}
