import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';
import { errorMessage, type TripDetail } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';
import { Button, Card, ErrorText, Field, Muted, Notice } from '../../ui';
import { ownKey, readOwn, readStatus, saveOwn, statusKey } from './api';
import { checkBudget, formatAmount } from './budgetText';

type Props = { tripId: number; userId: number };

function PrivateEditor({ tripId, userId, onClose }: Props & { onClose: (saved: boolean) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);
  const own = useQuery({ queryKey: ownKey(tripId, userId), queryFn: () => readOwn(tripId), gcTime: 0 });
  const amount = own.data?.max_amount;
  const value = draft ?? (amount == null ? '' : formatAmount(amount));
  const save = useMutation({
    mutationFn: (next: number) => saveOwn(tripId, next),
    gcTime: 0,
    onSuccess: () => {
      Keyboard.dismiss();
      onClose(true);
    },
  });

  function submit() {
    const parsed = checkBudget(value);
    if ('error' in parsed) {
      setInputError(parsed.error);
      return;
    }
    save.mutate(parsed.amount);
  }

  return (
    <View style={local.actions}>
      {own.isPending ? <Muted>Se încarcă bugetul tău…</Muted> : own.isError ? (
        <>
          <ErrorText>{errorMessage(own.error)}</ErrorText>
          <Button title="Reîncearcă" variant="secondary" onPress={() => void own.refetch()} />
        </>
      ) : (
        <>
          <Field
            label="Bugetul tău maxim pentru excursie (lei)"
            inputMode="decimal" secureTextEntry={!visible}
            autoCorrect={false} selectTextOnFocus editable={!save.isPending}
            placeholder="1.500" value={value}
            onChangeText={text => { setDraft(text); setInputError(null); save.reset(); }}
          />
          <Button title={visible ? 'Ascunde suma' : 'Arată suma'} variant="secondary" onPress={() => setVisible(!visible)} />
          {inputError && <ErrorText>{inputError}</ErrorText>}
          {save.isError && <ErrorText>{errorMessage(save.error)}</ErrorText>}
          <Button title="Salvează bugetul meu" busy={save.isPending} onPress={submit} />
        </>
      )}
      <Button title="Anulează" variant="secondary" disabled={save.isPending} onPress={() => onClose(false)} />
    </View>
  );
}

function MemberBudget({ tripId, userId }: Props) {
  const client = useQueryClient();
  const key = statusKey(tripId, userId);
  const status = useQuery({ queryKey: key, queryFn: () => readStatus(tripId) });
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  function closeEditor(didSave: boolean) {
    setEditing(false);
    setSaved(didSave);
    if (didSave) void client.invalidateQueries({ queryKey: key, exact: true });
  }

  const data = status.data;
  return (
    <Card>
      <Text accessibilityRole="header" style={local.title}>Buget anonim</Text>
      <Muted>Grupul vede câte bugete s-au setat. Suma ta este privată. Serverul o folosește pentru a găsi opțiuni accesibile tuturor.</Muted>
      {status.isPending && <Muted>Se încarcă…</Muted>}
      {status.isError && <ErrorText>{errorMessage(status.error)}</ErrorText>}
      {data && (
        <>
          <Text style={local.count}>{data.set_count}/{data.member_count} bugete setate</Text>
          {data.member_count < data.min_group ? (
            <Muted>Bugetul anonim se deschide când sunt cel puțin {data.min_group} membri în excursie.</Muted>
          ) : (
            <>
              {data.range ? <Text style={local.range}>Intervalul grupului · {data.range.label}</Text> : (
                <Muted>{data.set_count >= data.min_group
                  ? 'Actualizează situația bugetelor pentru a vedea intervalul grupului.'
                  : `Intervalul grupului este disponibil după ce se setează cel puțin ${data.min_group} bugete.`}</Muted>
              )}
              {saved && <Notice>Bugetul tău a fost salvat.</Notice>}
              {editing ? <PrivateEditor tripId={tripId} userId={userId} onClose={closeEditor} /> : (
                <Button title={data.you_set || saved ? 'Modifică bugetul meu' : 'Setează bugetul meu'}
                  onPress={() => { setSaved(false); setEditing(true); }} />
              )}
            </>
          )}
        </>
      )}
      {!editing && !status.isPending && (
        <Button title="Actualizează situația bugetelor" variant="secondary" busy={status.isFetching} onPress={() => void status.refetch()} />
      )}
    </Card>
  );
}

export function BudgetCard({ trip }: { trip: TripDetail }) {
  const { session } = useSession();
  return session ? <MemberBudget key={`${trip.id}-${session.user.id}`} tripId={trip.id} userId={session.user.id} /> : null;
}

const local = StyleSheet.create({
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  count: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  range: { color: colors.ink, fontSize: 16 },
  actions: { gap: 8 },
});
