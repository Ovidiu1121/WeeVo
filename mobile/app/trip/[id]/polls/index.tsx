import { router, Stack, useLocalSearchParams } from 'expo-router';
import { RefreshControl } from 'react-native';
import { errorMessage } from '../../../../src/api';
import { icons, InfoPanel, Pill, PillButton, ScreenHeader, SectionLabel, Title } from '../../../../src/design';
import { PollRow } from '../../../../src/features/polls/components';
import { useNow, usePolls } from '../../../../src/features/polls/hooks';
import { openPollsText } from '../../../../src/features/polls/rules';
import { ErrorText, Muted, Screen } from '../../../../src/ui';

/** The trip's polls: open ones first (nearest deadline first), then closed ones with the outcome. */
export default function PollsScreen() {
  const tripId = Number(useLocalSearchParams<{ id: string }>().id);
  const polls = usePolls(tripId);
  const now = useNow(15_000);
  const open = polls.data?.filter(poll => poll.status === 'open') ?? [];
  const closed = polls.data?.filter(poll => poll.status === 'closed') ?? [];

  return (
    <Screen full refreshControl={<RefreshControl refreshing={polls.isRefetching} onRefresh={() => void polls.refetch()} />}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader back={`/trip/${tripId}`} right={polls.data && <Pill tone="peach" icon={icons.clock}>{openPollsText(open.length)}</Pill>} />
      <Title subtitle="Everyone votes, the deadline decides. Only the votes cast count.">Group votes</Title>
      <PillButton title="New poll" icon={icons.add} size="lg" onPress={() => router.push(`/trip/${tripId}/polls/new`)} />
      {polls.isPending && <Muted>Loading…</Muted>}
      {polls.error && <ErrorText>{errorMessage(polls.error)}</ErrorText>}
      {polls.data?.length === 0 && (
        <InfoPanel icon={icons.info}>No polls yet. Ask the group a question: it closes by itself at the deadline.</InfoPanel>
      )}
      {open.length > 0 && <SectionLabel>Still open</SectionLabel>}
      {open.map(poll => (
        <PollRow key={poll.id} poll={poll} now={now} onPress={() => router.push(`/trip/${tripId}/polls/${poll.id}`)} />
      ))}
      {closed.length > 0 && <SectionLabel>Closed</SectionLabel>}
      {closed.map(poll => (
        <PollRow key={poll.id} poll={poll} now={now} onPress={() => router.push(`/trip/${tripId}/polls/${poll.id}`)} />
      ))}
    </Screen>
  );
}
