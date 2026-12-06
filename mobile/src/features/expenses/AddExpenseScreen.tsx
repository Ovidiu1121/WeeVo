import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Text } from '../../Typography';
import { Keyboard, StyleSheet, View } from 'react-native';
import { endpoints, errorMessage, type Member } from '../../api';
import { formatDateRange } from '../../dates';
import { useSession } from '../../session';
import { icons, InfoPanel, PillButton, ScreenHeader, Title } from '../../design';
import { colors, layout } from '../../theme';
import { ErrorText, Field, Muted, Screen } from '../../ui';
import { addExpense, expenseError, expensesKey } from './api';
import { Chip, chipRow } from './Chip';
import {
  buildExpense,
  parseAmount,
  perPersonLabel,
  remainingCents,
  remainingLabel,
  type Currency,
  type ExpenseBody,
} from './money';

/** Add an expense: what, how much, who paid, and how it's split. */
export function AddExpenseScreen({ tripId }: { tripId: number }) {
  const myId = useSession().session?.user.id;
  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => endpoints.trip(tripId) });

  return (
    <Screen full>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader back={`/trip/${tripId}/expenses`} />
      <Title subtitle={trip.data ? `${trip.data.destination} • ${formatDateRange(trip.data.start_date, trip.data.end_date)}` : undefined}>New expense</Title>
      {trip.isPending && <Muted>Loading…</Muted>}
      {trip.isError && <ErrorText>{errorMessage(trip.error)}</ErrorText>}
      {trip.data && myId !== undefined && <ExpenseForm tripId={tripId} members={trip.data.members} myId={myId} />}
    </Screen>
  );
}

function ExpenseForm({ tripId, members, myId }: { tripId: number; members: Member[]; myId: number }) {
  const client = useQueryClient();
  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');
  const [currency, setCurrency] = useState<Currency>('RON');
  const [paidBy, setPaidBy] = useState(myId);
  const [split, setSplit] = useState<'equal' | 'custom'>('equal');
  const [participants, setParticipants] = useState(() => members.map(member => member.id));
  const [shareTexts, setShareTexts] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: ExpenseBody) => addExpense(tripId, body),
    onSuccess: () => {
      Keyboard.dismiss();
      void client.invalidateQueries({ queryKey: expensesKey(tripId) });
      router.back();
    },
  });

  const totalCents = parseAmount(amountText);
  const name = (member: Member) => (member.id === myId ? 'Me' : member.name);
  const edited = () => {
    setFormError(null);
    save.reset();
  };
  const toggle = (id: number) => {
    edited();
    setParticipants(current => (current.includes(id) ? current.filter(other => other !== id) : [...current, id]));
  };

  function submit() {
    const result = buildExpense({ description, amountText, currency, paidBy, split, participants, shareTexts });
    if ('error' in result) {
      setFormError(result.error);
      return;
    }
    save.mutate(result.body);
  }

  let splitHint: string | null = null;
  if (split === 'equal' && totalCents !== null && totalCents > 0 && participants.length > 0) {
    splitHint = perPersonLabel(totalCents, participants.length, currency);
  } else if (split === 'custom') {
    const remaining = totalCents === null ? null : remainingCents(totalCents, Object.values(shareTexts));
    splitHint =
      totalCents === null ? 'Enter the total amount first.' : remaining === null ? 'Check the amounts entered below.' : remainingLabel(remaining, currency);
  }

  return (
    <View style={styles.form}>
      <Field
        label="What was it for"
        placeholder="Dinner at Figlmuller"
        value={description}
        maxLength={200}
        onChangeText={text => {
          setDescription(text);
          edited();
        }}
      />
      <Field
        label="Amount"
        placeholder="120.50"
        inputMode="decimal"
        value={amountText}
        onChangeText={text => {
          setAmountText(text);
          edited();
        }}
      />
      <View style={chipRow} accessibilityRole="radiogroup" accessibilityLabel="Currency">
        {(['RON', 'EUR'] as const).map(code => (
          <Chip
            key={code}
            role="radio"
            label={code === 'RON' ? 'RON' : 'EUR'}
            selected={currency === code}
            onPress={() => {
              setCurrency(code);
              edited();
            }}
          />
        ))}
      </View>
      {currency === 'EUR' && <InfoPanel icon={icons.info} tone="notice">Balances are in RON: euros are converted at the app's fixed rate.</InfoPanel>}

      <Text style={styles.label}>Who paid</Text>
      <View style={chipRow} accessibilityRole="radiogroup" accessibilityLabel="Who paid">
        {members.map(member => (
          <Chip
            key={member.id}
            role="radio"
            label={name(member)}
            selected={paidBy === member.id}
            onPress={() => {
              setPaidBy(member.id);
              edited();
            }}
          />
        ))}
      </View>

      <Text style={styles.label}>How to split</Text>
      <View style={chipRow} accessibilityRole="radiogroup" accessibilityLabel="How to split">
        <Chip role="radio" label="Equally" selected={split === 'equal'} onPress={() => { setSplit('equal'); edited(); }} />
        <Chip role="radio" label="By amounts" selected={split === 'custom'} onPress={() => { setSplit('custom'); edited(); }} />
      </View>

      {split === 'equal' ? (
        <>
          <Text style={styles.label}>Who shares the cost</Text>
          <View style={chipRow}>
            {members.map(member => (
              <Chip key={member.id} label={name(member)} selected={participants.includes(member.id)} onPress={() => toggle(member.id)} />
            ))}
          </View>
        </>
      ) : (
        <>
          <Muted>How much each person owes (leave empty for anyone not taking part):</Muted>
          {members.map(member => (
            <Field
              key={member.id}
              label={name(member)}
              accessibilityLabel={`Share: ${name(member)}`}
              placeholder="0"
              inputMode="decimal"
              value={shareTexts[member.id] ?? ''}
              onChangeText={text => {
                setShareTexts(current => ({ ...current, [member.id]: text }));
                edited();
              }}
            />
          ))}
        </>
      )}
      {splitHint && (
        <Text accessibilityLiveRegion="polite" style={styles.hint}>
          {splitHint}
        </Text>
      )}

      {formError && <ErrorText>{formError}</ErrorText>}
      {save.isError && <ErrorText>{expenseError(save.error)}</ErrorText>}
      <PillButton title="Save expense" size="lg" busy={save.isPending} onPress={submit} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14, marginTop: 4 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600', marginTop: 6 },
  hint: { color: colors.ink, backgroundColor: colors.notice, borderRadius: layout.radius, paddingHorizontal: 18, paddingVertical: 14, fontSize: 14, fontWeight: '600', overflow: 'hidden' },
});
