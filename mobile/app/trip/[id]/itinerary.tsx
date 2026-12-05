import { useLocalSearchParams } from 'expo-router';
import { ItineraryScreen } from '../../../src/features/itinerary/ItineraryScreen';

export default function TripItinerary() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  return <ItineraryScreen tripId={id} />;
}
