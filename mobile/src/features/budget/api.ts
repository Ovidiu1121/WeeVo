import { api, registerErrorMessages } from '../../api';

registerErrorMessages({ budget_needs_three_members: 'The anonymous budget opens when the trip has at least 3 members.' });

export type BudgetStatus = {
  set_count: number;
  member_count: number;
  you_set: boolean;
  min_group: number;
  range: { upper: number; label: string } | null;
};

type OwnBudget = { max_amount: number | null; currency: 'RON' };

// Scope both reads to the signed-in guest. Status includes the guest-specific you_set field.
// Neither query participates in the trip screen's refetch on every live event.
export const statusKey = (tripId: number, userId?: number) =>
  userId === undefined ? ['budget-status', tripId] : ['budget-status', tripId, userId];
export const ownKey = (tripId: number, userId: number) => ['private-budget', tripId, userId];

export const readStatus = (tripId: number) => api<BudgetStatus>(`/trips/${tripId}/budget/status`);
export const readOwn = (tripId: number) => api<OwnBudget>(`/trips/${tripId}/budget`);
export const saveOwn = (tripId: number, amount: number) =>
  api<OwnBudget>(`/trips/${tripId}/budget`, { method: 'PUT', body: { max_amount: amount } });
