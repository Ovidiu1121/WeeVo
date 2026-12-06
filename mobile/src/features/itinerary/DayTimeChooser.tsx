import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Text } from '../../Typography';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, layout } from '../../theme';
import { clockOf, dateAtClock, dayHeading } from './planText';

type Props = {
  /** The trip's days, "YYYY-MM-DD". */
  days: string[];
  day: string | null;
  time: string | null;
  onDay: (day: string | null) => void;
  onTime: (time: string | null) => void;
};

function pickTime(current: string | null, onPick: (time: string) => void) {
  DateTimePickerAndroid.open({
    value: dateAtClock(current),
    mode: 'time',
    is24Hour: true,
    onChange: (event, date) => {
      if (event.type === 'set' && date) onPick(clockOf(date));
    },
  });
}

/** Day chips (every trip day plus "To schedule") and the time, for adding or moving an item. */
export function DayTimeChooser({ days, day, time, onDay, onTime }: Props) {
  const choices: { value: string | null; label: string }[] = [
    ...days.map(value => ({ value, label: dayHeading(value) })),
    { value: null, label: 'To schedule' },
  ];
  return (
    <View style={local.wrap}>
      <Text style={local.label}>Day</Text>
      <View style={local.chips}>
        {choices.map(choice => {
          const selected = choice.value === day;
          return (
            <Pressable
              key={choice.value ?? 'none'}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onDay(choice.value)}
              style={({ pressed }) => [local.chip, selected && local.chipSelected, pressed && local.pressed]}
            >
              <Text style={[local.chipText, selected && local.chipTextSelected]}>{choice.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={local.label}>Time</Text>
      <View style={local.chips}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={time ? `Time ${time}. Change time` : 'Pick a time'}
          onPress={() => pickTime(time, onTime)}
          style={({ pressed }) => [local.chip, time !== null && local.chipSelected, pressed && local.pressed]}
        >
          <Text style={[local.chipText, time !== null && local.chipTextSelected]}>{time ?? 'Pick a time'}</Text>
        </Pressable>
        {time !== null && (
          <Pressable
            accessibilityRole="button"
            onPress={() => onTime(null)}
            style={({ pressed }) => [local.chip, pressed && local.pressed]}
          >
            <Text style={local.chipText}>No time</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  wrap: { gap: 8 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: layout.pill,
    backgroundColor: colors.notice,
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.ink },
  chipText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  chipTextSelected: { color: colors.paper },
  pressed: { opacity: 0.8 },
});
