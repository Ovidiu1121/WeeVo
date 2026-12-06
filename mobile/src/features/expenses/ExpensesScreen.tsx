import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Text } from '../../Typography';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { endpoints } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';
import { Badge, Button, Card, Heading, ErrorText, Muted, Screen } from '../../ui';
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

/** All the trip's expenses: where you stand, "Who owes whom", everyone's balance, and the list. */
export function ExpensesScreen({ tripId }: { tripId: number }) {
  const myId = useSession().session?.user.id;
  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => endpoints.trip(tripId) });
  const overview = useQuery({ queryKey: expensesKey(tripId), queryFn: () => readExpenses(tripId) });
  const data = overview.data;
  const myRole = trip.data?.members.find(member => member.id === myId)?.role;

  return (
    <Screen full dock
      refreshControl={<RefreshControl refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()} />}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.row}><View><Heading>Expenses</Heading>{data && <Muted>Total trip: {formatMoney(data.total_ron)}</Muted>}</View>{trip.data && <Badge tone="peach">{trip.data.member_count} friends</Badge>}</View>
      {overview.isPending && <Muted>Loading…</Muted>}
      {overview.isError && (
        <>
          <ErrorText>{expenseError(overview.error)}</ErrorText>
          <Button title="Retry" variant="secondary" onPress={() => void overview.refetch()} />
        </>
      )}
      {data && (
        <>
          {data.expenses.length > 0 && (
            <Card tone="lavender">
              <Text accessibilityRole="header" style={styles.title}>Who owes whom</Text>
              {data.settlements.length === 0 ? (
                <Muted>Everyone is settled up. Nobody owes anything.</Muted>
              ) : (
                myTransfersFirst(data.settlements, myId).map(transfer => {
                  return (
                    <View key={`${transfer.from.id}-${transfer.to.id}`} accessible accessibilityLabel={transferLabel(transfer,myId)} style={styles.transferRow}>
                      <Text style={styles.name}>{transfer.from.id === myId ? 'You' : transfer.from.name}  →  {transfer.to.id === myId ? 'You' : transfer.to.name}</Text>
                      <Text style={styles.amount}>{formatMoney(transfer.amount_ron)}</Text>
                    </View>
                  );
                })
              )}
              <Button title="Add an expense" onPress={() => router.push(`/trip/${tripId}/expenses/new`)} />
            </Card>
          )}

          <Text accessibilityRole="header" style={styles.section}>
            {data.expenses.length === 0 ? 'No expenses yet' : 'Recent expenses'}
          </Text>
          {data.expenses.length === 0 && (
            <Muted>Whoever pays for something for the group (a stay, tickets, a dinner) adds it here. The app works out who owes whom.</Muted>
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
          {!data.expenses.length && <Button title="Add an expense" onPress={() => router.push(`/trip/${tripId}/expenses/new`)} />}
          <Muted>{positionLabel(data.my_net_ron)}</Muted>
          {data.expenses.length > 0 && (
            <Card>
              <Text accessibilityRole="header" style={styles.title}>Balances</Text>
              {data.balances.map(balance => (
                <View key={balance.user.id} style={styles.row} accessible>
                  <Text style={styles.name}>
                    {balance.user.name}
                    {balance.user.id === myId ? ' (you)' : ''}
                  </Text>
                  <Text style={[styles.amount, toCents(balance.net_ron) < 0 && styles.owe]}>{balanceLabel(balance.net_ron)}</Text>
                </View>
              ))}
              <Muted>Plus: the group owes them. Minus: they owe the group.</Muted>
            </Card>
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

  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={() => setExpanded(!expanded)}><View style={styles.row}>
        <Text style={styles.description}>{expense.description}</Text>
        <Text style={styles.amount}>{formatMoney(expense.amount, expense.currency)}</Text>
      </View>
      <Muted>Paid by {paidBy}</Muted></Pressable>
      {expanded && <>
      {expense.currency === 'EUR' && <Muted>≈ {formatMoney(expense.amount_ron)}</Muted>}
      <Muted>
        Paid by {paidBy} · {splitLabel(expense.split_type, expense.shares.length)} · {expenseDate(expense.created_at)}
      </Muted>
      {myShare && <Text style={styles.share}>Your share: {formatMoney(myShare.amount, expense.currency)}</Text>}
      {remove.isError && <ErrorText>{expenseError(remove.error)}</ErrorText>}
      {deletable &&
        (confirming ? (
          <View style={styles.confirm}>
            <Text style={styles.confirmText}>Delete "{expense.description}"? Balances are recalculated for everyone.</Text>
            <Button title="Yes, delete" busy={remove.isPending} onPress={() => remove.mutate()} />
            <Button title="No, keep it" variant="secondary" disabled={remove.isPending} onPress={() => setConfirming(false)} />
          </View>
        ) : (
          <Button title="Delete" variant="secondary" onPress={() => setConfirming(true)} />
        ))}
      </>}
    </Card>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 4 },
  position: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  owe: { color: colors.danger },
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  section: { color: colors.ink, fontSize: 20, fontWeight: '700', marginTop: 8 },
  transferRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, minHeight: 48, borderRadius: 18, backgroundColor: colors.card, paddingHorizontal: 15 },
  transfer: { color: colors.ink, backgroundColor: colors.card, borderRadius: 18, overflow: 'hidden', padding: 14, fontSize: 16 },
  mine: { backgroundColor: colors.card, borderRadius: 10, paddingHorizontal: 10, fontWeight: '700', overflow: 'hidden' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  name: { color: colors.ink, fontSize: 16, flexShrink: 1 },
  description: { color: colors.ink, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  amount: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  share: { color: colors.ink, fontSize: 15 },
  confirm: { gap: 8, backgroundColor: colors.notice, borderRadius: 12, padding: 12 },
  confirmText: { color: colors.ink, fontSize: 15 },
});
