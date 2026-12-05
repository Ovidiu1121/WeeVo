import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { endpoints, errorMessage, type TripSummary } from '../src/api';
import { formatDateRange } from '../src/dates';
import { useSession } from '../src/session';
import { membersLabel } from '../src/text';
import { colors } from '../src/theme';
import { Button, Card, ErrorText, Heading, Muted, Screen } from '../src/ui';

export default function MyTrips() {
  const { session } = useSession();
  const trips = useQuery({ queryKey: ['trips'], queryFn: endpoints.myTrips });

  return (
    <Screen refreshControl={<RefreshControl refreshing={trips.isRefetching} onRefresh={() => void trips.refetch()} />}>
      <Heading>Salut, {session?.user.name}!</Heading>
      {trips.isPending && <Muted>Se încarcă…</Muted>}
      {trips.error && <ErrorText>{errorMessage(trips.error)}</ErrorText>}
      {trips.data?.length === 0 && (
        <Muted>Încă n-ai nicio excursie. Creează una sau intră cu codul primit de la prieteni.</Muted>
      )}
      {trips.data?.map(trip => <TripRow key={trip.id} trip={trip} />)}
      <View style={local.actions}>
        <Button title="Excursie nouă" onPress={() => router.push('/new-trip')} />
        <Button title="Am un cod de invitație" variant="secondary" onPress={() => router.push('/join')} />
      </View>
    </Screen>
  );
}

function TripRow({ trip }: { trip: TripSummary }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Deschide excursia ${trip.name}`}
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
          {trip.role === 'owner' ? ' · organizezi tu' : ''}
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
