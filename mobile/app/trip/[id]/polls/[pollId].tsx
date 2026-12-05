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
        <Stack.Screen options={{ title: 'Vot' }} />
        <Muted>Se încarcă…</Muted>
      </Screen>
    );
  }
  if (poll.error) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Vot' }} />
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
    if (!label) return setOptionProblem('Scrie varianta.');
    if (data.options.some(option => labelKey(option.label) === labelKey(label))) {
      return setOptionProblem('Varianta există deja.');
    }
    setOptionProblem(null);
    addOption.mutate({ label }, { onSuccess: () => setNewLabel('') });
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={poll.isRefetching} onRefresh={() => void poll.refetch()} />}>
      <Stack.Screen options={{ title: open ? 'Vot deschis' : 'Vot închis' }} />
      <View style={local.tags}>
        <Tag>{kindLabel(data.kind)}</Tag>
        <Tag>{data.is_anonymous ? 'Anonim' : 'Public'}</Tag>
      </View>
      <Text accessibilityRole="header" style={local.question}>
        {data.question}
      </Text>
      <Muted>Propus de {data.created_by_name}</Muted>

      <Card>
        {open ? (
          <View accessible accessibilityLabel={canVote ? `Se închide în ${countdownText(msLeft)}` : 'Votul se închide acum'}>
            <Text style={local.countdownLabel}>{canVote ? 'Se închide în' : 'Termenul a trecut'}</Text>
            <Text style={local.countdown}>{canVote ? countdownText(msLeft) : 'Se închide…'}</Text>
          </View>
        ) : (
          <Text accessibilityLiveRegion="polite" style={local.outcome}>
            {outcomeText(data)}
          </Text>
        )}
        <Text style={local.summary}>{votedSummary(data.voted_count, data.members, !open)}</Text>
        {open && <Muted>{remindersText(data.reminders_sent)}</Muted>}
      </Card>

      {mode === 'hidden' && <Notice>Rezultatele apar când se închide votul. Până atunci se vede doar câți au votat.</Notice>}

      <SectionTitle>{canVote ? (data.my_option_id === null ? 'Alege o variantă' : 'Votul tău') : 'Variante'}</SectionTitle>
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
        <Muted>Poți schimba votul până la termen: alege altă variantă.</Muted>
      )}
      {vote.error && <ErrorText>{errorMessage(vote.error)}</ErrorText>}

      {canVote && (
        <Card>
          <Field
            label="Adaugă o variantă"
            placeholder="ex. Prater"
            value={newLabel}
            onChangeText={setNewLabel}
            maxLength={120}
            returnKeyType="done"
            onSubmitEditing={submitOption}
          />
          {optionProblem && <ErrorText>{optionProblem}</ErrorText>}
          {addOption.error && <ErrorText>{errorMessage(addOption.error)}</ErrorText>}
          <Button title="Adaugă" variant="secondary" busy={addOption.isPending} onPress={submitOption} />
        </Card>
      )}

      <Muted>
        {data.is_anonymous
          ? 'Anonim față de grup, nu față de server: serverul știe cine a votat ca să permită un singur vot de persoană și să le trimită remindere celor care n-au votat. Nimeni din grup nu vede ce ai votat; cei care n-au votat apar doar ca număr.'
          : 'Vot public: toată lumea vede cine ce a votat. Cei care n-au votat apar doar ca număr.'}
      </Muted>
      <Muted>La termen votul se închide singur. Contează doar voturile date; la egalitate nu câștigă nimeni.</Muted>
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
