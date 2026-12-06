import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Text } from '../../Typography';
import { StyleSheet } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';
import { Button, Card, ErrorText, Muted } from '../../ui';
import { readStatus, statusKey } from '../budget/api';
import { notReadyText } from './suggestionText';

/** This feature's section of the trip screen. Reads the budget status the budget card already
 * keeps live (same query), so opening the trip never asks the AI for anything. */
function Section({ tripId, userId }: { tripId: number; userId: number }) {
  const status = useQuery({ queryKey: statusKey(tripId, userId), queryFn: () => readStatus(tripId) });
  const data = status.data;
  const ready = data !== undefined && data.set_count >= data.min_group;

  return (
    <Card>
      <Text accessibilityRole="header" style={local.title}>Suggestions within the group budget</Text>
      {status.isPending && <Muted>Loading…</Muted>}
      {status.isError && <ErrorText>{errorMessage(status.error)}</ErrorText>}
      {data && !ready && <Muted>{notReadyText(data.set_count, data.member_count)}</Muted>}
      {ready && (
        <>
          {data.range && <Text style={local.range}>All fit {data.range.label}</Text>}
          <Muted>Stays, activities and places to eat that everyone can afford.</Muted>
          <Button title="View suggestions" onPress={() => router.push(`/trip/${tripId}/suggestions`)} />
        </>
      )}
    </Card>
  );
}

export function SuggestionsCard({ trip }: { trip: TripDetail }) {
  const { session } = useSession();
  return session ? <Section key={`${trip.id}-${session.user.id}`} tripId={trip.id} userId={session.user.id} /> : null;
}

const local = StyleSheet.create({
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  range: { color: colors.ink, fontSize: 16, fontWeight: '600' },
});
