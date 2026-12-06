import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, Share, StyleSheet, Text, View } from 'react-native';
import { endpoints, errorMessage, type TripDetail } from '../../../src/api';
import { formatDateRange } from '../../../src/dates';
import { BudgetCard } from '../../../src/features/budget/BudgetCard';
import { ChatCard } from '../../../src/features/chat/ChatCard';
import { DigestCard } from '../../../src/features/digest/DigestCard';
import { handleFeatureEvent } from '../../../src/features/events';
import { ExpensesCard } from '../../../src/features/expenses/ExpensesCard';
import { FeedCard } from '../../../src/features/feed/FeedCard';
import { InviteByPhoneCard } from '../../../src/features/invites/InviteByPhoneCard';
import { ItineraryCard } from '../../../src/features/itinerary/ItineraryCard';
import { OffersCard } from '../../../src/features/offers/OffersCard';
import { PollsCard } from '../../../src/features/polls/PollsCard';
import { SuggestionsCard } from '../../../src/features/suggestions/SuggestionsCard';
import { useTripLive } from '../../../src/live';
import { useSession } from '../../../src/session';
import { membersLabel } from '../../../src/text';
import { colors } from '../../../src/theme';
import { Button, Card, ErrorText, Heading, Muted, Notice, Screen } from '../../../src/ui';

export default function TripScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { session } = useSession();
  const queryClient = useQueryClient();
  const trip = useQuery({ queryKey: ['trip', id], queryFn: () => endpoints.trip(id) });
  const [notice, setNotice] = useState<string | null>(null);

  useTripLive(id, session?.token, event => {
    if (event.type === 'member_joined') {
      setNotice(`${String(event.name)} joined the trip.`);
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
    }
    // Prefix match: refetches the trip and every feature query keyed ['trip', id, ...].
    void queryClient.invalidateQueries({ queryKey: ['trip', id] });
    handleFeatureEvent(event, { tripId: id, queryClient, notify: setNotice });
  });

  if (trip.isPending) {
    return (
      <Screen>
        <Muted>Loading…</Muted>
      </Screen>
    );
  }
  if (trip.error) {
    return (
      <Screen>
        <ErrorText>{errorMessage(trip.error)}</ErrorText>
      </Screen>
    );
  }

  const data = trip.data;
  return (
    <Screen refreshControl={<RefreshControl refreshing={trip.isRefetching} onRefresh={() => void trip.refetch()} />}>
      <View style={local.header}>
        <Heading>{data.name}</Heading>
        <Muted>
          {data.destination} · {formatDateRange(data.start_date, data.end_date)}
        </Muted>
      </View>
      {notice && <Notice>{notice}</Notice>}
      <DigestCard trip={data} />
      <InviteCard trip={data} />
      <InviteByPhoneCard trip={data} />
      <Card>
        <Text style={local.cardTitle}>{membersLabel(data.member_count)}</Text>
        {data.members.map(member => (
          <Text key={member.id} style={local.member}>
            {member.name}
            {member.role === 'owner' ? ' · organizer' : ''}
            {member.id === session?.user.id ? ' (you)' : ''}
          </Text>
        ))}
      </Card>
      {/* One section per feature, each owned by its own folder in src/features/. */}
      <BudgetCard trip={data} />
      <SuggestionsCard trip={data} />
      <OffersCard tripId={data.id} />
      <ChatCard trip={data} />
      <FeedCard trip={data} />
      <PollsCard trip={data} />
      <ItineraryCard trip={data} />
      <ExpensesCard trip={data} />
    </Screen>
  );
}

function InviteCard({ trip }: { trip: TripDetail }) {
  const share = () =>
    Share.share({
      message: `Join us on our trip "${trip.name}"! Open the link ${trip.invite_url} or enter the code ${trip.invite_code}.`,
    });

  return (
    <Card>
      <Text style={local.cardTitle}>Invite your friends</Text>
      <Muted>Send them the link and they join with one tap. Or give them the code:</Muted>
      <Text selectable accessibilityLabel={`Code ${trip.invite_code.split('').join(' ')}`} style={local.code}>
        {trip.invite_code}
      </Text>
      <Button title="Send invitation" onPress={() => void share()} />
    </Card>
  );
}

const local = StyleSheet.create({
  header: { gap: 4 },
  cardTitle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  member: { color: colors.ink, fontSize: 16 },
  code: {
    color: colors.ink,
    backgroundColor: colors.accent,
    borderRadius: 12,
    overflow: 'hidden',
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: 6,
    textAlign: 'center',
    paddingVertical: 10,
    marginVertical: 4,
  },
});
