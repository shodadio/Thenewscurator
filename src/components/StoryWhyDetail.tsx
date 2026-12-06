import { whyDetailRows, type WhyDetail } from '../../lib/whyDetail';

// The note gives the reason in a sentence; this gives it in numbers. Folded away so the reader is
// handed the page rather than a scoring sheet, and opened on a tap when a pick is questioned.
export function StoryWhyDetail({ detail }: { detail?: WhyDetail }) {
  const rows = detail ? whyDetailRows(detail) : [];
  if (rows.length === 0) return null;
  return (
    <details className="reader-why font-sans">
      <summary>Why this story</summary>
      <dl className="reader-why-rows">
        {rows.map(row => (
          <div key={row.label} className="reader-why-row">
            <dt className="reader-why-label">{row.label}</dt>
            <dd className="reader-why-value">{row.value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
