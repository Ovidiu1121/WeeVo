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
  type CategoryTab,
  type Suggestion,
  type SuggestionsResponse,
} from './suggestionText';

const SOURCE_TEXT: Record<SuggestionsResponse['generated_by'], string> = {
  llm: 'Propuse de AI. Aplicația a păstrat doar ce încape în bugetul tuturor.',
  curated: 'Locuri cunoscute, cu prețuri estimate de noi.',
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
  suggestion: Suggestion;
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
      <Text style={local.badge}>În bugetul tuturor</Text>
      <Text accessibilityRole="header" style={local.itemTitle}>{suggestion.title}</Text>
      <Text style={local.price}>
        {priceLabel(suggestion.price_estimate_ron)}
        <Text style={local.note}> · {suggestion.price_note}</Text>
      </Text>
      <Muted>{suggestion.description}</Muted>
      {suggestion.place_name && suggestion.place_name !== suggestion.title && (
        <Text style={local.place}>📍 {suggestion.place_name}</Text>
      )}
      {suggestion.confidence < 0.6 && <Text style={local.note}>Prețul e orientativ: verifică-l înainte să rezervați.</Text>}
      {addError && <ErrorText>{addError}</ErrorText>}
      <View style={local.actions}>
        <Button
          title={added ? 'Adăugat în itinerariu ✓' : 'Adaugă în itinerariu'}
          variant="secondary"
          busy={adding}
          disabled={added}
          onPress={onAdd}
        />
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: chosen, disabled: !chosen && !canChoose }}
          accessibilityLabel={`Alege „${suggestion.title}” pentru un vot`}
          disabled={!chosen && !canChoose}
          onPress={onToggle}
          style={[local.choose, chosen && local.chooseOn, !chosen && !canChoose && local.chooseOff]}
        >
          <Text style={[local.chooseText, chosen && local.chooseTextOn]}>
            {chosen ? '✓ Aleasă pentru vot' : 'Alege pentru vot'}
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}

export function SuggestionsScreen({ tripId }: { tripId: number }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<CategoryTab>('all');
  // Kept across tabs: a poll can mix a stay seen under „Cazare” with one seen under „Toate”.
  const [chosen, setChosen] = useState<Suggestion[]>([]);
  const [added, setAdded] = useState<string[]>([]);
  const [addError, setAddError] = useState<{ id: string; message: string } | null>(null);

  const query = useQuery({
    queryKey: suggestionsKey(tripId, tab),
    queryFn: () => readSuggestions(tripId, tab),
    staleTime: 5 * 60_000,
  });

  const add = useMutation({
    mutationFn: (suggestion: Suggestion) => addToItinerary(tripId, suggestion),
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

  function toggle(suggestion: Suggestion) {
    poll.reset();
    const ids = toggleSelection(chosen.map(item => item.id), suggestion.id);
    const known = [...chosen, suggestion];
    setChosen(ids.map(id => known.find(item => item.id === id)).filter((item): item is Suggestion => item !== undefined));
  }

  const data = query.data;
  return (
    <Screen refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}>
      <Stack.Screen options={{ title: 'Sugestii în buget' }} />
      <Tabs value={tab} onChange={setTab} />
      {query.isPending && <Muted>Caut variante care încap în bugetul tuturor…</Muted>}
      {query.isError && (
        <>
          <ErrorText>{errorMessage(query.error)}</ErrorText>
          <Button title="Reîncearcă" variant="secondary" onPress={() => void query.refetch()} />
        </>
      )}
      {data && !data.ready && <Notice>{notReadyText(data.budgets_set, data.members)}</Notice>}
      {data?.ready && (
        <>
          <Notice>
            {data.range_label ? `Toate încap ${data.range_label}. ` : ''}
            {PRIVACY_LINE}
          </Notice>
          {SOURCE_TEXT[data.generated_by] !== '' && <Muted>{SOURCE_TEXT[data.generated_by]}</Muted>}
          {data.suggestions.length === 0 && (
            <Muted>
              {data.generated_by === 'none'
                ? 'Încă nu avem sugestii pentru această destinație.'
                : 'Nu am găsit nimic aici care să încapă în bugetul tuturor.'}
            </Muted>
          )}
          {data.suggestions.map(suggestion => (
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
            {chosen.length === 1 ? '1 variantă aleasă' : `${chosen.length} variante alese`}
          </Text>
          <Muted>
            {canMakePoll(chosen.length)
              ? chosen.map(item => item.title).join(' · ')
              : `Alege între ${MIN_POLL_OPTIONS} și ${MAX_POLL_OPTIONS} variante pentru un vot.`}
          </Muted>
          {poll.isError && <ErrorText>{pollErrorMessage(poll.error)}</ErrorText>}
          <Button
            title="Fă un vot cu ele"
            busy={poll.isPending}
            disabled={!canMakePoll(chosen.length)}
            onPress={() => poll.mutate()}
          />
          <Button title="Renunță la selecție" variant="secondary" disabled={poll.isPending} onPress={() => setChosen([])} />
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
