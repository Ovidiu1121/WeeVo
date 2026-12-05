import { api, registerErrorMessages } from '../../api';
import type { Plan, PlanItem } from './planText';

registerErrorMessages({
  itinerary_item_not_found: 'Activitatea nu mai există. Poate a șters-o altcineva.',
  day_outside_trip: 'Ziua aleasă nu face parte din excursie.',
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
