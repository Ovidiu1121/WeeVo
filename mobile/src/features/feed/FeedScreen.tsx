import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Text } from '../../Typography';
import { FlatList, Image, Modal, Pressable, StatusBar, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { endpoints, errorMessage } from '../../api';
import { openOnTikTok, type PagerClip, ClipPager } from '../../PrototypeFeed';
import { colors, fonts } from '../../theme';
import { Button, ErrorText, Muted } from '../../ui';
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
  applyReaction,
  arrangeFeed,
  budgetFit,
  categoryLabel,
  clipsLabel,
  confidenceLabel,
  needsConfirmation,
  nextReaction,
  pollFromClip,
  priceLabel,
  type FeedItem,
  type FeedScope,
} from './feedLogic';

type Busy = { id: number; action: 'poll' | 'itinerary' | 'confirm' } | null;
type Flash = { text: string; error?: boolean } | null;

const TABS: { scope: FeedScope; label: string }[] = [
  { scope: 'trip', label: 'Our trip' },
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

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={local.screen}>
      <StatusBar barStyle="light-content" />
      <View style={local.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to the trip"
          style={local.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace(`/trip/${tripId}`))}
        >
          <Text style={local.backText}>←</Text>
        </Pressable>
        <View style={local.headerText}>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose feed" accessibilityState={{expanded: scopeMenu}} onPress={() => setScopeMenu(!scopeMenu)}><Text style={local.heading}>▸  TikTok Feed  ⌄</Text></Pressable>
          <Text style={local.subheading} numberOfLines={1}>
            {destination ? `${destination} · ` : ''}{items.length > 0 ? `${visibleIndex + 1} / ${items.length}` : clipsLabel(0)}
          </Text>
        </View>
      </View>

      {scopeMenu && <View accessibilityRole="tablist" style={local.tabs}>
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
      </View>}

      <View style={local.body} onLayout={event => setHeight(Math.floor(event.nativeEvent.layout.height))}>
        {feed.isPending ? (
          <View style={local.center}><Muted>Loading clips…</Muted></View>
        ) : feed.isError ? (
          <View style={local.center}>
            <ErrorText>{errorMessage(feed.error)}</ErrorText>
            <Button title="Try again" variant="secondary" onPress={() => void feed.refetch()} />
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
            <Pressable accessibilityRole="button" onPress={showNew} style={local.newClips}>
              <Text style={local.newClipsText}>↑ {pending === 1 ? '1 new clip' : `${pending} new clips`} · show</Text>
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
        <Text style={local.emptyTitle}>Nobody has sent clips about {destination || 'your destination'} yet.</Text>
        <Muted>Be the first: a TikTok link in the chat shows up here for everyone going there.</Muted>
      </View>
    );
  }
  return (
    <View style={local.center}>
      <Text style={local.emptyTitle}>No clips from the group yet.</Text>
      <Muted>Send a TikTok link in the chat. It shows up here for everyone, with the place and price the AI found.</Muted>
      <Button title="See what others found" variant="secondary" onPress={onSwitch} />
    </View>
  );
}

function RoundButton({ label, accessibilityLabel, active, onPress }: {
  label: string; accessibilityLabel: string; active?: boolean; onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: !!active, disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [local.round, active && local.roundActive, !onPress && local.roundDisabled, pressed && local.pressed]}
    >
      <Text style={[local.roundText, active && local.roundTextActive]}>{label}</Text>
    </Pressable>
  );
}

/** 👍/👎 on the right edge of the clip, TikTok-style, with the group's totals (never who). */
function Reactions({ onPrevious, onNext }: {
  item: FeedItem; onPrevious?: () => void; onNext?: () => void;
}) {
  return (
    <View pointerEvents="box-none" style={local.overlay}>
      <RoundButton label="↑" accessibilityLabel="Previous clip" onPress={onPrevious} />
      <RoundButton label="↓" accessibilityLabel="Next clip" onPress={onNext} />
    </View>
  );
}

function Pill({ title, onPress, busy, primary }: { title: string; onPress: () => void; busy?: boolean; primary?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: !!busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [local.pill, primary && local.pillPrimary, (pressed || busy) && local.pressed]}
    >
      <Text style={[local.pillText, primary && local.pillTextPrimary]}>{busy ? 'One moment…' : title}</Text>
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
  const price = priceLabel(item.price_estimate);
  const meta = [item.author, own && item.added_by_name ? `sent by ${item.added_by_name}` : null, own ? null : 'from the everyone feed']
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={local.info}>
      {(item.place_name || category || price) && (
        <View style={local.titleRow}>
          {category && <Text style={local.chip}>{category}</Text>}
          {price && <Text style={[local.chip, {backgroundColor: colors.lavender}]}>{price}</Text>}
          {item.confidence != null && <View style={local.extracted}><Image source={require('../../../assets/weevo/spark.png')} style={{width: 13,height: 13}} /><Text style={local.extractedText}>AI extracted</Text></View>}
        </View>
      )}
      {item.place_name && <Text style={local.place} numberOfLines={2}>{item.place_name}</Text>}
      <View style={local.actions}>
        <Pill title={`👍  ${item.likes}`} primary={item.my_reaction === 1} onPress={() => onReact(1)} />
        <Pill title={`👎  ${item.dislikes}`} primary={item.my_reaction === -1} onPress={() => onReact(-1)} />
      </View>
      {meta ? <Text style={local.meta} numberOfLines={1}>{meta}</Text> : null}
      {own && item.caption ? <Text style={local.caption} numberOfLines={1}>"{item.caption}"</Text> : null}
      {needsConfirmation(item, tripId) && (
        <View style={local.confirm}>
          <Text style={local.confirmText} numberOfLines={2}>
            {item.place_name ? `The AI isn't sure. Is it ${item.place_name}?` : 'Which place is in this clip?'}
          </Text>
          {item.place_name && <Pill title="Yes" primary busy={busy === 'confirm'} onPress={onConfirm} />}
          <Pill title={item.place_name ? 'Other place' : 'Add the place'} onPress={onCorrect} />
        </View>
      )}
      <View style={local.actions}>
        <Pill title="Add to itinerary" primary busy={busy === 'itinerary'} onPress={onItinerary} />
        {item.price_estimate != null && <Pill title="How much?" onPress={onPrice} />}
        <Pill title="Make it a vote" busy={busy === 'poll'} onPress={onPoll} />

      </View>
    </View>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close" style={local.scrim} onPress={onClose} />
      <View style={local.sheet}>
        <Text accessibilityRole="header" style={local.sheetTitle}>{title}</Text>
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
      {item.place_name ? <Muted>{item.place_name}</Muted> : null}
      {priceLabel(item.price_estimate) && <Text style={local.price}>{priceLabel(item.price_estimate)}</Text>}
      {confidenceLabel(item.confidence) && <Text style={local.label}>{confidenceLabel(item.confidence)}</Text>}
      <View style={local.divider} />
      <Text style={local.label}>Group budget</Text>
      {budget.isPending ? <Muted>Loading…</Muted> : budget.isError ? <ErrorText>{errorMessage(budget.error)}</ErrorText> : range ? (
        <>
          <Text style={local.range}>{range.label}</Text>
          {fit && <Text style={local.fit}>{fit}</Text>}
        </>
      ) : (
        <Muted>
          The range appears once at least {budget.data?.min_group ?? 3} members have set their budget
          {budget.data ? ` (now ${budget.data.set_count}/${budget.data.member_count})` : ''}.
        </Muted>
      )}
      <Muted>The group only sees a rounded range, never anyone's budget.</Muted>
      <View style={local.sheetActions}>
        <Button title="Open in TikTok" variant="secondary" onPress={() => void openOnTikTok(item.url)} />
        <Button title="Close" onPress={onClose} />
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
      <Muted>Enter the name of the place. The whole group sees it, and the AI won't change it.</Muted>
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
        <Button title="Cancel" variant="secondary" onPress={onClose} />
        <Button title="Save place" busy={saving} disabled={!trimmed} onPress={() => onSave(trimmed)} />
      </View>
    </Sheet>
  );
}

const local = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: 4, gap: 4 },
  back: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  backText: { color: colors.paper, fontSize: 26 },
  headerText: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 20 },
  heading: { backgroundColor: colors.paper, borderRadius: 18, overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 6, color: colors.ink, fontSize: 14, fontFamily: fonts.heading, fontWeight: 'bold' },
  subheading: { color: colors.paper, fontSize: 14, fontVariant: ['tabular-nums'] },
  tabs: { flexDirection: 'row', marginHorizontal: 12, marginVertical: 8, backgroundColor: colors.notice, borderRadius: 26, padding: 4 },
  tab: { flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  tabSelected: { backgroundColor: colors.ink },
  tabText: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  tabTextSelected: { color: colors.paper },
  banners: { position: 'absolute', top: 8, left: 20, right: 20, alignItems: 'center', gap: 6 },
  flash: { alignSelf: 'stretch', padding: 12, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.accent, color: colors.ink, fontSize: 15 },
  flashError: { backgroundColor: '#F6DCD6', color: colors.danger },
  newClips: { backgroundColor: colors.ink, borderRadius: 22, paddingHorizontal: 18, minHeight: 48, justifyContent: 'center' },
  newClipsText: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  body: { flex: 1 },
  center: { backgroundColor: colors.paper, margin: 20, borderRadius: 24, flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 28 },
  emptyTitle: { color: colors.ink, fontSize: 20, fontWeight: '700', textAlign: 'center', fontFamily: fonts.heading },
  overlay: { position: 'absolute', right: 8, bottom: 12, alignItems: 'center', gap: 8 },
  reaction: { alignItems: 'center' },
  round: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#0E1A16B3', alignItems: 'center', justifyContent: 'center' },
  roundActive: { backgroundColor: colors.accent },
  roundDisabled: { opacity: 0.35 },
  roundText: { fontSize: 22, color: 'white' },
  roundTextActive: { color: colors.ink },
  count: { color: 'white', fontWeight: '700', fontSize: 13, fontVariant: ['tabular-nums'], textShadowColor: '#000A', textShadowRadius: 3 },
  pressed: { opacity: 0.7 },
  info: { paddingTop: 10, paddingHorizontal: 4, gap: 4 },
  extracted: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 16, backgroundColor: colors.paper },
  extractedText: { fontSize: 12, color: colors.ink },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  place: { flexShrink: 1, color: colors.paper, fontSize: 20, fontWeight: '700', fontFamily: fonts.heading },
  chip: { color: colors.ink, backgroundColor: colors.peach, borderRadius: 10, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2, fontSize: 12, fontWeight: '700' },
  meta: { color: colors.lavender, fontSize: 13 },
  caption: { color: colors.paper, fontSize: 14, fontStyle: 'italic' },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.notice, borderRadius: 14, padding: 6, paddingLeft: 10 },
  confirmText: { flex: 1, color: colors.ink, fontSize: 14 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  pill: { minHeight: 48, paddingHorizontal: 14, borderRadius: 24, borderWidth: 1.5, borderColor: colors.ink, justifyContent: 'center', backgroundColor: colors.card },
  pillPrimary: { backgroundColor: colors.accent },
  pillText: { color: colors.ink, fontWeight: '700', fontSize: 14 },
  pillTextPrimary: { color: colors.ink },
  scrim: { flex: 1, backgroundColor: '#0E1A1688' },
  sheet: { backgroundColor: colors.paper, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 32, gap: 8 },
  sheetTitle: { color: colors.ink, fontSize: 24, fontWeight: 'bold', fontFamily: fonts.heading },
  price: { color: colors.ink, fontSize: 30, fontWeight: '700' },
  divider: { height: 1, backgroundColor: colors.rule, marginVertical: 6 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  range: { color: colors.ink, fontSize: 18 },
  fit: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  sheetActions: { gap: 8, marginTop: 8 },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.rule,
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 16,
  },
});
