import { useQuery } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { Text } from '../src/Typography';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { endpoints, errorMessage, type TripSummary } from '../src/api';
import { formatDateRange } from '../src/dates';
import { Icon, icons, ListCard, Pill, PillButton, SectionLabel, Title, text } from '../src/design';
import { AddPhoneCard } from '../src/features/invites/AddPhoneCard';
import { InvitesSection } from '../src/features/invites/InvitesSection';
import { useSession } from '../src/session';
import { membersLabel } from '../src/text';
import { colors, fonts } from '../src/theme';
import { Brand, ErrorText, Screen } from '../src/ui';

export default function MyTrips() {
  const { session } = useSession();
  const trips = useQuery({ queryKey: ['trips'], queryFn: endpoints.myTrips });

  return (
    <Screen full refreshControl={<RefreshControl refreshing={trips.isRefetching} onRefresh={() => void trips.refetch()} />}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={local.header}>
        <Brand />
        <Pill icon={icons.lock}>Private trips</Pill>
      </View>
      <View style={{ marginTop: 8 }}>
        <Title size="xl" subtitle="Your group trips, in one place.">{session?.user.name ? `Hi, ${session.user.name}!` : 'My trips'}</Title>
      </View>
      <InvitesSection />
      <AddPhoneCard />
      <SectionLabel>My trips</SectionLabel>
      {trips.isPending && <Text style={text.small}>Loading…</Text>}
      {trips.error && <ErrorText>{errorMessage(trips.error)}</ErrorText>}
      {trips.data?.length === 0 && (
        <Text style={text.body}>You have no trips yet. Create one or join with the code from your friends.</Text>
      )}
      {trips.data?.map(trip => <TripRow key={trip.id} trip={trip} />)}
      <View style={local.actions}>
        <PillButton title="New trip" icon={icons.add} size="lg" onPress={() => router.push('/new-trip')} />
        <PillButton title="I have an invite code" variant="outline" size="lg" onPress={() => router.push('/join')} />
      </View>
    </Screen>
  );
}

function TripRow({ trip }: { trip: TripSummary }) {
  return (
    <ListCard label={`Open trip ${trip.name}`} onPress={() => router.push(`/trip/${trip.id}`)} style={local.trip}>
      <View style={local.tripHead}>
        <Text style={local.name}>{trip.name}</Text>
        <Icon name={icons.forward} size={20} />
      </View>
      <Text style={text.body}>{trip.destination} • {formatDateRange(trip.start_date, trip.end_date)}</Text>
      <View style={local.pills}>
        <Pill tone="lavender">{membersLabel(trip.member_count)}</Pill>
        {trip.role === 'owner' && <Pill tone="peach">You organize</Pill>}
      </View>
    </ListCard>
  );
}

const local = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  actions: { gap: 10, marginTop: 8 },
  trip: { gap: 8 },
  tripHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  name: { flex: 1, color: colors.ink, fontFamily: fonts.heading, fontSize: 19, lineHeight: 25 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
});
