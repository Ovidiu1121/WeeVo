import { useMemo, useRef, useState, useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Image,
  Linking,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type ListViewToken,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

export type FeedClip = {
  id: string;
  url: string;
  title?: string;
  author?: string;
  thumbnailUrl?: string;
};

const colors = {
  paper: '#F6F5ED',
  ink: '#182E28',
  muted: '#4C6257',
  rule: '#D5DACE',
  screen: '#14221D',
  accent: '#D3EE95',
};

function playerDocument(id: string) {
  const src = 'https://www.tiktok.com/player/v1/' + encodeURIComponent(id)
    + '?autoplay=1&force_muted=1&muted=1&controls=0&loop=1&description=1';
  return `<!doctype html>
    <html lang="ro"><head><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>html,body,iframe{width:100%;height:100%;margin:0;border:0;background:#14221D;overflow:hidden}</style>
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
    <iframe src="${src}" title="Clip TikTok" allow="autoplay; encrypted-media"></iframe></body></html>`;
}

function Player({ clip }: { clip: FeedClip }) {
  // `WebView` alone means `WebView<undefined>`, whose props type collapses to `never`.
  const player = useRef<WebView<object>>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'playing' | 'paused' | 'error'>('loading');
  // Give the local host document a secure origin for the cross-origin player.
  const source = useMemo(() => ({ html: playerDocument(clip.id), baseUrl: 'https://localhost/' }), [clip.id]);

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
        {clip.thumbnailUrl && (
          <Image source={{ uri: clip.thumbnailUrl }} style={[StyleSheet.absoluteFill, styles.dimImage]} />
        )}
        <Text style={styles.errorTitle}>Clipul nu se poate reda aici.</Text>
        <Pressable
          accessibilityRole="button"
          style={styles.retry}
          onPress={() => setStatus('loading')}
        >
          <Text style={styles.retryText}>Reîncearcă</Text>
        </Pressable>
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
              setStatus(previous => previous === 'loading' ? 'ready' : previous);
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
        accessibilityLabel={status === 'playing' ? 'Pune clipul pe pauză' : 'Redă clipul'}
        onPress={togglePlayback}
      >
        {status === 'loading' && <ActivityIndicator size="large" color={colors.accent} accessibilityLabel="Se încarcă" />}
        {(status === 'ready' || status === 'paused') && <Text style={styles.playButton}>▶</Text>}
      </Pressable>
    </View>
  );
}

// Shown on pages that aren't playing. oEmbed no longer gives thumbnails, so usually a text card.
function Poster({ clip }: { clip: FeedClip }) {
  if (clip.thumbnailUrl) return <Image style={styles.fill} source={{ uri: clip.thumbnailUrl }} />;
  return (
    <View style={[styles.center, styles.poster]}>
      <Text style={styles.posterTitle} numberOfLines={4}>{clip.title || 'Clip TikTok'}</Text>
      {clip.author && <Text style={styles.posterAuthor}>{clip.author}</Text>}
    </View>
  );
}

async function openClip(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Linkul nu s-a putut deschide.', 'Verifică dacă ai un browser disponibil.');
  }
}

function Pages({ clips, height }: { clips: FeedClip[]; height: number }) {
  const list = useRef<FlatList<FeedClip>>(null);
  const [index, setIndex] = useState(0);
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
  const visible = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const position = viewableItems[0]?.index;
    if (position != null) setIndex(position);
  }).current;
  const viewability = useRef({ itemVisiblePercentThreshold: 52 }).current;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setAppActive(state === 'active'));
    return () => subscription.remove();
  }, []);

  function pageButton(direction: -1 | 1) {
    const next = index + direction;
    const disabled = next < 0 || next >= clips.length;
    return (
      <Pressable
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={direction === -1 ? 'Clipul anterior' : 'Clipul următor'}
        accessibilityState={{ disabled }}
        onPress={() => list.current?.scrollToOffset({ offset: next * height, animated: true })}
        style={({ pressed }) => [styles.arrowButton, disabled && styles.disabled, pressed && styles.pressed]}
      >
        <Text style={styles.arrow}>{direction === -1 ? '↑' : '↓'}</Text>
      </Pressable>
    );
  }

  return (
    <>
      <View style={{ height }}>
        <FlatList
          ref={list}
          data={clips}
          keyExtractor={item => item.id}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          getItemLayout={(_, position) => ({ length: height, offset: height * position, index: position })}
          viewabilityConfig={viewability}
          onViewableItemsChanged={visible}
          renderItem={({ item, index: position }) => (
            <View style={[styles.page, { height }]}>
              <View style={styles.frame}>
                {position === index && appActive ? <Player clip={item} /> : <Poster clip={item} />}
              </View>
              <View style={styles.caption}>
                <View style={styles.captionText}>
                  <Text style={styles.clipTitle} numberOfLines={2}>{item.title || 'Clip distribuit'}</Text>
                  {item.author && <Text style={styles.author} numberOfLines={1}>{item.author}</Text>}
                </View>
                <Pressable accessibilityRole="link" accessibilityLabel="Deschide clipul pe TikTok"
                  style={styles.openButton} onPress={() => void openClip(item.url)}>
                  <Text style={styles.openText}>TikTok ↗</Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      </View>
      <View style={styles.pager}>
        <Text style={styles.count} accessibilityLabel={`Clipul ${index + 1} din ${clips.length}`}>
          {String(index + 1).padStart(2, '0')} <Text style={styles.total}>/ {String(clips.length).padStart(2, '0')}</Text>
        </Text>
        <View style={styles.arrows}>
          {pageButton(-1)}
          {pageButton(1)}
        </View>
      </View>
    </>
  );
}

export default function PrototypeFeed({ clips, notice }: { clips: FeedClip[]; notice: string | null }) {
  const [height, setHeight] = useState(0);
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>Idei de excursie</Text>
        <Text style={styles.intro}>Adaugă un clip prin butonul Distribuie din TikTok.</Text>
        {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
      </View>
      <View style={styles.fill} onLayout={event => setHeight(Math.floor(event.nativeEvent.layout.height))}>
        {clips.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.intro}>Niciun clip încă.</Text>
          </View>
        ) : height > 64 && <Pages key={clips[0].id + '/' + height} clips={clips} height={height - 64} />}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  fill: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 14, gap: 5 },
  heading: { color: colors.ink, fontSize: 32, fontFamily: 'serif', fontWeight: 'bold' },
  intro: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  notice: { color: colors.ink, backgroundColor: '#E8EFDD', borderRadius: 10, padding: 10, marginTop: 4 },
  page: { paddingHorizontal: 16 },
  frame: { flex: 1, overflow: 'hidden', borderRadius: 20, backgroundColor: colors.screen },
  player: { flex: 1, backgroundColor: colors.screen },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  dimImage: { width: '100%', height: '100%', opacity: 0.25 },
  poster: { paddingHorizontal: 24, gap: 8 },
  posterTitle: { color: 'white', fontSize: 20, fontWeight: '600', textAlign: 'center' },
  posterAuthor: { color: colors.accent, fontSize: 14 },
  errorTitle: { color: 'white', fontSize: 17, fontWeight: '600', textAlign: 'center', marginHorizontal: 12 },
  retry: { backgroundColor: colors.accent, borderRadius: 24, paddingHorizontal: 20, minHeight: 48, justifyContent: 'center' },
  retryText: { color: colors.ink, fontWeight: '700' },
  playButton: { color: 'white', backgroundColor: '#162B24CC', borderRadius: 30, overflow: 'hidden', fontSize: 24, padding: 14 },
  caption: { flexDirection: 'row', alignItems: 'center', minHeight: 66, gap: 10, paddingVertical: 8, paddingHorizontal: 4 },
  captionText: { flex: 1 },
  clipTitle: { color: colors.ink, fontSize: 18, fontWeight: '600' },
  author: { marginTop: 2, color: colors.muted, fontSize: 13 },
  openButton: { justifyContent: 'center', paddingHorizontal: 8, minHeight: 48 },
  openText: { color: colors.ink, fontWeight: '700', fontSize: 15 },
  pager: { height: 64, marginHorizontal: 20, borderTopColor: colors.rule, borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  count: { color: colors.ink, fontVariant: ['tabular-nums'], fontSize: 17, fontWeight: '700' },
  total: { color: colors.muted, fontWeight: '400' },
  arrows: { flexDirection: 'row', gap: 6 },
  arrowButton: { backgroundColor: colors.ink, borderRadius: 24, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  arrow: { color: colors.paper, fontSize: 22 },
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.75 },
});
