import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { endpoints, type TripDetail } from './api';

/** After creating or joining a trip: cache it, refresh "my trips", open it. */
function useOpenTrip() {
  const queryClient = useQueryClient();
  return (trip: TripDetail) => {
    queryClient.setQueryData(['trip', trip.id], trip);
    void queryClient.invalidateQueries({ queryKey: ['trips'] });
    router.replace(`/trip/${trip.id}`);
  };
}

export function useJoinTrip() {
  return useMutation({ mutationFn: endpoints.joinTrip, onSuccess: useOpenTrip() });
}

export function useCreateTrip() {
  return useMutation({ mutationFn: endpoints.createTrip, onSuccess: useOpenTrip() });
}
