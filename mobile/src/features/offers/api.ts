import { api } from '../../api';
import type { OffersResponse } from './offersText';

export const offersKey = (tripId: number, userId: number) => ['offers', tripId, userId];

export const readOffers = (tripId: number) => api<OffersResponse>(`/trips/${tripId}/offers`);
