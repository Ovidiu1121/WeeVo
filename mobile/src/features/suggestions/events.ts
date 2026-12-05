import type { LiveEvent } from '../../live';
import type { FeatureEventContext } from '../events';
import { suggestionsKey } from './api';

/** A budget changed (or we reconnected): what fits may have changed too. Only an open suggestions
 * screen refetches; the others are refreshed the next time it opens. */
export function onSuggestionsEvent(event: LiveEvent, { tripId, queryClient }: FeatureEventContext) {
  if (event.type === 'budget_status' || event.type === 'member_joined' || event.type === 'connected') {
    void queryClient.invalidateQueries({ queryKey: suggestionsKey(tripId) });
  }
}
