import { useLocalSearchParams } from 'expo-router';
import { OffersScreen } from '../../../src/features/offers/OffersScreen';

export default function TripOffers() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  return <OffersScreen key={id} tripId={id} />;
}
