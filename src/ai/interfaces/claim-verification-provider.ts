import type {
  ClaimVerificationInput,
  ClaimVerificationOutput,
} from "@/domain/report";

export interface ClaimVerificationProvider {
  readonly provider: string;
  readonly model: string;
  verify(input: ClaimVerificationInput): Promise<ClaimVerificationOutput>;
}
