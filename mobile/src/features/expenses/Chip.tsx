import { Text } from '../../Typography';
import { Pressable, StyleSheet } from 'react-native';
import { colors } from '../../theme';

/** A tappable pill: a choice (selected or not) or a shortcut to another screen. */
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
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}
    >
      <Text style={[styles.text, selected && styles.selectedText]}>{selected ? `✓ ${label}` : label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    maxWidth: '100%',
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    justifyContent: 'center',
  },
  selected: { backgroundColor: colors.ink },
  pressed: { opacity: 0.75 },
  text: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  selectedText: { color: colors.paper },
});

export const chipRow = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } }).row;
