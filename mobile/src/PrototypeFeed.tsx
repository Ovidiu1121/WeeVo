// Vertical clip pager (brief §10): one clip per page, swiped vertically like TikTok.
// Only the visible page runs the TikTok Embed Player (player/v1) in a WebView; the others show a poster.
// The WebView never receives touches (pointerEvents="none"), so vertical drags always go to the list,
// and play/pause goes to the player through postMessage. Each page has room for our own buttons.
import { useIsFocused } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Text } from './Typography';
import { ActivityIndicator, Alert, AppState, FlatList, Linking, Pressable, StyleSheet, View, type ListViewToken } from 'react-native';
import { WebView } from 'react-native-webview';
import { Icon, PillButton } from './design';
import { colors, fonts } from './theme';

/** What the pager needs to show a clip. */
export type PagerClip = {
  key: string;
  videoId: string;
  url: string;
  /** Shown on the poster of pages that aren't playing (oEmbed gives no thumbnails anymore). */
  title?: string | null;
  subtitle?: string | null;
};

function playerUrl(videoId: string) {
  return 'https://www.tiktok.com/player/v1/' + encodeURIComponent(videoId)
    + '?autoplay=1&force_muted=1&muted=1&controls=0&loop=1&description=1&music_info=0&rel=0';
}

/** Turns the player's postMessage events into 'ready' / 'playing' / 'paused' / 'error' for React Native.
 * `fromFrame`: the player runs in an iframe of our host page (only its messages count); otherwise the
 * player page itself is loaded and posts to its own window. */
function relayScript(fromFrame: boolean) {
  return `(function () {
    window.addEventListener('message', function (event) {
      if (event.origin !== 'https://www.tiktok.com') return;
      ${fromFrame ? "var frame = document.querySelector('iframe'); if (!frame || event.source !== frame.contentWindow) return;" : ''}
      var data = event.data;
      if (!data || data['x-tiktok-player'] !== true) return;
      if (${__DEV__ ? 'true' : 'false'} && data.type !== 'onCurrentTime') {
        window.ReactNativeWebView.postMessage('debug:' + JSON.stringify(data).slice(0, 300));
      }
      var message;
      if (data.type === 'onPlayerReady') message = 'ready';
      if (data.type === 'onStateChange' && data.value === 1) message = 'playing';
      if (data.type === 'onStateChange' && data.value === 2) message = 'paused';
      if (data.type === 'onPlayerError') {
        var code = data.value && data.value.errorCode;
        message = code === 3002 ? 'paused' : code === 2005 ? 'limited' : 'error';
      }
      if (data.type === 'onError') message = 'error';
      if (message) window.ReactNativeWebView.postMessage(message);
    });
  })(); true;`;
}

/** The player page shows TikTok's cookie banner over the clip, and the clip can't be tapped (the feed owns the
 * touches). Answers it with "Decline optional cookies", the privacy-friendly choice; TikTok remembers it. */
const DECLINE_COOKIE_BANNER = `(function () {
  var tries = 0;
  function roots(root, out) {
    out.push(root);
    var all = root.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) if (all[i].shadowRoot) roots(all[i].shadowRoot, out);
    return out;
  }
  var timer = setInterval(function () {
    if (++tries > 40) return clearInterval(timer);
    if (!document.body) return;
    var found = roots(document, []);
    for (var r = 0; r < found.length; r++) {
      var buttons = found[r].querySelectorAll('button');
      for (var b = 0; b < buttons.length; b++) {
        if (/decline/i.test(buttons[b].textContent || '')) {
          buttons[b].click();
          clearInterval(timer);
          return;
        }
      }
    }
  }, 250);
})(); true;`;

function playerDocument(videoId: string) {
  return `<!doctype html>
    <html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>html,body,iframe{width:100%;height:100%;margin:0;border:0;background:${colors.screen};overflow:hidden}</style>
    </head><body>
    <script>${relayScript(true)}</script>
    <iframe src="${playerUrl(videoId)}" title="TikTok clip" allow="autoplay; encrypted-media"></iframe></body></html>`;
}

export async function openOnTikTok(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert("The link couldn't be opened.", 'Check that a browser is available.');
  }
}

/** How the TikTok Embed Player is loaded. 'direct': the player page itself, as the WebView's page (tried
 * first: on the team's Android phone the framed player fails at once with SERVER_ERROR 2001, checked
 * 2026-12-06). 'frame': in an iframe of our own host page, the documented way, as the fallback. */
type PlayerMode = 'frame' | 'direct';

function Player({ clip }: { clip: PagerClip }) {
  // `WebView` alone means `WebView<undefined>`, whose props type collapses to `never`.
  const player = useRef<WebView<object>>(null);
  // 'limited': TikTok answered TOO_MANY_REQUESTS (2005) for this connection; retrying another way only adds requests.
  const [status, setStatus] = useState<'loading' | 'ready' | 'playing' | 'paused' | 'error' | 'limited'>('loading');
  const [mode, setMode] = useState<PlayerMode>('direct');
  const limited = useRef(false);
  const source = useMemo(
    () =>
      mode === 'frame'
        ? // A secure origin for the local host document, so the cross-origin player accepts it.
          { html: playerDocument(clip.videoId), baseUrl: 'https://localhost/' }
        : { uri: playerUrl(clip.videoId) },
    [clip.videoId, mode]
  );
  const log = (text: string) => {
    if (__DEV__) console.log(`[player ${clip.videoId} ${mode}] ${text}`);
  };

  function fail(reason: string) {
    log(reason);
    if (mode === 'direct') {
      setMode('frame'); // one more try the documented way
      setStatus('loading');
    } else {
      setStatus('error');
    }
  }

  useEffect(() => {
    if (status !== 'loading') return;
    const timer = setTimeout(() => fail('no "ready" from TikTok after 15 s'), 15000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fail` only reads `mode`, which is a dependency
  }, [status, mode, clip.videoId]);

  function togglePlayback() {
    const command = status === 'playing' ? 'pause' : 'play';
    const target = mode === 'frame' ? "document.querySelector('iframe').contentWindow" : 'window';
    player.current?.injectJavaScript(
      `${target}.postMessage({'x-tiktok-player': true, type: '${command}'}, 'https://www.tiktok.com'); true;`
    );
  }

  if (status === 'error' || status === 'limited') {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>
          {status === 'limited' ? 'TikTok is busy right now.' : "This clip can't be played here."}
        </Text>
        <Text style={styles.errorHint}>
          {status === 'limited'
            ? 'Try again in a minute, or open it in TikTok. The place found stays in the feed.'
            : 'It may have been deleted. The place found stays in the feed.'}
        </Text>
        <View style={styles.errorActions}>
          <PillButton
            title="Try again"
            onPress={() => {
              limited.current = false;
              setMode('direct');
              setStatus('loading');
            }}
          />
          <PillButton title="Open in TikTok" variant="light" onPress={() => void openOnTikTok(clip.url)} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      {/* Native touch handling leaves vertical drags with the feed even over the player. */}
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        <WebView
          key={mode}
          ref={player}
          source={source}
          style={styles.player}
          originWhitelist={['*']}
          allowFileAccess={false}
          javaScriptCanOpenWindowsAutomatically={false}
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          // A private session per player: no TikTok cookies kept between clips or app starts. After the stacked
          // feeds (2026-12-06) TikTok answered TOO_MANY_REQUESTS to this phone's stored TikTok identity on every
          // network; a fresh session isn't tied to it. The cookie banner is declined again by the script.
          incognito
          thirdPartyCookiesEnabled
          injectedJavaScriptBeforeContentLoaded={mode === 'direct' ? relayScript(false) : undefined}
          injectedJavaScript={mode === 'direct' ? DECLINE_COOKIE_BANNER : undefined}
          onShouldStartLoadWithRequest={({ url }) => {
            const allowed =
              url === 'about:blank' || url === 'https://localhost/' || url.startsWith('https://www.tiktok.com/player/v1/');
            if (!allowed) log(`blocked navigation: ${url}`);
            return allowed;
          }}
          onError={({ nativeEvent }) => fail(`onError ${nativeEvent.description}`)}
          onHttpError={({ nativeEvent }) => fail(`onHttpError ${nativeEvent.statusCode} ${nativeEvent.url}`)}
          onRenderProcessGone={() => fail('render process gone')}
          onMessage={({ nativeEvent: { data } }) => {
            if (data.startsWith('debug:')) return log(data);
            log(`message: ${data}`);
            if (data === 'ready') {
              setStatus(previous => (previous === 'loading' ? 'ready' : previous));
            } else if (data === 'playing' || data === 'paused') {
              setStatus(data);
            } else if (data === 'limited') {
              limited.current = true;
              setStatus('limited');
            } else if (data === 'error' && !limited.current) {
              // TikTok sends a bare onError first and the reason (e.g. 2005) right after: wait for it.
              setTimeout(() => {
                if (!limited.current) fail('the player reported an error');
              }, 500);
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
        {(status === 'ready' || status === 'paused') && (
          <View style={styles.playButton}>
            <Icon name="play" size={30} color={colors.ink} />
          </View>
        )}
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
  // The trip dock opens screens on top of the feed, which stays mounted underneath: only the feed on screen may
  // run a TikTok player. Hidden players kept loading and TikTok answered TOO_MANY_REQUESTS (2005) to all of them.
  const focused = useIsFocused();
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

  const redraw = useMemo(() => [index, appActive, focused, extraData], [index, appActive, focused, extraData]);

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
              {position === index && appActive && focused ? <Player key={clip.videoId} clip={clip} /> : <Poster clip={clip} />}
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
  // Full-bleed clip on the plum screen (design 04); what goes under it brings its own side padding.
  page: { paddingBottom: 12 },
  frame: { flex: 1, overflow: 'hidden', backgroundColor: colors.screen },
  player: { flex: 1, backgroundColor: colors.screen },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  poster: { paddingHorizontal: 28, gap: 8 },
  posterTitle: { color: 'white', fontSize: 22, fontWeight: '700', textAlign: 'center', fontFamily: fonts.heading },
  posterSubtitle: { color: colors.lavender, fontSize: 14 },
  errorTitle: { color: 'white', fontSize: 18, textAlign: 'center', marginHorizontal: 12, fontFamily: fonts.heading },
  errorHint: { color: colors.lavender, fontSize: 14, textAlign: 'center', marginHorizontal: 24 },
  errorActions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' },
  playButton: { width: 64, height: 64, borderRadius: 32, paddingLeft: 4, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
});
