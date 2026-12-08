import { z } from 'zod';
import { api, ApiError } from '@/lib/api';

const count = z.number().int().nonnegative();
const metricsSchema = z.object({
  events: count,
  sessions: count,
  opens: count,
  generations: count,
  download_clicks: count,
  failures: count,
});
const reportSchema = z.object({
  data: metricsSchema.extend({
    groups: z.array(metricsSchema.extend({ key: z.string() })),
    total_groups: count,
    page: z.number().int().positive(),
    page_size: z.number().int().min(1).max(100),
  }),
});
export type ToolMetrics = z.infer<typeof metricsSchema>;
export type ToolReport = z.infer<typeof reportSchema>['data'];
export type ToolGroup =
  | 'tool'
  | 'action'
  | 'day'
  | 'qr_type'
  | 'download_format'
  | 'error_code'
  | 'has_logo'
  | 'error_correction'
  | 'size';
export interface ToolReportParams {
  start: string;
  end: string;
  tool?: string;
  action?: string;
  group_by: ToolGroup;
  page?: number;
  page_size?: number;
  qr_type?: string;
  download_format?: string;
  has_logo?: boolean;
  filters?: Readonly<Record<string, string | boolean>>;
}
export function rollingRange(days: number, now = Date.now()) {
  return { start: new Date(now - days * 86400000).toISOString(), end: new Date(now).toISOString() };
}
async function report(params: ToolReportParams, signal?: AbortSignal) {
  const { filters, ...base } = params;
  let response: unknown;
  try {
    response = await api<unknown>('/admin/analytics/tools', {
      params: { ...filters, ...base },
      signal,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404)
      throw new ApiError(
        503,
        'feature_unavailable',
        'Tool analytics is unavailable on this backend. Deploy the matching backend to enable reports.',
      );
    throw error;
  }
  const parsed = reportSchema.safeParse(response);
  if (!parsed.success)
    throw new ApiError(
      0,
      'invalid_response',
      'Tool analytics returned an unexpected response. Please refresh or check the backend version.',
    );
  return parsed.data.data;
}
export const toolAnalyticsApi = {
  report,
  async toolIds(range: { start: string; end: string }, signal?: AbortSignal) {
    const first = await report({ ...range, group_by: 'tool', page_size: 100 }, signal);
    const ids = first.groups.map((row) => row.key);
    for (let page = 2; page <= Math.ceil(first.total_groups / first.page_size); page++) {
      const next = await report({ ...range, group_by: 'tool', page_size: 100, page }, signal);
      ids.push(...next.groups.map((row) => row.key));
    }
    return [...new Set(ids)];
  },
};
