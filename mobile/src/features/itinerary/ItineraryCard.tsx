import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Text } from '../../Typography';
import { errorMessage, type TripDetail } from '../../api';
import { toIsoDate } from '../../dates';
import { icons, ListCard, PillButton, SectionCard, text } from '../../design';
import { ErrorText } from '../../ui';
import { itineraryKey, readItinerary } from './api';
import { clockOf, nextItem, planSummary, whenLabel } from './planText';

/** Itinerary section of the trip screen: how much is planned, what comes next, the way to the plan. */
export function ItineraryCard({ trip }: { trip: TripDetail }) {
  const plan = useQuery({ queryKey: itineraryKey(trip.id), queryFn: () => readItinerary(trip.id) });
  const now = new Date();
  const summary = plan.data ? planSummary(plan.data) : null;
  const next = plan.data ? nextItem(plan.data, toIsoDate(now), clockOf(now)) : null;

  return (
    <SectionCard icon={icons.calendar} title="Itinerary">
      {plan.isPending && <Text style={text.small}>Loading…</Text>}
      {plan.isError && <ErrorText>{errorMessage(plan.error)}</ErrorText>}
      {plan.data && !summary && (
        <Text style={text.body}>Nothing planned yet. Poll winners and clips from the feed end up here; you can also add things by hand.</Text>
      )}
      {summary && <Text style={text.body}>{summary}</Text>}
      {next && (
        <ListCard style={{ paddingVertical: 12 }}>
          <Text style={text.small}>Next up</Text>
          <Text style={text.strong}>{next.title}</Text>
          <Text style={text.body}>{whenLabel(next)}</Text>
        </ListCard>
      )}
      <PillButton title="View itinerary" onPress={() => router.push(`/trip/${trip.id}/itinerary`)} />
    </SectionCard>
  );
}
