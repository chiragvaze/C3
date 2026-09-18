import type { DatabaseStatus } from '../../config/database.js';

export interface HealthReport {
  status: 'ok' | 'degraded';
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
  database: DatabaseStatus;
}
