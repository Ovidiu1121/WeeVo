import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { errorMessage } from '../../../../src/api';
import { icons, InfoPanel, Pill, PillButton, ScreenHeader, text } from '../../../../src/design';
import { OptionRow, PrivacyPill } from '../../../../src/features/polls/components';
import { useAddOption, useNow, usePoll, useVote } from '../../../../src/features/polls/hooks';
import {
  countdownText,
  kindLabel,
  labelKey,
  NON_VOTER_RULE,
  outcomeText,
  pollPriceText,
  resultsMode,
  voteButtonTitle,
  votedCountText,
  votedSummary,
  waitingText,
} from '../../../../src/features/polls/rules';
import { colors, fonts } from '../../../../src/theme';
import { Text } from '../../../../src/Typography';
import { Card, ErrorText, Field, Muted, Screen } from '../../../../src/ui';

/** One poll (design 05): vote or change your vote until the deadline, see what the group may see, add options. */
export default function PollScreen() {
  const params = useLocalSearchParams<{ id: string; pollId: string }>();
  const tripId = Number(params.id);
  const pollId = Number(params.pollId);
  const poll = usePoll(tripId, pollId);
  const vote = useVote(tripId, pollId);
  const addOption = useAddOption(tripId, pollId);
  const open = poll.data?.status === 'open';
  const now = useNow(open ? 1_000 : null);

  const [more, setMore] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [optionProblem, setOptionProblem] = useState<string | null>(null);

  const back = `/trip/${tripId}/polls`;
  if (poll.isPending || poll.error) {
    return (
      <Screen full dock>
        <Stack.Screen options={{ headerShown: false }} />
        <ScreenHeader back={back} />
        {poll.error ? <ErrorText>{errorMessage(poll.error)}</ErrorText> : <Muted>Loading…</Muted>}
      </Screen>
    );
  }

  const data = poll.data;
  const msLeft = Date.parse(data.deadline) - now;
  const canVote = open && msLeft > 0;
  const choice = canVote ? (selected ?? data.my_option_id) : data.my_option_id;
  const mode = resultsMode(data);
  const buttonTitle = voteButtonTitle(data.my_option_id, choice);
  const price = pollPriceText(data.options);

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
    <Screen full dock refreshControl={<RefreshControl refreshing={poll.isRefetching} onRefresh={() => void poll.refetch()} />}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader
        back={back}
        right={
          <Pill tone="peach" icon={icons.clock}>
            {canVote ? `Closes in ${countdownText(msLeft)}` : open ? 'Closing…' : 'Closed'}
          </Pill>
        }
      />

      <Card>
        <View style={local.cardTop}>
          <PrivacyPill anonymous={data.is_anonymous} />
          {price && <Text style={local.price} accessibilityLabel={`About ${price.slice(1)}`}>{price}</Text>}
        </View>
        <Text accessibilityRole="header" style={local.question}>
          {data.question}
        </Text>
        <View accessibilityRole="radiogroup" accessibilityLabel={data.question} style={local.options}>
          {data.options.map(option => (
            <OptionRow
              key={option.id}
              option={option}
              poll={data}
              checked={choice === option.id}
              canVote={canVote}
              showPrice={price === null}
              onPress={() => setSelected(option.id)}
            />
          ))}
        </View>
        {canVote && buttonTitle !== null && (
          <PillButton title={buttonTitle} size="lg" busy={vote.isPending} onPress={submitVote} style={{ marginTop: 4 }} />
        )}
        {canVote && data.my_option_id !== null && buttonTitle === null && (
          <Text style={text.small}>You can change your vote until the deadline: pick another option.</Text>
        )}
        {mode === 'hidden' && (
          <Text style={text.small}>Totals appear when the poll closes. Until then the group only sees how many voted.</Text>
        )}
        {vote.error && <ErrorText>{errorMessage(vote.error)}</ErrorText>}
      </Card>

      {open ? (
        <InfoPanel icon={icons.bell}>
          <Text style={local.panelText}>{waitingText(data.not_voted_count, data.reminders_sent)}</Text>
          <Text style={local.panelSmall}>
            {votedCountText(data.voted_count, data.members)}
            {data.reminders_sent > 0 && data.reminders_sent < 3 ? ` · ${data.reminders_sent} of 3 reminders sent` : ''}
          </Text>
        </InfoPanel>
      ) : (
        <InfoPanel icon="trophy-outline">
          <Text style={local.panelStrong}>{outcomeText(data)}</Text>
          <Text style={local.panelSmall}>{votedSummary(data.voted_count, data.members, true)}</Text>
        </InfoPanel>
      )}
      <InfoPanel icon={icons.info} tone="blush">
        {open ? NON_VOTER_RULE : 'The poll closed at its deadline. Only the votes cast counted; in a tie nobody wins.'}
      </InfoPanel>

      <PillButton
        title={more ? 'Hide poll details' : 'Poll details & options'}
        variant="outline"
        icon={more ? 'chevron-up' : 'chevron-down'}
        onPress={() => setMore(!more)}
      />
      {more && (
        <View style={local.more}>
          <Text style={text.body}>
            {kindLabel(data.kind)} poll · proposed by {data.created_by_name}
          </Text>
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
              <PillButton title="Add" variant="soft" icon={icons.add} busy={addOption.isPending} onPress={submitOption} />
            </Card>
          )}
          <Text style={text.small}>
            {data.is_anonymous
              ? "Anonymous to the group, not to the server: the server knows who voted so it can allow one vote per person and remind those who haven't voted. Nobody in the group sees what you voted; people who haven't voted appear only as a count."
              : "Public poll: everyone sees who voted for what. People who haven't voted appear only as a count."}
          </Text>
          <Text style={text.small}>At the deadline the poll closes by itself. Only votes cast count; in a tie nobody wins.</Text>
        </View>
      )}
    </Screen>
  );
}

const local = StyleSheet.create({
  cardTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  price: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  question: { color: colors.ink, fontSize: 26, lineHeight: 33, fontFamily: fonts.heading, marginTop: 6, marginBottom: 4 },
  options: { gap: 10 },
  panelText: { color: colors.ink, fontSize: 13, lineHeight: 19 },
  panelStrong: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  panelSmall: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 2 },
  more: { gap: 12 },
});
