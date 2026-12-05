import PrototypeFeed from '../../../src/PrototypeFeed';
import { SAMPLE_CLIPS } from '../../../src/sampleClips';

// Step 1 prototype with sample clips; the real feed (from the trip's chat) comes in step 5.
export default function TripFeed() {
  return <PrototypeFeed clips={SAMPLE_CLIPS} notice={null} />;
}
