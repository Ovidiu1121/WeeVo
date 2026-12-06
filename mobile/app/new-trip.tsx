import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '../src/api';
import { addDays, formatDateRange, fromIsoDate, toIsoDate } from '../src/dates';
import { icons, InfoPanel, Pill, PillButton, ScreenHeader, Title } from '../src/design';
import { useCreateTrip } from '../src/trips';
import { ErrorText, Field, PickerField, Screen } from '../src/ui';

function pickDate(current: string, minimum: string | null, onPick: (iso: string) => void) {
  DateTimePickerAndroid.open({
    value: fromIsoDate(current),
    mode: 'date',
    minimumDate: minimum ? fromIsoDate(minimum) : undefined,
    onChange: (event, date) => {
      if (event.type === 'set' && date) onPick(toIsoDate(date));
    },
  });
}

export default function NewTrip() {
  const today = toIsoDate(new Date());
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDays(today, 3));
  const create = useCreateTrip();
  const ready = name.trim().length > 0 && destination.trim().length > 0;

  return (
    <Screen full>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader right={<Pill icon={icons.lock}>Private group</Pill>} />
      <View style={{ marginTop: 8 }}>
        <Title size="xl" subtitle="Name it, pick the dates, then invite your friends.">New trip</Title>
      </View>
      <Field label="Trip name" placeholder="e.g. Vienna at Christmas" value={name} onChangeText={setName} maxLength={80} />
      <Field label="Destination" placeholder="e.g. Vienna" value={destination} onChangeText={setDestination} maxLength={80} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <View style={{ flexGrow: 1, flexBasis: 140 }}>
          <PickerField
            label="Departure"
            value={formatDateRange(start, start)}
            onPress={() =>
              pickDate(start, null, iso => {
                setStart(iso);
                if (iso > end) setEnd(iso); // ISO dates compare correctly as strings
              })
            }
          />
        </View>
        <View style={{ flexGrow: 1, flexBasis: 140 }}>
          <PickerField label="Return" value={formatDateRange(end, end)} onPress={() => pickDate(end, start, setEnd)} />
        </View>
      </View>
      <InfoPanel icon={icons.lock} tone="notice">Only the people you invite can see the trip. Budgets stay secret.</InfoPanel>
      {create.error && <ErrorText>{errorMessage(create.error)}</ErrorText>}
      <PillButton
        title="Create trip"
        size="lg"
        busy={create.isPending}
        disabled={!ready}
        onPress={() =>
          create.mutate({ name: name.trim(), destination: destination.trim(), start_date: start, end_date: end })
        }
      />
    </Screen>
  );
}
