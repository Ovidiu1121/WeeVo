import { SafeAreaProvider } from 'react-native-safe-area-context';
import PrototypeFeed from './src/PrototypeFeed';
import { SAMPLE_CLIPS } from './src/sampleClips';

// Step 1: only the feed prototype, with public sample clips.
export default function App() {
  return (
    <SafeAreaProvider>
      <PrototypeFeed clips={SAMPLE_CLIPS} notice={null} />
    </SafeAreaProvider>
  );
}
