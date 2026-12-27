const ITEMS = {
  live: { name: 'Live', icon: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6' },
  predict: { name: 'Predict', icon: 'M4 19V9M10 19V5M16 19v-7M21 19H3' },
  leaders: { name: 'Leaders', icon: 'M8 4h8v6a4 4 0 0 1-8 0zM8 6H4c0 3 1.500 5 4 5M16 6h4c0 3-1.500 5-4 5M12 14v5M8 20h8' },
  chat: { name: 'Chat', icon: 'M4 5h16v11H10l-5 4v-4H4z' },
  ask: { name: 'Ask', icon: 'M9 9a3 3 0 1 1 4 2.800c-.7.300-1 .8-1 1.700M12 17v.1M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18' },
};

export function TabBar({ tabs, current, onChange }) {
  return (
    <nav className="tabs" aria-label="Sections">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          aria-current={tab === current ? 'page' : undefined}
          onClick={() => onChange(tab)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ITEMS[tab].icon} /></svg>
          {ITEMS[tab].name}
        </button>
      ))}
    </nav>
  );
}
