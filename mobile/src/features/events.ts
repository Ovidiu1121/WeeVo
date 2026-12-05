import type { QueryClient } from '@tanstack/react-query';
import type { LiveEvent } from '../live';
import { onBudgetEvent } from './budget/events';
import { onChatEvent } from './chat/events';
import { onDigestEvent } from './digest/events';
import { onExpensesEvent } from './expenses/events';
import { onFeedEvent } from './feed/events';
import { onItineraryEvent } from './itinerary/events';
import { onPollsEvent } from './polls/events';
import { onSuggestionsEvent } from './suggestions/events';

export type FeatureEventContext = {
  tripId: number;
  queryClient: QueryClient;
  /** Shows a short notice on the trip screen. */
  notify: (text: string) => void;
};

/** Called by the trip screen for every live event. The trip screen already refetches
 * every query whose key starts with ['trip', tripId]; features add their own reactions. */
export function handleFeatureEvent(event: LiveEvent, context: FeatureEventContext) {
  onBudgetEvent(event, context);
  onPollsEvent(event, context);
  onChatEvent(event, context);
  onFeedEvent(event, context);
  onItineraryEvent(event, context);
  onExpensesEvent(event, context);
  onDigestEvent(event, context);
  onSuggestionsEvent(event, context);
}
