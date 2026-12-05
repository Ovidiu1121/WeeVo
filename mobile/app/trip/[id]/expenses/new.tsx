import { useLocalSearchParams } from 'expo-router';
import { AddExpenseScreen } from '../../../../src/features/expenses/AddExpenseScreen';

export default function NewTripExpense() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  return <AddExpenseScreen tripId={id} />;
}
