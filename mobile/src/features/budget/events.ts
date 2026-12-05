import type { LiveEvent } from '../../live';
import type { FeatureEventContext } from '../events';
import { statusKey, type BudgetStatus } from './api';
import { budgetNotice } from './budgetText';

export function onBudgetEvent(event: LiveEvent, { tripId, queryClient, notify }: FeatureEventContext) {
  const filter = { queryKey: statusKey(tripId), type: 'active' as const };
  if (event.type === 'connected' || event.type === 'member_joined') {
    void queryClient.invalidateQueries(filter);
    return;
  }
  if (event.type !== 'budget_status' || event.trip_id !== tripId) return;
  const count = event.set_count;
  const members = event.member_count;
  if (typeof count !== 'number' || typeof members !== 'number' || count < 0 || count > members) return;

  const previous = queryClient.getQueriesData<BudgetStatus>(filter)[0]?.[1];
  queryClient.setQueriesData<BudgetStatus>(filter, status =>
    status && { ...status, set_count: count, member_count: members }
  );
  const message = budgetNotice(previous?.set_count, count, members);
  if (message) notify(message);
}
