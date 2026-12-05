import { useLocalSearchParams } from 'expo-router';
import { ExpensesScreen } from '../../../../src/features/expenses/ExpensesScreen';

export default function TripExpenses() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  return <ExpensesScreen tripId={id} />;
}
