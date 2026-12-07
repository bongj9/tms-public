export function PanelEditButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      className="panel-icon-button"
      onClick={onClick}
      title={label}
      type="button">
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path
          d="M4 20h4l10-10-4-4L4 16v4Zm13-13 1.5-1.5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L20 10"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    </button>
  );
}
