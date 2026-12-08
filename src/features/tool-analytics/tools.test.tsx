import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { ProtectedRoute } from '@/app/layout';
import { allowedPage } from '@/lib/permissions';
import LoginPage from '@/features/auth/login-page';
import { renderRoutes } from '@/test/render';
import { base, server } from '@/test/server';
import { admin, author, editor } from '@/test/fixtures';
import ToolsAnalyticsPage from './tools-page';
import { rollingRange, toolAnalyticsApi, type ToolReport } from './api';
import { toolGroups, toolLabel } from './registry';

const endpoint = `${base}/admin/analytics/tools`;
const metrics = {
  events: 47,
  sessions: 9,
  opens: 10,
  generations: 25,
  download_clicks: 8,
  failures: 4,
};
const row = (key = 'qr-generator') => ({ key, ...metrics });
function report(values: Partial<ToolReport> = {}): ToolReport {
  return { ...metrics, groups: [row()], total_groups: 1, page: 1, page_size: 20, ...values };
}
function mount() {
  return renderRoutes(
    [
      { path: '/login', element: <LoginPage /> },
      {
        element: <ProtectedRoute roles={['admin', 'editor']} />,
        children: [{ path: '/tool-analytics', element: <ToolsAnalyticsPage /> }],
      },
    ],
    '/tool-analytics',
  );
}
async function signIn() {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Email address'), admin.email);
  await user.type(screen.getByLabelText('Password', { exact: true }), 'a-secure-password');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  return user;
}
beforeEach(() => server.use(http.get(endpoint, () => HttpResponse.json({ data: report() }))));

it('shows actual aggregates, keeps query caches private, and discovers future tools', async () => {
  server.use(
    http.get(endpoint, ({ request }) => {
      const params = new URL(request.url).searchParams;
      return HttpResponse.json({
        data: report({ groups: [row(params.get('tool') || 'future-utility')], total_groups: 1 }),
      });
    }),
  );
  const { client } = mount();
  const user = await signIn();
  const summary = await screen.findByLabelText('Tool usage summary');
  expect(within(summary).getByText('47')).toBeInTheDocument();
  expect(screen.getByRole('table', { name: 'Tool usage breakdown' })).toBeInTheDocument();
  await screen.findByRole('option', { name: 'Future Utility' });
  await user.selectOptions(screen.getByLabelText('Tool', { exact: true }), 'future-utility');
  expect(screen.getByLabelText('Group by')).toHaveValue('tool');
  expect(screen.queryByLabelText('QR type')).not.toBeInTheDocument();
  expect(toolGroups('future-utility')).toEqual(['tool', 'day', 'action']);
  expect(toolLabel('future-utility')).toBe('Future Utility');
  const keys = client
    .getQueryCache()
    .findAll({ queryKey: ['tool-analytics'] })
    .map((query) => query.queryKey);
  expect(keys.length).toBeGreaterThan(0);
  for (const key of keys) expect(key.slice(1, 3)).toEqual([admin.id, admin.role]);
});

it('sends QR type, PNG/SVG and false logo filters with a valid UTC rolling period', async () => {
  const requests: URL[] = [];
  server.use(
    http.get(endpoint, ({ request }) => {
      requests.push(new URL(request.url));
      return HttpResponse.json({ data: report() });
    }),
  );
  mount();
  const user = await signIn();
  await screen.findByLabelText('Tool usage summary');
  await user.selectOptions(screen.getByLabelText('Tool', { exact: true }), 'qr-generator');
  await user.selectOptions(screen.getByLabelText('QR type'), 'wifi');
  await user.selectOptions(screen.getByLabelText('Download format'), 'svg');
  await user.selectOptions(screen.getByLabelText('Logo usage'), 'false');
  await user.selectOptions(screen.getByLabelText('Group by'), 'day');
  await user.selectOptions(screen.getByLabelText('Tool analytics period'), '7');
  await waitFor(() => {
    const last = requests
      .filter((url) => url.searchParams.get('tool') === 'qr-generator')
      .at(-1)!.searchParams;
    expect(last.get('has_logo')).toBe('false');
    expect(last.get('qr_type')).toBe('wifi');
    expect(last.get('download_format')).toBe('svg');
    expect(last.get('action')).toBe('download_clicked');
    expect(last.get('group_by')).toBe('day');
    expect(last.get('start')).toMatch(/Z$/);
    expect(Date.parse(last.get('end')!) - Date.parse(last.get('start')!)).toBe(7 * 86400000);
  });
  await user.selectOptions(screen.getByLabelText('Action'), 'generated');
  await waitFor(() =>
    expect(
      requests
        .filter((url) => url.searchParams.get('action') === 'generated')
        .at(-1)
        ?.searchParams.has('download_format'),
    ).toBe(false),
  );
});

it('paginates groups without summing the visible page and resets page when grouping changes', async () => {
  const requests: URL[] = [];
  server.use(
    http.get(endpoint, ({ request }) => {
      const url = new URL(request.url);
      requests.push(url);
      const page = Number(url.searchParams.get('page') ?? 1);
      return HttpResponse.json({
        data: report({
          events: 200,
          groups: [{ ...row(page === 1 ? 'qr-generator' : 'future-tool'), events: 2 }],
          total_groups: 21,
          page,
        }),
      });
    }),
  );
  mount();
  const user = await signIn();
  const summary = await screen.findByLabelText('Tool usage summary');
  expect(within(summary).getByText('200')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next tool analytics page' }));
  await screen.findByText('Page 2 of 2');
  await user.selectOptions(screen.getByLabelText('Group by'), 'action');
  await waitFor(() => {
    const last = requests.at(-1)!.searchParams;
    expect(last.get('group_by')).toBe('action');
    expect(last.get('page')).toBe('1');
  });
});

it('shows unavailable rather than fabricated zero counts when the API fails', async () => {
  server.use(
    http.get(endpoint, () =>
      HttpResponse.json({ error: { message: 'Tool analytics unavailable' } }, { status: 503 }),
    ),
  );
  mount();
  await signIn();
  expect(await screen.findByRole('alert')).toHaveTextContent('Tool analytics unavailable');
  expect(screen.queryByLabelText('Tool usage summary')).not.toBeInTheDocument();
});

it('distinguishes a genuine empty report from a backend failure', async () => {
  server.use(
    http.get(endpoint, () =>
      HttpResponse.json({
        data: report({
          events: 0,
          sessions: 0,
          opens: 0,
          generations: 0,
          download_clicks: 0,
          failures: 0,
          groups: [],
          total_groups: 0,
        }),
      }),
    ),
  );
  mount();
  await signIn();
  await screen.findByRole('heading', { name: 'No activity matches these filters' });
  expect(screen.getByLabelText('Tool usage summary')).toBeInTheDocument();
});

it('permits editors and blocks authors before requesting analytics', async () => {
  expect(allowedPage('admin', 'tool-analytics')).toBe(true);
  expect(allowedPage('editor', 'tool-analytics')).toBe(true);
  expect(allowedPage('author', 'tool-analytics')).toBe(false);
  server.use(http.get(`${base}/auth/me`, () => HttpResponse.json({ data: author })));
  const requests = vi.fn();
  server.use(
    http.get(endpoint, () => {
      requests();
      return HttpResponse.json({ data: report() });
    }),
  );
  mount();
  await signIn();
  await screen.findByRole('heading', { name: 'Access restricted' });
  expect(requests).not.toHaveBeenCalled();
});

it('lets editors read the same aggregate page', async () => {
  server.use(http.get(`${base}/auth/me`, () => HttpResponse.json({ data: editor })));
  mount();
  await signIn();
  expect(await screen.findByRole('table', { name: 'Tool usage breakdown' })).toBeInTheDocument();
});

it('validates aggregates, drops unknown fields, and handles a missing feature explicitly', async () => {
  server.use(
    http.get(endpoint, () =>
      HttpResponse.json({ data: { ...report(), unexpected_payload: 'must-not-display' } }),
    ),
  );
  const result = await toolAnalyticsApi.report({ ...rollingRange(30), group_by: 'tool' });
  expect(result).not.toHaveProperty('unexpected_payload');
  server.use(http.get(endpoint, () => HttpResponse.json({ data: { events: 'incorrect' } })));
  await expect(
    toolAnalyticsApi.report({ ...rollingRange(30), group_by: 'tool' }),
  ).rejects.toMatchObject({ code: 'invalid_response' });
  server.use(http.get(endpoint, () => HttpResponse.json({}, { status: 404 })));
  await expect(
    toolAnalyticsApi.report({ ...rollingRange(30), group_by: 'tool' }),
  ).rejects.toMatchObject({ code: 'feature_unavailable' });
});

it('discovers tools beyond the first API group page', async () => {
  server.use(
    http.get(endpoint, ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page') ?? 1);
      return HttpResponse.json({
        data: report({
          page,
          page_size: 100,
          total_groups: 101,
          groups:
            page === 1
              ? Array.from({ length: 100 }, (_, index) => row(`utility-${index}`))
              : [row('last-utility')],
        }),
      });
    }),
  );
  const ids = await toolAnalyticsApi.toolIds(rollingRange(365));
  expect(ids).toHaveLength(101);
  expect(ids).toContain('last-utility');
});
