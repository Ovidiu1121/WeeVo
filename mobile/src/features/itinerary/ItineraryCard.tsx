import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Text } from '../../Typography';
import { StyleSheet } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { toIsoDate } from '../../dates';
import { colors } from '../../theme';
import { Button, Card, ErrorText, Muted } from '../../ui';
import { itineraryKey, readItinerary } from './api';
import { clockOf, nextItem, planSummary, whenLabel } from './planText';

/** Itinerary section of the trip screen: how much is planned, what comes next, the way to the plan. */
export function ItineraryCard({ trip }: { trip: TripDetail }) {
  const plan = useQuery({ queryKey: itineraryKey(trip.id), queryFn: () => readItinerary(trip.id) });
  const now = new Date();
  const summary = plan.data ? planSummary(plan.data) : null;
  const next = plan.data ? nextItem(plan.data, toIsoDate(now), clockOf(now)) : null;

  return (
    <Card>
      <Text accessibilityRole="header" style={local.title}>Itinerary</Text>
      {plan.isPending && <Muted>Loading…</Muted>}
      {plan.isError && <ErrorText>{errorMessage(plan.error)}</ErrorText>}
      {plan.data && !summary && (
        <Muted>Nothing planned yet. Poll winners and clips from the feed end up here; you can also add things by hand.</Muted>
      )}
      {summary && <Text style={local.summary}>{summary}</Text>}
      {next && (
        <Text style={local.next}>
          Next up: <Text style={local.nextTitle}>{next.title}</Text> · {whenLabel(next)}
        </Text>
      )}
      <Button title="View itinerary" onPress={() => router.push(`/trip/${trip.id}/itinerary`)} />
    </Card>
  );
}

const local = StyleSheet.create({
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  summary: { color: colors.ink, fontSize: 16 },
  next: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  nextTitle: { fontWeight: '700' },
});
