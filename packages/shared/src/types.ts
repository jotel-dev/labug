import type { z } from 'zod';
import type * as schemas from './schemas.js';

export type ScanRequest = z.infer<typeof schemas.ScanRequestSchema>;
export type ScanJob = z.infer<typeof schemas.ScanJobSchema>;
export type ScanEvent = z.infer<typeof schemas.ScanEventSchema>;
export type BugReport = z.infer<typeof schemas.BugReportSchema>;
export type ReproductionEvidence = z.infer<
  typeof schemas.ReproductionEvidenceSchema
>;
export type PatchArtifact = z.infer<typeof schemas.PatchArtifactSchema>;
export type ValidationResult = z.infer<typeof schemas.ValidationResultSchema>;
export type SabotageResult = z.infer<typeof schemas.SabotageResultSchema>;
export type BisectResult = z.infer<typeof schemas.BisectResultSchema>;
export type FuzzResult = z.infer<typeof schemas.FuzzResultSchema>;
export type StellarTransactionEvidence = z.infer<
  typeof schemas.StellarTransactionEvidenceSchema
>;
export type EvidenceManifest = z.infer<typeof schemas.EvidenceManifestSchema>;
export type ProofReceipt = z.infer<typeof schemas.ProofReceiptSchema>;
export type VerificationResult = z.infer<
  typeof schemas.VerificationResultSchema
>;
export type ScanStatus = z.infer<typeof schemas.ScanStatusSchema>;
export type FixRequest = z.infer<typeof schemas.FixRequestSchema>;
export type FixJob = z.infer<typeof schemas.FixJobSchema>;
export type ScanEventsResponse = z.infer<
  typeof schemas.ScanEventsResponseSchema
>;
export type ScanListResponse = z.infer<typeof schemas.ScanListResponseSchema>;
export type BugListResponse = z.infer<typeof schemas.BugListResponseSchema>;
export type ProofBundle = z.infer<typeof schemas.ProofBundleSchema>;
export type ApiError = z.infer<typeof schemas.ApiErrorSchema>;
export type HealthResponse = z.infer<typeof schemas.HealthResponseSchema>;
export type DetachedSignature = z.infer<typeof schemas.DetachedSignatureSchema>;
export type EscrowStatus = z.infer<typeof schemas.EscrowStatusSchema>;
export type RepairPricing = z.infer<typeof schemas.RepairPricingSchema>;
export type RepairOrder = z.infer<typeof schemas.RepairOrderSchema>;
export type CreateRepairOrderRequest = z.infer<
  typeof schemas.CreateRepairOrderRequestSchema
>;
export type RecordEscrowAction = z.infer<
  typeof schemas.RecordEscrowActionSchema
>;
export type RepairOrderListResponse = z.infer<
  typeof schemas.RepairOrderListResponseSchema
>;
