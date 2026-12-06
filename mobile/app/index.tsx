import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Text } from '../src/Typography';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { endpoints, errorMessage, type TripSummary } from '../src/api';
import { formatDateRange } from '../src/dates';
import { AddPhoneCard } from '../src/features/invites/AddPhoneCard';
import { InvitesSection } from '../src/features/invites/InvitesSection';
import { useSession } from '../src/session';
import { membersLabel } from '../src/text';
import { colors } from '../src/theme';
import { Brand, Button, Card, ErrorText, Heading, Muted, Screen } from '../src/ui';

export default function MyTrips() {
  const { session } = useSession();
  const trips = useQuery({ queryKey: ['trips'], queryFn: endpoints.myTrips });

  return (
    <Screen refreshControl={<RefreshControl refreshing={trips.isRefetching} onRefresh={() => void trips.refetch()} />}>
      <Brand />
      <Heading>Hi, {session?.user.name}!</Heading>
      <InvitesSection />
      <AddPhoneCard />
      {trips.isPending && <Muted>Loading…</Muted>}
      {trips.error && <ErrorText>{errorMessage(trips.error)}</ErrorText>}
      {trips.data?.length === 0 && (
        <Muted>You have no trips yet. Create one or join with the code from your friends.</Muted>
      )}
      {trips.data?.map(trip => <TripRow key={trip.id} trip={trip} />)}
      <View style={local.actions}>
        <Button title="New trip" onPress={() => router.push('/new-trip')} />
        <Button title="I have an invite code" variant="secondary" onPress={() => router.push('/join')} />
      </View>
    </Screen>
  );
}

function TripRow({ trip }: { trip: TripSummary }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open trip ${trip.name}`}
      onPress={() => router.push(`/trip/${trip.id}`)}
      style={({ pressed }) => pressed && local.pressed}
    >
      <Card>
        <Text style={local.name}>{trip.name}</Text>
        <Muted>
          {trip.destination} · {formatDateRange(trip.start_date, trip.end_date)}
        </Muted>
        <Muted>
          {membersLabel(trip.member_count)}
          {trip.role === 'owner' ? ' · you organize' : ''}
        </Muted>
      </Card>
    </Pressable>
  );
}

const local = StyleSheet.create({
  actions: { gap: 10, marginTop: 8 },
  name: { color: colors.ink, fontSize: 19, fontWeight: '700' },
  pressed: { opacity: 0.8 },
});
