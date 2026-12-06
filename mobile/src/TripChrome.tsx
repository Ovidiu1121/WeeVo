import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname } from 'expo-router';
import { Text } from './Typography';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';

// The tab icons are the line icons exported from the Figma design (assets/weevo), tinted per state.
const tabs = [
  { title: 'Home', path: '', icon: require('../assets/weevo/home.png') },
  { title: 'Feed', path: '/feed', icon: require('../assets/weevo/feed.png') },
  { title: 'Group chat', path: '/chat', icon: null },
  { title: 'Plan', path: '/itinerary', icon: require('../assets/weevo/plan.png') },
  { title: 'Money', path: '/expenses', icon: require('../assets/weevo/money.png') },
];

/** Tabs switch instead of stacking: Home goes back to the trip home, a tab opened from another tab replaces it,
 * and the chat button opens the chat on top. Stacked copies of the feed each kept a TikTok player running. */
function openTab(trip: string, from: string, to: string) {
  const href = `${trip}${to}`;
  if (to === '') router.dismissTo(href);
  else if (from === '' || to === '/chat') router.navigate(href);
  else router.replace(href);
}

/** The plum bottom bar of the trip screens, with the raised orange chat button in the middle. */
export function TripDock() {
  const path = usePathname();
  const inset = useSafeAreaInsets();
  const match = path.match(/^([/]trip[/]\d+)(.*)$/);
  if (!match || !['', '/feed', '/expenses', '/itinerary'].includes(match[2]) && !/^[/]polls[/]\d+$/.test(match[2])) return null;
  return <View style={[s.dock, { paddingBottom: inset.bottom }]}>
    {tabs.map(tab => {
      const current = match[2] === tab.path;
      const tint = current ? colors.accent : colors.paper;
      return <Pressable key={tab.title} accessibilityRole="button" accessibilityLabel={tab.title}
        accessibilityState={{ selected: current }} style={s.item}
        onPress={() => { if (!current) openTab(match[1], match[2], tab.path); }}>
        {tab.icon ? <>
          <Image source={tab.icon} resizeMode="contain" style={{ width: 22, height: 22, tintColor: tint }} />
          <Text style={[s.label, { color: tint }]}>{tab.title}</Text>
        </> : <View style={s.plus}><Ionicons name="chatbubble-ellipses" size={28} color={colors.ink} accessible={false} /></View>}
      </Pressable>;
    })}
  </View>;
}

/** The round back button (top-left of detail screens). */
export function Back({ to = '/' }: { to?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel="Go back" hitSlop={4}
    onPress={() => router.canGoBack() ? router.back() : router.replace(to)}
    style={({ pressed }) => [s.back, pressed && { opacity: 0.7 }]}>
    <Ionicons name="arrow-back" size={22} color={colors.ink} accessible={false} />
  </Pressable>;
}

const s = StyleSheet.create({
  dock: { flexDirection: 'row', backgroundColor: colors.ink, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 6 },
  item: { flex: 1, minHeight: 62, alignItems: 'center', justifyContent: 'center', gap: 3, paddingTop: 6, paddingBottom: 4 },
  label: { fontSize: 12, fontWeight: '600' },
  plus: { marginTop: -36, backgroundColor: colors.accent, width: 58, height: 58, borderRadius: 29,
    borderWidth: 4, borderColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
    borderColor: colors.rule, backgroundColor: colors.paper },
});
