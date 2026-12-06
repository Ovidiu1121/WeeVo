import type { LiveEvent } from '../../live';
import type { FeatureEventContext } from '../events';
import { messagesKey, thinkingKey } from './api';
import { asMessage, mergeMessages, type ChatMessage } from './chatText';

/** `message_created` / `message_updated` (an assistant card changed): show the message at once; the trip
 * screen's refetch of ['trip', id] follows. */
export function onChatEvent(event: LiveEvent, { tripId, queryClient }: FeatureEventContext) {
  // The assistant is reading a message: the chat shows "WeeVo AI is thinking…" until it's done.
  if (event.type === 'assistant_thinking' && event.trip_id === tripId) {
    queryClient.setQueryData<number | null>(thinkingKey(tripId), event.thinking === true ? Date.now() : null);
    return;
  }
  if ((event.type !== 'message_created' && event.type !== 'message_updated') || event.trip_id !== tripId) return;
  const message = asMessage(event.message);
  if (!message || message.trip_id !== tripId) return;
  queryClient.setQueryData<ChatMessage[]>(messagesKey(tripId), old => old && mergeMessages(old, [message]));
}
