import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { pollEndpoints, type NewOption, type NewPoll, type Poll } from './api';
import { refetchDelay } from './rules';

// Keys start with ['trip', tripId]: the trip screen refetches them on every live event.
export const pollKeys = {
  list: (tripId: number) => ['trip', tripId, 'polls'] as const,
  one: (tripId: number, pollId: number) => ['trip', tripId, 'polls', pollId] as const,
};

export function usePolls(tripId: number) {
  return useQuery({
    queryKey: pollKeys.list(tripId),
    queryFn: () => pollEndpoints.list(tripId),
    enabled: Number.isFinite(tripId),
    // A fallback for when the live connection is down: the scheduler closes polls on its own.
    refetchInterval: query => refetchDelay(query.state.data ?? [], Date.now()),
  });
}

export function usePoll(tripId: number, pollId: number) {
  return useQuery({
    queryKey: pollKeys.one(tripId, pollId),
    queryFn: () => pollEndpoints.get(pollId),
    enabled: Number.isFinite(tripId) && Number.isFinite(pollId),
    refetchInterval: query => refetchDelay(query.state.data ? [query.state.data] : [], Date.now()),
  });
}

/** After a change: show the poll the server returned right away, and refresh the list. */
function useStorePoll(tripId: number) {
  const queryClient = useQueryClient();
  return (poll: Poll) => {
    queryClient.setQueryData(pollKeys.one(tripId, poll.id), poll);
    void queryClient.invalidateQueries({ queryKey: pollKeys.list(tripId), exact: true });
  };
}

export function useCreatePoll(tripId: number) {
  return useMutation({ mutationFn: (body: NewPoll) => pollEndpoints.create(tripId, body), onSuccess: useStorePoll(tripId) });
}

export function useVote(tripId: number, pollId: number) {
  return useMutation({ mutationFn: (optionId: number) => pollEndpoints.vote(pollId, optionId), onSuccess: useStorePoll(tripId) });
}

export function useAddOption(tripId: number, pollId: number) {
  return useMutation({
    mutationFn: (option: NewOption) => pollEndpoints.addOption(pollId, option),
    onSuccess: useStorePoll(tripId),
  });
}

/** The current time, refreshed every `intervalMs` (null: not refreshed). */
export function useNow(intervalMs: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (intervalMs === null) return;
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
