import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { endpoints, errorMessage } from '../../api';
import { formatDateRange } from '../../dates';
import { Icon, IconCircle, icons, InfoPanel, Pill, PillButton, ScreenHeader, text, Title } from '../../design';
import { useSession } from '../../session';
import { colors, fonts, layout } from '../../theme';
import { Text } from '../../Typography';
import { Card, ErrorText, Notice, Screen } from '../../ui';
import { ownKey, readOwn, readStatus, saveOwn, statusKey, type BudgetStatus } from './api';
import { checkBudget, formatAmount } from './budgetText';

// "Set your max budget" (design 03). Your amount stays on the server; the group only ever sees how many budgets
// are set and, once enough are, the range that fits everyone.

type Props = { tripId: number; userId: number };

function PrivateEditor({ tripId, userId, status, onClose }: Props & { status: BudgetStatus; onClose: (saved: boolean) => void }) {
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

  if (own.isPending) return <Text style={text.small}>Loading your budget…</Text>;
  if (own.isError) {
    return (
      <View style={local.stack}>
        <ErrorText>{errorMessage(own.error)}</ErrorText>
        <PillButton title="Try again" variant="outline" onPress={() => void own.refetch()} />
      </View>
    );
  }

  return (
    <View style={local.editor}>
      <Card>
        <View style={local.row}>
          <Text style={local.cardLabel}>Maximum per person</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide my amount' : 'Show my amount'}
            onPress={() => setVisible(!visible)}
            style={local.lockButton}
          >
            <Icon name={visible ? 'lock-open-outline' : icons.lock} size={22} />
          </Pressable>
        </View>
        <View style={local.amountRow}>
          <TextInput
            accessibilityLabel="Maximum budget in RON"
            inputMode="decimal"
            secureTextEntry={!visible}
            autoCorrect={false}
            selectTextOnFocus
            editable={!save.isPending}
            placeholder="0"
            placeholderTextColor={colors.rule}
            value={value}
            onChangeText={next => {
              setDraft(next);
              setInputError(null);
              save.reset();
            }}
            onSubmitEditing={submit}
            style={local.amount}
          />
          <Text style={local.currency}>RON</Text>
        </View>
        <View style={local.rangeRow}>
          <Text style={local.rangeText}>Group range</Text>
          <Text style={[local.rangeText, !status.range && local.rangeLater]}>
            {status.range
              ? status.range.label
              : status.set_count >= status.min_group
                ? 'Refresh to see it'
                : `After ${status.min_group} budgets are set`}
          </Text>
        </View>
      </Card>
      <InfoPanel icon={icons.shield} circled>Your amount is secret. The group only sees suggestions that fit everyone.</InfoPanel>
      <BudgetProgress status={status} />
      {inputError && <ErrorText>{inputError}</ErrorText>}
      {save.isError && <ErrorText>{errorMessage(save.error)}</ErrorText>}
      <View style={local.spacer} />
      <PillButton title="Set budget" icon={icons.lock} size="lg" busy={save.isPending} onPress={submit} />
      <Pressable accessibilityRole="button" disabled={save.isPending} style={local.cancel} onPress={() => onClose(false)}>
        <Text style={local.cancelText}>Cancel</Text>
      </Pressable>
    </View>
  );
}

/** The peach card: how many budgets are set, never whose. The "?" explains what the group sees. */
function BudgetProgress({ status }: { status: BudgetStatus }) {
  const [help, setHelp] = useState(false);
  const waiting = status.member_count - status.set_count;
  return (
    <View style={local.progress}>
      <View style={local.progressRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={local.progressTitle}>
            {status.set_count}/{status.member_count} budgets set
          </Text>
          <Text style={text.body}>{waiting ? `Waiting on ${waiting} friend${waiting === 1 ? '' : 's'}` : 'Everyone is ready'}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="What does the group see?"
          accessibilityState={{ expanded: help }}
          onPress={() => setHelp(!help)}
          style={local.helpButton}
        >
          <IconCircle icon={icons.help} size={28} />
        </Pressable>
      </View>
      {help && (
        <Text style={text.body}>
          The group only sees how many budgets are set, never who set one or how much.
          {status.range ? '' : ` The range that fits everyone appears once at least ${status.min_group} budgets are set.`}
        </Text>
      )}
    </View>
  );
}

function MemberBudget({ tripId, userId }: Props) {
  const client = useQueryClient();
  const key = statusKey(tripId, userId);
  const status = useQuery({ queryKey: key, queryFn: () => readStatus(tripId) });
  const [editing, setEditing] = useState(true);
  const [saved, setSaved] = useState(false);

  function closeEditor(didSave: boolean) {
    setEditing(false);
    setSaved(didSave);
    if (didSave) void client.invalidateQueries({ queryKey: key, exact: true });
  }

  const data = status.data;
  if (status.isPending) return <Text style={text.small}>Loading…</Text>;
  if (!data) return <ErrorText>{errorMessage(status.error)}</ErrorText>;
  const tooFew = data.member_count < data.min_group;

  return (
    <View style={local.editor}>
      {tooFew ? (
        <InfoPanel icon={icons.info} tone="blush">
          {`The anonymous budget opens when the trip has at least ${data.min_group} members.`}
        </InfoPanel>
      ) : editing ? (
        <PrivateEditor status={data} tripId={tripId} userId={userId} onClose={closeEditor} />
      ) : (
        <>
          {saved && <Notice>Your budget was saved.</Notice>}
          <Card>
            <Text style={local.cardLabel}>Group range</Text>
            <Text style={local.rangeBig}>
              {data.range
                ? data.range.label
                : data.set_count >= data.min_group
                  ? 'Refresh the budgets to see the group range.'
                  : `Available once at least ${data.min_group} budgets are set.`}
            </Text>
          </Card>
          <InfoPanel icon={icons.shield} circled>Your amount is secret. The group only sees suggestions that fit everyone.</InfoPanel>
        </>
      )}
      {(!editing || tooFew) && <BudgetProgress status={data} />}
      {status.isError && <ErrorText>{errorMessage(status.error)}</ErrorText>}
      {!editing && (
        <>
          <View style={local.spacer} />
          {!tooFew && (
            <PillButton
              title={data.you_set || saved ? 'Change my budget' : 'Set my budget'}
              icon={icons.lock}
              size="lg"
              onPress={() => {
                setSaved(false);
                setEditing(true);
              }}
            />
          )}
          <PillButton title="Refresh budgets" variant="outline" busy={status.isFetching} onPress={() => void status.refetch()} />
        </>
      )}
    </View>
  );
}

export function BudgetScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { session } = useSession();
  const trip = useQuery({ queryKey: ['trip', id], queryFn: () => endpoints.trip(id) });
  return (
    <Screen full>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader back={`/trip/${id}`} right={<Pill tone="notice" icon={icons.lock}>Nobody sees your amount</Pill>} />
      <View style={local.body}>
        <Title
          subtitle={
            trip.data
              ? `${trip.data.destination} • ${formatDateRange(trip.data.start_date, trip.data.end_date)} (per person)`
              : undefined
          }
        >
          Set your max budget
        </Title>
        {session && <MemberBudget key={`${id}-${session.user.id}`} tripId={id} userId={session.user.id} />}
      </View>
    </Screen>
  );
}

const local = StyleSheet.create({
  body: { flexGrow: 1, paddingTop: '18%', gap: 20 },
  editor: { flexGrow: 1, gap: 16 },
  stack: { gap: 12 },
  spacer: { flexGrow: 1, minHeight: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardLabel: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  lockButton: { width: 44, height: 44, marginVertical: -10, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, minHeight: 64 },
  amount: { flexShrink: 1, minWidth: 60, fontFamily: fonts.heading, fontSize: 40, color: colors.ink, paddingVertical: 0 },
  currency: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  rangeRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginTop: 12 },
  rangeText: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  rangeLater: { color: colors.muted, fontWeight: 'normal' },
  rangeBig: { color: colors.ink, fontSize: 20, lineHeight: 27, fontFamily: fonts.heading },
  progress: { backgroundColor: colors.peach, borderRadius: layout.radius, paddingHorizontal: 18, paddingVertical: 16, gap: 8 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  progressTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  helpButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  cancel: { alignSelf: 'center', minHeight: 44, minWidth: 88, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
