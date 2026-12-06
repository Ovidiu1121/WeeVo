import { type ReactNode } from 'react';
import { Text } from './Typography';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, TextInput, View, type RefreshControlProps, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, layout } from './theme';

export function Screen({ children, refreshControl, full = false, dock = false }: { children: ReactNode; full?: boolean; dock?: boolean; refreshControl?: React.ReactElement<RefreshControlProps> }) {
  return (
    <SafeAreaView edges={{ top: full ? 'additive' : 'off', bottom: dock ? 'off' : 'additive', left: 'additive', right: 'additive' }} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={styles.heading}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function Card({ children, tone = 'card' }: { children: ReactNode; tone?: 'card' | 'lavender' | 'peach' | 'notice' | 'blush' }) {
  return <View style={[styles.card, { backgroundColor: colors[tone], borderColor: tone === 'card' || tone === 'blush' ? colors.rule : colors[tone] }]}>{tone === 'peach' && <Image accessible={false} pointerEvents="none" source={require('../assets/weevo/wave.png')} style={{ position: 'absolute', top: 0, right: 0, width: 96, height: 25 }} />}{children}</View>;
}

export function Notice({ children }: { children: ReactNode }) {
  return <Text accessibilityLiveRegion="polite" style={styles.notice}>{children}</Text>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return <Text accessibilityLiveRegion="assertive" style={styles.error}>{children}</Text>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  busy = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  busy?: boolean;
  disabled?: boolean;
}) {
  const inactive = disabled || busy;
  const secondary = variant === 'secondary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.button, secondary && styles.secondary, inactive && styles.inactive, pressed && styles.pressed]}
    >
      {busy ? (
        <ActivityIndicator color={secondary ? colors.ink : colors.paper} />
      ) : (
        <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Field({ label, ...input }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} style={styles.input} {...input} />
    </View>
  );
}

/** A field that looks like an input but opens something on tap (e.g. a date picker). */
export function PickerField({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} style={styles.input}>
        <Text style={styles.inputText}>{value}</Text>
      </Pressable>
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { flexGrow: 1, padding: layout.gutter, gap: layout.gap, width: '100%', maxWidth: layout.maxWidth, alignSelf: 'center' },
  heading: { color: colors.ink, fontSize: 28, fontFamily: fonts.heading, fontWeight: 'bold' },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  card: { overflow: 'hidden', backgroundColor: colors.card, borderColor: colors.rule, borderWidth: 1, borderRadius: layout.radius, padding: 18, gap: 8 },
  notice: { color: colors.ink, backgroundColor: colors.notice, borderRadius: 20, padding: 12, fontSize: 15 },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  button: {
    backgroundColor: colors.accent,
    borderRadius: 28,
    minHeight: 52,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.ink },
  inactive: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  buttonText: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  secondaryText: { color: colors.ink },
  field: { gap: 6 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  input: {
    fontFamily: fonts.body,
    backgroundColor: colors.card,
    borderColor: colors.rule,
    borderWidth: 1,
    borderRadius: 20,
    minHeight: 52,
    paddingHorizontal: 14,
    justifyContent: 'center',
    color: colors.ink,
    fontSize: 16,
  },
  inputText: { color: colors.ink, fontSize: 16 },
});

export function Brand() {
  return <View accessible accessibilityLabel="WeeVo" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
    <Image source={require('../assets/weevo/logo.png')} resizeMode="contain" style={{ width: 68, height: 45 }} />
    <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 20 }}>WeeVo</Text>
  </View>;
}

export function Badge({ children, tone = 'notice', lock = false }: { children: ReactNode; lock?: boolean; tone?: 'notice' | 'lavender' | 'peach' | 'card' }) {
  return <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%',
    backgroundColor: colors[tone], borderRadius: layout.pill, paddingHorizontal: 12, paddingVertical: 4 }}>
    {lock && <Image source={require('../assets/weevo/lock.png')} resizeMode="contain" style={{width: 12,height: 14}} />}
    <Text style={{flexShrink: 1,color: colors.ink,fontSize: 12,fontWeight: '600'}}>{children}</Text>
  </View>;
}
