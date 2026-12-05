// Vertical clip pager (brief §10): one clip per page, swiped vertically like TikTok.
// Only the visible page runs the TikTok Embed Player (player/v1) in a WebView; the others show a poster.
// The WebView never receives touches (pointerEvents="none"), so vertical drags always go to the list,
// and play/pause goes to the player through postMessage. Each page has room for our own buttons.
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListViewToken,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { colors } from './theme';

/** What the pager needs to show a clip. */
export type PagerClip = {
  key: string;
  videoId: string;
  url: string;
  /** Shown on the poster of pages that aren't playing (oEmbed gives no thumbnails anymore). */
  title?: string | null;
  subtitle?: string | null;
};

function playerDocument(videoId: string) {
  const src = 'https://www.tiktok.com/player/v1/' + encodeURIComponent(videoId)
    + '?autoplay=1&force_muted=1&muted=1&controls=0&loop=1&description=1&music_info=0&rel=0';
  return `<!doctype html>
    <html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>html,body,iframe{width:100%;height:100%;margin:0;border:0;background:${colors.screen};overflow:hidden}</style>
    </head><body>
    <script>
      window.addEventListener('message', function (event) {
        var frame = document.querySelector('iframe');
        if (!frame || event.origin !== 'https://www.tiktok.com' || event.source !== frame.contentWindow) return;
        var data = event.data;
        if (!data || data['x-tiktok-player'] !== true) return;
        var message;
        if (data.type === 'onPlayerReady') message = 'ready';
        if (data.type === 'onStateChange' && data.value === 1) message = 'playing';
        if (data.type === 'onStateChange' && data.value === 2) message = 'paused';
        if (data.type === 'onPlayerError') message = data.value && data.value.errorCode === 3002 ? 'paused' : 'error';
        if (data.type === 'onError') message = 'error';
        if (message) window.ReactNativeWebView.postMessage(message);
      });
    </script>
    <iframe src="${src}" title="TikTok clip" allow="autoplay; encrypted-media"></iframe></body></html>`;
}

export async function openOnTikTok(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert("The link couldn't be opened.", 'Check that a browser is available.');
  }
}

function Player({ clip }: { clip: PagerClip }) {
  // `WebView` alone means `WebView<undefined>`, whose props type collapses to `never`.
  const player = useRef<WebView<object>>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'playing' | 'paused' | 'error'>('loading');
  // Give the local host document a secure origin for the cross-origin player.
  const source = useMemo(() => ({ html: playerDocument(clip.videoId), baseUrl: 'https://localhost/' }), [clip.videoId]);

  useEffect(() => {
    if (status !== 'loading') return;
    const timer = setTimeout(() => setStatus('error'), 15000);
    return () => clearTimeout(timer);
  }, [status]);

  function togglePlayback() {
    const command = status === 'playing' ? 'pause' : 'play';
    player.current?.injectJavaScript(
      `document.querySelector('iframe').contentWindow.postMessage(
        {'x-tiktok-player': true, type: '${command}'}, 'https://www.tiktok.com');
        true;`
    );
  }

  if (status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>This clip can't be played here.</Text>
        <Text style={styles.errorHint}>It may have been deleted. The place found stays in the feed.</Text>
        <View style={styles.errorActions}>
          <Pressable accessibilityRole="button" style={styles.retry} onPress={() => setStatus('loading')}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
          <Pressable accessibilityRole="link" style={styles.retryOutline} onPress={() => void openOnTikTok(clip.url)}>
            <Text style={styles.retryOutlineText}>Open in TikTok</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      {/* Native touch handling leaves vertical drags with the feed even over the iframe. */}
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        <WebView
          ref={player}
          source={source}
          style={styles.player}
          originWhitelist={['*']}
          allowFileAccess={false}
          javaScriptCanOpenWindowsAutomatically={false}
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          onShouldStartLoadWithRequest={({ url }) =>
            url === 'about:blank' || url === 'https://localhost/' || url.startsWith('https://www.tiktok.com/player/v1/')
          }
          onError={() => setStatus('error')}
          onHttpError={() => setStatus('error')}
          onRenderProcessGone={() => setStatus('error')}
          onMessage={({ nativeEvent: { data } }) => {
            if (data === 'ready') {
              setStatus(previous => (previous === 'loading' ? 'ready' : previous));
            } else if (data === 'playing' || data === 'paused' || data === 'error') {
              setStatus(data);
            }
          }}
        />
      </View>
      <Pressable
        style={styles.center}
        disabled={status === 'loading'}
        accessibilityRole="button"
        accessibilityLabel={status === 'playing' ? 'Pause the clip' : 'Play the clip'}
        onPress={togglePlayback}
      >
        {status === 'loading' && <ActivityIndicator size="large" color={colors.accent} accessibilityLabel="Loading" />}
        {(status === 'ready' || status === 'paused') && <Text style={styles.playButton}>▶</Text>}
      </Pressable>
    </View>
  );
}

function Poster({ clip }: { clip: PagerClip }) {
  return (
    <View style={[styles.center, styles.poster]}>
      {clip.title ? <Text style={styles.posterTitle} numberOfLines={4}>{clip.title}</Text> : null}
      {clip.subtitle ? <Text style={styles.posterSubtitle}>{clip.subtitle}</Text> : null}
    </View>
  );
}

/**
 * The pages. `renderOverlay` draws on top of the clip (e.g. 👍/👎 on the right edge), `renderBelow` under it.
 * `index` is the visible page; the parent owns it so its header can show "3 / 38".
 */
export function ClipPager<T>({
  items,
  clipOf,
  height,
  listRef,
  onIndexChange,
  index,
  renderOverlay,
  renderBelow,
  extraData,
}: {
  items: T[];
  clipOf: (item: T) => PagerClip;
  height: number;
  listRef: RefObject<FlatList<T> | null>;
  index: number;
  onIndexChange: (index: number) => void;
  renderOverlay?: (item: T, position: number) => ReactNode;
  renderBelow?: (item: T, position: number) => ReactNode;
  /** Anything else the pages show (e.g. which button is busy): a change redraws them. */
  extraData?: unknown;
}) {
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
  const report = useRef(onIndexChange);
  useEffect(() => {
    report.current = onIndexChange;
  });
  const visible = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const position = viewableItems[0]?.index;
    if (position != null) report.current(position);
  }).current;
  const viewability = useRef({ itemVisiblePercentThreshold: 52 }).current;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setAppActive(state === 'active'));
    return () => subscription.remove();
  }, []);

  const redraw = useMemo(() => [index, appActive, extraData], [index, appActive, extraData]);

  // A new page height (rotation, keyboard) moves every page: stay on the same clip.
  const shown = useRef(index);
  shown.current = index;
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: shown.current * height, animated: false });
  }, [height, listRef]);

  return (
    <FlatList
      ref={listRef}
      style={{ height }}
      data={items}
      extraData={redraw}
      keyExtractor={item => clipOf(item).key}
      pagingEnabled
      decelerationRate="fast"
      showsVerticalScrollIndicator={false}
      windowSize={3}
      initialNumToRender={2}
      maxToRenderPerBatch={2}
      getItemLayout={(_, position) => ({ length: height, offset: height * position, index: position })}
      viewabilityConfig={viewability}
      onViewableItemsChanged={visible}
      renderItem={({ item, index: position }) => {
        const clip = clipOf(item);
        return (
          <View style={[styles.page, { height }]}>
            <View style={styles.frame}>
              {position === index && appActive ? <Player key={clip.videoId} clip={clip} /> : <Poster clip={clip} />}
              {renderOverlay?.(item, position)}
            </View>
            {renderBelow?.(item, position)}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { paddingHorizontal: 12, paddingBottom: 8 },
  frame: { flex: 1, overflow: 'hidden', borderRadius: 22, backgroundColor: colors.screen },
  player: { flex: 1, backgroundColor: colors.screen },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  poster: { paddingHorizontal: 28, gap: 8 },
  posterTitle: { color: 'white', fontSize: 22, fontWeight: '700', textAlign: 'center', fontFamily: 'serif' },
  posterSubtitle: { color: colors.accent, fontSize: 14 },
  errorTitle: { color: 'white', fontSize: 17, fontWeight: '600', textAlign: 'center', marginHorizontal: 12 },
  errorHint: { color: '#C9D3CB', fontSize: 14, textAlign: 'center', marginHorizontal: 24 },
  errorActions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' },
  retry: { backgroundColor: colors.accent, borderRadius: 24, paddingHorizontal: 20, minHeight: 48, justifyContent: 'center' },
  retryText: { color: colors.ink, fontWeight: '700' },
  retryOutline: { borderColor: colors.accent, borderWidth: 1.5, borderRadius: 24, paddingHorizontal: 18, minHeight: 48, justifyContent: 'center' },
  retryOutlineText: { color: colors.accent, fontWeight: '700' },
  playButton: { color: 'white', backgroundColor: '#162B24CC', borderRadius: 30, overflow: 'hidden', fontSize: 24, padding: 14 },
});
