import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Text } from '../../Typography';
import { Pressable, StyleSheet, View } from 'react-native';
import type { TripDetail } from '../../api';
import { Icon, icons, text } from '../../design';
import { colors, fonts, layout } from '../../theme';
import { expenseError, expensesKey, readExpenses } from './api';
import { positionLabel } from './money';

/** The „Expenses" tile of the trip home (next to the budget tile): where you stand, and the way to the details. */
export function ExpensesCard({ trip }: { trip: TripDetail }) {
  const overview = useQuery({ queryKey: expensesKey(trip.id), queryFn: () => readExpenses(trip.id) });
  const data = overview.data;
  const status = data ? (data.expenses.length === 0 ? 'No expenses yet' : positionLabel(data.my_net_ron)) : null;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={['Expenses', status].filter(Boolean).join(', ')}
      onPress={() => router.push(`/trip/${trip.id}/expenses`)} style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}>
      <View style={styles.head}>
        <Text style={styles.title}>Expenses</Text>
        <Icon name={icons.money} size={26} />
      </View>
      {overview.isError ? <Text style={[text.small, { color: colors.danger }]}>{expenseError(overview.error)}</Text> :
        <Text style={text.body}>{status ?? 'Loading…'}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, minHeight: 144, padding: 16, borderRadius: layout.radius, justifyContent: 'space-between', gap: 14,
    backgroundColor: colors.notice, borderWidth: 1, borderColor: colors.rule },
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1, color: colors.ink, fontFamily: fonts.heading, fontSize: 16, lineHeight: 21 },
});
