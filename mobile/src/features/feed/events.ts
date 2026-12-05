import type { LiveEvent } from '../../live';
import type { FeatureEventContext } from '../events';
import type { FeedItem } from './feedLogic';

/** Live events of the feed. The trip screen already refetches ['trip', id, 'feed', …] on every event;
 * here: reaction totals land at once, and a new clip is announced. */
export function onFeedEvent(event: LiveEvent, { tripId, queryClient, notify }: FeatureEventContext) {
  if (event.trip_id !== tripId) return;
  if (event.type === 'feed_item_added') {
    notify('Un clip TikTok nou a intrat în feedul grupului.');
    return;
  }
  if (event.type === 'feed_reacted') {
    const { feed_item_id: id, likes, dislikes } = event;
    if (typeof id !== 'number' || typeof likes !== 'number' || typeof dislikes !== 'number') return;
    queryClient.setQueriesData<FeedItem[]>({ queryKey: ['trip', tripId, 'feed'] }, items =>
      Array.isArray(items) ? items.map(item => (item.id === id ? { ...item, likes, dislikes } : item)) : items
    );
  }
}
