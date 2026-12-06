import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Text } from '../../Typography';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { endpoints } from '../../api';
import { Icon, IconCircle, icons, ListCard, Pill, PillButton, SectionLabel, Title, text } from '../../design';
import { useSession } from '../../session';
import { colors, fonts } from '../../theme';
import { ErrorText, Muted, Screen } from '../../ui';
import { deleteExpense, expenseError, expensesKey, readExpenses, type Expense } from './api';
import {
  balanceLabel,
  canDelete,
  expenseDate,
  formatMoney,
  myTransfersFirst,
  positionLabel,
  splitLabel,
  toCents,
  transferLabel,
} from './money';

/** All the trip's expenses: "Who owes whom" (your transfers first), the list, and everyone's balance. */
export function ExpensesScreen({ tripId }: { tripId: number }) {
  const myId = useSession().session?.user.id;
  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => endpoints.trip(tripId) });
  const overview = useQuery({ queryKey: expensesKey(tripId), queryFn: () => readExpenses(tripId) });
  const data = overview.data;
  const myRole = trip.data?.members.find(member => member.id === myId)?.role;
  const addExpense = () => router.push(`/trip/${tripId}/expenses/new`);

  return (
    <Screen full dock
      refreshControl={<RefreshControl refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()} />}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <Title subtitle={data ? `Total trip: ${formatMoney(data.total_ron)}` : undefined}>Expenses</Title>
        {trip.data && <Pill tone="peach" style={styles.headerPill}>{trip.data.member_count === 1 ? '1 friend' : `${trip.data.member_count} friends`}</Pill>}
      </View>
      {overview.isPending && <Muted>Loading…</Muted>}
      {overview.isError && (
        <>
          <ErrorText>{expenseError(overview.error)}</ErrorText>
          <PillButton title="Retry" variant="outline" onPress={() => void overview.refetch()} />
        </>
      )}
      {data && (
        <>
          {data.expenses.length > 0 && (
            <View style={styles.owes}>
              <View style={styles.owesHead}>
                <Text accessibilityRole="header" style={styles.owesTitle}>Who owes whom</Text>
                <Icon name={icons.swap} size={24} />
              </View>
              <Text style={styles.position}>{positionLabel(data.my_net_ron)}</Text>
              {data.settlements.length === 0 ? (
                <Text style={styles.settled}>Everyone is settled up. Nobody owes anything.</Text>
              ) : (
                myTransfersFirst(data.settlements, myId).map(transfer => (
                  <View key={`${transfer.from.id}-${transfer.to.id}`} accessible accessibilityLabel={transferLabel(transfer, myId)} style={styles.transfer}>
                    <View style={styles.transferNames}>
                      <Text numberOfLines={1} style={styles.name}>{transfer.from.id === myId ? 'You' : transfer.from.name}</Text>
                      <Icon name={icons.forward} size={20} color={colors.accent} />
                      <Text numberOfLines={1} style={styles.name}>{transfer.to.id === myId ? 'You' : transfer.to.name}</Text>
                    </View>
                    <Text style={styles.transferAmount}>{formatMoney(transfer.amount_ron)}</Text>
                  </View>
                ))
              )}
              <PillButton title="Add an expense" icon={icons.add} size="lg" onPress={addExpense} />
            </View>
          )}

          <SectionLabel>{data.expenses.length === 0 ? 'No expenses yet' : 'Recent expenses'}</SectionLabel>
          {data.expenses.length === 0 && (
            <>
              <Muted>Whoever pays for something for the group (a stay, tickets, a dinner) adds it here. The app works out who owes whom.</Muted>
              <PillButton title="Add an expense" icon={icons.add} size="lg" onPress={addExpense} />
            </>
          )}
          {data.expenses.map(expense => (
            <ExpenseRow
              key={expense.id}
              expense={expense}
              tripId={tripId}
              myId={myId}
              deletable={canDelete(expense.paid_by.id, myId, myRole)}
            />
          ))}

          {data.expenses.length > 0 && (
            <>
              <SectionLabel>Balances</SectionLabel>
              <ListCard>
                {data.balances.map(balance => (
                  <View key={balance.user.id} style={styles.balance} accessible>
                    <Text numberOfLines={1} style={styles.balanceName}>
                      {balance.user.name}
                      {balance.user.id === myId ? ' (you)' : ''}
                    </Text>
                    <Text style={[styles.amount, toCents(balance.net_ron) < 0 && styles.owe]}>{balanceLabel(balance.net_ron)}</Text>
                  </View>
                ))}
                <Text style={text.small}>Plus: the group owes them. Minus: they owe the group.</Text>
              </ListCard>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

function ExpenseRow({
  expense,
  tripId,
  myId,
  deletable,
}: {
  expense: Expense;
  tripId: number;
  myId: number | undefined;
  deletable: boolean;
}) {
  const client = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteExpense(expense.id),
    onSettled: () => client.invalidateQueries({ queryKey: expensesKey(tripId) }),
  });
  const myShare = expense.shares.find(share => share.user.id === myId);
  const paidBy = expense.paid_by.id === myId ? 'you' : expense.paid_by.name;
  const amount = formatMoney(expense.amount, expense.currency);

  return (
    <ListCard style={styles.expense}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${expense.description}, ${amount}, paid by ${paidBy}`}
        accessibilityState={{ expanded }} accessibilityHint={expanded ? 'Hides the details' : 'Shows the split and your share'}
        onPress={() => setExpanded(!expanded)} style={styles.expenseRow}>
        <IconCircle icon={icons.wallet} tone="notice" size={42} />
        <View style={styles.expenseText}>
          <Text style={styles.description}>{expense.description}</Text>
          <Text style={text.small}>Paid by {paidBy}</Text>
        </View>
        <Text style={styles.amount}>{amount}</Text>
      </Pressable>
      {expanded && (
        <View style={styles.details}>
          {expense.currency === 'EUR' && <Text style={text.small}>≈ {formatMoney(expense.amount_ron)}</Text>}
          <Text style={text.small}>
            {splitLabel(expense.split_type, expense.shares.length)} · {expenseDate(expense.created_at)}
          </Text>
          {myShare && <Text style={text.body}>Your share: {formatMoney(myShare.amount, expense.currency)}</Text>}
          {remove.isError && <ErrorText>{expenseError(remove.error)}</ErrorText>}
          {deletable &&
            (confirming ? (
              <View style={styles.confirm}>
                <Text style={text.body}>Delete "{expense.description}"? Balances are recalculated for everyone.</Text>
                <View style={styles.buttons}>
                  <PillButton title="No, keep it" variant="outline" disabled={remove.isPending} onPress={() => setConfirming(false)} style={styles.flex} />
                  <PillButton title="Yes, delete" busy={remove.isPending} onPress={() => remove.mutate()} style={styles.flex} />
                </View>
              </View>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${expense.description}`} onPress={() => setConfirming(true)}
                style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
                <Icon name={icons.trash} size={17} color={colors.danger} />
                <Text style={styles.linkText}>Delete</Text>
              </Pressable>
            ))}
        </View>
      )}
    </ListCard>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  headerPill: { marginTop: 6 },
  owes: { backgroundColor: colors.lavender, borderRadius: 28, padding: 20, gap: 10 },
  owesHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  owesTitle: { flex: 1, color: colors.ink, fontSize: 17, lineHeight: 24, fontFamily: fonts.heading },
  position: { color: colors.ink, fontSize: 13, fontWeight: '600', marginTop: -4 },
  settled: { color: colors.ink, fontSize: 14, lineHeight: 20 },
  transfer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 48,
    borderRadius: 22, backgroundColor: colors.card, paddingHorizontal: 16, paddingVertical: 10 },
  transferNames: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, color: colors.ink, fontSize: 15, fontWeight: '600' },
  transferAmount: { color: colors.ink, fontSize: 15, fontFamily: fonts.heading },
  expense: { paddingVertical: 14, gap: 10 },
  expenseRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  expenseText: { flex: 1, gap: 2 },
  description: { color: colors.ink, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  amount: { color: colors.ink, fontSize: 15, fontFamily: fonts.heading },
  owe: { color: colors.danger },
  details: { gap: 6, borderTopWidth: 1, borderTopColor: colors.selected, paddingTop: 10 },
  confirm: { gap: 10, backgroundColor: colors.notice, borderRadius: 18, padding: 14 },
  buttons: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  link: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingRight: 8 },
  linkText: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  balance: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 32 },
  balanceName: { flex: 1, color: colors.ink, fontSize: 15 },
  pressed: { opacity: 0.75 },
});
