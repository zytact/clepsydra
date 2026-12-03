import { apiClient } from './client';
import type { AntigravityQuotaSummaryPayload } from '@/types';

export const antigravityCliUsageApi = {
  get: () => apiClient.get<AntigravityQuotaSummaryPayload>('/antigravity-cli/usage'),
};
