const paths = {
  today: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  orders: "M5 6h14l2 15H3z M9 9V5a3 3 0 0 1 6 0v4",
  products: "M12 2 2 7v10l10 5 10-5V7z M2 7l10 5 10-5 M12 12v10 M7 4.5l10 5",
  sales: "M3 3v18h18 M8 16v-5 M13 16V5 M18 16V8",
  refresh: "M20 10a8 8 0 1 0-1 7 M20 4v6h-6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  average: "M3 17l6-6 4 4 8-9 M15 6h6v6",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

const sections = [
  ["today", "Today"],
  ["orders", "Preorders"],
  ["products", "Products"],
  ["sales", "Sales"],
] as const;
export type Section = (typeof sections)[number][0];

export function Navigation({ tab, select }: { tab: Section; select: (tab: Section) => void }) {
  return (
    <aside className="rail">
      <div className="brand">
        <b>G3</b>
        <div>
          Game 3<small>Operations</small>
        </div>
      </div>
      <nav aria-label="Workspace">
        {sections.map(([key, label]) => (
          <button
            key={key}
            aria-current={tab === key ? "page" : undefined}
            onClick={() => {
              select(key);
              window.scrollTo(0, 0);
            }}
          >
            <Icon name={key} />
            {label}
          </button>
        ))}
      </nav>
    </aside>
  );
}
