import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../../../../src/api';
import { OptionRow, SectionTitle, Tag } from '../../../../src/features/polls/components';
import { useAddOption, useNow, usePoll, useVote } from '../../../../src/features/polls/hooks';
import {
  countdownText,
  kindLabel,
  labelKey,
  outcomeText,
  remindersText,
  resultsMode,
  voteButtonTitle,
  votedSummary,
} from '../../../../src/features/polls/rules';
import { colors, fonts } from '../../../../src/theme';
import { Button, Card, ErrorText, Field, Muted, Notice, Screen } from '../../../../src/ui';

/** One poll: vote or change your vote until the deadline, see what the group may see, add options. */
export default function PollScreen() {
  const params = useLocalSearchParams<{ id: string; pollId: string }>();
  const tripId = Number(params.id);
  const pollId = Number(params.pollId);
  const poll = usePoll(tripId, pollId);
  const vote = useVote(tripId, pollId);
  const addOption = useAddOption(tripId, pollId);
  const open = poll.data?.status === 'open';
  const now = useNow(open ? 1_000 : null);

  const [selected, setSelected] = useState<number | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [optionProblem, setOptionProblem] = useState<string | null>(null);

  if (poll.isPending) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Poll' }} />
        <Muted>Loading…</Muted>
      </Screen>
    );
  }
  if (poll.error) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Poll' }} />
        <ErrorText>{errorMessage(poll.error)}</ErrorText>
      </Screen>
    );
  }

  const data = poll.data;
  const msLeft = Date.parse(data.deadline) - now;
  const canVote = open && msLeft > 0;
  const choice = canVote ? (selected ?? data.my_option_id) : data.my_option_id;
  const mode = resultsMode(data);
  const buttonTitle = voteButtonTitle(data.my_option_id, choice);

  function submitVote() {
    if (choice === null) return;
    vote.mutate(choice, { onSuccess: () => setSelected(null) });
  }

  function submitOption() {
    const label = newLabel.trim();
    if (!label) return setOptionProblem('Enter an option.');
    if (data.options.some(option => labelKey(option.label) === labelKey(label))) {
      return setOptionProblem('That option already exists.');
    }
    setOptionProblem(null);
    addOption.mutate({ label }, { onSuccess: () => setNewLabel('') });
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={poll.isRefetching} onRefresh={() => void poll.refetch()} />}>
      <Stack.Screen options={{ title: open ? 'Open poll' : 'Closed poll' }} />
      <View style={local.tags}>
        <Tag>{kindLabel(data.kind)}</Tag>
        <Tag>{data.is_anonymous ? 'Anonymous' : 'Public'}</Tag>
      </View>
      <Text accessibilityRole="header" style={local.question}>
        {data.question}
      </Text>
      <Muted>Proposed by {data.created_by_name}</Muted>

      <Card>
        {open ? (
          <View accessible accessibilityLabel={canVote ? `Closes in ${countdownText(msLeft)}` : 'The poll is closing now'}>
            <Text style={local.countdownLabel}>{canVote ? 'Closes in' : 'Deadline passed'}</Text>
            <Text style={local.countdown}>{canVote ? countdownText(msLeft) : 'Closing…'}</Text>
          </View>
        ) : (
          <Text accessibilityLiveRegion="polite" style={local.outcome}>
            {outcomeText(data)}
          </Text>
        )}
        <Text style={local.summary}>{votedSummary(data.voted_count, data.members, !open)}</Text>
        {open && <Muted>{remindersText(data.reminders_sent)}</Muted>}
      </Card>

      {mode === 'hidden' && <Notice>Results appear when the poll closes. Until then you only see how many voted.</Notice>}

      <SectionTitle>{canVote ? (data.my_option_id === null ? 'Pick an option' : 'Your vote') : 'Options'}</SectionTitle>
      <View accessibilityRole="radiogroup" style={local.options}>
        {data.options.map(option => (
          <OptionRow
            key={option.id}
            option={option}
            poll={data}
            checked={choice === option.id}
            canVote={canVote}
            onPress={() => setSelected(option.id)}
          />
        ))}
      </View>
      {canVote && buttonTitle !== null && <Button title={buttonTitle} busy={vote.isPending} onPress={submitVote} />}
      {canVote && data.my_option_id !== null && buttonTitle === null && (
        <Muted>You can change your vote until the deadline: pick another option.</Muted>
      )}
      {vote.error && <ErrorText>{errorMessage(vote.error)}</ErrorText>}

      {canVote && (
        <Card>
          <Field
            label="Add an option"
            placeholder="e.g. Prater"
            value={newLabel}
            onChangeText={setNewLabel}
            maxLength={120}
            returnKeyType="done"
            onSubmitEditing={submitOption}
          />
          {optionProblem && <ErrorText>{optionProblem}</ErrorText>}
          {addOption.error && <ErrorText>{errorMessage(addOption.error)}</ErrorText>}
          <Button title="Add" variant="secondary" busy={addOption.isPending} onPress={submitOption} />
        </Card>
      )}

      <Muted>
        {data.is_anonymous
          ? "Anonymous to the group, not to the server: the server knows who voted so it can allow one vote per person and remind those who haven't voted. Nobody in the group sees what you voted; people who haven't voted appear only as a count."
          : "Public poll: everyone sees who voted for what. People who haven't voted appear only as a count."}
      </Muted>
      <Muted>At the deadline the poll closes by itself. Only votes cast count; in a tie nobody wins.</Muted>
    </Screen>
  );
}

const local = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  question: { color: colors.ink, fontSize: 26, fontFamily: fonts.heading, fontWeight: 'bold' },
  countdownLabel: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  countdown: { color: colors.ink, fontSize: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  outcome: { color: colors.ink, fontSize: 20, fontWeight: '700', fontFamily: fonts.heading },
  summary: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  options: { gap: 10 },
});
