import { router, usePathname } from 'expo-router';
import { Text } from './Typography';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';

const tabs = [
  { title: 'Home', path: '', icon: require('../assets/weevo/home.png') },
  { title: 'Feed', path: '/feed', icon: require('../assets/weevo/feed.png') },
  { title: 'Create a poll', path: '/polls/new', icon: null },
  { title: 'Plan', path: '/itinerary', icon: require('../assets/weevo/plan.png') },
  { title: 'Money', path: '/expenses', icon: require('../assets/weevo/money.png') },
];

export function TripDock() {
  const path = usePathname();
  const inset = useSafeAreaInsets();
  const match = path.match(/^([/]trip[/]\d+)(.*)$/);
  if (!match || !['', '/feed', '/expenses', '/itinerary'].includes(match[2]) && !/^[/]polls[/]\d+$/.test(match[2])) return null;
  return <View style={[s.dock, { paddingBottom: inset.bottom }]}>
    {tabs.map(tab => {
      const current = match[2] === tab.path;
      const tint = current ? colors.accent : colors.lavender;
      return <Pressable key={tab.title} accessibilityRole="button" accessibilityLabel={tab.title}
        accessibilityState={{ selected: current }} style={s.item}
        onPress={() => { if (!current) router.navigate(`${match[1]}${tab.path}`); }}>
        {tab.icon ? <><Image source={tab.icon} resizeMode="contain" style={{ width: 23, height: 23, tintColor: tint }} />
          <Text style={[s.label, { color: tint }]}>{tab.title}</Text></> : <View style={s.plus}><Text style={s.plusText}>+</Text></View>}
      </Pressable>;
    })}
  </View>;
}

export function Back({ to = '/' }: { to?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.canGoBack() ? router.back() : router.replace(to)}
    style={s.back}><Text style={s.arrow}>←</Text></Pressable>;
}

const s = StyleSheet.create({
  dock: { flexDirection: 'row', backgroundColor: colors.ink, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  item: { flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, fontWeight: '600' },
  plus: { marginTop: -32, backgroundColor: colors.accent, width: 54, height: 54, borderRadius: 27,
    borderWidth: 4, borderColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  plusText: { color: colors.ink, fontSize: 31, lineHeight: 36 },
  back: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
    borderColor: colors.rule, backgroundColor: colors.card },
  arrow: { fontSize: 24, color: colors.ink },
});
