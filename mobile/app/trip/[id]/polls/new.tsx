import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { endpoints, errorMessage } from '../../../../src/api';
import { formatDateRange } from '../../../../src/dates';
import { Icon, icons, InfoPanel, Pill, PillButton, ScreenHeader, text, Title } from '../../../../src/design';
import { Chip, ChipGroup, SwitchRow } from '../../../../src/features/polls/components';
import { useCreatePoll } from '../../../../src/features/polls/hooks';
import {
  canBeAnonymous,
  DEADLINE_PRESETS,
  deadlineFromPreset,
  MAX_NEW_POLL_OPTIONS,
  MIN_ANONYMOUS_MEMBERS,
  newPollProblem,
  POLL_KINDS,
  type DeadlinePresetId,
  type PollKind,
} from '../../../../src/features/polls/rules';
import { colors } from '../../../../src/theme';
import { Text } from '../../../../src/Typography';
import { ErrorText, Field, Screen, styles as ui } from '../../../../src/ui';

export default function NewPoll() {
  const tripId = Number(useLocalSearchParams<{ id: string }>().id);
  // Same key as the trip screen: usually already cached.
  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => endpoints.trip(tripId) });
  const create = useCreatePoll(tripId);

  const [question, setQuestion] = useState('');
  const [kind, setKind] = useState<PollKind>('activity');
  const [labels, setLabels] = useState(['', '']);
  const [anonymous, setAnonymous] = useState(true);
  const [preset, setPreset] = useState<DeadlinePresetId>('day');
  const [problem, setProblem] = useState<string | null>(null);

  const memberCount = trip.data?.member_count;
  const anonymousAllowed = memberCount === undefined || canBeAnonymous(memberCount);
  const isAnonymous = anonymous && anonymousAllowed;
  const anonymousHint = anonymousAllowed
    ? 'The group only sees how many voted. Totals appear when the poll closes, names never.'
    : `An anonymous poll needs at least ${MIN_ANONYMOUS_MEMBERS} members; there are ${memberCount} of you now. With 2 people, each would know what the other voted.`;

  const setLabel = (index: number, value: string) => setLabels(current => current.map((label, i) => (i === index ? value : label)));
  const removeLabel = (index: number) => setLabels(current => current.filter((_, i) => i !== index));

  function submit() {
    const found = newPollProblem(question, labels);
    setProblem(found);
    if (found) return;
    create.mutate(
      {
        question: question.trim(),
        kind,
        is_anonymous: isAnonymous,
        deadline: deadlineFromPreset(preset, Date.now()),
        options: labels.map(label => label.trim()).filter(Boolean).map(label => ({ label })),
      },
      { onSuccess: poll => router.replace(`/trip/${tripId}/polls/${poll.id}`) },
    );
  }

  return (
    <Screen full>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader
        back={`/trip/${tripId}/polls`}
        right={<Pill tone="notice" icon={isAnonymous ? icons.lock : 'people-outline'}>{isAnonymous ? 'Anonymous vote' : 'Public vote'}</Pill>}
      />
      <Title subtitle={trip.data ? `${trip.data.destination} • ${formatDateRange(trip.data.start_date, trip.data.end_date)}` : undefined}>New poll</Title>

      <Field
        label="Question"
        placeholder="e.g. Shall we go to the Albertina Museum?"
        value={question}
        onChangeText={setQuestion}
        maxLength={200}
        multiline
      />

      <ChipGroup label="What are you voting on?">
        {POLL_KINDS.map(item => (
          <Chip key={item.kind} label={item.label} selected={kind === item.kind} onPress={() => setKind(item.kind)} />
        ))}
      </ChipGroup>

      <View style={local.options}>
        <Text style={ui.label}>Options</Text>
        {labels.map((label, index) => (
          <View key={index} style={local.optionRow}>
            <TextInput
              accessibilityLabel={`Option ${index + 1}`}
              placeholder={`Option ${index + 1}`}
              placeholderTextColor={colors.rule}
              value={label}
              onChangeText={value => setLabel(index, value)}
              maxLength={120}
              style={[ui.input, local.optionInput]}
            />
            {labels.length > 2 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove option ${index + 1}`}
                onPress={() => removeLabel(index)}
                style={({ pressed }) => [local.remove, pressed && local.pressed]}
              >
                <Icon name="close" size={20} />
              </Pressable>
            )}
          </View>
        ))}
        <View style={local.optionActions}>
          <PillButton
            title="Add another option"
            variant="soft"
            size="md"
            icon={icons.add}
            disabled={labels.length >= MAX_NEW_POLL_OPTIONS}
            onPress={() => labels.length < MAX_NEW_POLL_OPTIONS && setLabels([...labels, ''])}
          />
          <PillButton title="Yes / No" variant="outline" size="md" onPress={() => setLabels(['Yes', 'No'])} />
        </View>
        {labels.length >= MAX_NEW_POLL_OPTIONS && (
          <Text style={text.small}>At most {MAX_NEW_POLL_OPTIONS} options to start with; more can be added later.</Text>
        )}
      </View>

      <SwitchRow
        label="Anonymous poll"
        hint={anonymousHint}
        icon={icons.lock}
        value={isAnonymous}
        disabled={!anonymousAllowed}
        onChange={setAnonymous}
      />

      <ChipGroup label="Closes in">
        {DEADLINE_PRESETS.map(item => (
          <Chip key={item.id} label={item.label} selected={preset === item.id} onPress={() => setPreset(item.id)} />
        ))}
      </ChipGroup>
      <InfoPanel icon={icons.bell}>
        Anyone who hasn't voted gets 3 reminders from the app. At the deadline the poll closes by itself and only the votes cast count.
      </InfoPanel>

      {problem && <ErrorText>{problem}</ErrorText>}
      {create.error && <ErrorText>{errorMessage(create.error)}</ErrorText>}
      <View style={{ flexGrow: 1, minHeight: 8 }} />
      <PillButton title="Start poll" size="lg" busy={create.isPending} onPress={submit} />
    </Screen>
  );
}

const local = StyleSheet.create({
  options: { gap: 8 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  optionInput: { flex: 1 },
  optionActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  remove: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.card,
  },
  pressed: { opacity: 0.8 },
});
