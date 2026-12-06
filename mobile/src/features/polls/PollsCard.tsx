import { router } from 'expo-router';
import { useEffect } from 'react';
import { Text } from '../../Typography';
import { Pressable, StyleSheet, View } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { colors } from '../../theme';
import { Badge, Button, Card, ErrorText, Muted } from '../../ui';
import { useNow, usePolls, useVote } from './hooks';
import { setUpPollNotifications } from './notifications';
import type { Poll } from './api';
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

  const first = open[0];
  return (
    <Card>
      {first && <Pressable accessibilityRole="button" onPress={() => router.push(`/trip/${trip.id}/polls/${first.id}`)}>
        <View style={{flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6}}><Badge>{first.is_anonymous ? 'Anonymous vote' : 'Group vote'}</Badge><Badge tone="peach">{closesInText(first.deadline, now)}</Badge></View>
        <Text style={[local.title, {marginTop: 12}]}>{first.question}</Text>
      </Pressable>}
      {!first && <Text style={local.title}>Group votes</Text>}
      {polls.isPending && <Muted>Loading…</Muted>}
      {polls.error && <ErrorText>{errorMessage(polls.error)}</ErrorText>}
      {!first && polls.data && (
        <Muted>
          {openPollsText(open.length)}
          {nearest ? ` · ${closesInText(nearest, now)}` : '.'}
        </Muted>
      )}
      {!first && toCast !== '' && <Text style={local.toCast}>{toCast}</Text>}
      {first && <QuickVote key={first.id} poll={first} now={now} />}
      {!first && <View style={local.actions}>
        <Button title="View polls" variant="secondary" onPress={() => router.push(`/trip/${trip.id}/polls`)} />
        <Button title="New poll" onPress={() => router.push(`/trip/${trip.id}/polls/new`)} />
      </View>}
    </Card>
  );
}

const local = StyleSheet.create({
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  toCast: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});

function QuickVote({ poll, now }: {poll: Poll; now: number}) {
  const vote = useVote(poll.trip_id,poll.id);
  return <View style={{gap: 8}}>
    <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 8}}>
      {poll.options.slice(0,2).map(option => <View key={option.id} style={{flexGrow: 1, flexBasis: 110}}>
        <Button title={option.label} variant={poll.my_option_id === option.id ? 'primary' : 'secondary'}
          disabled={vote.isPending || Date.parse(poll.deadline) <= now} onPress={() => vote.mutate(option.id)} /></View>)}
    </View>
    {vote.error && <ErrorText>{errorMessage(vote.error)}</ErrorText>}
    <Pressable accessibilityRole="button" onPress={() => router.push(`/trip/${poll.trip_id}/polls`)}><Muted>View all polls →</Muted></Pressable>
  </View>;
}
