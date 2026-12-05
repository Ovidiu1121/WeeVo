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
      {own.isPending ? <Muted>Loading your budget…</Muted> : own.isError ? (
        <>
          <ErrorText>{errorMessage(own.error)}</ErrorText>
          <Button title="Try again" variant="secondary" onPress={() => void own.refetch()} />
        </>
      ) : (
        <>
          <Field
            label="Your maximum budget for the trip (lei)"
            inputMode="decimal" secureTextEntry={!visible}
            autoCorrect={false} selectTextOnFocus editable={!save.isPending}
            placeholder="1,500" value={value}
            onChangeText={text => { setDraft(text); setInputError(null); save.reset(); }}
          />
          <Button title={visible ? 'Hide amount' : 'Show amount'} variant="secondary" onPress={() => setVisible(!visible)} />
          {inputError && <ErrorText>{inputError}</ErrorText>}
          {save.isError && <ErrorText>{errorMessage(save.error)}</ErrorText>}
          <Button title="Save my budget" busy={save.isPending} onPress={submit} />
        </>
      )}
      <Button title="Cancel" variant="secondary" disabled={save.isPending} onPress={() => onClose(false)} />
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
      <Text accessibilityRole="header" style={local.title}>Anonymous budget</Text>
      <Muted>The group sees how many budgets are set. Your amount is private. The server uses it to find options everyone can afford.</Muted>
      {status.isPending && <Muted>Loading…</Muted>}
      {status.isError && <ErrorText>{errorMessage(status.error)}</ErrorText>}
      {data && (
        <>
          <Text style={local.count}>{data.set_count}/{data.member_count} budgets set</Text>
          {data.member_count < data.min_group ? (
            <Muted>The anonymous budget opens when the trip has at least {data.min_group} members.</Muted>
          ) : (
            <>
              {data.range ? <Text style={local.range}>Group range · {data.range.label}</Text> : (
                <Muted>{data.set_count >= data.min_group
                  ? 'Refresh the budgets to see the group range.'
                  : `The group range is available once at least ${data.min_group} budgets are set.`}</Muted>
              )}
              {saved && <Notice>Your budget was saved.</Notice>}
              {editing ? <PrivateEditor tripId={tripId} userId={userId} onClose={closeEditor} /> : (
                <Button title={data.you_set || saved ? 'Change my budget' : 'Set my budget'}
                  onPress={() => { setSaved(false); setEditing(true); }} />
              )}
            </>
          )}
        </>
      )}
      {!editing && !status.isPending && (
        <Button title="Refresh budgets" variant="secondary" busy={status.isFetching} onPress={() => void status.refetch()} />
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
