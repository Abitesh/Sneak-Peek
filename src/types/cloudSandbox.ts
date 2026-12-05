import type { AccountProfile, Entitlement, PreviewAllowances, PreviewInvoice, PreviewModel, PreviewSubscription, UsageRecord } from '@sneak-peek/sdk';

export const CLOUD_SOURCE_SELECTION_LIMIT = 6;

export type CloudPreviewProfile = '0.3.0-fixture.2' | '0.3.0-fixture.3' | '0.3.0-fixture.4' | '0.3.0-fixture.5';
export type CloudProfile = '0.2.0' | CloudPreviewProfile;

export interface CloudConnectionView {
  profile: CloudProfile;
  kind: 'session' | 'test-key';
  models: readonly PreviewModel[];
  entitlements: Entitlement;
  expiresAt?: number;
}

export interface CloudAccountView {
  account?: AccountProfile & { displayName?: string | null; methods?: readonly string[] };
  usage?: UsageRecord[];
  subscription?: PreviewSubscription;
  allowances?: PreviewAllowances;
  billing?: PreviewInvoice[];
}
