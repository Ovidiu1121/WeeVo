import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text } from '../../Typography';
import { Alert, Image, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { formatDateRange } from '../../dates';
import { endpoints, errorMessage } from '../../api';
import { Icon, icons, ListCard, Pill, PillButton, Title, text, type IconName } from '../../design';
import { colors, fonts, layout } from '../../theme';
import { ErrorText, Field, Muted, Screen } from '../../ui';
import { formatLei, parseLei } from '../budget/budgetText';
import { useRefetchOnFocus } from '../chat/useRefetchOnFocus';
import { addItem, deleteItem, itineraryKey, readItinerary, updateItem } from './api';
import { DayTimeChooser } from './DayTimeChooser';
import { countLabel, dayHeading, mapsUrl, sortItems, sourceLabel, type PlanItem } from './planText';

/** The day chip of the items that have no day yet (poll winners and feed picks land there first). */
const UNSCHEDULED = 'unscheduled';

/** "2026-12-19" → "Sat 19" */
function chipLabel(day: string): string {
  return new Date(day + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
}

const isVienna = (destination: string) => /^(vienna|wien|viena)$/i.test(destination.trim());

export function ItineraryScreen({ tripId }: { tripId: number }) {
  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => endpoints.trip(tripId) });
  const plan = useQuery({ queryKey: itineraryKey(tripId), queryFn: () => readItinerary(tripId) });
  useRefetchOnFocus(plan.refetch);
  const [adding, setAdding] = useState(false);

  const [pickedDay, pickDay] = useState<string | null>(null);
  const destination = trip.data?.destination ?? '';
  const days = plan.data?.days.map(day => day.day) ?? [];
  const waiting = plan.data?.unscheduled ?? [];

  // The unscheduled chip only exists while something waits there; otherwise fall back to the first day.
  const active = pickedDay === UNSCHEDULED && waiting.length > 0 ? UNSCHEDULED : days.find(day => day === pickedDay) ?? days[0] ?? (waiting.length > 0 ? UNSCHEDULED : undefined);
  const selected = plan.data?.days.find(day => day.day === active);
  const visible = active === UNSCHEDULED ? waiting : selected?.items ?? [];

  return (
    <Screen full dock refreshControl={<RefreshControl refreshing={plan.isRefetching} onRefresh={() => void plan.refetch()} />}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={local.header}>
        <Title subtitle={trip.data ? formatDateRange(trip.data.start_date, trip.data.end_date) : undefined}>
          {destination ? destination + ' ' : ''}Itinerary
        </Title>
        {plan.data && days.length > 0 && <Pill tone="lavender" style={local.headerPill}>{countLabel(days.length, 'day', 'days')}</Pill>}
      </View>

      {plan.isPending && <Muted>Loading the itinerary…</Muted>}
      {plan.isError && !plan.data && (
        <>
          <ErrorText>{errorMessage(plan.error)}</ErrorText>
          <PillButton title="Retry" variant="outline" onPress={() => void plan.refetch()} />
        </>
      )}
      {plan.data && (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist"
            style={local.chipStrip} contentContainerStyle={local.chips}>
            {days.map(day => (
              <DayChip key={day} label={chipLabel(day)} a11y={dayHeading(day)} selected={active === day} onPress={() => pickDay(day)} />
            ))}
            {waiting.length > 0 && (
              <DayChip label={`To schedule · ${waiting.length}`} a11y={`To schedule, ${countLabel(waiting.length, 'activity', 'activities')}`}
                selected={active === UNSCHEDULED} onPress={() => pickDay(UNSCHEDULED)} />
            )}
          </ScrollView>

          {selected && !!destination && <MapCard destination={destination} stops={selected.items.length} />}
          {active === UNSCHEDULED && (
            <Muted>Poll winners and things you add from the feed wait here. Tap one and choose Move to give it a day and a time.</Muted>
          )}

          <View style={local.list}>
            {visible.length > 0
              ? sortItems(visible).map(item => <ItemRow key={item.id} item={item} days={days} destination={destination} />)
              : active !== undefined && <Muted>Nothing planned for this day yet. Winning polls and picks from the feed show up in the plan.</Muted>}
          </View>

          {adding ? (
            <AddForm tripId={tripId} days={days} initialDay={active === UNSCHEDULED ? null : active ?? null}
              onClose={() => setAdding(false)}
              onAdded={day => { setAdding(false); pickDay(day ?? UNSCHEDULED); }} />
          ) : (
            <PillButton title="Add by hand" icon={icons.add} variant="soft" onPress={() => setAdding(true)} />
          )}
        </>
      )}
    </Screen>
  );
}

function DayChip({ label, a11y, selected, onPress }: { label: string; a11y: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="tab" accessibilityLabel={a11y} accessibilityState={{ selected }} onPress={onPress}
      style={({ pressed }) => [local.chip, selected && local.chipSelected, pressed && local.pressed]}>
      <Text style={[local.chipText, selected && local.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

/** The map card: the illustrated map of central Vienna (we only have that one), the place and the day's stop count. */
function MapCard({ destination, stops }: { destination: string; stops: number }) {
  const vienna = isVienna(destination);
  const place = vienna ? `Central ${destination.trim()}` : destination.trim();
  const open = () => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${place}, ${countLabel(stops, 'stop', 'stops')}. Open ${destination} in Maps`}
      onPress={open} style={({ pressed }) => [local.map, pressed && local.pressed]}>
      {vienna && <Image accessible={false} source={require('../../../assets/weevo/map.png')} resizeMode="cover" style={local.mapImage} />}
      <View style={[local.mapFooter, vienna && local.mapFooterRule]}>
        <Text numberOfLines={1} style={local.mapText}>{place} • {countLabel(stops, 'stop', 'stops')}</Text>
        <Icon name={icons.map} size={22} />
      </View>
    </Pressable>
  );
}

function useInvalidatePlan(tripId: number) {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: itineraryKey(tripId) });
}

const SOURCE_TONE = { poll: 'lavender', feed: 'peach', manual: 'notice' } as const;

/** "Est. ~95 lei / person • Old Town", "Est. Free", or null when neither the cost nor the place is known. */
function detailLine(item: PlanItem): string | null {
  const parts: string[] = [];
  if (item.cost_estimate !== null) parts.push(item.cost_estimate === 0 ? 'Est. Free' : `Est. ~${formatLei(item.cost_estimate)} / person`);
  if (item.place_name && item.place_name !== item.title) parts.push(item.place_name);
  return parts.length ? parts.join(' • ') : null;
}

function ItemRow({ item, days, destination }: { item: PlanItem; days: string[]; destination: string }) {
  const [expanded, setExpanded] = useState(false);
  const [moving, setMoving] = useState(false);
  const invalidate = useInvalidatePlan(item.trip_id);
  const remove = useMutation({ mutationFn: () => deleteItem(item.id), onSuccess: invalidate });
  const maps = mapsUrl(item, destination);
  const detail = detailLine(item);

  const confirmDelete = () =>
    Alert.alert('Delete this activity?', `"${item.title}" will be removed from the itinerary for the whole group.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate() },
    ]);

  return (
    <ListCard style={local.item}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        accessibilityHint={expanded ? 'Hides the actions' : 'Shows Maps, Move and Delete'}
        onPress={() => setExpanded(!expanded)} style={local.itemBody}>
        <View style={local.itemTop}>
          <Text style={local.time}>{item.start_time ?? ''}</Text>
          <Pill tone={SOURCE_TONE[item.source]}>{sourceLabel(item.source)}</Pill>
        </View>
        <Text style={local.itemTitle}>{item.title}</Text>
        {detail && <Text style={local.detail}>{detail}</Text>}
      </Pressable>
      {expanded && (moving ? (
        <MoveEditor item={item} days={days} onClose={() => setMoving(false)} />
      ) : (
        <View style={local.actions}>
          {maps && <QuietLink title="Open in Maps" icon={icons.map} onPress={() => void Linking.openURL(maps)} />}
          <QuietLink title="Move" icon={icons.calendar} onPress={() => setMoving(true)} />
          <QuietLink title="Delete" icon={icons.trash} danger busy={remove.isPending} onPress={confirmDelete} />
        </View>
      ))}
      {remove.isError && <ErrorText>{errorMessage(remove.error)}</ErrorText>}
    </ListCard>
  );
}

function MoveEditor({ item, days, onClose }: { item: PlanItem; days: string[]; onClose: () => void }) {
  const [day, setDay] = useState(item.day);
  const [time, setTime] = useState(item.start_time);
  const invalidate = useInvalidatePlan(item.trip_id);
  const move = useMutation({
    mutationFn: () => updateItem(item.id, { day, start_time: time }),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });
  return (
    <View style={local.editor}>
      <DayTimeChooser days={days} day={day} time={time} onDay={setDay} onTime={setTime} />
      {move.isError && <ErrorText>{errorMessage(move.error)}</ErrorText>}
      <View style={local.buttons}>
        <PillButton title="Cancel" variant="outline" disabled={move.isPending} onPress={onClose} style={local.flex} />
        <PillButton title="Save" busy={move.isPending} onPress={() => move.mutate()} style={local.flex} />
      </View>
    </View>
  );
}

function AddForm({ tripId, days, initialDay, onClose, onAdded }: {
  tripId: number; days: string[]; initialDay: string | null; onClose: () => void; onAdded: (day: string | null) => void;
}) {
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [cost, setCost] = useState('');
  const [day, setDay] = useState<string | null>(initialDay);
  const [time, setTime] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const invalidate = useInvalidatePlan(tripId);
  const add = useMutation({
    mutationFn: (costValue: number | null) =>
      addItem(tripId, {
        title: title.trim(),
        place_name: place.trim() || null,
        cost_estimate: costValue,
        day,
        start_time: time,
      }),
    onSuccess: async () => {
      await invalidate();
      onAdded(day);
    },
  });

  function submit() {
    if (!title.trim()) {
      setInputError('Enter what you are doing, for example "Ice skating at the Rathaus".');
      return;
    }
    let costValue: number | null = null;
    if (cost.trim()) {
      costValue = parseLei(cost);
      if (costValue === null || costValue > 1_000_000) {
        setInputError('Enter the cost in RON, for example 120 or 95.50.');
        return;
      }
    }
    setInputError(null);
    add.mutate(costValue);
  }

  return (
    <ListCard style={local.form}>
      <Text accessibilityRole="header" style={text.cardTitle}>New activity</Text>
      <Field label="What are you doing" placeholder="e.g. Ice skating at the Rathaus" value={title} onChangeText={setTitle} maxLength={160} />
      <Field label="Place (optional)" placeholder="e.g. Wiener Eistraum" value={place} onChangeText={setPlace} maxLength={160} />
      <Field label="Estimated cost per person, in RON (optional)" placeholder="e.g. 60" inputMode="decimal" value={cost} onChangeText={setCost} />
      <DayTimeChooser days={days} day={day} time={time} onDay={setDay} onTime={setTime} />
      {inputError && <ErrorText>{inputError}</ErrorText>}
      {add.isError && <ErrorText>{errorMessage(add.error)}</ErrorText>}
      <PillButton title="Add to itinerary" size="lg" busy={add.isPending} onPress={submit} />
      <PillButton title="Cancel" variant="outline" disabled={add.isPending} onPress={onClose} />
    </ListCard>
  );
}

/** A quiet text action under a stop (Open in Maps, Move, Delete). */
function QuietLink({ title, icon, onPress, danger = false, busy = false }: { title: string; icon: IconName; onPress: () => void; danger?: boolean; busy?: boolean }) {
  const tint = danger ? colors.danger : colors.ink;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: busy, busy }} disabled={busy}
      onPress={onPress} style={({ pressed }) => [local.link, (pressed || busy) && local.pressed]}>
      <Icon name={icon} size={17} color={tint} />
      <Text style={[local.linkText, { color: tint }]}>{title}</Text>
    </Pressable>
  );
}

const local = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  headerPill: { marginTop: 6 },
  chipStrip: { marginHorizontal: -layout.gutter, flexGrow: 0 },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: layout.gutter, paddingVertical: 4 },
  chip: { minHeight: 44, paddingHorizontal: 18, borderRadius: layout.pill, justifyContent: 'center', backgroundColor: colors.notice },
  chipSelected: { backgroundColor: colors.ink },
  chipText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  chipTextSelected: { color: colors.paper },
  map: { borderRadius: layout.radius, borderWidth: 1, borderColor: colors.rule, overflow: 'hidden', backgroundColor: colors.card },
  mapImage: { width: '100%', height: undefined, aspectRatio: 692 / 252 },
  mapFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, paddingHorizontal: 16, paddingVertical: 10 },
  mapFooterRule: { borderTopWidth: 1, borderTopColor: colors.rule },
  mapText: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '600' },
  list: { gap: layout.gap },
  item: { paddingVertical: 18, gap: 10 },
  itemBody: { gap: 8 },
  itemTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 22 },
  time: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  itemTitle: { color: colors.ink, fontSize: 16, lineHeight: 22, fontFamily: fonts.heading },
  detail: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 4, borderTopWidth: 1, borderTopColor: colors.selected, paddingTop: 4 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 8 },
  linkText: { fontSize: 14, fontWeight: '600' },
  editor: { gap: 12 },
  buttons: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  form: { gap: 14, padding: 18 },
  pressed: { opacity: 0.75 },
});
