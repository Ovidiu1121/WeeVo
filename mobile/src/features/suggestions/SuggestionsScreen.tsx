import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Text } from '../../Typography';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDateRange } from '../../dates';
import { endpoints, errorMessage } from '../../api';
import { Icon, icons, InfoPanel, Pill, PillButton, ScreenHeader, text, Title } from '../../design';
import { colors, fonts, layout } from '../../theme';
import { ErrorText, Screen } from '../../ui';
import { addToItinerary, createPoll, pollErrorMessage, readSuggestions, suggestionsKey } from './api';
import {
  canMakePoll,
  categoryName,
  MAX_POLL_OPTIONS,
  MIN_POLL_OPTIONS,
  notReadyText,
  pollDraft,
  priceDetail,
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

/** Category filter as pill chips, like the itinerary's day chips. */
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
            style={({ pressed }) => [local.tab, selected && local.tabSelected, pressed && local.pressed]}
          >
            <Text style={[local.tabText, selected && local.tabTextSelected]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Picks a suggestion for a vote (2 to 4 make one); looks like a pill button, behaves like a checkbox. */
function PickToggle({ title, chosen, disabled, onPress }: { title: string; chosen: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: chosen, disabled }}
      accessibilityLabel={`Pick "${title}" for a vote`}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [local.pick, chosen && local.pickOn, disabled && local.inactive, pressed && local.pressed]}
    >
      {chosen && <Icon name="checkmark" size={16} />}
      <Text style={local.pickText}>{chosen ? 'Picked for a vote' : 'Pick for a vote'}</Text>
    </Pressable>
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
  const [expanded, setExpanded] = useState(false);
  const price = priceLabel(suggestion.price_estimate_ron);
  const detail = priceDetail(suggestion.price_note);
  const category = categoryName(suggestion.category);
  return (
    <View style={[local.card, chosen && local.cardChosen]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${suggestion.title}, ${price}${detail ? `, ${detail}` : ''}. ${expanded ? 'Hide' : 'Show'} details`}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={local.cardBody}
      >
        <View style={local.cardTop}>
          <Pill tone="lavender" style={local.pill}>Fits everyone's budget</Pill>
          {category !== '' && <Text style={local.category}>{category}</Text>}
        </View>
        <Text style={text.cardTitle}>{suggestion.title}</Text>
        {expanded && (
          <View style={local.details}>
            <Text style={text.body}>{suggestion.description}</Text>
            {suggestion.place_name && suggestion.place_name !== suggestion.title && (
              <View style={local.placeRow}>
                <Icon name={icons.map} size={15} color={colors.muted} />
                <Text style={[text.small, local.shrink]}>{suggestion.place_name}</Text>
              </View>
            )}
            {suggestion.confidence < 0.6 && (
              <Text style={text.small}>The price is a rough estimate: check it before you book.</Text>
            )}
          </View>
        )}
      </Pressable>
      <View style={local.bottomRow}>
        <Text style={local.price}>
          {price}
          {detail ? <Text style={local.priceDetail}> · {detail}</Text> : null}
        </Text>
        <View style={local.cardActions}>
          <PillButton
            title={added ? 'Added' : 'Add to plan'}
            icon={added ? 'checkmark' : undefined}
            variant="outline"
            size="sm"
            busy={adding}
            disabled={added}
            onPress={onAdd}
            style={local.small}
          />
          <PickToggle title={suggestion.title} chosen={chosen} disabled={!chosen && !canChoose} onPress={onToggle} />
        </View>
      </View>
      {addError && <ErrorText>{addError}</ErrorText>}
    </View>
  );
}

export function SuggestionsScreen({ tripId }: { tripId: number }) {
  const queryClient = useQueryClient();
  const inset = useSafeAreaInsets();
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

  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => endpoints.trip(tripId) });
  const data = query.data;
  const suggestions = data ? withPrice(data.suggestions) : [];
  const subtitle = [
    trip.data?.destination,
    trip.data ? formatDateRange(trip.data.start_date, trip.data.end_date) : null,
    'Individual limits stay private',
  ].filter(Boolean).join(' • ');
  const picking = chosen.length > 0;

  return (
    <View style={local.root}>
      <Screen
        full
        dock={picking}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}
      >
        <Stack.Screen options={{ headerShown: false }} />
        <ScreenHeader back={`/trip/${tripId}`} right={<Pill tone="lavender" icon={icons.lock} style={local.pill}>Fits everyone's budget</Pill>} />
        <Title subtitle={subtitle}>AI suggestions</Title>
        <Tabs value={tab} onChange={setTab} />
        {query.isPending && (
          <View style={local.loading}>
            <ActivityIndicator color={colors.accent} />
            <Text style={[text.small, local.shrink]}>Looking for options that fit everyone's budget…</Text>
          </View>
        )}
        {query.isError && (
          <>
            <ErrorText>{errorMessage(query.error)}</ErrorText>
            <PillButton title="Retry" variant="outline" onPress={() => void query.refetch()} style={local.start} />
          </>
        )}
        {data && !data.ready && <InfoPanel icon={icons.lock} tone="notice">{notReadyText(data.budgets_set, data.members)}</InfoPanel>}
        {data?.ready && (
          <>
            {suggestions.length === 0 && (
              <Text style={text.small}>
                {data.generated_by === 'none'
                  ? 'We have no suggestions for this destination yet.'
                  : "Nothing here fits everyone's budget."}
              </Text>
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
            <InfoPanel icon={icons.lock} tone="notice">
              {`${data.range_label ? `All fit ${data.range_label}. ` : ''}${PRIVACY_LINE}`}
            </InfoPanel>
            {SOURCE_TEXT[data.generated_by] !== '' && (
              <View style={local.placeRow}>
                <Icon name={icons.sparkles} size={15} color={colors.muted} />
                <Text style={[text.small, local.shrink]}>{SOURCE_TEXT[data.generated_by]}</Text>
              </View>
            )}
          </>
        )}
      </Screen>
      {picking && (
        <View style={[local.bar, { paddingBottom: inset.bottom + 14 }]}>
          <View style={local.barInner}>
            <View style={local.barText}>
              <Text style={local.barTitle}>{chosen.length === 1 ? '1 option picked' : `${chosen.length} options picked`}</Text>
              <Text style={text.small} numberOfLines={2}>
                {canMakePoll(chosen.length)
                  ? chosen.map(item => item.title).join(' · ')
                  : `Pick between ${MIN_POLL_OPTIONS} and ${MAX_POLL_OPTIONS} options for a vote.`}
              </Text>
            </View>
            {poll.isError && <ErrorText>{pollErrorMessage(poll.error)}</ErrorText>}
            <View style={local.barActions}>
              <PillButton title="Clear" variant="outline" disabled={poll.isPending} onPress={() => setChosen([])} />
              <PillButton
                title="Make it a vote"
                busy={poll.isPending}
                disabled={!canMakePoll(chosen.length)}
                onPress={() => poll.mutate()}
                style={local.grow}
              />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const local = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 4 },
  tab: { minHeight: 44, paddingHorizontal: 18, borderRadius: layout.pill, backgroundColor: colors.notice, alignItems: 'center', justifyContent: 'center' },
  tabSelected: { backgroundColor: colors.ink },
  tabText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  tabTextSelected: { color: colors.paper },
  pressed: { opacity: 0.8 },
  inactive: { opacity: 0.45 },
  pill: { paddingVertical: 5 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  start: { alignSelf: 'flex-start' },
  shrink: { flexShrink: 1 },
  card: {
    backgroundColor: colors.card, borderColor: colors.rule, borderWidth: 1, borderRadius: layout.radius,
    paddingHorizontal: 17, paddingVertical: 17, gap: 12,
  },
  cardChosen: { borderColor: colors.accent, borderWidth: 2, paddingHorizontal: 16, paddingVertical: 16 },
  cardBody: { gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  category: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  details: { gap: 6 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bottomRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', rowGap: 10, columnGap: 12 },
  price: { flexShrink: 1, color: colors.ink, fontSize: 16, fontWeight: '600' },
  priceDetail: { color: colors.muted, fontSize: 13, fontWeight: '400' },
  cardActions: { marginLeft: 'auto', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  pick: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44,
    paddingHorizontal: 16, borderRadius: layout.pill, backgroundColor: colors.lavender,
  },
  pickOn: { backgroundColor: colors.accent },
  pickText: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  bar: {
    backgroundColor: colors.card, borderTopLeftRadius: layout.radius, borderTopRightRadius: layout.radius,
    borderWidth: 1, borderBottomWidth: 0, borderColor: colors.rule, paddingTop: 16, paddingHorizontal: layout.gutter,
    shadowColor: colors.ink, shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: -2 }, elevation: 8,
  },
  barInner: { width: '100%', maxWidth: layout.maxWidth, alignSelf: 'center', gap: 10 },
  barText: { gap: 2 },
  barTitle: { color: colors.ink, fontSize: 17, fontFamily: fonts.heading },
  barActions: { flexDirection: 'row', gap: 8 },
  grow: { flexGrow: 1 },
  small: { minHeight: 44 },
});
