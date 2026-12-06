import type { LiveEvent } from '../../live';
import type { FeatureEventContext } from '../events';
import { messagesKey } from './api';
import { asMessage, mergeMessages, type ChatMessage } from './chatText';

/** `message_created` / `message_updated` (an assistant card changed): show the message at once; the trip
 * screen's refetch of ['trip', id] follows. */
export function onChatEvent(event: LiveEvent, { tripId, queryClient }: FeatureEventContext) {
  if ((event.type !== 'message_created' && event.type !== 'message_updated') || event.trip_id !== tripId) return;
  const message = asMessage(event.message);
  if (!message || message.trip_id !== tripId) return;
  queryClient.setQueryData<ChatMessage[]>(messagesKey(tripId), old => old && mergeMessages(old, [message]));
}
