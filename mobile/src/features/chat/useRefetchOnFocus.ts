import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

/** Refetches when the screen comes back into focus (e.g. back from the feed), not on its first focus,
 * when the query is fetching anyway. */
export function useRefetchOnFocus(refetch: () => unknown) {
  const firstFocus = useRef(true);
  const latest = useRef(refetch);
  latest.current = refetch;
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void latest.current();
    }, [])
  );
}
