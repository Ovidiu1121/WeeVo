import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { endpoints, errorMessage } from '../../api';
import { colors, fonts } from '../../theme';
import { Button, Card, ErrorText, Field, Muted, Screen } from '../../ui';
import { formatLei, parseLei } from '../budget/budgetText';
import { useRefetchOnFocus } from '../chat/useRefetchOnFocus';
import { addItem, deleteItem, itineraryKey, readItinerary, updateItem } from './api';
import { DayTimeChooser } from './DayTimeChooser';
import { dayHeading, mapsUrl, sortItems, sourceLabel, type PlanItem } from './planText';

export function ItineraryScreen({ tripId }: { tripId: number }) {
  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => endpoints.trip(tripId) });
  const plan = useQuery({ queryKey: itineraryKey(tripId), queryFn: () => readItinerary(tripId) });
  useRefetchOnFocus(plan.refetch);
  const [adding, setAdding] = useState(false);

  const destination = trip.data?.destination ?? '';
  const days = plan.data?.days.map(day => day.day) ?? [];

  return (
    <Screen refreshControl={<RefreshControl refreshing={plan.isRefetching} onRefresh={() => void plan.refetch()} />}>
      <Stack.Screen options={{ title: 'Itinerariu' }} />
      {plan.isPending && <Muted>Se încarcă itinerariul…</Muted>}
      {plan.isError && !plan.data && (
        <>
          <ErrorText>{errorMessage(plan.error)}</ErrorText>
          <Button title="Reîncearcă" variant="secondary" onPress={() => void plan.refetch()} />
        </>
      )}
      {plan.data && (
        <>
          {adding ? (
            <AddForm tripId={tripId} days={days} onClose={() => setAdding(false)} />
          ) : (
            <Button title="Adaugă de mână" onPress={() => setAdding(true)} />
          )}
          {plan.data.days.map(day => (
            <Section key={day.day} title={dayHeading(day.day)} empty="Nimic programat în ziua asta.">
              {sortItems(day.items).map(item => (
                <ItemRow key={item.id} item={item} days={days} destination={destination} />
              ))}
            </Section>
          ))}
          <Section title="De programat" empty="Nimic de programat. Ce câștigă la vot și ce adaugi din feed apare aici.">
            {plan.data.unscheduled.map(item => (
              <ItemRow key={item.id} item={item} days={days} destination={destination} />
            ))}
          </Section>
        </>
      )}
    </Screen>
  );
}

function Section({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <View style={local.section}>
      <Text accessibilityRole="header" style={local.sectionTitle}>{title}</Text>
      {children.length > 0 ? children : <Muted>{empty}</Muted>}
    </View>
  );
}

function useInvalidatePlan(tripId: number) {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: itineraryKey(tripId) });
}

function ItemRow({ item, days, destination }: { item: PlanItem; days: string[]; destination: string }) {
  const [moving, setMoving] = useState(false);
  const invalidate = useInvalidatePlan(item.trip_id);
  const remove = useMutation({ mutationFn: () => deleteItem(item.id), onSuccess: invalidate });
  const maps = mapsUrl(item, destination);

  const confirmDelete = () =>
    Alert.alert('Ștergi activitatea?', `„${item.title}” dispare din itinerariu pentru tot grupul.`, [
      { text: 'Anulează', style: 'cancel' },
      { text: 'Șterge', style: 'destructive', onPress: () => remove.mutate() },
    ]);

  return (
    <Card>
      <View style={local.itemHead}>
        <Text style={local.time}>{item.start_time ?? '—'}</Text>
        <View style={local.itemBody}>
          <Text style={local.itemTitle}>{item.title}</Text>
          {item.place_name && item.place_name !== item.title && <Text style={local.place}>{item.place_name}</Text>}
          <View style={local.tags}>
            <Text style={local.badge}>{sourceLabel(item.source)}</Text>
            {item.cost_estimate !== null && (
              <Text style={local.cost} accessibilityLabel={`Cost estimat ${formatLei(item.cost_estimate)}`}>
                ~{formatLei(item.cost_estimate)}
              </Text>
            )}
          </View>
        </View>
      </View>
      {moving ? (
        <MoveEditor item={item} days={days} onClose={() => setMoving(false)} />
      ) : (
        <View style={local.actions}>
          {maps && <SmallButton title="Deschide în Hărți" onPress={() => void Linking.openURL(maps)} />}
          <SmallButton title="Mută" onPress={() => setMoving(true)} />
          <SmallButton title="Șterge" danger busy={remove.isPending} onPress={confirmDelete} />
        </View>
      )}
      {remove.isError && <ErrorText>{errorMessage(remove.error)}</ErrorText>}
    </Card>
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
      <Button title="Salvează" busy={move.isPending} onPress={() => move.mutate()} />
      <Button title="Anulează" variant="secondary" disabled={move.isPending} onPress={onClose} />
    </View>
  );
}

function AddForm({ tripId, days, onClose }: { tripId: number; days: string[]; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [cost, setCost] = useState('');
  const [day, setDay] = useState<string | null>(null);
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
      onClose();
    },
  });

  function submit() {
    if (!title.trim()) {
      setInputError('Scrie ce faceți, de exemplu „Patinoar la Rathaus”.');
      return;
    }
    let costValue: number | null = null;
    if (cost.trim()) {
      costValue = parseLei(cost);
      if (costValue === null || costValue > 1_000_000) {
        setInputError('Scrie costul în lei, de exemplu 120 sau 95,50.');
        return;
      }
    }
    setInputError(null);
    add.mutate(costValue);
  }

  return (
    <Card>
      <Text accessibilityRole="header" style={local.formTitle}>Activitate nouă</Text>
      <Field label="Ce faceți" placeholder="ex. Patinoar la Rathaus" value={title} onChangeText={setTitle} maxLength={160} />
      <Field label="Locul (opțional)" placeholder="ex. Wiener Eistraum" value={place} onChangeText={setPlace} maxLength={160} />
      <Field label="Cost estimat, în lei (opțional)" placeholder="ex. 60" inputMode="decimal" value={cost} onChangeText={setCost} />
      <DayTimeChooser days={days} day={day} time={time} onDay={setDay} onTime={setTime} />
      {inputError && <ErrorText>{inputError}</ErrorText>}
      {add.isError && <ErrorText>{errorMessage(add.error)}</ErrorText>}
      <Button title="Adaugă în itinerariu" busy={add.isPending} onPress={submit} />
      <Button title="Anulează" variant="secondary" disabled={add.isPending} onPress={onClose} />
    </Card>
  );
}

function SmallButton({ title, onPress, danger = false, busy = false }: { title: string; onPress: () => void; danger?: boolean; busy?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [local.small, danger && local.smallDanger, (pressed || busy) && local.pressed]}
    >
      <Text style={[local.smallText, danger && local.smallDangerText]}>{title}</Text>
    </Pressable>
  );
}

const local = StyleSheet.create({
  section: { gap: 8 },
  sectionTitle: { color: colors.ink, fontSize: 20, fontFamily: fonts.heading, fontWeight: 'bold', marginTop: 4 },
  itemHead: { flexDirection: 'row', gap: 12 },
  time: { color: colors.ink, fontSize: 16, fontWeight: '700', minWidth: 48 },
  itemBody: { flex: 1, gap: 4 },
  itemTitle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  place: { color: colors.muted, fontSize: 15 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  badge: {
    color: colors.ink,
    backgroundColor: colors.notice,
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 13,
    fontWeight: '600',
  },
  cost: { color: colors.ink, fontSize: 15 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  editor: { gap: 8 },
  formTitle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  small: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.ink,
    justifyContent: 'center',
  },
  smallDanger: { borderColor: colors.danger },
  smallText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  smallDangerText: { color: colors.danger },
  pressed: { opacity: 0.7 },
});
