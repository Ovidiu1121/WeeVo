import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Back } from '../../TripChrome';
import { formatDateRange } from '../../dates';
import { useState } from 'react';
import { Text } from '../../Typography';
import { Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { endpoints, errorMessage } from '../../api';
import { useSession } from '../../session';
import { colors, fonts } from '../../theme';
import { Badge, Button, Card, ErrorText, Field, Heading, Muted, Notice, Screen } from '../../ui';
import { ownKey, readOwn, readStatus, saveOwn, statusKey, type BudgetStatus } from './api';
import { checkBudget, formatAmount } from './budgetText';

type Props = { tripId: number; userId: number };

function PrivateEditor({ tripId, userId, status, onClose }: Props & { status: BudgetStatus; onClose: (saved: boolean) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);
  const own = useQuery({ queryKey: ownKey(tripId, userId), queryFn: () => readOwn(tripId), gcTime: 0 });
  const amount = own.data?.max_amount;
  const value = draft ?? (amount == null ? '' : formatAmount(amount));
  const save = useMutation({
    mutationFn: (next: number) => saveOwn(tripId, next),
    gcTime: 0,
    onSuccess: () => {
      Keyboard.dismiss();
      onClose(true);
    },
  });

  function submit() {
    const parsed = checkBudget(value);
    if ('error' in parsed) {
      setInputError(parsed.error);
      return;
    }
    save.mutate(parsed.amount);
  }

  return (
    <View style={local.actions}>
      {own.isPending ? <Muted>Loading your budget…</Muted> : own.isError ? (
        <>
          <ErrorText>{errorMessage(own.error)}</ErrorText>
          <Button title="Try again" variant="secondary" onPress={() => void own.refetch()} />
        </>
      ) : (
        <>
          <Card>
            <View style={local.row}><Muted>Maximum per person</Muted>
              <Pressable accessibilityRole="button" onPress={() => setVisible(!visible)} hitSlop={8}><Text style={local.link}>{visible ? 'Hide' : 'Show'}</Text></Pressable></View>
            <View style={local.amountRow}>
              <TextInput accessibilityLabel="Maximum budget in RON" inputMode="decimal" secureTextEntry={!visible}
                autoCorrect={false} selectTextOnFocus editable={!save.isPending} placeholder="0" placeholderTextColor={colors.rule}
                value={value} onChangeText={text => {setDraft(text); setInputError(null); save.reset();}} onSubmitEditing={submit} style={local.amount} />
              <Text style={local.title}>RON</Text>
            </View>
            {status.range && <Muted>Group range · {status.range.label}</Muted>}
          </Card>
          <Card tone="lavender"><Muted>Your amount is secret. The group only sees suggestions that fit everyone.</Muted></Card>
          <BudgetProgress status={status} />
          {inputError && <ErrorText>{inputError}</ErrorText>}
          {save.isError && <ErrorText>{errorMessage(save.error)}</ErrorText>}
          <View style={{flexGrow: 1, minHeight: 16}} />
          <Button title="Set budget" busy={save.isPending} onPress={submit} />
        </>
      )}
      <Pressable accessibilityRole="button" disabled={save.isPending} style={{alignSelf: 'center', padding: 8}} onPress={() => onClose(false)}><Muted>Cancel</Muted></Pressable>
    </View>
  );
}

function BudgetProgress({status}: {status: BudgetStatus}) {
  const waiting = status.member_count - status.set_count;
  return <Card tone="peach"><Text style={local.title}>{status.set_count}/{status.member_count} budgets set</Text>
    <Muted>{waiting ? `Waiting on ${waiting} friend${waiting === 1 ? '' : 's'}` : 'Everyone is ready'}</Muted></Card>;
}

function MemberBudget({ tripId, userId }: Props) {
  const client = useQueryClient();
  const key = statusKey(tripId, userId);
  const status = useQuery({ queryKey: key, queryFn: () => readStatus(tripId) });
  const [editing, setEditing] = useState(true);
  const [saved, setSaved] = useState(false);

  function closeEditor(didSave: boolean) {
    setEditing(false);
    setSaved(didSave);
    if (didSave) void client.invalidateQueries({ queryKey: key, exact: true });
  }

  const data = status.data;
  return (
    <View style={local.actions}>

      {status.isPending && <Muted>Loading…</Muted>}
      {status.isError && <ErrorText>{errorMessage(status.error)}</ErrorText>}
      {data && (
        <>

          {data.member_count < data.min_group ? (
            <Muted>The anonymous budget opens when the trip has at least {data.min_group} members.</Muted>
          ) : (
            <>
              {!editing && data.range && <Muted>Group range · {data.range.label}</Muted>}
              {!data.range && <Muted>{data.set_count >= data.min_group ? 'Refresh the budgets to see the group range.' : `The group range is available once at least ${data.min_group} budgets are set.`}</Muted>}
              {saved && <Notice>Your budget was saved.</Notice>}
              {editing ? <PrivateEditor status={data} tripId={tripId} userId={userId} onClose={closeEditor} /> : (
                <Button title={data.you_set || saved ? 'Change my budget' : 'Set my budget'}
                  onPress={() => { setSaved(false); setEditing(true); }} />
              )}
            </>
          )}
          {(!editing || data.member_count < data.min_group) && <BudgetProgress status={data} />}
        </>
      )}
      {!editing && !status.isPending && (
        <Button title="Refresh budgets" variant="secondary" busy={status.isFetching} onPress={() => void status.refetch()} />
      )}
    </View>
  );
}

export function BudgetScreen() {
  const id = Number(useLocalSearchParams<{id:string}>().id);
  const { session } = useSession();
  const trip = useQuery({ queryKey: ['trip', id], queryFn: () => endpoints.trip(id) });
  return <Screen full><Stack.Screen options={{ headerShown: false }} />
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Back to={`/trip/${id}`} /><Badge lock>Nobody sees your amount</Badge></View>
    <View style={{flexGrow: 1, paddingTop: '14%', gap: 14}}>
      <Heading>Set your max budget</Heading>
      {trip.data && <Muted>{trip.data.destination} · {formatDateRange(trip.data.start_date, trip.data.end_date)} (per person)</Muted>}
      {session && <MemberBudget key={`${id}-${session.user.id}`} tripId={id} userId={session.user.id} />}
    </View></Screen>;
}

const local = StyleSheet.create({
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  count: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  range: { color: colors.ink, fontSize: 16 },
  actions: { gap: 14, flexGrow: 1 },
  row: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  amountRow: {flexDirection: 'row', alignItems: 'baseline', gap: 8, minHeight: 80},
  amount: {flexShrink: 1, minWidth: 60, fontFamily: fonts.heading, fontSize: 36, color: colors.ink, paddingVertical: 0},
  link: {color: colors.muted, fontWeight: '600', fontSize: 14},
});
