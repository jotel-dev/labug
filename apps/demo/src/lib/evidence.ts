import {
  StellarTransactionEvidenceSchema,
  type StellarTransactionEvidence,
} from '@labug/shared/v1';
import type { PaymentResult } from './payment.ts';

/** Adapts a UI result to the proposed wire contract without asserting chain provenance. */
export function simulatedPaymentEvidence(
  result: PaymentResult,
): Extract<StellarTransactionEvidence, { kind: 'simulated' }> {
  if (result.mode !== 'fixture' || 'transactionHash' in result)
    throw new Error(
      'Only hash-free fixture results can become simulated evidence',
    );
  const evidence = StellarTransactionEvidenceSchema.parse({
    kind: 'simulated',
    label: 'fixture',
    requestId: result.requestId,
    outcome:
      result.status === 'succeeded' ? 'simulated-success' : 'simulated-failure',
    message: result.message,
  });
  if (evidence.kind !== 'simulated')
    throw new Error('Unexpected evidence classification');
  return evidence;
}
