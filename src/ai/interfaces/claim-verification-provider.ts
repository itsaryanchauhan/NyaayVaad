import type {
  ClaimVerificationInput,
  ClaimVerificationOutput,
} from "@/domain/report";

export interface ClaimVerificationProvider {
  readonly provider: string;
  readonly model: string;
  verifyBatch?(inputs: ClaimVerificationInput[]): Promise<Array<ClaimVerificationOutput & { claimId: string }>>;
  verify(input: ClaimVerificationInput): Promise<ClaimVerificationOutput>;
}
