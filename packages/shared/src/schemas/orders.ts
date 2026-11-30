import { z } from 'zod';
import {
  BugIdSchema,
  GitCommitSchema,
  IdentifierSchema,
  RepositoryUrlSchema,
  ScanIdSchema,
  Sha256Schema,
  TimestampSchema,
  VersionSchema,
} from './primitives.js';
import { ContractIdSchema, StellarAccountSchema } from './evidence.js';

export const OrderIdSchema = z
  .string()
  .regex(/^ord_[A-Za-z0-9_-]{8,64}$/, 'Invalid repair order identifier');

export const EscrowStatusSchema = z.enum([
  'awaiting-funding',
  'funded',
  'evidence-submitted',
  'disputed',
  'settled',
  'refunded',
  'failed',
]);

export const StroopAmountSchema = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/, 'Amount must be a positive integer string');

export const RepairPricingSchema = z.strictObject({
  currency: z.enum(['XLM', 'USDC']),
  tokenAddress: ContractIdSchema,
  decimals: z.literal(7),
  amountStroops: StroopAmountSchema,
  displayAmount: z.string().min(1).max(64),
  disputeWindowSeconds: z.number().int().min(60).max(604_800),
});

export const SabotageSummarySchema = z.strictObject({
  original: z.enum(['failed', 'not-run']),
  patched: z.enum(['passed', 'not-run']),
  removed: z.enum(['failed', 'not-run']),
  restored: z.enum(['passed', 'not-run']),
});

export const RepairOrderSchema = z.strictObject({
  schemaVersion: VersionSchema,
  id: OrderIdSchema,
  scanId: ScanIdSchema,
  bugId: BugIdSchema,
  actorId: IdentifierSchema,
  developerAccount: StellarAccountSchema.nullable(),
  providerAccount: StellarAccountSchema,
  escrowContractId: ContractIdSchema.nullable(),
  registryContractId: ContractIdSchema,
  pricing: RepairPricingSchema,
  repository: z.strictObject({
    url: RepositoryUrlSchema,
    baseCommit: GitCommitSchema,
  }),
  reproHash: Sha256Schema.nullable(),
  patchHash: Sha256Schema.nullable(),
  proofId: Sha256Schema.nullable(),
  sabotageSummary: SabotageSummarySchema,
  status: EscrowStatusSchema,
  deadlineAt: TimestampSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  escrowTxHash: Sha256Schema.nullable(),
  settlementTxHash: Sha256Schema.nullable(),
  refundTxHash: Sha256Schema.nullable(),
  disputeReason: z.string().max(500).nullable(),
});

export const CreateRepairOrderRequestSchema = z.strictObject({
  schemaVersion: VersionSchema,
  bugId: BugIdSchema,
  developerAccount: StellarAccountSchema.nullable().optional(),
  amountStroops: StroopAmountSchema.optional(),
});

export const RecordEscrowActionSchema = z.strictObject({
  schemaVersion: VersionSchema,
  action: z.enum(['fund', 'accept', 'dispute', 'refund']),
  transactionHash: Sha256Schema.nullable().optional(),
  developerAccount: StellarAccountSchema.nullable().optional(),
  disputeReason: z.string().max(500).nullable().optional(),
});

export const RepairOrderListResponseSchema = z
  .strictObject({
    schemaVersion: VersionSchema,
    items: z.array(RepairOrderSchema).max(100),
  })
  .refine(
    (value) =>
      new Set(value.items.map((order) => order.id)).size === value.items.length,
  );
