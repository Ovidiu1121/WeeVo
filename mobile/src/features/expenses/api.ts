import { api, ApiError, errorMessage, registerErrorMessages, type User } from '../../api';
import type { Currency, ExpenseBody } from './money';

registerErrorMessages({
  shares_must_sum_to_amount: 'Sumele fiecăruia trebuie să dea exact totalul.',
  expense_not_found: 'Cheltuiala nu mai există. Poate a șters-o altcineva.',
});

// Generic codes other features may also use with other words: mapped only for the expenses screens.
const MESSAGES: Record<string, string> = {
  not_a_member: 'Plătitorul și cei care împart costul trebuie să fie în excursie.',
  shares_must_sum_to_amount: 'Sumele fiecăruia trebuie să dea exact totalul.',
  expense_not_found: 'Cheltuiala nu mai există. Poate a șters-o altcineva.',
  not_allowed: 'Doar cine a plătit sau organizatorul poate șterge cheltuiala.',
};

/** Romanian message for an error of the expenses endpoints. */
export function expenseError(error: unknown): string {
  return (error instanceof ApiError && MESSAGES[error.code]) || errorMessage(error);
}

export type Expense = {
  id: number;
  trip_id: number;
  paid_by: User;
  amount: number;
  currency: Currency;
  amount_ron: number;
  description: string;
  split_type: 'equal' | 'custom';
  shares: { user: User; amount: number }[];
  created_at: string;
};

export type ExpensesOverview = {
  expenses: Expense[];
  balances: { user: User; net_ron: number }[];
  settlements: { from: User; to: User; amount_ron: number }[];
  my_net_ron: number;
  total_ron: number;
};

// Under ['trip', id]: the trip screen's live socket refetches it on every event (expenses_updated included).
export const expensesKey = (tripId: number) => ['trip', tripId, 'expenses'];

export const readExpenses = (tripId: number) => api<ExpensesOverview>(`/trips/${tripId}/expenses`);
export const addExpense = (tripId: number, body: ExpenseBody) =>
  api<Expense>(`/trips/${tripId}/expenses`, { method: 'POST', body });
export const deleteExpense = (expenseId: number) => api<void>(`/expenses/${expenseId}`, { method: 'DELETE' });
