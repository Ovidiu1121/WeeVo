import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { errorMessage } from '../../src/api';
import { icons, Pill, PillButton, text } from '../../src/design';
import { colors, fonts, layout } from '../../src/theme';
import { useJoinTrip } from '../../src/trips';
import { Text } from '../../src/Typography';
import { Brand, ErrorText, Screen } from '../../src/ui';

/** Opened by an invite link (grouptrip://join/<code>): joins right away, no extra tap. */
export default function JoinFromLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const join = useJoinTrip();
  const { mutate } = join;
  const started = useRef(false);

  useEffect(() => {
    if (code && !started.current) {
      started.current = true;
      mutate(code);
    }
  }, [code, mutate]);

  return (
    <Screen full>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={local.header}>
        <Brand />
        <Pill icon={icons.lock}>Private invite</Pill>
      </View>
      <View style={local.body}>
        <View style={local.card} accessibilityLiveRegion="polite">
          <Text style={text.body}>Trip invite</Text>
          <Text accessibilityRole="header" style={local.title}>{join.isError ? "Couldn't join the trip" : 'Joining the trip…'}</Text>
          {!join.isError && <ActivityIndicator color={colors.ink} style={{ alignSelf: 'flex-start' }} />}
        </View>
        {join.isError && <>
          <ErrorText>{errorMessage(join.error)}</ErrorText>
          <PillButton title="Try again" size="lg" onPress={() => mutate(code)} />
          <PillButton title="Back to trips" variant="outline" size="lg" onPress={() => router.replace('/')} />
        </>}
      </View>
    </Screen>
  );
}

const local = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  body: { flex: 1, justifyContent: 'center', gap: 16, paddingVertical: 24 },
  card: { backgroundColor: colors.peach, borderRadius: layout.radius, paddingHorizontal: 20, paddingVertical: 24, gap: 10 },
  title: { color: colors.ink, fontFamily: fonts.heading, fontSize: 21, lineHeight: 28 },
});
