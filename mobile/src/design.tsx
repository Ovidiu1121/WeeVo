// WeeVo design system: the shared building blocks every screen uses (design-references/ is the visual source of truth).
// Colors, fonts and spacing live in theme.ts; base primitives (Screen, Card, Button, Field, Badge, Brand) in ui.tsx;
// the bottom dock and the round back button in TripChrome.tsx. Build screens from these, not from one-off styles.
import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Back } from './TripChrome';
import { Text } from './Typography';
import { colors, fonts, layout } from './theme';

/** One icon family everywhere (Ionicons outline style matches the Figma line icons). */
export type IconName = ComponentProps<typeof Ionicons>['name'];
export function Icon({ name, size = 20, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} accessible={false} />;
}

/** The icons the designs use, by meaning, so screens stay consistent. */
export const icons = {
  lock: 'lock-closed-outline', invite: 'person-add-outline', back: 'arrow-back', forward: 'arrow-forward',
  money: 'cash-outline', swap: 'swap-horizontal', map: 'map-outline', bell: 'notifications-outline',
  info: 'information-circle-outline', shield: 'shield-checkmark-outline', check: 'checkmark-circle-outline',
  clock: 'time-outline', thumbUp: 'thumbs-up-outline', thumbDown: 'thumbs-down-outline', play: 'play-circle-outline',
  wallet: 'wallet-outline', sparkles: 'sparkles-outline', calendar: 'calendar-outline', help: 'help',
  chat: 'chatbubble-ellipses-outline', add: 'add', trash: 'trash-outline', edit: 'create-outline',
} as const satisfies Record<string, IconName>;

type Tone = 'card' | 'paper' | 'lavender' | 'peach' | 'notice' | 'blush' | 'selected' | 'plum' | 'accent';
const toneBg = (tone: Tone) => (tone === 'plum' ? colors.ink : colors[tone]);
const toneFg = (tone: Tone) => (tone === 'plum' ? colors.paper : colors.ink);

/** Small rounded tag: „Private group", „2h left", „from a vote", „Fits everyone's budget", „Sponsored" (plum). */
export function Pill({ children, tone = 'notice', icon, style }: { children: ReactNode; tone?: Tone; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.pill, { backgroundColor: toneBg(tone) }, style]}>
      {icon && <Icon name={icon} size={13} color={toneFg(tone)} />}
      <Text numberOfLines={1} style={[s.pillText, { color: toneFg(tone) }]}>{children}</Text>
    </View>
  );
}

/** Top row of detail screens: round back button on the left, a status pill on the right (budget, vote, digest, suggestions). */
export function ScreenHeader({ back = '/', right }: { back?: string; right?: ReactNode }) {
  return (
    <View style={s.header}>
      <Back to={back} />
      {right}
    </View>
  );
}

/** Big Poppins title with an optional subtitle line under it („Vienna • 19–22 Dec (per person)"). */
export function Title({ children, subtitle, size = 'lg' }: { children: ReactNode; subtitle?: ReactNode; size?: 'xl' | 'lg' | 'md' }) {
  return (
    <View style={{ gap: 2, flexShrink: 1 }}>
      <Text accessibilityRole="header" style={[s.title, s[size]]}>{children}</Text>
      {subtitle != null && <Text style={s.subtitle}>{subtitle}</Text>}
    </View>
  );
}

/** Small section label above a list („Decisions made", „Still open", „Recent expenses"). */
export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text style={s.section}>{children}</Text>;
}

/** Rounded list row/card with the thin lavender border (itinerary stops, expenses, decisions). */
export function ListCard({ children, onPress, style, label }: { children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; label?: string }) {
  const body = <View style={[s.listCard, style]}>{children}</View>;
  if (!onPress) return body;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.85 }}>{body}</Pressable>;
}

/** A tinted panel with an icon on the left (the lavender / peach information boxes). */
export function InfoPanel({ icon, tone = 'lavender', circled = false, children }: { icon: IconName; tone?: Tone; circled?: boolean; children: ReactNode }) {
  return (
    <View style={[s.panel, { backgroundColor: toneBg(tone), borderColor: tone === 'blush' ? colors.rule : toneBg(tone) }]}>
      {circled ? <IconCircle icon={icon} size={40} /> : <Icon name={icon} size={22} color={toneFg(tone)} />}
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <Text style={[s.panelText, { color: toneFg(tone) }]}>{children}</Text> : children}</View>
    </View>
  );
}

/** Pill button. primary = orange fill; outline = plum border (Yes/No, „Add to plan"); soft = lavender fill („Make it a vote"); light = white fill („How much?"). */
export function PillButton({ title, onPress, variant = 'primary', icon, busy, disabled, size = 'md', style }: {
  title: string; onPress: () => void; variant?: 'primary' | 'outline' | 'soft' | 'light'; icon?: IconName;
  busy?: boolean; disabled?: boolean; size?: 'sm' | 'md' | 'lg'; style?: StyleProp<ViewStyle>;
}) {
  const inactive = disabled || busy;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      disabled={inactive} onPress={onPress}
      style={({ pressed }) => [s.pillButton, s[`btn_${size}`], s[`btn_${variant}`], inactive && { opacity: 0.45 }, pressed && { opacity: 0.8 }, style]}>
      {busy ? <ActivityIndicator color={colors.ink} /> : <>
        {icon && <Icon name={icon} size={size === 'sm' ? 15 : 18} />}
        <Text numberOfLines={1} style={[s.pillButtonText, size === 'sm' && { fontSize: 13 }]}>{title}</Text>
      </>}
    </Pressable>
  );
}

const AVATAR_TONES = [colors.peach, colors.lavender, colors.blush, colors.selected];
/** Round initials avatar (we have no photos, and never show fake ones). */
export function Avatar({ name, size = 36, index = 0 }: { name: string; size?: number; index?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('');
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: AVATAR_TONES[index % AVATAR_TONES.length],
      borderWidth: 2, borderColor: colors.paper, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.ink, fontSize: size * 0.38, fontWeight: '700' }}>{initials}</Text>
    </View>
  );
}

/** Overlapping avatars of the trip's members (home header). */
export function AvatarStack({ names, size = 36, max = 6 }: { names: string[]; size?: number; max?: number }) {
  const shown = names.slice(0, max);
  return (
    <View accessible accessibilityLabel={`${names.length} members`} style={{ flexDirection: 'row' }}>
      {shown.map((name, i) => <View key={`${name}-${i}`} style={{ marginLeft: i === 0 ? 0 : -size * 0.22 }}><Avatar name={name} size={size} index={i} /></View>)}
      {names.length > max && <View style={{ marginLeft: -size * 0.22 }}><Avatar name={`+ ${names.length - max}`} size={size} index={max} /></View>}
    </View>
  );
}

/** Round white icon chip (the "?" on the budget status, the circle on summary cards). */
export function IconCircle({ icon, size = 40, tone = 'card' }: { icon: IconName; size?: number; tone?: Tone }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: toneBg(tone), alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={size * 0.5} color={toneFg(tone)} />
    </View>
  );
}

export const text = StyleSheet.create({
  body: { color: colors.ink, fontSize: 14, lineHeight: 20 },
  small: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  strong: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  cardTitle: { color: colors.ink, fontSize: 18, fontFamily: fonts.heading },
  amount: { color: colors.ink, fontSize: 16, fontFamily: fonts.heading },
});

const s = StyleSheet.create({
  pill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%',
    borderRadius: layout.pill, paddingHorizontal: 12, paddingVertical: 4 },
  pillText: { flexShrink: 1, fontSize: 12, fontWeight: '600' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48 },
  title: { color: colors.ink, fontFamily: fonts.heading },
  xl: { fontSize: 32, lineHeight: 40 },
  lg: { fontSize: 26, lineHeight: 34 },
  md: { fontSize: 20, lineHeight: 27 },
  subtitle: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  section: { color: colors.muted, fontSize: 14, fontWeight: '600', marginTop: 4 },
  listCard: { backgroundColor: colors.card, borderColor: colors.rule, borderWidth: 1, borderRadius: 20, padding: 16, gap: 6 },
  panel: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: layout.radius, borderWidth: 1, paddingHorizontal: 18, paddingVertical: 16 },
  panelText: { fontSize: 13, lineHeight: 19 },
  pillButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: layout.pill, paddingHorizontal: 18 },
  btn_sm: { minHeight: 44 },
  btn_md: { minHeight: 48 },
  btn_lg: { minHeight: 52 },
  btn_primary: { backgroundColor: colors.accent },
  btn_outline: { backgroundColor: colors.paper, borderWidth: 1.5, borderColor: colors.ink },
  btn_soft: { backgroundColor: colors.lavender },
  btn_light: { backgroundColor: colors.card },
  pillButtonText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
});

/** A home-screen section card: icon chip + Poppins title on top, then the content (chat, feed, itinerary, offers, invites). */
export function SectionCard({ icon, title, tone = 'card', children }: { icon: IconName; title: string; tone?: Tone; children?: ReactNode }) {
  return (
    <View style={[sectionCard.card, { backgroundColor: toneBg(tone), borderColor: tone === 'card' || tone === 'blush' ? colors.rule : toneBg(tone) }]}>
      <View style={sectionCard.head}>
        <IconCircle icon={icon} size={36} tone={tone === 'card' ? 'notice' : 'card'} />
        <Text accessibilityRole="header" style={sectionCard.title}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

const sectionCard = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: layout.radius, padding: 18, gap: 10, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1, color: colors.ink, fontSize: 17, lineHeight: 23, fontFamily: fonts.heading },
});
