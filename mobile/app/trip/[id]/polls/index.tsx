import { router, Stack, useLocalSearchParams } from 'expo-router';
import { RefreshControl } from 'react-native';
import { errorMessage } from '../../../../src/api';
import { PollRow, SectionTitle } from '../../../../src/features/polls/components';
import { useNow, usePolls } from '../../../../src/features/polls/hooks';
import { Button, ErrorText, Muted, Screen } from '../../../../src/ui';

/** The trip's polls: open ones first (nearest deadline first), then closed ones with the outcome. */
export default function PollsScreen() {
  const tripId = Number(useLocalSearchParams<{ id: string }>().id);
  const polls = usePolls(tripId);
  const now = useNow(15_000);
  const open = polls.data?.filter(poll => poll.status === 'open') ?? [];
  const closed = polls.data?.filter(poll => poll.status === 'closed') ?? [];

  return (
    <Screen refreshControl={<RefreshControl refreshing={polls.isRefetching} onRefresh={() => void polls.refetch()} />}>
      <Stack.Screen options={{ title: 'Voturi' }} />
      <Button title="Vot nou" onPress={() => router.push(`/trip/${tripId}/polls/new`)} />
      {polls.isPending && <Muted>Se încarcă…</Muted>}
      {polls.error && <ErrorText>{errorMessage(polls.error)}</ErrorText>}
      {polls.data?.length === 0 && (
        <Muted>Încă nu e niciun vot. Pune o întrebare grupului: se închide singur la termen.</Muted>
      )}
      {open.length > 0 && <SectionTitle>Deschise</SectionTitle>}
      {open.map(poll => (
        <PollRow key={poll.id} poll={poll} now={now} onPress={() => router.push(`/trip/${tripId}/polls/${poll.id}`)} />
      ))}
      {closed.length > 0 && <SectionTitle>Închise</SectionTitle>}
      {closed.map(poll => (
        <PollRow key={poll.id} poll={poll} now={now} onPress={() => router.push(`/trip/${tripId}/polls/${poll.id}`)} />
      ))}
    </Screen>
  );
}
