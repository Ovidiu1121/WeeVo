import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '../../api';
import { Avatar, Icon, IconCircle, icons, ListCard, Pill, PillButton, ScreenHeader, SectionLabel, text } from '../../design';
import { useSession } from '../../session';
import { colors, fonts } from '../../theme';
import { Text } from '../../Typography';
import { Card, ErrorText, Screen } from '../../ui';
import { expensesKey, readExpenses, type ExpensesOverview } from '../expenses/api';
import { formatMoney, toCents } from '../expenses/money';
import { usePolls } from '../polls/hooks';
import { timeLeftText } from '../polls/rules';
import { digestKey, markSeen, readDigest, type Digest } from './api';
import { awayLabel, digestSummary, tomorrowChipLabel } from './digestText';

// "What you missed" (design 06): what happened since your last visit. It stays until you tap "Got it"
// (opening the trip doesn't count as having read it).

/** The check of a decision that was made (design 06 uses green for "done"; not a theme colour yet). */
const DONE_GREEN = colors.success;

function Summary({ tripId, userId }: { tripId: number; userId: number }) {
  const [expanded, setExpanded] = useState(false);
  const client = useQueryClient();
  const key = digestKey(tripId, userId);
  const digest = useQuery({ queryKey: key, queryFn: () => readDigest(tripId), staleTime: 60_000 });
  const seen = useMutation({
    mutationFn: () => markSeen(tripId),
    onSuccess: () => {
      client.setQueryData<Digest>(key, old => (old ? { ...old, has_news: false } : old));
      void client.invalidateQueries({ queryKey: key, exact: true });
    },
  });
  // Real names for the money card and the anonymity of the open votes, from what the trip already loads.
  const owesSomething = digest.data ? toCents(digest.data.money.owe) > 0 || toCents(digest.data.money.owed_to_you) > 0 : false;
  const expenses = useQuery({ queryKey: expensesKey(tripId), queryFn: () => readExpenses(tripId), enabled: owesSomething });
  const polls = usePolls(tripId);

  const data = digest.data;
  const away = data ? awayLabel(data.since) : null;
  const header = <ScreenHeader back={`/trip/${tripId}`} right={away && <Pill tone="peach">{away}</Pill>} />;

  if (digest.isError && !data) return <>{header}<ErrorText>{errorMessage(digest.error)}</ErrorText></>;
  if (!data) return <>{header}<Text style={text.small}>Loading updates…</Text></>;
  if (!data.has_news) {
    return (
      <>
        {header}
        <View style={local.top}>
          <Card tone="peach">
            <Text accessibilityRole="header" style={local.title}>What you missed</Text>
            <Text style={text.body}>You’re up to date.</Text>
          </Card>
        </View>
      </>
    );
  }

  const owe = toCents(data.money.owe) > 0;
  const owed = toCents(data.money.owed_to_you) > 0;
  const tomorrow = data.tomorrow ? tomorrowChipLabel(data.tomorrow) : null;
  const money = owe || owed ? moneyLine(owe, data, expenses.data?.settlements ?? [], userId) : null;
  const now = Date.now();

  return (
    <>
      {header}
      <View style={local.top} accessibilityLabel="What you missed">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityHint={expanded ? 'Shows the short summary' : 'Shows every update'}
          onPress={() => setExpanded(!expanded)}
        >
          <Card tone="peach">
            <Text accessibilityRole="header" style={local.title}>What you missed</Text>
            {expanded ? (
              data.lines.map((line, index) => <Text key={index} style={text.body}>{line}</Text>)
            ) : (
              <Text style={text.body}>{digestSummary(data)}</Text>
            )}
            {data.lines.length > 0 && <Text style={local.more}>{expanded ? 'Show less' : 'See all updates'}</Text>}
          </Card>
        </Pressable>

        {money && (
          <Pressable accessibilityRole="button" accessibilityLabel={`${money.title}. ${money.detail}`} onPress={() => router.push(`/trip/${tripId}/expenses`)}>
            <View style={local.money}>
              {money.person ? <Avatar name={money.person} size={44} /> : <IconCircle icon={icons.wallet} size={44} />}
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={local.rowTitle}>{money.title}</Text>
                <Text style={text.body}>{money.detail}</Text>
              </View>
              <Icon name={icons.money} size={24} />
            </View>
          </Pressable>
        )}

        {data.decisions.length > 0 && <SectionLabel>Decisions made</SectionLabel>}
        {data.decisions.map(item => (
          <ListCard key={item.poll_id} label={item.winner_label ? `${item.winner_label}. ${item.question}` : item.question}
            onPress={() => router.push(`/trip/${tripId}/polls/${item.poll_id}`)} style={local.row}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={local.rowTitle}>{item.winner_label ?? item.question}</Text>
              <Text style={text.body}>{item.winner_label ? item.question : 'Closed without a winner'}</Text>
            </View>
            {item.winner_label && <Icon name={icons.check} size={26} color={DONE_GREEN} />}
          </ListCard>
        ))}

        {data.open_polls.length > 0 && <SectionLabel>Still open</SectionLabel>}
        {data.open_polls.map(poll => {
          const anonymous = polls.data?.find(item => item.id === poll.poll_id)?.is_anonymous;
          const left = Date.parse(poll.deadline) - now;
          return (
            <ListCard key={poll.poll_id} label={`${poll.question}. Waiting for your vote.`}
              onPress={() => router.push(`/trip/${tripId}/polls/${poll.poll_id}`)} style={local.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={local.rowTitle}>{poll.question}</Text>
                <Text style={text.body}>
                  {anonymous === undefined ? 'Waiting for your vote' : anonymous ? 'Anonymous vote' : 'Public vote'}
                </Text>
              </View>
              {left > 0 && <Pill tone="peach">{timeLeftText(left)}</Pill>}
            </ListCard>
          );
        })}

        {tomorrow && (
          <>
            <SectionLabel>Tomorrow</SectionLabel>
            <ListCard label={tomorrow} onPress={() => router.push(`/trip/${tripId}/itinerary`)} style={local.row}>
              <Icon name={icons.calendar} size={22} />
              <Text style={[local.rowTitle, { flex: 1 }]}>{tomorrow.replace(/^Tomorrow: /, '')}</Text>
              <Icon name={icons.forward} size={18} />
            </ListCard>
          </>
        )}
      </View>

      <View style={local.spacer} />
      {seen.isError && <ErrorText>{errorMessage(seen.error)}</ErrorText>}
      <PillButton title="Got it" icon="checkmark" size="lg" busy={seen.isPending} onPress={() => seen.mutate()} />
    </>
  );
}

type Settlement = ExpensesOverview['settlements'][number];

/** "You owe Andrei 120 lei" when exactly one person is involved, otherwise the total with the names under it. */
function moneyLine(owe: boolean, data: Digest, settlements: Settlement[], userId: number) {
  const mine = settlements.filter(item => (owe ? item.from.id : item.to.id) === userId);
  const names = mine.map(item => (owe ? item.to.name : item.from.name));
  if (mine.length === 1) {
    const amount = formatMoney(mine[0].amount_ron);
    return {
      person: names[0],
      title: owe ? `You owe ${names[0]} ${amount}` : `${names[0]} owes you ${amount}`,
      detail: 'See who owes whom',
    };
  }
  return {
    person: null,
    title: owe ? `You owe ${formatMoney(data.money.owe)}` : `You get back ${formatMoney(data.money.owed_to_you)}`,
    detail: names.length ? `${owe ? 'To' : 'From'} ${names.join(', ')}` : 'See who owes whom',
  };
}

export function DigestScreen() {
  const tripId = Number(useLocalSearchParams<{ id: string }>().id);
  const userId = useSession().session?.user.id;
  return (
    <Screen full>
      <Stack.Screen options={{ headerShown: false }} />
      {userId != null ? <Summary key={`${tripId}-${userId}`} tripId={tripId} userId={userId} /> : <ScreenHeader back={`/trip/${tripId}`} />}
    </Screen>
  );
}

const local = StyleSheet.create({
  top: { gap: 12, marginTop: '16%' },
  title: { color: colors.ink, fontSize: 26, lineHeight: 34, fontFamily: fonts.heading },
  more: { color: colors.ink, fontSize: 13, fontWeight: '600', textDecorationLine: 'underline', marginTop: 4 },
  money: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.lavender, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  spacer: { flexGrow: 1, minHeight: 16 },
});
