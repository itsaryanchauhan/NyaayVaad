const items = [
  "Transfer of Property Act · §106 & §116",
  "Registration Act · §49",
  "Delhi Rent Control Act · §3",
  "CrPC · §156 & §173",
  "BNSS · §531",
  "Local BGE-Small · 384-dim pgvector",
  "SHA-256 CaseProfile Lock",
  "Exact Quote Substring Guard",
  "Independent Gemini Claim Verifier",
  "Deterministic PDFKit Brief",
];

export function LegalTicker() {
  const doubled = [...items, ...items];
  return (
    <div className="legal-ticker" aria-label="Supported architecture and primary sources">
      <div className="legal-ticker-track">
        {doubled.map((item, idx) => (
          <span className="legal-ticker-item" key={`${item}-${idx}`}>
            <span className="legal-ticker-dot" aria-hidden="true" />
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}
