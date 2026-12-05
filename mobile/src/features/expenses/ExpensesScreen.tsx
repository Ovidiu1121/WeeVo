import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { endpoints } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';
import { Button, Card, ErrorText, Muted, Screen } from '../../ui';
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

/** All the trip's expenses: where you stand, „Cine cui dă", everyone's balance, and the list. */
export function ExpensesScreen({ tripId }: { tripId: number }) {
  const myId = useSession().session?.user.id;
  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => endpoints.trip(tripId) });
  const overview = useQuery({ queryKey: expensesKey(tripId), queryFn: () => readExpenses(tripId) });
  const data = overview.data;
  const myRole = trip.data?.members.find(member => member.id === myId)?.role;

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()} />}
    >
      <Stack.Screen options={{ title: 'Cheltuieli' }} />
      {overview.isPending && <Muted>Se încarcă…</Muted>}
      {overview.isError && (
        <>
          <ErrorText>{expenseError(overview.error)}</ErrorText>
          <Button title="Reîncearcă" variant="secondary" onPress={() => void overview.refetch()} />
        </>
      )}
      {data && (
        <>
          <View style={styles.summary}>
            <Text style={[styles.position, toCents(data.my_net_ron) < 0 && styles.owe]}>{positionLabel(data.my_net_ron)}</Text>
            <Muted>Total cheltuit de grup: {formatMoney(data.total_ron)}</Muted>
          </View>
          <Button title="Adaugă o cheltuială" onPress={() => router.push(`/trip/${tripId}/expenses/new`)} />

          {data.expenses.length > 0 && (
            <Card>
              <Text accessibilityRole="header" style={styles.title}>Cine cui dă</Text>
              {data.settlements.length === 0 ? (
                <Muted>Toată lumea e la zi. Nimeni nu datorează nimic.</Muted>
              ) : (
                myTransfersFirst(data.settlements, myId).map(transfer => {
                  const mine = transfer.from.id === myId || transfer.to.id === myId;
                  return (
                    <Text key={`${transfer.from.id}-${transfer.to.id}`} style={[styles.transfer, mine && styles.mine]}>
                      {transferLabel(transfer, myId)}
                    </Text>
                  );
                })
              )}
              <Muted>Sumele sunt în lei; așa ajung toți la zi cu cât mai puține transferuri.</Muted>
            </Card>
          )}

          {data.expenses.length > 0 && (
            <Card>
              <Text accessibilityRole="header" style={styles.title}>Solduri</Text>
              {data.balances.map(balance => (
                <View key={balance.user.id} style={styles.row} accessible>
                  <Text style={styles.name}>
                    {balance.user.name}
                    {balance.user.id === myId ? ' (tu)' : ''}
                  </Text>
                  <Text style={[styles.amount, toCents(balance.net_ron) < 0 && styles.owe]}>{balanceLabel(balance.net_ron)}</Text>
                </View>
              ))}
              <Muted>Plus: grupul îi datorează. Minus: are de dat.</Muted>
            </Card>
          )}

          <Text accessibilityRole="header" style={styles.section}>
            {data.expenses.length === 0 ? 'Încă nicio cheltuială' : 'Toate cheltuielile'}
          </Text>
          {data.expenses.length === 0 && (
            <Muted>Cine plătește ceva pentru grup (cazare, bilete, o cină) o trece aici. Aplicația socotește cine cui dă.</Muted>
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
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteExpense(expense.id),
    onSettled: () => client.invalidateQueries({ queryKey: expensesKey(tripId) }),
  });
  const myShare = expense.shares.find(share => share.user.id === myId);
  const paidBy = expense.paid_by.id === myId ? 'tu' : expense.paid_by.name;

  return (
    <Card>
      <View style={styles.row}>
        <Text style={styles.description}>{expense.description}</Text>
        <Text style={styles.amount}>{formatMoney(expense.amount, expense.currency)}</Text>
      </View>
      {expense.currency === 'EUR' && <Muted>≈ {formatMoney(expense.amount_ron)}</Muted>}
      <Muted>
        A plătit {paidBy} · {splitLabel(expense.split_type, expense.shares.length)} · {expenseDate(expense.created_at)}
      </Muted>
      {myShare && <Text style={styles.share}>Partea ta: {formatMoney(myShare.amount, expense.currency)}</Text>}
      {remove.isError && <ErrorText>{expenseError(remove.error)}</ErrorText>}
      {deletable &&
        (confirming ? (
          <View style={styles.confirm}>
            <Text style={styles.confirmText}>Ștergi „{expense.description}”? Soldurile se recalculează pentru toți.</Text>
            <Button title="Da, șterge" busy={remove.isPending} onPress={() => remove.mutate()} />
            <Button title="Nu, păstreaz-o" variant="secondary" disabled={remove.isPending} onPress={() => setConfirming(false)} />
          </View>
        ) : (
          <Button title="Șterge" variant="secondary" onPress={() => setConfirming(true)} />
        ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 4 },
  position: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  owe: { color: colors.danger },
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  section: { color: colors.ink, fontSize: 20, fontWeight: '700', marginTop: 8 },
  transfer: { color: colors.ink, fontSize: 16, paddingVertical: 6 },
  mine: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 10, fontWeight: '700', overflow: 'hidden' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  name: { color: colors.ink, fontSize: 16, flexShrink: 1 },
  description: { color: colors.ink, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  amount: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  share: { color: colors.ink, fontSize: 15 },
  confirm: { gap: 8, backgroundColor: colors.notice, borderRadius: 12, padding: 12 },
  confirmText: { color: colors.ink, fontSize: 15 },
});
