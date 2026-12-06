import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRefetchOnFocus } from '../chat/useRefetchOnFocus';
import { accountEndpoints, type TripDetail } from '../../api';
import { useSession } from '../../session';
import { invitesKey } from './api';

const POLL_MS = 5000;

/** The invitations for my phone, refreshed every 5 s and when the screen comes back into focus. */
export function useInvites() {
  const { session } = useSession();
  const enabled = !!session?.user.phone;
  const query = useQuery({
    queryKey: invitesKey,
    queryFn: accountEndpoints.myInvites,
    enabled,
    refetchInterval: POLL_MS,
  });
  useRefetchOnFocus(() => (enabled ? query.refetch() : undefined));
  return query;
}

export function useAnswerInvite(onJoined: (trip: TripDetail) => void) {
  const queryClient = useQueryClient();
  const accept = useMutation({
    mutationFn: accountEndpoints.acceptInvite,
    onSuccess: trip => {
      queryClient.setQueryData(['trip', trip.id], trip);
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
      void queryClient.invalidateQueries({ queryKey: invitesKey });
      onJoined(trip);
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: invitesKey }),
  });
  const decline = useMutation({
    mutationFn: accountEndpoints.declineInvite,
    onSettled: () => void queryClient.invalidateQueries({ queryKey: invitesKey }),
  });
  return { accept, decline };
}

export function useInviteByPhone(tripId: number) {
  return useMutation({ mutationFn: (phone: string) => accountEndpoints.inviteByPhone(tripId, phone) });
}
