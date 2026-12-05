import { router } from 'expo-router';
import type { TripDetail } from '../../api';
import { Button } from '../../ui';

/** Chat + TikTok feed section of the trip screen (step 5). For now: the feed prototype. */
export function ChatCard({ trip }: { trip: TripDetail }) {
  return <Button title="Clipuri TikTok (prototip)" variant="secondary" onPress={() => router.push(`/trip/${trip.id}/feed`)} />;
}
