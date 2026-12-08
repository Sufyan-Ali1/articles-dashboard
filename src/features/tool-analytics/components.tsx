import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '@/features/auth/auth';
import { useScope } from '@/hooks/use-private-query';
import { canReview } from '@/lib/permissions';
import { Card, EmptyState, ErrorState, Loading, Table } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { number } from '@/lib/utils';
import {
  rollingRange,
  toolAnalyticsApi,
  type ToolGroup,
  type ToolMetrics,
  type ToolReportParams,
} from './api';
import { groupLabels, groupValue, metricDefinitions } from './registry';

export function useToolReport(days: number, params: Omit<ToolReportParams, 'start' | 'end'>) {
  const scope = useScope();
  const { user } = useAuth();
  return useQuery({
    queryKey: ['tool-analytics', ...scope, 'report', days, params],
    queryFn: ({ signal }) => toolAnalyticsApi.report({ ...rollingRange(days), ...params }, signal),
    enabled: canReview(user?.role),
    refetchInterval: 60000,
  });
}
export function ToolPeriod({
  value,
  onChange,
}: {
  value: number;
  onChange: (days: number) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      Period
      <Select
        aria-label="Tool analytics period"
        className="w-40"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {[7, 30, 90, 365].map((days) => (
          <option key={days} value={days}>
            Last {days} days
          </option>
        ))}
      </Select>
    </label>
  );
}
export function ToolSummary({ data, compact = false }: { data: ToolMetrics; compact?: boolean }) {
  const metrics = compact ? metricDefinitions.slice(0, 4) : metricDefinitions;
  return (
    <div
      className={`grid gap-4 sm:grid-cols-2 ${compact ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`}
      aria-label="Tool usage summary"
    >
      {metrics.map(({ key, label, caption }) => (
        <Card key={key} className="p-5">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{number(data[key])}</p>
          <p className="mt-2 text-[11px] text-muted-foreground">{caption}</p>
        </Card>
      ))}
    </div>
  );
}
export function ToolBreakdown({
  rows,
  group,
  tool,
  onToolSelect,
}: {
  rows: (ToolMetrics & { key: string })[];
  group: ToolGroup;
  tool: string;
  onToolSelect?: (id: string) => void;
}) {
  return (
    <Table
      label="Tool usage breakdown"
      headings={[
        groupLabels[group],
        'Opens',
        'Successful runs',
        'Download clicks',
        'Failures',
        'Sessions',
        'Events',
      ]}
    >
      {rows.map((row) => (
        <tr key={row.key}>
          <th scope="row" className="px-5 py-4 text-sm font-medium">
            {group === 'tool' && onToolSelect ? (
              <button
                type="button"
                className="text-left text-primary hover:underline"
                onClick={() => onToolSelect(row.key)}
              >
                {groupValue(group, row.key, tool)}
              </button>
            ) : (
              groupValue(group, row.key, tool)
            )}
          </th>
          {['opens', 'generations', 'download_clicks', 'failures', 'sessions', 'events'].map(
            (metric) => (
              <td key={metric} className="whitespace-nowrap px-5 py-4 tabular-nums">
                {number(row[metric as keyof ToolMetrics])}
              </td>
            ),
          )}
        </tr>
      ))}
    </Table>
  );
}
export function ToolAnalyticsOverview() {
  const query = useToolReport(30, { group_by: 'tool', page_size: 5 });
  return (
    <section className="my-7" aria-labelledby="tools-overview-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="tools-overview-heading" className="text-lg font-semibold">
            Tool Analytics
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Usage across website tools · Last 30 days
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/tool-analytics">
            View tool analytics <ArrowRight />
          </Link>
        </Button>
      </div>
      {query.isPending ? (
        <Loading rows={3} />
      ) : query.error ? (
        <ErrorState compact error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          <ToolSummary data={query.data} compact />
          {!query.data.events && (
            <EmptyState
              title="No tool activity yet"
              description="Usage will appear after production tools send events during this period."
            />
          )}
        </>
      )}
    </section>
  );
}
