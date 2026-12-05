import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { useSession } from '../../session';
import { colors, fonts } from '../../theme';
import { Button, ErrorText } from '../../ui';
import { Chip, chipRow } from '../expenses/Chip';
import { formatMoney, toCents } from '../expenses/money';
import { digestKey, markSeen, readDigest, type Digest } from './api';
import { pollChipLabel, sinceLabel, tomorrowChipLabel } from './digestText';

/** „Ce ai ratat": what happened since your last visit, at the top of the trip screen. Shown only when there's
 * news; it stays until you tap „Am înțeles" (opening the trip doesn't count as having read it). */
export function DigestCard({ trip }: { trip: TripDetail }) {
  const userId = useSession().session?.user.id;
  return userId === undefined ? null : <Summary key={`${trip.id}-${userId}`} tripId={trip.id} userId={userId} />;
}

function Summary({ tripId, userId }: { tripId: number; userId: number }) {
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
  if (!data?.has_news) return null; // loading, failed or nothing new: the trip screen stays as it was

  const owe = toCents(data.money.owe) > 0;
  const owed = toCents(data.money.owed_to_you) > 0;
  const tomorrow = data.tomorrow ? tomorrowChipLabel(data.tomorrow) : null;

  return (
    <View style={styles.card} accessibilityLabel="Ce ai ratat">
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Ce ai ratat</Text>
        <Text style={styles.since}>{sinceLabel(data.since)}</Text>
      </View>
      <View style={styles.body}>
        {data.lines.map((line, index) => (
          <Text key={index} style={[styles.line, index === 0 && styles.first]}>
            {line}
          </Text>
        ))}
        {(data.open_polls.length > 0 || owe || owed || tomorrow) && (
          <View style={chipRow}>
            {data.open_polls.map(poll => (
              <Chip
                key={poll.poll_id}
                label={pollChipLabel(poll.question)}
                accessibilityLabel={`Votează: ${poll.question}`}
                onPress={() => router.push(`/trip/${tripId}/polls/${poll.poll_id}`)}
              />
            ))}
            {owe && <Chip label={`Ai de dat ${formatMoney(data.money.owe)}`} onPress={() => router.push(`/trip/${tripId}/expenses`)} />}
            {owed && <Chip label={`Primești ${formatMoney(data.money.owed_to_you)}`} onPress={() => router.push(`/trip/${tripId}/expenses`)} />}
            {tomorrow && <Chip label={tomorrow} onPress={() => router.push(`/trip/${tripId}/itinerary`)} />}
          </View>
        )}
        {seen.isError && <ErrorText>{errorMessage(seen.error)}</ErrorText>}
        <Button title="Am înțeles" busy={seen.isPending} onPress={() => seen.mutate()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.ink, borderWidth: 1.5, borderRadius: 18, overflow: 'hidden' },
  header: { backgroundColor: colors.accent, paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  title: { color: colors.ink, fontSize: 24, fontFamily: fonts.heading, fontWeight: 'bold' },
  since: { color: colors.muted, fontSize: 14 },
  body: { padding: 16, gap: 10 },
  line: { color: colors.ink, fontSize: 16, lineHeight: 23 },
  first: { fontWeight: '700' },
});
