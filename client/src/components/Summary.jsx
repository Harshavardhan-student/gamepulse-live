// The newest innings summary, with its 3 highlights.
export function Summary({ summary, round }) {
  if (!summary) return null;
  const { innings, title, text, highlights, writtenByAi } = summary;
  const isLastMatch = round > summary.round;

  return (
    <section className="summary" aria-labelledby="summary-title">
      <p className="summary-label">{describePlace(innings, isLastMatch)}</p>
      <h2 id="summary-title">{title}</h2>
      <p>{text}</p>
      <ol>
        {highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}
      </ol>
      <small>{writtenByAi ? 'Written by AI, checked against the match data' : 'From the match data'}</small>
    </section>
  );
}

function describePlace(innings, isLastMatch) {
  if (isLastMatch) return innings === 2 ? 'Last match' : 'Last match, 1st innings';
  return innings === 2 ? 'Match result' : '1st innings summary';
}
