import { api, ApiError, errorMessage, registerErrorMessages } from '../../api';
import type { CategoryTab, PollDraft, Suggestion, SuggestionsResponse } from './suggestionText';

registerErrorMessages({
  // Poll creation (polls feature), as seen from the suggestions screen.
  deadline_too_soon: 'Termenul votului e prea aproape. Încearcă din nou.',
  duplicate_option: 'Două variante au același nume. Alege variante diferite.',
  anonymous_needs_3_members: 'Votul anonim are nevoie de cel puțin 3 membri.',
});

// Not under ['trip', tripId]: the trip screen refetches those on every live event, and each
// refetch here may ask the AI again. Budget changes refresh these (see events.ts).
export const suggestionsKey = (tripId: number, category?: CategoryTab) =>
  category === undefined ? ['suggestions', tripId] : ['suggestions', tripId, category];

export const readSuggestions = (tripId: number, category: CategoryTab) =>
  api<SuggestionsResponse>(`/trips/${tripId}/suggestions`, { method: 'POST', body: { category } });

export const addToItinerary = (tripId: number, suggestion: Suggestion) =>
  api<{ id: number }>(`/trips/${tripId}/itinerary`, {
    method: 'POST',
    body: {
      title: suggestion.title.slice(0, 160),
      place_name: suggestion.place_name ?? undefined,
      cost_estimate: suggestion.price_estimate_ron,
    },
  });

export const createPoll = (tripId: number, draft: PollDraft) =>
  api<{ id: number }>(`/trips/${tripId}/polls`, { method: 'POST', body: draft });

/** Romanian message for a failed poll; a server without the polls feature answers 404/405. */
export function pollErrorMessage(error: unknown): string {
  if (error instanceof ApiError && (error.status === 404 || error.status === 405) && error.code !== 'trip_not_found') {
    return 'Voturile nu sunt disponibile încă pe acest server. Adaugă variantele în itinerariu sau încearcă mai târziu.';
  }
  return errorMessage(error);
}
