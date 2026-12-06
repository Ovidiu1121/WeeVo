import { Text } from '../../Typography';
import { Pressable, StyleSheet } from 'react-native';
import { Icon } from '../../design';
import { colors, layout } from '../../theme';

/** A tappable pill: a choice (selected = plum fill, otherwise light lavender) or a shortcut to another screen. */
export function Chip({
  label,
  onPress,
  selected,
  accessibilityLabel,
  role = selected === undefined ? 'button' : 'checkbox',
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  accessibilityLabel?: string;
  role?: 'button' | 'checkbox' | 'radio';
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={selected === undefined ? undefined : { checked: selected, selected }}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.chip, selected === undefined && styles.shortcut, selected && styles.selected, pressed && styles.pressed]}
    >
      {selected && role === 'checkbox' && <Icon name="checkmark" size={16} color={colors.paper} />}
      <Text numberOfLines={1} style={[styles.text, selected && styles.selectedText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    maxWidth: '100%',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    borderRadius: layout.pill,
    backgroundColor: colors.notice,
  },
  shortcut: { backgroundColor: colors.lavender },
  selected: { backgroundColor: colors.ink },
  pressed: { opacity: 0.75 },
  text: { flexShrink: 1, color: colors.ink, fontSize: 14, fontWeight: '600' },
  selectedText: { color: colors.paper },
});

export const chipRow = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } }).row;
