import { api, registerErrorMessages } from '../../api';
import type { Plan, PlanItem } from './planText';

registerErrorMessages({
  itinerary_item_not_found: 'That activity no longer exists. Someone may have deleted it.',
  day_outside_trip: 'The chosen day is not part of the trip.',
});

/** Under ['trip', id] so the trip screen's live socket refetches it on every event. */
export const itineraryKey = (tripId: number) => ['trip', tripId, 'itinerary'] as const;

export type ItemChanges = {
  title?: string;
  day?: string | null;
  start_time?: string | null;
  place_name?: string | null;
  cost_estimate?: number | null;
};

export const readItinerary = (tripId: number) => api<Plan>(`/trips/${tripId}/itinerary`);

export const addItem = (tripId: number, item: ItemChanges & { title: string }) =>
  api<PlanItem>(`/trips/${tripId}/itinerary`, { method: 'POST', body: item });

export const updateItem = (itemId: number, changes: ItemChanges) =>
  api<PlanItem>(`/itinerary/${itemId}`, { method: 'PATCH', body: changes });

export const deleteItem = (itemId: number) => api<void>(`/itinerary/${itemId}`, { method: 'DELETE' });
