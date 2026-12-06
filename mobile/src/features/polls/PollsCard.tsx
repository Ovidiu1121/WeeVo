import { router } from 'expo-router';
import { useEffect } from 'react';
import { Text } from '../../Typography';
import { Pressable, StyleSheet, View } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { Icon, icons, Pill, PillButton, text } from '../../design';
import { colors, fonts, layout } from '../../theme';
import { ErrorText } from '../../ui';
import { useNow, usePolls, useVote } from './hooks';
import { setUpPollNotifications } from './notifications';
import type { Poll } from './api';
import { closesInText, nearestOpenDeadline, openPollsText, timeLeftText, votesToCastText } from './rules';

/** The vote card of the trip home: the open poll that closes first, with its options as quick-vote buttons;
 * with no open poll, how many votes there are and the way to start one. */
export function PollsCard({ trip }: { trip: TripDetail }) {
  const polls = usePolls(trip.id);
  const now = useNow(30_000);

  // While the trip screen is open, reminders show as notifications and a tap opens the poll.
  useEffect(() => setUpPollNotifications(), []);

  const open = polls.data?.filter(poll => poll.status === 'open') ?? [];
  const nearest = nearestOpenDeadline(open);
  const toCast = votesToCastText(open.filter(poll => poll.my_option_id === null).length);
  const first = open.find(poll => poll.deadline === nearest);

  if (first) return <QuickVote key={first.id} poll={first} now={now} />;
  return (
    <View style={local.card}>
      <Text style={local.label}>Group votes</Text>
      {polls.isPending && <Text style={text.small}>Loading…</Text>}
      {polls.error && <ErrorText>{errorMessage(polls.error)}</ErrorText>}
      {polls.data && (
        <Text style={local.question}>
          {openPollsText(open.length)}
          {nearest ? ` · ${closesInText(nearest, now)}` : ''}
        </Text>
      )}
      {toCast !== '' && <Text style={text.body}>{toCast}</Text>}
      <View style={local.buttons}>
        <PillButton title="View polls" variant="outline" onPress={() => router.push(`/trip/${trip.id}/polls`)} style={local.button} />
        <PillButton title="New poll" icon={icons.add} onPress={() => router.push(`/trip/${trip.id}/polls/new`)} style={local.button} />
      </View>
    </View>
  );
}

function QuickVote({ poll, now }: { poll: Poll; now: number }) {
  const vote = useVote(poll.trip_id, poll.id);
  const left = Date.parse(poll.deadline) - now;
  const closed = left <= 0;
  const shown = poll.options.slice(0, 2);
  const more = poll.options.length - shown.length;
  const openPoll = () => router.push(`/trip/${poll.trip_id}/polls/${poll.id}`);
  return (
    <View style={local.card}>
      <View style={local.head}>
        <View style={local.labelRow}>
          {poll.is_anonymous && <Icon name={icons.lock} size={14} />}
          <Text style={local.label}>{poll.is_anonymous ? 'Anonymous Vote' : 'Group vote'}</Text>
        </View>
        <Pill tone="peach" style={local.timePill}>{closed ? 'Closing now' : `${timeLeftText(left)} left`}</Pill>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open the poll: ${poll.question}`} onPress={openPoll}
        style={({ pressed }) => [{ minHeight: 44, justifyContent: 'center' }, pressed && { opacity: 0.8 }]}>
        <Text style={local.question}>{poll.question}</Text>
      </Pressable>
      <View style={local.buttons}>
        {shown.map(option => (
          <PillButton key={option.id} title={option.label} variant={poll.my_option_id === option.id ? 'primary' : 'outline'}
            disabled={vote.isPending || closed} onPress={() => vote.mutate(option.id)} style={local.button} />
        ))}
      </View>
      {vote.error && <ErrorText>{errorMessage(vote.error)}</ErrorText>}
      <Pressable accessibilityRole="button" onPress={more > 0 ? openPoll : () => router.push(`/trip/${poll.trip_id}/polls`)}
        style={local.link}>
        <Text style={local.linkText}>{more > 0 ? `${more} more option${more === 1 ? '' : 's'} in the poll` : 'View all polls'}</Text>
        <Icon name={icons.forward} size={16} />
      </Pressable>
    </View>
  );
}

const local = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.rule, borderWidth: 1, borderRadius: layout.radius, padding: 20, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  timePill: { paddingVertical: 6, paddingHorizontal: 14 },
  question: { color: colors.ink, fontFamily: fonts.heading, fontSize: 18, lineHeight: 25 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  button: { flexGrow: 1, flexBasis: 120 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
  linkText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
