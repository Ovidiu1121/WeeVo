import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Text } from '../../Typography';
import { StyleSheet, View } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { Icon, icons, PillButton, SectionCard, text } from '../../design';
import { ErrorText } from '../../ui';
import { feedKey, readFeed } from './api';
import { clipsLabel } from './feedLogic';

/** The TikTok feed's section of the trip screen: how many clips the group sent, the favourites, and the way in. */
export function FeedCard({ trip }: { trip: TripDetail }) {
  const feed = useQuery({ queryKey: feedKey(trip.id, 'trip'), queryFn: () => readFeed(trip.id, 'trip') });
  const items = feed.data ?? [];
  const favourites = items
    .filter(item => item.place_name && item.likes > 0)
    .sort((a, b) => b.likes - b.dislikes - (a.likes - a.dislikes))
    .slice(0, 3);

  return (
    <SectionCard icon={icons.play} title="Ideas from TikTok">
      {feed.isPending && <Text style={text.small}>Loading…</Text>}
      {feed.isError && <ErrorText>{errorMessage(feed.error)}</ErrorText>}
      {feed.data && (
        items.length === 0 ? (
          <Text style={text.body}>Send a TikTok link in the chat: the clip shows up here for everyone, with the place and price the AI found.</Text>
        ) : (
          <>
            <Text style={text.strong}>{clipsLabel(items.length)} from the group</Text>
            {favourites.length > 0 && (
              <View style={local.list}>
                {favourites.map(item => (
                  <View key={item.id} style={local.favourite} accessible accessibilityLabel={`${item.place_name}, ${item.likes} likes`}>
                    <Icon name={icons.thumbUp} size={15} />
                    <Text style={text.body}>{item.likes}</Text>
                    <Text style={[text.body, local.place]} numberOfLines={1}>{item.place_name}</Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )
      )}
      <PillButton
        title={items.length > 0 ? 'Open the feed' : 'See clips about ' + trip.destination}
        onPress={() => router.push(items.length > 0 ? `/trip/${trip.id}/feed` : `/trip/${trip.id}/feed?scope=collective`)}
      />
    </SectionCard>
  );
}

const local = StyleSheet.create({
  list: { gap: 4 },
  favourite: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  place: { flex: 1, fontWeight: '600' },
});
