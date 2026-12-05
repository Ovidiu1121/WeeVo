import { useQuery, useQueryClient } from '@tanstack/react-query';
import { messagesKey, readMessages } from './api';
import { mergeMessages, type ChatMessage } from './chatText';

/** The trip's chat as far back as it was loaded. Each refetch reads the latest page and merges it into
 * what is cached, so older pages loaded on the chat screen stay (messages are never edited or deleted). */
export function useMessages(tripId: number) {
  const client = useQueryClient();
  const key = messagesKey(tripId);
  return useQuery({
    queryKey: key,
    queryFn: async () => mergeMessages(client.getQueryData<ChatMessage[]>(key) ?? [], await readMessages(tripId)),
  });
}
