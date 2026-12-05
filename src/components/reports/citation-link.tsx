"use client";

export function CitationLink({ number }: { number: number }) {
  return <a className="citation-marker" href={`#source-${number}`} aria-label={`Read source ${number}`} onClick={() => {
    const source = document.getElementById(`source-${number}`);
    if (source instanceof HTMLDetailsElement) source.open = true;
  }}>[{number}]</a>;
}
