import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from '../../../../src/Typography';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { endpoints, errorMessage } from '../../../../src/api';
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
import { Button, ErrorText, Field, Muted, Screen, styles as ui } from '../../../../src/ui';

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

  const setLabel = (index: number, text: string) => setLabels(current => current.map((label, i) => (i === index ? text : label)));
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
    <Screen>
      <Stack.Screen options={{ title: 'New poll' }} />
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
              placeholderTextColor="#8A9A90"
              value={label}
              onChangeText={text => setLabel(index, text)}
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
                <Text style={local.removeText}>✕</Text>
              </Pressable>
            )}
          </View>
        ))}
        <View style={local.optionActions}>
          <Chip
            label="+ Add another option"
            selected={false}
            onPress={() => labels.length < MAX_NEW_POLL_OPTIONS && setLabels([...labels, ''])}
          />
          <Chip label="Yes / No" selected={false} onPress={() => setLabels(['Yes', 'No'])} />
        </View>
        {labels.length >= MAX_NEW_POLL_OPTIONS && <Muted>At most {MAX_NEW_POLL_OPTIONS} options to start with; more can be added later.</Muted>}
      </View>

      <SwitchRow
        label="Anonymous poll"
        hint={anonymousHint}
        value={isAnonymous}
        disabled={!anonymousAllowed}
        onChange={setAnonymous}
      />

      <ChipGroup label="Closes in">
        {DEADLINE_PRESETS.map(item => (
          <Chip key={item.id} label={item.label} selected={preset === item.id} onPress={() => setPreset(item.id)} />
        ))}
      </ChipGroup>
      <Muted>
        Anyone who hasn't voted gets 3 reminders from the app. At the deadline the poll closes by itself and only the votes cast count.
      </Muted>

      {problem && <ErrorText>{problem}</ErrorText>}
      {create.error && <ErrorText>{errorMessage(create.error)}</ErrorText>}
      <Button title="Start poll" busy={create.isPending} onPress={submit} />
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
    borderWidth: 1.5,
    borderColor: colors.rule,
  },
  removeText: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  pressed: { opacity: 0.8 },
});
