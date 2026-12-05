import type { LiveEvent } from '../../live';
import type { FeatureEventContext } from '../events';

/** `itinerary_updated` carries no data: the trip screen's refetch of every ['trip', id, ...] query
 * (the itinerary is ['trip', id, 'itinerary']) is all this feature needs. */
export function onItineraryEvent(_event: LiveEvent, _context: FeatureEventContext) {}
