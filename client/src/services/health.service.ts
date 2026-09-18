import { apiClient } from './apiClient';

export type DatabaseStatus = 'connected' | 'connecting' | 'disconnecting' | 'disconnected';

export interface HealthReport {
  status: 'ok' | 'degraded';
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
  database: DatabaseStatus;
}

export function fetchHealth(signal?: AbortSignal): Promise<HealthReport> {
  return apiClient.get<HealthReport>('/health', signal ? { signal } : {});
}
