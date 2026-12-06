import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Icon, icons, ListCard, Pill, text, type IconName } from '../../design';
import { colors, fonts, layout } from '../../theme';
import { Text } from '../../Typography';
import type { Poll, PollOption } from './api';
import { outcomeText, priceText, sharePercent, timeLeftText, votedCountText } from './rules';

/** One choice in a group of chips (kind, deadline): a radio button that looks like a pill. */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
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
  icon,
  disabled = false,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  icon?: IconName;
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
      {icon && <Icon name={icon} size={20} />}
      <View style={local.switchText}>
        <Text style={[local.groupLabel, disabled && local.dimmed]}>{label}</Text>
        <Text style={text.small}>{hint}</Text>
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

/** "Anonymous vote" (with the lock) or "Public vote": the lavender pill on poll cards. */
export function PrivacyPill({ anonymous }: { anonymous: boolean }) {
  return anonymous ? <Pill tone="notice" icon={icons.lock}>Anonymous vote</Pill> : <Pill tone="notice" icon="people-outline">Public vote</Pill>;
}

/** A poll in the list: open ones show progress, time left and whether you voted, closed ones the outcome. */
export function PollRow({ poll, now, onPress }: { poll: Poll; now: number; onPress: () => void }) {
  const open = poll.status === 'open';
  const voted = poll.my_option_id !== null;
  const msLeft = Date.parse(poll.deadline) - now;
  const timeLeft = msLeft > 0 ? timeLeftText(msLeft) : 'closing';
  const count = votedCountText(poll.voted_count, poll.members);
  const outcome = open ? (voted ? 'You voted' : "You haven't voted yet") : outcomeText(poll);
  return (
    <ListCard
      onPress={onPress}
      label={`${poll.question}. ${count}. ${open ? `Closes in ${timeLeft}` : 'Closed'}. ${outcome}.`}
    >
      <View style={local.rowTop}>
        <PrivacyPill anonymous={poll.is_anonymous} />
        {open ? <Pill tone="peach" icon={icons.clock}>{timeLeft}</Pill> : <Pill tone="selected">Closed</Pill>}
      </View>
      <Text style={local.question}>{poll.question}</Text>
      <View style={local.rowBottom}>
        <Text style={[text.small, { flexShrink: 1 }]}>{count}</Text>
        <View style={local.outcome}>
          <Icon name={open ? (voted ? icons.check : 'ellipse-outline') : 'trophy-outline'} size={16} />
          <Text style={local.outcomeText}>{outcome}</Text>
        </View>
      </View>
    </ListCard>
  );
}

/** An option on the poll screen: a large radio row, with the results the server allows
 * (an anonymous poll that is open sends no totals: the row then shows only your own vote). */
export function OptionRow({
  option,
  poll,
  checked,
  canVote,
  showPrice,
  onPress,
}: {
  option: PollOption;
  poll: Poll;
  checked: boolean;
  canVote: boolean;
  showPrice: boolean;
  onPress: () => void;
}) {
  const mine = poll.my_option_id === option.id;
  const winner = poll.status === 'closed' && poll.winning_option_id === option.id;
  const highlighted = canVote ? checked : winner;
  const details = [
    showPrice && option.price_estimate !== null ? `about ${priceText(option.price_estimate)}` : null,
    option.feed_item_id !== null ? 'from the TikTok clips' : null,
  ].filter(Boolean);
  const votesText = option.votes === null ? '' : option.votes === 1 ? '1 vote' : `${option.votes} votes`;
  const voters = option.voters && option.voters.length > 0 ? option.voters.join(', ') : '';
  const description = [option.label, ...details, mine ? 'your vote' : '', votesText, voters, winner ? 'winner' : '']
    .filter(Boolean)
    .join(', ');

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={description}
      accessibilityState={{ checked, disabled: !canVote }}
      disabled={!canVote}
      onPress={onPress}
      style={({ pressed }) => [local.option, highlighted && local.optionChecked, pressed && local.pressed]}
    >
      {option.votes !== null && (
        <View pointerEvents="none" style={[local.shareFill, { width: `${sharePercent(option.votes, poll.voted_count)}%` }]} />
      )}
      <View style={local.optionHead}>
        {winner && <Icon name="trophy-outline" size={18} />}
        <Text style={local.optionLabel}>{option.label}</Text>
        {option.votes !== null ? (
          <Text style={local.optionVotes}>{votesText}</Text>
        ) : mine ? (
          <View style={local.mine}>
            <Icon name={icons.check} size={16} />
            <Text style={local.optionVotes}>Your vote</Text>
          </View>
        ) : null}
      </View>
      {details.length > 0 && <Text style={local.optionDetails}>{details.join(' · ')}</Text>}
      {voters !== '' && <Text style={local.optionDetails}>{option.votes !== null && mine ? `Your vote · ${voters}` : voters}</Text>}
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
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: layout.pill,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.card,
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  chipTextSelected: { color: colors.paper },
  switchRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderColor: colors.rule,
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
  },
  switchText: { flex: 1, gap: 2 },
  rowTop: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  rowBottom: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  question: { color: colors.ink, fontSize: 17, lineHeight: 23, fontFamily: fonts.heading, marginTop: 4 },
  outcome: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  outcomeText: { color: colors.ink, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  shareFill: { position: 'absolute', top: 0, left: 0, bottom: 0, backgroundColor: colors.selected },
  option: {
    overflow: 'hidden',
    minHeight: 56,
    backgroundColor: colors.card,
    borderColor: colors.rule,
    borderWidth: 1.5,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 4,
    justifyContent: 'center',
  },
  optionChecked: { borderColor: colors.ink, borderWidth: 2 },
  optionHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  optionLabel: { flex: 1, color: colors.ink, fontSize: 16, fontWeight: '600' },
  optionVotes: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  optionDetails: { color: colors.muted, fontSize: 13 },
});
