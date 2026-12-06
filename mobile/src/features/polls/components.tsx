import { type ReactNode } from 'react';
import { Text } from '../../Typography';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { colors, fonts } from '../../theme';
import { Card, Muted } from '../../ui';
import type { Poll, PollOption } from './api';
import { closesInText, kindLabel, outcomeText, priceText, sharePercent, votedCountText } from './rules';

/** One choice in a group of chips (kind, deadline): a radio button that looks like a pill. */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [local.chip, selected && local.chipSelected, pressed && local.pressed]}
    >
      <Text style={[local.chipText, selected && local.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={local.group}>
      <Text style={local.groupLabel}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={local.chips}>
        {children}
      </View>
    </View>
  );
}

/** A labelled on/off row; the whole row is the touch target. */
export function SwitchRow({
  label,
  hint,
  value,
  disabled = false,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [local.switchRow, pressed && local.pressed]}
    >
      <View style={local.switchText}>
        <Text style={[local.groupLabel, disabled && local.dimmed]}>{label}</Text>
        <Muted>{hint}</Muted>
      </View>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Switch
          value={value}
          disabled={disabled}
          trackColor={{ false: colors.rule, true: colors.ink }}
          thumbColor={value ? colors.accent : colors.card}
        />
      </View>
    </Pressable>
  );
}

export function Tag({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'accent' | 'outline' }) {
  return <Text style={[local.tag, tone === 'accent' && local.tagAccent, tone === 'outline' && local.tagOutline]}>{children}</Text>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" style={local.section}>
      {children}
    </Text>
  );
}

/** A poll in the list: open ones show progress and whether you voted, closed ones the outcome. */
export function PollRow({ poll, now, onPress }: { poll: Poll; now: number; onPress: () => void }) {
  const open = poll.status === 'open';
  const voted = poll.my_option_id !== null;
  const count = votedCountText(poll.voted_count, poll.members);
  const status = open ? `${count} · ${closesInText(poll.deadline, now)}` : count;
  const outcome = open ? (voted ? 'You voted' : "You haven't voted yet") : outcomeText(poll);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${poll.question}. ${status}. ${outcome}.`}
      onPress={onPress}
      style={({ pressed }) => pressed && local.pressed}
    >
      <Card>
        <View style={local.tags}>
          <Tag>{kindLabel(poll.kind)}</Tag>
          {poll.is_anonymous && <Tag>Anonymous</Tag>}
        </View>
        <Text style={local.question}>{poll.question}</Text>
        <Muted>{status}</Muted>
        {open ? (
          <View style={local.tags}>
            <Tag tone={voted ? 'accent' : 'outline'}>{outcome}</Tag>
          </View>
        ) : (
          <Text style={local.outcome}>{outcome}</Text>
        )}
      </Card>
    </Pressable>
  );
}

/** An option on the poll screen: a large radio row, with the results the server allows. */
export function OptionRow({
  option,
  poll,
  checked,
  canVote,
  onPress,
}: {
  option: PollOption;
  poll: Poll;
  checked: boolean;
  canVote: boolean;
  onPress: () => void;
}) {
  const mine = poll.my_option_id === option.id;
  const winner = poll.status === 'closed' && poll.winning_option_id === option.id;
  const details = [
    option.price_estimate !== null ? `about ${priceText(option.price_estimate)}` : null,
    option.feed_item_id !== null ? 'from the TikTok clips' : null,
    mine ? 'your vote' : null,
  ].filter(Boolean);
  const votesText = option.votes === null ? '' : option.votes === 1 ? '1 vote' : `${option.votes} votes`;
  const voters = option.voters && option.voters.length > 0 ? option.voters.join(', ') : '';
  const description = [option.label, ...details, votesText, voters, winner ? 'winner' : ''].filter(Boolean).join(', ');

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={description}
      accessibilityState={{ checked, disabled: !canVote }}
      disabled={!canVote}
      onPress={onPress}
      style={({ pressed }) => [
        local.option,
        checked && canVote && local.optionChecked,
        winner && local.optionWinner,
        pressed && local.pressed,
      ]}
    >
      {option.votes !== null && <View pointerEvents="none" style={[local.shareFill, {width: `${sharePercent(option.votes,poll.voted_count)}%`}]} />}
      <View style={local.optionHead}>
        <Text style={local.optionLabel}>{option.label}</Text>
        {option.votes !== null && <Text style={local.optionVotes}>{votesText}</Text>}
      </View>
      {details.length > 0 && <Text style={local.optionDetails}>{details.join(' · ')}</Text>}
      {voters !== '' && <Text style={local.optionDetails}>{voters}</Text>}
    </Pressable>
  );
}

const local = StyleSheet.create({
  pressed: { opacity: 0.8 },
  dimmed: { opacity: 0.5 },
  group: { gap: 8 },
  groupLabel: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.rule,
    backgroundColor: colors.card,
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.accent, borderColor: colors.ink },
  chipText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  chipTextSelected: { fontWeight: '700' },
  switchRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderColor: colors.rule,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  switchText: { flex: 1, gap: 2 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    color: colors.ink,
    backgroundColor: colors.notice,
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 3,
    fontSize: 13,
    fontWeight: '700',
  },
  tagAccent: { backgroundColor: colors.accent },
  tagOutline: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.ink },
  section: { color: colors.ink, fontFamily: fonts.heading, fontWeight: 'bold', fontSize: 21, marginTop: 4 },
  question: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  outcome: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  shareFill: { position: 'absolute', top: 0, left: 0, bottom: 0, backgroundColor: colors.selected },
  option: {
    overflow: 'hidden',
    minHeight: 54,
    backgroundColor: colors.card,
    borderColor: colors.rule,
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 14,
    gap: 8,
    justifyContent: 'center',
  },
  optionChecked: { borderColor: colors.ink, borderWidth: 2, backgroundColor: colors.notice },
  optionWinner: { borderColor: colors.ink, backgroundColor: colors.accent },
  optionHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.muted },
  radioChecked: { borderColor: colors.ink, borderWidth: 7 },
  optionLabel: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: '600' },
  optionVotes: { color: colors.ink, fontSize: 20, fontWeight: '700', fontFamily: fonts.heading },
  optionDetails: { color: colors.muted, fontSize: 14 },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.rule, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: colors.ink },
});
