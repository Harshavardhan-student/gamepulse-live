export function Scorecard({ scorecard, error }) {
  return (
    <details className="scorecard">
      <summary>Full scorecard</summary>
      {!scorecard && error && <p className="error" role="alert">{error}</p>}
      {!scorecard && !error && <p className="empty">Loading the scorecard…</p>}
      {scorecard?.innings.map((team) => <InningsTables key={team.number} team={team} />)}
      {scorecard && <p className="hint">Updates after each over.</p>}
    </details>
  );
}

function InningsTables({ team }) {
  const isAtCrease = (name) => name === team.striker || name === team.nonStriker;
  const batters = team.batters.filter((b) => b.out || b.balls > 0 || isAtCrease(b.name));
  const bowlers = team.bowlers.filter((b) => b.overs !== '0.0' || b.runs > 0);

  return (
    <>
      <h3>{team.battingTeam} <span>{team.runs}/{team.wickets} ({team.overs})</span></h3>
      <table>
        <thead>
          <tr><th scope="col">Batter</th><th scope="col">Runs</th><th scope="col">Balls</th><th scope="col">4s</th><th scope="col">6s</th></tr>
        </thead>
        <tbody>
          {batters.map((b) => (
            <tr key={b.name}>
              <th scope="row">{b.name}<small>{b.out ?? 'not out'}</small></th>
              <td><strong>{b.runs}</strong></td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {bowlers.length > 0 && (
        <table>
          <thead>
            <tr><th scope="col">Bowler</th><th scope="col">Overs</th><th scope="col">Runs</th><th scope="col">Wkts</th></tr>
          </thead>
          <tbody>
            {bowlers.map((b) => (
              <tr key={b.name}>
                <th scope="row">{b.name}</th>
                <td>{b.overs}</td><td>{b.runs}</td><td><strong>{b.wickets}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
