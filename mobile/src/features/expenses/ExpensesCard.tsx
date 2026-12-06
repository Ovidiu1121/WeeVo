import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Text } from '../../Typography';
import { StyleSheet } from 'react-native';
import type { TripDetail } from '../../api';
import { colors } from '../../theme';
import { Button, Card, ErrorText, Muted } from '../../ui';
import { expenseError, expensesKey, readExpenses } from './api';
import { formatMoney, positionLabel, toCents } from './money';

/** Expenses section of the trip screen: the total, where you stand, and the way to the details. */
export function ExpensesCard({ trip }: { trip: TripDetail }) {
  const overview = useQuery({ queryKey: expensesKey(trip.id), queryFn: () => readExpenses(trip.id) });
  const data = overview.data;
  const open = () => router.push(`/trip/${trip.id}/expenses`);

  return (
    <Card>
      <Text accessibilityRole="header" style={styles.title}>Expenses</Text>
      {overview.isPending && <Muted>Loading…</Muted>}
      {overview.isError && <ErrorText>{expenseError(overview.error)}</ErrorText>}
      {data &&
        (data.expenses.length === 0 ? (
          <>
            <Muted>No expenses yet. Whoever pays for something for the group adds it here, and the app works out who owes whom.</Muted>
            <Button title="Add an expense" onPress={() => router.push(`/trip/${trip.id}/expenses/new`)} />
          </>
        ) : (
          <>
            <Muted>Group total spent: {formatMoney(data.total_ron)}</Muted>
            <Text style={[styles.position, toCents(data.my_net_ron) < 0 && styles.owe]}>{positionLabel(data.my_net_ron)}</Text>
            <Button title="View expenses" variant="secondary" onPress={open} />
          </>
        ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  position: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  owe: { color: colors.danger },
});
