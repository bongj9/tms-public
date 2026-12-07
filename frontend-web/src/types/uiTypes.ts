import type { ComponentCategory, PartDto } from './inventory';

export type AppTab =
  | 'dashboard'
  | 'my_tasks'
  | 'deliveries'
  | 'part_registry'
  | 'part_category_admin'
  | 'customer_registry'
  | 'server_registration'
  | 'as_management'
  | 'issue_management'
  | 'bmt_management'
  | 'spec_template_registry'
  | 'user_registry'
  | 'login_log'
  | 'activity_log'
  | 'enterprise_dashboard'
  | 'enterprise_registration'
  | 'enterprise_search'
  | 'enterprise_as_management';

export type AppMode = 'erp' | 'enterprise';

export type ToastTone = 'success' | 'error' | 'info';

export type AppToast = {
  id: number;
  message: string;
  tone: ToastTone;
};

export type RefreshOptions = {
  silent?: boolean;
  successMessage?: string;
  tab?: AppTab;
};

export type NotifyHandler = (message: string, tone?: ToastTone) => void;

export type ComponentField = {
  key: string;
  label: string;
  type?: 'text' | 'number';
  placeholder?: string;
};

export type ComponentConfig = {
  key: ComponentCategory;
  label: string;
  endpointLabel: string;
  fields: ComponentField[];
  renderTitle: (item: PartDto) => string;
  renderMeta: (item: PartDto) => string;
};

export type ServerPartSelector = {
  key: ComponentCategory;
  label: string;
  fixedQuantity?: boolean;
  defaultQuantity: string;
};

export type DeliveryDatePreset = 'all' | 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom';

export type RegisteredServerRow = {
  id: number;
  productName: string;
  productQty: number;
  customerName: string;
  siteName: string | null;
  siteRegion: string | null;
  shipDate: string;
  firstLabel: string;
  lastLabel: string;
  category: string;
};

export type PartRegistryCategory = ComponentCategory | '';

export type ServerPartCandidate = {
  partId: number;
  categoryKey: ComponentCategory;
  categoryLabel: string;
  partCode?: string | null;
  manufacturer?: string | null;
  title: string;
};

export type SelectedServerPart = ServerPartCandidate & {
  quantity: string;
};

export type DisplayPartSerialRow = {
  category: string;
  slotName: string | null;
  partName: string | null;
  serialNo: string | null;
};
