import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Text } from '../../Typography';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, StatusBar, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { endpoints, errorMessage } from '../../api';
import { openOnTikTok, type PagerClip, ClipPager } from '../../PrototypeFeed';
import { Icon, IconCircle, icons, Pill, PillButton, text, Title, type IconName } from '../../design';
import { colors, fonts, layout } from '../../theme';
import { ErrorText } from '../../ui';
import {
  addLink,
  addToItinerary,
  correctItem,
  createPoll,
  feedBudgetKey,
  feedKey,
  reactTo,
  readBudgetRange,
  readFeed,
} from './api';
import {
  aiExtracted,
  applyReaction,
  arrangeFeed,
  budgetFit,
  categoryLabel,
  confidenceLabel,
  needsConfirmation,
  nextReaction,
  pollFromClip,
  priceLabel,
  priceTag,
  type FeedItem,
  type FeedScope,
} from './feedLogic';

type Busy = { id: number; action: 'poll' | 'itinerary' | 'confirm' } | null;
type Flash = { text: string; error?: boolean } | null;

const TABS: { scope: FeedScope; label: string }[] = [
  { scope: 'trip', label: 'Our group' },
  { scope: 'collective', label: 'Everyone' },
];

function clipOf(item: FeedItem): PagerClip {
  return {
    key: String(item.id),
    videoId: item.video_id,
    url: item.url,
    title: item.place_name ?? item.caption,
    subtitle: item.author,
  };
}

export function FeedScreen({ tripId, initialScope }: { tripId: number; initialScope: FeedScope }) {
  const queryClient = useQueryClient();
  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => endpoints.trip(tripId) });
  const [scopeMenu, setScopeMenu] = useState(false);
  const [scope, setScope] = useState<FeedScope>(initialScope);
  const feed = useQuery({ queryKey: feedKey(tripId, scope), queryFn: () => readFeed(tripId, scope) });

  // The order of the pages stays put while the viewer swipes; new clips wait behind a banner.
  const [order, setOrder] = useState<number[]>([]);
  const [pending, setPending] = useState(0);
  const [index, setIndex] = useState(0);
  const orderRef = useRef(order);
  const indexRef = useRef(index);
  orderRef.current = order;
  indexRef.current = index;
  const latestIds = useMemo(() => feed.data?.map(item => item.id), [feed.data]);
  useEffect(() => {
    if (!latestIds) return;
    const next = arrangeFeed(orderRef.current, latestIds, indexRef.current === 0);
    setOrder(next.order);
    setPending(next.pending);
  }, [latestIds]);
  const byId = useMemo(() => new Map((feed.data ?? []).map(item => [item.id, item])), [feed.data]);
  const items = useMemo(() => order.map(id => byId.get(id)).filter((item): item is FeedItem => !!item), [order, byId]);

  const [height, setHeight] = useState(0);
  const list = useRef<FlatList<FeedItem>>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [flash, setFlash] = useState<Flash>(null);
  const [priceFor, setPriceFor] = useState<FeedItem | null>(null);
  const [correcting, setCorrecting] = useState<FeedItem | null>(null);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(timer);
  }, [flash]);

  function switchTo(next: FeedScope) {
    if (next === scope) return;
    setScope(next);
    setOrder([]);
    setPending(0);
    setIndex(0);
  }

  function showNew() {
    if (!latestIds) return;
    setOrder(arrangeFeed(order, latestIds, true).order);
    setPending(0);
    setIndex(0);
    list.current?.scrollToOffset({ offset: 0, animated: true });
  }

  function goTo(position: number) {
    if (position < 0 || position >= items.length || height <= 0) return;
    list.current?.scrollToOffset({ offset: position * height, animated: true });
  }

  function replaceItem(updated: FeedItem) {
    queryClient.setQueryData<FeedItem[]>(feedKey(tripId, scope), current =>
      current?.map(item => (item.id === updated.id ? { ...item, ...updated } : item))
    );
  }

  const react = useMutation({
    mutationFn: ({ item, value }: { item: FeedItem; value: -1 | 0 | 1 }) => reactTo(item.id, value),
    onMutate: ({ item, value }) => replaceItem(applyReaction(item, value)),
    onSuccess: ({ feed_item_id, likes, dislikes, my_reaction }) => {
      const item = byId.get(feed_item_id);
      if (item) replaceItem({ ...item, likes, dislikes, my_reaction });
    },
    onError: error => {
      setFlash({ text: errorMessage(error), error: true });
      void feed.refetch();
    },
  });

  /** Polls and the itinerary take the trip's own clips: a clip from "Everyone" is brought into the trip first. */
  async function tripCopy(item: FeedItem): Promise<FeedItem> {
    if (item.trip_id === tripId) return item;
    const copy = await addLink(tripId, item.url);
    void queryClient.invalidateQueries({ queryKey: feedKey(tripId, 'trip') });
    return copy;
  }

  async function run(item: FeedItem, action: 'poll' | 'itinerary', work: () => Promise<void>) {
    if (busy) return;
    setBusy({ id: item.id, action });
    try {
      await work();
    } catch (error) {
      setFlash({ text: errorMessage(error), error: true });
    } finally {
      setBusy(null);
    }
  }

  function makePoll(item: FeedItem) {
    const place = item.place_name;
    if (!place) {
      if (item.trip_id === tripId) setCorrecting(item);
      else setFlash({ text: "We don't know which place is in the clip, so we can't make a vote from it.", error: true });
      return;
    }
    void run(item, 'poll', async () => {
      const own = await tripCopy(item);
      const members = trip.data?.member_count ?? 0;
      const poll = await createPoll(
        tripId,
        pollFromClip({ id: own.id, place_name: place, price_estimate: own.price_estimate ?? item.price_estimate }, members, new Date())
      );
      router.push(`/trip/${tripId}/polls/${poll.id}`);
    });
  }

  function toItinerary(item: FeedItem) {
    void run(item, 'itinerary', async () => {
      const own = await tripCopy(item);
      await addToItinerary(own.id);
      setFlash({ text: `${own.place_name ?? 'The clip'} is in the itinerary, under "To schedule".` });
    });
  }

  const confirm = useMutation({
    mutationFn: ({ item, place }: { item: FeedItem; place?: string }) =>
      correctItem(item.id, place === undefined ? {} : { place_name: place }),
    onMutate: ({ item }) => setBusy({ id: item.id, action: 'confirm' }),
    onSuccess: updated => {
      replaceItem(updated);
      setCorrecting(null);
      setFlash({ text: updated.place_name ? `Thanks! Place: ${updated.place_name}.` : 'Thanks!' });
    },
    onError: error => setFlash({ text: errorMessage(error), error: true }),
    onSettled: () => setBusy(null),
  });

  const destination = trip.data?.destination ?? '';
  const visibleIndex = Math.min(index, Math.max(0, items.length - 1));
  const scopeName = TABS.find(tab => tab.scope === scope)?.label ?? '';

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={local.screen}>
      <StatusBar barStyle="light-content" />
      <View style={local.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`TikTok Feed: ${scopeName}. Choose the feed`}
          accessibilityState={{ expanded: scopeMenu }}
          hitSlop={{ top: 6, bottom: 6 }}
          onPress={() => setScopeMenu(!scopeMenu)}
          style={({ pressed }) => [local.feedPill, pressed && local.pressed]}
        >
          <Image accessible={false} source={require('../../../assets/weevo/feed.png')} resizeMode="contain" style={local.feedIcon} />
          <Text style={local.feedPillText} numberOfLines={1}>TikTok Feed</Text>
          {scope === 'collective' && <Text style={local.feedPillScope} numberOfLines={1}>· Everyone</Text>}
          <Icon name={scopeMenu ? 'chevron-up' : 'chevron-down'} size={14} />
        </Pressable>
        {items.length > 0 && (
          <Text style={local.counter} accessibilityLabel={`Clip ${visibleIndex + 1} of ${items.length}`}>
            {visibleIndex + 1} / {items.length}
          </Text>
        )}
      </View>

      {scopeMenu && (
        <View accessibilityRole="tablist" style={local.tabs}>
          {TABS.map(tab => {
            const selected = tab.scope === scope;
            return (
              <Pressable
                key={tab.scope}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => { switchTo(tab.scope); setScopeMenu(false); }}
                style={[local.tab, selected && local.tabSelected]}
              >
                <Text style={[local.tabText, selected && local.tabTextSelected]}>{tab.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={local.body} onLayout={event => setHeight(Math.floor(event.nativeEvent.layout.height))}>
        {feed.isPending ? (
          <View style={local.loading}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={local.loadingText}>Loading clips…</Text>
          </View>
        ) : feed.isError ? (
          <View style={local.center}>
            <ErrorText>{errorMessage(feed.error)}</ErrorText>
            <PillButton title="Try again" variant="outline" onPress={() => void feed.refetch()} />
          </View>
        ) : feed.data.length === 0 ? (
          <EmptyFeed scope={scope} destination={destination} onSwitch={() => switchTo('collective')} />
        ) : height > 0 && items.length > 0 ? (
          <ClipPager
            key={scope}
            items={items}
            clipOf={clipOf}
            height={height}
            listRef={list}
            index={visibleIndex}
            onIndexChange={setIndex}
            extraData={busy}
            renderOverlay={(item, position) => (
              <Reactions
                item={item}
                onPrevious={position > 0 ? () => goTo(position - 1) : undefined}
                onNext={position < items.length - 1 ? () => goTo(position + 1) : undefined}
              />
            )}
            renderBelow={item => (
              <ClipInfo
                item={item}
                tripId={tripId}
                busy={busy?.id === item.id ? busy.action : null}
                onReact={value => react.mutate({ item, value: nextReaction(item.my_reaction, value) })}
                onPrice={() => setPriceFor(item)}
                onPoll={() => makePoll(item)}
                onItinerary={() => toItinerary(item)}
                onConfirm={() => confirm.mutate({ item })}
                onCorrect={() => setCorrecting(item)}
              />
            )}
          />
        ) : null}
        {/* Banners float over the clips: the pages keep their height, so the clip in view never moves. */}
        <View pointerEvents="box-none" style={local.banners}>
          {pending > 0 && (
            <Pressable accessibilityRole="button" onPress={showNew} style={({ pressed }) => [local.newClips, pressed && local.pressed]}>
              <Icon name="arrow-up" size={16} />
              <Text style={local.newClipsText}>{pending === 1 ? '1 new clip' : `${pending} new clips`} · show</Text>
            </Pressable>
          )}
          {flash && (
            <Text accessibilityLiveRegion="polite" style={[local.flash, flash.error && local.flashError]}>{flash.text}</Text>
          )}
        </View>
      </View>

      {priceFor && <PriceSheet item={byId.get(priceFor.id) ?? priceFor} tripId={tripId} onClose={() => setPriceFor(null)} />}
      {correcting && (
        <CorrectSheet
          item={correcting}
          saving={confirm.isPending}
          error={confirm.isError ? errorMessage(confirm.error) : null}
          onSave={place => confirm.mutate({ item: correcting, place })}
          onClose={() => {
            setCorrecting(null);
            confirm.reset();
          }}
        />
      )}
    </SafeAreaView>
  );
}

function EmptyFeed({ scope, destination, onSwitch }: { scope: FeedScope; destination: string; onSwitch: () => void }) {
  if (scope === 'collective') {
    return (
      <View style={local.center}>
        <IconCircle icon={icons.play} size={56} tone="lavender" />
        <Text style={local.emptyTitle}>Nobody has sent clips about {destination || 'your destination'} yet.</Text>
        <Text style={[text.small, local.centered]}>Be the first: a TikTok link in the chat shows up here for everyone going there.</Text>
      </View>
    );
  }
  return (
    <View style={local.center}>
      <IconCircle icon={icons.play} size={56} tone="lavender" />
      <Text style={local.emptyTitle}>No clips from the group yet.</Text>
      <Text style={[text.small, local.centered]}>Send a TikTok link in the chat. It shows up here for everyone, with the place and price the AI found.</Text>
      <PillButton title="See what others found" variant="outline" onPress={onSwitch} />
    </View>
  );
}

function RoundButton({ icon, accessibilityLabel, onPress }: { icon: IconName; accessibilityLabel: string; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [local.round, !onPress && local.roundDisabled, pressed && local.pressed]}
    >
      <Icon name={icon} size={22} color={colors.paper} />
    </Pressable>
  );
}

/** Previous / next clip on the right edge of the clip, for anyone who can't swipe. */
function Reactions({ onPrevious, onNext }: {
  item: FeedItem; onPrevious?: () => void; onNext?: () => void;
}) {
  return (
    <View pointerEvents="box-none" style={local.overlay}>
      <RoundButton icon="chevron-up" accessibilityLabel="Previous clip" onPress={onPrevious} />
      <RoundButton icon="chevron-down" accessibilityLabel="Next clip" onPress={onNext} />
    </View>
  );
}

/** White 👍 / 👎 pill with the group's total (never who). Filled orange when it's the viewer's reaction. */
function ThumbButton({ up, count, active, onPress }: { up: boolean; count: number; active: boolean; onPress: () => void }) {
  const icon: IconName = up ? (active ? 'thumbs-up' : icons.thumbUp) : active ? 'thumbs-down' : icons.thumbDown;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${up ? 'Thumbs up' : 'Thumbs down'}, ${count}`}
      accessibilityState={{ selected: active }}
      hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
      onPress={onPress}
      style={({ pressed }) => [local.thumb, active && local.thumbActive, pressed && local.pressed]}
    >
      <Icon name={icon} size={16} />
      <Text style={local.thumbText}>{count}</Text>
    </Pressable>
  );
}

function ClipInfo({ item, tripId, busy, onReact, onPrice, onPoll, onItinerary, onConfirm, onCorrect }: {
  item: FeedItem;
  tripId: number;
  busy: 'poll' | 'itinerary' | 'confirm' | null;
  onReact: (value: 1 | -1) => void;
  onPrice: () => void;
  onPoll: () => void;
  onItinerary: () => void;
  onConfirm: () => void;
  onCorrect: () => void;
}) {
  const own = item.trip_id === tripId;
  const category = categoryLabel(item.category);
  const price = priceTag(item.price_estimate);
  const fromAi = aiExtracted(item.confidence);
  const meta = [item.author, own && item.added_by_name ? `sent by ${item.added_by_name}` : null, own ? null : 'from the everyone feed']
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={local.info}>
      {(category || price || fromAi) && (
        <View style={local.tags}>
          {category && <Pill tone="peach" style={local.tag}>{category}</Pill>}
          {price && <Pill tone="lavender" style={local.tag}>{price}</Pill>}
          {fromAi && <Pill tone="card" icon={icons.sparkles} style={local.tag}>AI extracted</Pill>}
        </View>
      )}
      {item.place_name && <Text accessibilityRole="header" style={local.place} numberOfLines={2}>{item.place_name}</Text>}
      {meta ? <Text style={local.meta} numberOfLines={1}>{meta}</Text> : null}
      <View style={local.reactRow}>
        <ThumbButton up count={item.likes} active={item.my_reaction === 1} onPress={() => onReact(1)} />
        <ThumbButton up={false} count={item.dislikes} active={item.my_reaction === -1} onPress={() => onReact(-1)} />
        <View
          accessible
          accessibilityLabel="Anonymous: the group only sees the totals, never who reacted"
          style={local.anonymous}
        >
          <Icon name={icons.lock} size={13} color={colors.paper} />
          <Text style={local.anonymousText}>Anonymous</Text>
        </View>
      </View>
      {needsConfirmation(item, tripId) && (
        <View style={local.confirm}>
          <Text style={local.confirmText} numberOfLines={2}>
            {item.place_name ? `The AI isn't sure. Is it ${item.place_name}?` : 'Which place is in this clip?'}
          </Text>
          <View style={local.confirmActions}>
            {item.place_name && <PillButton title="Yes" size="sm" busy={busy === 'confirm'} onPress={onConfirm} style={local.small} />}
            <PillButton title={item.place_name ? 'Other place' : 'Add the place'} size="sm" variant="light" onPress={onCorrect} style={local.small} />
          </View>
        </View>
      )}
      <View style={local.actions}>
        <PillButton title="Add to itinerary" size="sm" busy={busy === 'itinerary'} onPress={onItinerary} style={[local.small, local.mainAction]} />
        {item.price_estimate != null && <PillButton title="How much?" size="sm" variant="light" onPress={onPrice} style={local.small} />}
        <PillButton title="Make it a vote" size="sm" variant="soft" busy={busy === 'poll'} onPress={onPoll} style={local.small} />
      </View>
    </View>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close" style={local.scrim} onPress={onClose} />
      <View style={local.sheet}>
        <View style={local.grabber} />
        <Title size="md">{title}</Title>
        {children}
      </View>
    </Modal>
  );
}

/** "How much?": the clip's price, how sure the AI is, and where it sits against the group's rounded range. */
function PriceSheet({ item, tripId, onClose }: { item: FeedItem; tripId: number; onClose: () => void }) {
  const budget = useQuery({ queryKey: feedBudgetKey(tripId), queryFn: () => readBudgetRange(tripId) });
  const range = budget.data?.range ?? null;
  const fit = budgetFit(item.price_estimate, range?.upper ?? null);
  return (
    <Sheet title="How much?" onClose={onClose}>
      {item.place_name ? <Text style={text.small}>{item.place_name}</Text> : null}
      {priceLabel(item.price_estimate) && <Text style={local.price}>{priceLabel(item.price_estimate)}</Text>}
      {confidenceLabel(item.confidence) && (
        <Pill tone="card" icon={icons.sparkles} style={local.sheetPill}>{confidenceLabel(item.confidence)}</Pill>
      )}
      <View style={local.divider} />
      <View style={local.budgetRow}>
        <Icon name={icons.lock} size={16} />
        <Text style={local.label}>Group budget</Text>
      </View>
      {budget.isPending ? <Text style={text.small}>Loading…</Text> : budget.isError ? <ErrorText>{errorMessage(budget.error)}</ErrorText> : range ? (
        <>
          <Text style={local.range}>{range.label}</Text>
          {fit && <Pill tone="lavender">{fit}</Pill>}
        </>
      ) : (
        <Text style={text.small}>
          The range appears once at least {budget.data?.min_group ?? 3} members have set their budget
          {budget.data ? ` (now ${budget.data.set_count}/${budget.data.member_count})` : ''}.
        </Text>
      )}
      <Text style={text.small}>The group only sees a rounded range, never anyone's budget.</Text>
      <View style={local.sheetActions}>
        <PillButton title="Open in TikTok" variant="outline" onPress={() => void openOnTikTok(item.url)} />
        <PillButton title="Close" onPress={onClose} />
      </View>
    </Sheet>
  );
}

function CorrectSheet({ item, saving, error, onSave, onClose }: {
  item: FeedItem; saving: boolean; error: string | null; onSave: (place: string) => void; onClose: () => void;
}) {
  const [place, setPlace] = useState(item.place_name ?? '');
  const trimmed = place.trim();
  return (
    <Sheet title="Which place is in the clip?" onClose={onClose}>
      <Text style={text.small}>Enter the name of the place. The whole group sees it, and the AI won't change it.</Text>
      <TextInput
        accessibilityLabel="Place name"
        autoFocus
        value={place}
        onChangeText={setPlace}
        placeholder="e.g. Spittelberg"
        placeholderTextColor={colors.muted}
        maxLength={160}
        returnKeyType="done"
        onSubmitEditing={() => trimmed && onSave(trimmed)}
        style={local.input}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <View style={local.sheetActions}>
        <PillButton title="Cancel" variant="outline" onPress={onClose} />
        <PillButton title="Save place" busy={saving} disabled={!trimmed} onPress={() => onSave(trimmed)} />
      </View>
    </Sheet>
  );
}

const local = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    paddingHorizontal: layout.gutter, paddingTop: 12, paddingBottom: 8, minHeight: 56,
  },
  feedPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, minHeight: 36,
    backgroundColor: colors.card, borderRadius: layout.pill, paddingLeft: 14, paddingRight: 12,
  },
  feedIcon: { width: 17, height: 17, tintColor: colors.ink },
  feedPillText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  feedPillScope: { flexShrink: 1, color: colors.muted, fontSize: 14, fontWeight: '600' },
  counter: { color: colors.paper, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  tabs: {
    flexDirection: 'row', alignSelf: 'flex-start', marginHorizontal: layout.gutter, marginBottom: 8,
    backgroundColor: colors.card, borderRadius: layout.pill, padding: 4, gap: 4,
  },
  tab: { minHeight: 44, paddingHorizontal: 18, borderRadius: layout.pill, alignItems: 'center', justifyContent: 'center' },
  tabSelected: { backgroundColor: colors.ink },
  tabText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  tabTextSelected: { color: colors.paper },
  banners: { position: 'absolute', top: 8, left: layout.gutter, right: layout.gutter, alignItems: 'center', gap: 6 },
  flash: { alignSelf: 'stretch', padding: 12, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.accent, color: colors.ink, fontSize: 14 },
  flashError: { backgroundColor: colors.blush, color: colors.danger },
  newClips: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card,
    borderRadius: layout.pill, paddingHorizontal: 18, minHeight: 44,
  },
  newClipsText: { color: colors.ink, fontWeight: '600', fontSize: 14 },
  body: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { color: colors.lavender, fontSize: 14 },
  center: {
    backgroundColor: colors.paper, margin: layout.gutter, borderRadius: layout.radius, flex: 1,
    alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 28,
  },
  centered: { textAlign: 'center' },
  emptyTitle: { color: colors.ink, fontSize: 20, lineHeight: 27, textAlign: 'center', fontFamily: fonts.heading },
  overlay: { position: 'absolute', right: 12, bottom: 12, alignItems: 'center', gap: 8 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF2E', alignItems: 'center', justifyContent: 'center' },
  roundDisabled: { opacity: 0.35 },
  pressed: { opacity: 0.75 },
  info: { paddingTop: 12, paddingHorizontal: layout.gutter, gap: 10 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  tag: { paddingVertical: 5 },
  place: { color: colors.paper, fontSize: 21, lineHeight: 27, fontFamily: fonts.heading },
  meta: { color: colors.lavender, fontSize: 12, marginTop: -6 },
  reactRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  thumb: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38, minWidth: 60,
    paddingHorizontal: 16, borderRadius: layout.pill, backgroundColor: colors.card, justifyContent: 'center',
  },
  thumbActive: { backgroundColor: colors.accent },
  thumbText: { color: colors.ink, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  anonymous: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 5 },
  anonymousText: { color: colors.paper, fontSize: 12, fontWeight: '600' },
  confirm: { gap: 8, backgroundColor: colors.notice, borderRadius: 20, padding: 12 },
  confirmText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  confirmActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mainAction: { flexGrow: 1 },
  small: { minHeight: 44 },
  scrim: { flex: 1, backgroundColor: '#24102F99' },
  sheet: { backgroundColor: colors.paper, borderTopLeftRadius: layout.radius, borderTopRightRadius: layout.radius, padding: layout.gutter, paddingBottom: 32, gap: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.rule, marginBottom: 4 },
  sheetPill: { paddingVertical: 5 },
  price: { color: colors.ink, fontSize: 28, lineHeight: 36, fontFamily: fonts.heading },
  divider: { height: 1, backgroundColor: colors.rule, marginVertical: 4 },
  budgetRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  range: { color: colors.ink, fontSize: 18, fontWeight: '600' },
  sheetActions: { gap: 8, marginTop: 8 },
  input: {
    fontFamily: fonts.body,
    backgroundColor: colors.card,
    borderColor: colors.rule,
    borderWidth: 1,
    borderRadius: 20,
    minHeight: 52,
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 16,
  },
});
