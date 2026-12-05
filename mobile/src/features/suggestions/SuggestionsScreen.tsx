import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../../api';
import { colors } from '../../theme';
import { Button, Card, ErrorText, Muted, Notice, Screen } from '../../ui';
import { addToItinerary, createPoll, pollErrorMessage, readSuggestions, suggestionsKey } from './api';
import {
  canMakePoll,
  MAX_POLL_OPTIONS,
  MIN_POLL_OPTIONS,
  notReadyText,
  pollDraft,
  priceLabel,
  PRIVACY_LINE,
  TABS,
  toggleSelection,
  withPrice,
  type CategoryTab,
  type PricedSuggestion,
  type SuggestionsResponse,
} from './suggestionText';

const SOURCE_TEXT: Record<SuggestionsResponse['generated_by'], string> = {
  llm: "Suggested by AI. The app kept only what fits everyone's budget.",
  curated: 'Well-known places, with prices we estimated.',
  none: '',
};

function Tabs({ value, onChange }: { value: CategoryTab; onChange: (tab: CategoryTab) => void }) {
  return (
    <View accessibilityRole="tablist" style={local.tabs}>
      {TABS.map(tab => {
        const selected = tab.key === value;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(tab.key)}
            style={[local.tab, selected && local.tabSelected]}
          >
            <Text style={[local.tabText, selected && local.tabTextSelected]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SuggestionItem({
  suggestion,
  chosen,
  canChoose,
  added,
  adding,
  addError,
  onToggle,
  onAdd,
}: {
  suggestion: PricedSuggestion;
  chosen: boolean;
  canChoose: boolean;
  added: boolean;
  adding: boolean;
  addError: string | null;
  onToggle: () => void;
  onAdd: () => void;
}) {
  return (
    <Card>
      <Text style={local.badge}>Within everyone's budget</Text>
      <Text accessibilityRole="header" style={local.itemTitle}>{suggestion.title}</Text>
      <Text style={local.price}>
        {priceLabel(suggestion.price_estimate_ron)}
        {suggestion.price_note ? <Text style={local.note}> · {suggestion.price_note}</Text> : null}
      </Text>
      <Muted>{suggestion.description}</Muted>
      {suggestion.place_name && suggestion.place_name !== suggestion.title && (
        <Text style={local.place}>📍 {suggestion.place_name}</Text>
      )}
      {suggestion.confidence < 0.6 && <Text style={local.note}>The price is a rough estimate: check it before you book.</Text>}
      {addError && <ErrorText>{addError}</ErrorText>}
      <View style={local.actions}>
        <Button
          title={added ? 'Added to itinerary ✓' : 'Add to itinerary'}
          variant="secondary"
          busy={adding}
          disabled={added}
          onPress={onAdd}
        />
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: chosen, disabled: !chosen && !canChoose }}
          accessibilityLabel={`Pick "${suggestion.title}" for a poll`}
          disabled={!chosen && !canChoose}
          onPress={onToggle}
          style={[local.choose, chosen && local.chooseOn, !chosen && !canChoose && local.chooseOff]}
        >
          <Text style={[local.chooseText, chosen && local.chooseTextOn]}>
            {chosen ? '✓ Picked for a poll' : 'Pick for a poll'}
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}

export function SuggestionsScreen({ tripId }: { tripId: number }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<CategoryTab>('all');
  // Kept across tabs: a poll can mix a stay seen under "Stays" with one seen under "All".
  const [chosen, setChosen] = useState<PricedSuggestion[]>([]);
  const [added, setAdded] = useState<string[]>([]);
  const [addError, setAddError] = useState<{ id: string; message: string } | null>(null);

  const query = useQuery({
    queryKey: suggestionsKey(tripId, tab),
    queryFn: () => readSuggestions(tripId, tab),
    staleTime: 5 * 60_000,
  });

  const add = useMutation({
    mutationFn: (suggestion: PricedSuggestion) => addToItinerary(tripId, suggestion),
    onMutate: () => setAddError(null),
    onSuccess: (_item, suggestion) => {
      setAdded(ids => [...ids, suggestion.id]);
      void queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
    },
    onError: (error, suggestion) => setAddError({ id: suggestion.id, message: errorMessage(error) }),
  });

  const poll = useMutation({
    mutationFn: () => createPoll(tripId, pollDraft(chosen, query.data?.members ?? 0, new Date())),
    onSuccess: created => {
      setChosen([]);
      void queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
      router.push(`/trip/${tripId}/polls/${created.id}`);
    },
  });

  function toggle(suggestion: PricedSuggestion) {
    poll.reset();
    const ids = toggleSelection(chosen.map(item => item.id), suggestion.id);
    const known = [...chosen, suggestion];
    setChosen(ids.map(id => known.find(item => item.id === id)).filter((item): item is PricedSuggestion => item !== undefined));
  }

  const data = query.data;
  const suggestions = data ? withPrice(data.suggestions) : [];
  return (
    <Screen refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}>
      <Stack.Screen options={{ title: 'Budget suggestions' }} />
      <Tabs value={tab} onChange={setTab} />
      {query.isPending && <Muted>Looking for options that fit everyone's budget…</Muted>}
      {query.isError && (
        <>
          <ErrorText>{errorMessage(query.error)}</ErrorText>
          <Button title="Retry" variant="secondary" onPress={() => void query.refetch()} />
        </>
      )}
      {data && !data.ready && <Notice>{notReadyText(data.budgets_set, data.members)}</Notice>}
      {data?.ready && (
        <>
          <Notice>
            {data.range_label ? `All fit ${data.range_label}. ` : ''}
            {PRIVACY_LINE}
          </Notice>
          {SOURCE_TEXT[data.generated_by] !== '' && <Muted>{SOURCE_TEXT[data.generated_by]}</Muted>}
          {suggestions.length === 0 && (
            <Muted>
              {data.generated_by === 'none'
                ? 'We have no suggestions for this destination yet.'
                : "Nothing here fits everyone's budget."}
            </Muted>
          )}
          {suggestions.map(suggestion => (
            <SuggestionItem
              key={suggestion.id}
              suggestion={suggestion}
              chosen={chosen.some(item => item.id === suggestion.id)}
              canChoose={chosen.length < MAX_POLL_OPTIONS}
              added={added.includes(suggestion.id)}
              adding={add.isPending && add.variables?.id === suggestion.id}
              addError={addError?.id === suggestion.id ? addError.message : null}
              onToggle={() => toggle(suggestion)}
              onAdd={() => add.mutate(suggestion)}
            />
          ))}
        </>
      )}
      {chosen.length > 0 && (
        <Card>
          <Text style={local.itemTitle}>
            {chosen.length === 1 ? '1 option picked' : `${chosen.length} options picked`}
          </Text>
          <Muted>
            {canMakePoll(chosen.length)
              ? chosen.map(item => item.title).join(' · ')
              : `Pick between ${MIN_POLL_OPTIONS} and ${MAX_POLL_OPTIONS} options for a poll.`}
          </Muted>
          {poll.isError && <ErrorText>{pollErrorMessage(poll.error)}</ErrorText>}
          <Button
            title="Make it a vote"
            busy={poll.isPending}
            disabled={!canMakePoll(chosen.length)}
            onPress={() => poll.mutate()}
          />
          <Button title="Clear selection" variant="secondary" disabled={poll.isPending} onPress={() => setChosen([])} />
        </Card>
      )}
    </Screen>
  );
}

const local = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tab: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabSelected: { backgroundColor: colors.ink },
  tabText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  tabTextSelected: { color: colors.paper },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    color: colors.ink,
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 3,
    fontSize: 13,
    fontWeight: '700',
  },
  itemTitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  price: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  note: { color: colors.muted, fontSize: 14, fontWeight: '400' },
  place: { color: colors.muted, fontSize: 14 },
  actions: { gap: 8, marginTop: 4 },
  choose: {
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.rule,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  chooseOn: { backgroundColor: colors.accent, borderColor: colors.ink },
  chooseOff: { opacity: 0.45 },
  chooseText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  chooseTextOn: { fontWeight: '700' },
});
