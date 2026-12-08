import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useAuth } from '@/features/auth/auth';
import { canReview } from '@/lib/permissions';
import { useScope } from '@/hooks/use-private-query';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Card, EmptyState, ErrorState, Loading, Notice, PageHeader } from '@/components/shared';
import { number } from '@/lib/utils';
import { rollingRange, toolAnalyticsApi, type ToolGroup, type ToolReportParams } from './api';
import { actionLabels, groupLabels, toolGroups, toolLabel, toolRegistry } from './registry';
import { ToolBreakdown, ToolPeriod, ToolSummary, useToolReport } from './components';

interface Filters {
  days: number;
  tool: string;
  action: string;
  group: ToolGroup;
  page: number;
  values: Record<string, string>;
}
const initial: Filters = { days: 30, tool: '', action: '', group: 'tool', page: 1, values: {} };
export default function ToolsAnalyticsPage() {
  const scope = useScope();
  const { user } = useAuth();
  const client = useQueryClient();
  const [filters, setFilters] = useState<Filters>(initial);
  const definition = toolRegistry[filters.tool];
  const discovery = useQuery({
    queryKey: ['tool-analytics', ...scope, 'tool-options', filters.days],
    queryFn: ({ signal }) => toolAnalyticsApi.toolIds(rollingRange(filters.days), signal),
    enabled: canReview(user?.role),
    refetchInterval: 60000,
  });
  const params: Omit<ToolReportParams, 'start' | 'end'> = {
    group_by: filters.group,
    page: filters.page,
    page_size: 20,
    ...(filters.tool ? { tool: filters.tool } : {}),
    ...(filters.action ? { action: filters.action } : {}),
    filters: Object.fromEntries(
      (definition?.filters ?? []).flatMap((filter) => {
        const value = filters.values[filter.key];
        return value ? [[filter.key, filter.type === 'boolean' ? value === 'true' : value]] : [];
      }),
    ),
  };
  const query = useToolReport(filters.days, params);
  const tools = [
    ...new Set([
      ...Object.keys(toolRegistry),
      ...(discovery.data ?? []),
      ...(filters.tool ? [filters.tool] : []),
    ]),
  ].sort((a, b) => toolLabel(a).localeCompare(toolLabel(b)));
  const selectTool = (tool: string) =>
    setFilters((current) => ({
      ...current,
      tool,
      group: toolGroups(tool)[0],
      page: 1,
      values: {},
    }));
  const pages = query.data ? Math.ceil(query.data.total_groups / query.data.page_size) : 0;
  return (
    <>
      <PageHeader
        eyebrow="Website usage"
        title="Tool Analytics"
        description="Compare tool activity and explore usage by date, action, and tool-specific details."
      >
        <Button
          variant="outline"
          aria-label="Refresh tool analytics"
          onClick={() => void client.invalidateQueries({ queryKey: ['tool-analytics', ...scope] })}
        >
          <RefreshCw />
          Refresh
        </Button>
      </PageHeader>
      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-end gap-4">
          <ToolPeriod
            value={filters.days}
            onChange={(days) => setFilters((current) => ({ ...current, days, page: 1 }))}
          />
          <label className="grid gap-1.5 text-xs text-muted-foreground">
            Tool
            <Select
              aria-label="Tool"
              className="w-full sm:w-52"
              value={filters.tool}
              onChange={(event) => selectTool(event.target.value)}
            >
              <option value="">All tools</option>
              {tools.map((id) => (
                <option key={id} value={id}>
                  {toolLabel(id)}
                </option>
              ))}
            </Select>
          </label>
          <label className="grid gap-1.5 text-xs text-muted-foreground">
            Action
            <Select
              aria-label="Action"
              className="w-full sm:w-44"
              value={filters.action}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  action: event.target.value,
                  page: 1,
                  values: Object.fromEntries(
                    Object.entries(current.values).filter(
                      ([key]) =>
                        !definition?.filters?.find((filter) => filter.key === key)?.action ||
                        definition.filters.find((filter) => filter.key === key)?.action ===
                          event.target.value ||
                        !event.target.value,
                    ),
                  ),
                }))
              }
            >
              <option value="">All actions</option>
              {Object.entries(actionLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <label className="grid gap-1.5 text-xs text-muted-foreground">
            Group by
            <Select
              aria-label="Group by"
              className="w-full sm:w-44"
              value={filters.group}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  group: event.target.value as ToolGroup,
                  page: 1,
                }))
              }
            >
              {toolGroups(filters.tool).map((group) => (
                <option key={group} value={group}>
                  {groupLabels[group]}
                </option>
              ))}
            </Select>
          </label>
          {definition?.filters?.map((filter) => (
            <label key={filter.key} className="grid gap-1.5 text-xs text-muted-foreground">
              {filter.label}
              <Select
                aria-label={filter.label}
                className="w-full sm:w-40"
                value={filters.values[filter.key] ?? ''}
                onChange={(event) => {
                  const value = event.target.value;
                  setFilters((current) => ({
                    ...current,
                    page: 1,
                    action: value && filter.action ? filter.action : current.action,
                    values: { ...current.values, [filter.key]: value },
                  }));
                }}
              >
                <option value="">All</option>
                {Object.entries(filter.options).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
          ))}
          <Button variant="ghost" onClick={() => setFilters(initial)}>
            Reset filters
          </Button>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Rolling time periods · Daily groups use UTC. Tool choices include registered tools and
          tools with recorded activity in this period.
        </p>
        {discovery.error && (
          <p className="mt-2 text-xs text-destructive">
            Tool discovery is unavailable. Registered tools remain selectable; refresh to retry.
          </p>
        )}
      </Card>
      {query.isPending ? (
        <Loading rows={5} />
      ) : query.error ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          <ToolSummary data={query.data} />
          <Card className="mt-6 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
              <div>
                <h2 className="text-sm font-semibold">
                  Usage by {groupLabels[filters.group].toLowerCase()}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {number(query.data.total_groups)} groups · Totals above cover all matching events,
                  not just this page.
                </p>
              </div>
              {query.isFetching && (
                <span role="status" className="text-xs text-muted-foreground">
                  Updating…
                </span>
              )}
            </div>
            {query.data.groups.length ? (
              <ToolBreakdown
                rows={query.data.groups}
                group={filters.group}
                tool={filters.tool}
                onToolSelect={selectTool}
              />
            ) : (
              <EmptyState
                title={
                  query.data.events ? 'No groups on this page' : 'No activity matches these filters'
                }
                description={
                  query.data.events
                    ? 'Return to the first page to see the available groups.'
                    : 'Try a longer period or clear the filters. Production usage will appear after events are received.'
                }
              >
                {query.data.events > 0 && (
                  <Button
                    variant="outline"
                    onClick={() => setFilters((current) => ({ ...current, page: 1 }))}
                  >
                    First page
                  </Button>
                )}
              </EmptyState>
            )}
            {pages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4 text-xs text-muted-foreground">
                <span>
                  Page {query.data.page} of {pages}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Previous tool analytics page"
                    disabled={filters.page <= 1}
                    onClick={() =>
                      setFilters((current) => ({ ...current, page: current.page - 1 }))
                    }
                  >
                    <ChevronLeft />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Next tool analytics page"
                    disabled={filters.page >= pages}
                    onClick={() =>
                      setFilters((current) => ({ ...current, page: current.page + 1 }))
                    }
                  >
                    <ChevronRight />
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </>
      )}
      <div className="mt-6">
        <Notice>
          These are recorded events, not a count of unique people. Session counts can overlap
          between groups and should not be added together. Download clicks are attempts, not proof
          that a file was saved. QR contents, passwords, contact details, and uploaded logos are
          never part of this report. Privacy preferences and disabled tracking can reduce recorded
          activity.
        </Notice>
      </div>
    </>
  );
}
