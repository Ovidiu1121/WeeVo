import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { colors } from '../../theme';
import { Button, Card, ErrorText, Muted } from '../../ui';
import { useNow, usePolls } from './hooks';
import { setUpPollNotifications } from './notifications';
import { closesInText, nearestOpenDeadline, openPollsText, votesToCastText } from './rules';

/** The polls section of the trip screen: how many votes are open and when the next one closes. */
export function PollsCard({ trip }: { trip: TripDetail }) {
  const polls = usePolls(trip.id);
  const now = useNow(30_000);

  // While the trip screen is open, reminders show as notifications and a tap opens the poll.
  useEffect(() => setUpPollNotifications(), []);

  const open = polls.data?.filter(poll => poll.status === 'open') ?? [];
  const nearest = nearestOpenDeadline(open);
  const toCast = votesToCastText(open.filter(poll => poll.my_option_id === null).length);

  return (
    <Card>
      <Text accessibilityRole="header" style={local.title}>
        Voturi
      </Text>
      {polls.isPending && <Muted>Se încarcă…</Muted>}
      {polls.error && <ErrorText>{errorMessage(polls.error)}</ErrorText>}
      {polls.data && (
        <Muted>
          {openPollsText(open.length)}
          {nearest ? ` · ${closesInText(nearest, now)}` : '.'}
        </Muted>
      )}
      {toCast !== '' && <Text style={local.toCast}>{toCast}</Text>}
      <View style={local.actions}>
        <Button title="Vezi voturile" variant="secondary" onPress={() => router.push(`/trip/${trip.id}/polls`)} />
        <Button title="Vot nou" onPress={() => router.push(`/trip/${trip.id}/polls/new`)} />
      </View>
    </Card>
  );
}

const local = StyleSheet.create({
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  toCast: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  actions: { gap: 10, marginTop: 4 },
});
