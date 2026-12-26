import { z } from 'zod';

export const ZkVaultAuthSchema = z.object({
  email: z.string().trim().email().max(254),
  authHash: z.string().min(32).max(256),
  displayName: z.string().trim().min(1).max(80).optional(),
  preferredMode: z.enum(['LOCAL_ONLY', 'CLOUD_SYNC']).optional(),
});
export type ZkVaultAuthInput = z.infer<typeof ZkVaultAuthSchema>;

export const ZkVaultProfileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  preferredMode: z.enum(['LOCAL_ONLY', 'CLOUD_SYNC']).optional(),
});
export type ZkVaultProfileUpdateInput = z.infer<typeof ZkVaultProfileUpdateSchema>;

export const ZkVaultGoogleAuthSchema = z.object({
  idToken: z.string().min(20).max(8192),
  authHash: z.string().min(32).max(256).optional(),
});
export type ZkVaultGoogleAuthInput = z.infer<typeof ZkVaultGoogleAuthSchema>;

export const ZkVaultBlobInputSchema = z.object({
  ciphertextB64: z.string().min(1).max(131072),
  ivB64: z.string().min(8).max(64),
  clientVersion: z.coerce.number().int().min(1).default(1),
});
export type ZkVaultBlobInput = z.infer<typeof ZkVaultBlobInputSchema>;

export const ZkVaultTelemetrySchema = z.object({
  storageMode: z.enum(['LOCAL_ONLY', 'CLOUD_SYNC']),
  event: z.enum(['APP_OPEN', 'ITEM_CREATED', 'ITEM_UPDATED', 'SYNC_COMPLETED']),
  platform: z.enum(['android', 'ios', 'other']).default('other'),
});
export type ZkVaultTelemetryInput = z.infer<typeof ZkVaultTelemetrySchema>;

export const ZkVaultScanImageSchema = z.object({
  imageB64: z.string().min(32).max(6_000_000),
  mimeType: z.enum(['image/jpeg', 'image/png']).default('image/jpeg'),
});
export type ZkVaultScanImageInput = z.infer<typeof ZkVaultScanImageSchema>;

export const ZkVaultSuggestionSchema = z.object({
  email: z.string().trim().email().max(254).optional(),
  storageMode: z.enum(['LOCAL_ONLY', 'CLOUD_SYNC']),
  message: z.string().trim().min(3).max(2000),
  platform: z.enum(['android', 'ios', 'other']).default('other'),
});
export type ZkVaultSuggestionInput = z.infer<typeof ZkVaultSuggestionSchema>;
