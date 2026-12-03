import { apiClient } from './client';
import type { AntigravityQuotaSummaryPayload } from '@/types';
import { parseAntigravityPayload } from '@/utils/quota';

export const antigravityCliUsageApi = {
  async get(): Promise<AntigravityQuotaSummaryPayload> {
    const payload = parseAntigravityPayload(await apiClient.get<unknown>('/antigravity-cli/usage'));
    return payload ?? {};
  },
};
