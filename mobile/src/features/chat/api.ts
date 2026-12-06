import { api } from '../../api';
import { PAGE_SIZE, type ChatMessage } from './chatText';

/** The latest page of the trip's chat, shared by the trip screen card and the chat screen.
 * Under ['trip', id] so the trip screen's live socket refetches it on every event. */
export const messagesKey = (tripId: number) => ['trip', tripId, 'messages'] as const;

export const readMessages = (tripId: number, beforeId?: number) =>
  api<ChatMessage[]>(
    `/trips/${tripId}/messages?limit=${PAGE_SIZE}${beforeId === undefined ? '' : `&before_id=${beforeId}`}`
  );

export const sendMessage = (tripId: number, text: string) =>
  api<ChatMessage>(`/trips/${tripId}/messages`, { method: 'POST', body: { text } });

/** "Start poll": creates the proposed poll once and returns it (a second tap returns the same poll). */
export const acceptProposal = (tripId: number, messageId: number) =>
  api<{ id: number }>(`/trips/${tripId}/messages/${messageId}/accept`, { method: 'POST' });

/** "Not now": closes the proposal for everyone. */
export const dismissProposal = (tripId: number, messageId: number) =>
  api<ChatMessage>(`/trips/${tripId}/messages/${messageId}/dismiss`, { method: 'POST' });

/** When the chat assistant started reading a message (ms), or null: set by the `assistant_thinking` live event. */
export const thinkingKey = (tripId: number) => ['assistant-thinking', tripId];
