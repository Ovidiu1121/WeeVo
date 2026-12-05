import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { errorMessage } from '../src/api';
import { addDays, formatDateRange, fromIsoDate, toIsoDate } from '../src/dates';
import { useCreateTrip } from '../src/trips';
import { Button, ErrorText, Field, PickerField, Screen } from '../src/ui';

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
    <Screen>
      <Field label="Numele excursiei" placeholder="ex. Viena de Crăciun" value={name} onChangeText={setName} maxLength={80} />
      <Field label="Destinația" placeholder="ex. Viena" value={destination} onChangeText={setDestination} maxLength={80} />
      <PickerField
        label="Plecarea"
        value={formatDateRange(start, start)}
        onPress={() =>
          pickDate(start, null, iso => {
            setStart(iso);
            if (iso > end) setEnd(iso); // ISO dates compare correctly as strings
          })
        }
      />
      <PickerField label="Întoarcerea" value={formatDateRange(end, end)} onPress={() => pickDate(end, start, setEnd)} />
      {create.error && <ErrorText>{errorMessage(create.error)}</ErrorText>}
      <Button
        title="Creează excursia"
        busy={create.isPending}
        disabled={!ready}
        onPress={() =>
          create.mutate({ name: name.trim(), destination: destination.trim(), start_date: start, end_date: end })
        }
      />
    </Screen>
  );
}
