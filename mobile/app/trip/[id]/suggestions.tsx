import { useLocalSearchParams } from 'expo-router';
import { SuggestionsScreen } from '../../../src/features/suggestions/SuggestionsScreen';

export default function TripSuggestions() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  return <SuggestionsScreen key={id} tripId={id} />;
}
