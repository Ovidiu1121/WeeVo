import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Text } from '../../Typography';
import { Pressable, StyleSheet, View } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { Icon, icons, Pill, text } from '../../design';
import { useSession } from '../../session';
import { colors, fonts, layout } from '../../theme';
import { readStatus, statusKey } from '../budget/api';
import { notReadyText } from './suggestionText';

/** The blush „AI Suggestions" card of the trip home; a tap opens the suggestions. Reads the budget status the budget
 * tile already keeps live (same query), so opening the trip never asks the AI for anything. */
function Section({ tripId, userId }: { tripId: number; userId: number }) {
  const status = useQuery({ queryKey: statusKey(tripId, userId), queryFn: () => readStatus(tripId) });
  const data = status.data;
  const ready = data !== undefined && data.set_count >= data.min_group;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel="AI Suggestions" onPress={() => router.push(`/trip/${tripId}/suggestions`)}
      style={({ pressed }) => [local.card, pressed && { opacity: 0.85 }]}>
      <View style={local.head}>
        <Text accessibilityRole="header" style={local.title}>AI Suggestions</Text>
        <Icon name={icons.sparkles} size={20} />
      </View>
      {status.isError && <Text style={[text.small, { color: colors.danger }]}>{errorMessage(status.error)}</Text>}
      {data && !ready && <Text style={text.body}>{notReadyText(data.set_count, data.member_count)}</Text>}
      {ready && (
        <>
          <Text style={text.body}>Stays, activities and places to eat that everyone can afford.</Text>
          {data.range && <Pill tone="card" style={{ paddingVertical: 6 }}>All fit {data.range.label}</Pill>}
        </>
      )}
    </Pressable>
  );
}

export function SuggestionsCard({ trip }: { trip: TripDetail }) {
  const { session } = useSession();
  return session ? <Section key={`${trip.id}-${session.user.id}`} tripId={trip.id} userId={session.user.id} /> : null;
}

const local = StyleSheet.create({
  card: { backgroundColor: colors.blush, borderColor: colors.rule, borderWidth: 1, borderRadius: layout.radius, paddingHorizontal: 18, paddingVertical: 16, gap: 8, minHeight: 56 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1, color: colors.ink, fontFamily: fonts.heading, fontSize: 16, lineHeight: 22 },
});
