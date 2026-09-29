export interface DocumentTextExtractor {
  readonly mediaTypes: readonly string[];
  extract(bytes: Uint8Array): Promise<string>;
}

export interface ExtractedCaseDocument {
  originalName: string;
  mediaType: string;
  byteSize: number;
  textHash: string;
  extractedText: string;
}
