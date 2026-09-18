import { apiClient, request } from '../../services/apiClient';
import type { ProfileLookup, ProfileMutationResponse, UpdateProfilePayload } from './profile.types';

/** Typed access to the documented profile endpoints (docs/API.md §8). */

export function fetchPublicProfile(username: string, signal?: AbortSignal): Promise<ProfileLookup> {
  return apiClient.get<ProfileLookup>(
    `/users/${encodeURIComponent(username)}`,
    signal ? { signal } : {},
  );
}

export function updateProfile(payload: UpdateProfilePayload): Promise<ProfileMutationResponse> {
  return request<ProfileMutationResponse>('/me/profile', { method: 'PATCH', body: payload });
}

export function updateUsername(username: string): Promise<ProfileMutationResponse> {
  return request<ProfileMutationResponse>('/me/username', {
    method: 'PATCH',
    body: { username },
  });
}
