import { Stack, useLocalSearchParams } from 'expo-router';
import { FeedScreen } from '../../../src/features/feed/FeedScreen';

/** The trip's TikTok feed (design 04): "Our group" (clips sent in the chat) and "Everyone" (everyone going there).
 * `?scope=collective` opens on the second tab. */
export default function TripFeed() {
  const params = useLocalSearchParams<{ id: string; scope?: string }>();
  const tripId = Number(params.id);
  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Trip ideas' }} />
      <FeedScreen key={tripId} tripId={tripId} initialScope={params.scope === 'collective' ? 'collective' : 'trip'} />
    </>
  );
}
