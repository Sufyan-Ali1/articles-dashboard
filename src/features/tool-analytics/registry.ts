import type { ToolGroup, ToolMetrics } from './api';

export const metricDefinitions = [
  { key: 'opens', label: 'Tool opens', caption: 'Recorded opened events' },
  { key: 'generations', label: 'Successful runs', caption: 'Successful generated events' },
  {
    key: 'download_clicks',
    label: 'Download clicks',
    caption: 'Download attempts, not confirmed saves',
  },
  { key: 'failures', label: 'Failures', caption: 'Reported generation, logo or download errors' },
  { key: 'sessions', label: 'Sessions', caption: 'Distinct browsing sessions, not people' },
  { key: 'events', label: 'Total events', caption: 'All recorded actions in this report' },
] as const satisfies readonly { key: keyof ToolMetrics; label: string; caption: string }[];
export const groupLabels: Record<ToolGroup, string> = {
  tool: 'Tool',
  action: 'Action',
  day: 'Day (UTC)',
  qr_type: 'QR type',
  download_format: 'Download format',
  error_code: 'Error',
  has_logo: 'Logo usage',
  error_correction: 'Error correction',
  size: 'Export size',
};
export const actionLabels: Record<string, string> = {
  opened: 'Opened',
  generated: 'Generated',
  download_clicked: 'Download clicked',
  failed: 'Failed',
};
interface ToolDefinition {
  label: string;
  groups: readonly ToolGroup[];
  labels?: Partial<Record<ToolGroup, Record<string, string>>>;
  filters?: readonly {
    key: string;
    type?: 'boolean';
    label: string;
    options: Readonly<Record<string, string>>;
    action?: string;
  }[];
}
const qrTypes = {
  url: 'Website',
  text: 'Text',
  wifi: 'Wi-Fi',
  contact: 'Contact',
  email: 'Email',
  phone: 'Phone',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
};
const formats = { png: 'PNG', svg: 'SVG' };
export const toolRegistry: Readonly<Record<string, ToolDefinition>> = {
  'qr-generator': {
    label: 'QR Code Generator',
    groups: [
      'qr_type',
      'day',
      'action',
      'download_format',
      'error_code',
      'has_logo',
      'error_correction',
      'size',
    ],
    labels: {
      qr_type: qrTypes,
      download_format: formats,
      has_logo: { true: 'With logo', false: 'Without logo' },
      error_code: {
        invalid_input: 'Invalid input',
        capacity_exceeded: 'Content too large',
        generation_failed: 'Generation failed',
        download_failed: 'Download failed',
        logo_invalid: 'Invalid logo',
      },
      error_correction: { L: 'L — Low', M: 'M — Standard', Q: 'Q — Higher', H: 'H — Highest' },
    },
    filters: [
      { key: 'qr_type', label: 'QR type', options: qrTypes },
      {
        key: 'download_format',
        label: 'Download format',
        options: formats,
        action: 'download_clicked',
      },
      {
        key: 'has_logo',
        type: 'boolean',
        label: 'Logo usage',
        options: { true: 'With logo', false: 'Without logo' },
      },
    ],
  },
};
export function humanize(value: string) {
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}
export function toolLabel(id: string) {
  return toolRegistry[id]?.label ?? humanize(id);
}
export function toolGroups(id: string): readonly ToolGroup[] {
  return toolRegistry[id]?.groups ?? ['tool', 'day', 'action'];
}
export function groupValue(group: ToolGroup, key: string, tool: string) {
  if (key === '(none)') return 'Not applicable / not recorded';
  if (group === 'tool') return toolLabel(key);
  if (group === 'action') return actionLabels[key] ?? humanize(key);
  if (group === 'day') return key;
  if (group === 'size') return `${key} px`;
  return toolRegistry[tool]?.labels?.[group]?.[key] ?? humanize(key);
}
