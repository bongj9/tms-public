export function TickerCard({
  label,
  value,
  subValue,
  tone = 'dark',
  onClick,
  active = false,
}: {
  label: string;
  value: string;
  subValue: string;
  tone?: 'dark' | 'light';
  onClick?: () => void;
  active?: boolean;
}) {
  const className = `ticker-card ${tone === 'light' ? 'light' : ''}${
    onClick ? ' is-clickable' : ''
  }${active ? ' is-active' : ''}`;
  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick}>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{subValue}</small>
      </button>
    );
  }
  return (
    <article className={className}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{subValue}</small>
    </article>
  );
}
