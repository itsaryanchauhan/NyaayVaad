export default function CaseLoading() {
  return <main className="case-loading" aria-busy="true" aria-label="Loading case workspace">
    <div className="loading-wordmark">NyaayVaad</div>
    <div className="case-loading-copy"><span className="loading-spinner" aria-hidden="true" /><h1>Opening your case</h1><p>Loading your saved conversation, research and reports.</p></div>
    <div className="loading-workspace" aria-hidden="true"><div /><div /><div /></div>
  </main>;
}
