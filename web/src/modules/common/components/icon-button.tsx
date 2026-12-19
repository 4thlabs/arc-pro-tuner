const ICONS = {
  // 16×16, drawn with the text's colour.
  save: "M3 2h8l3 3v9H2V2h1zm1 1v3h6V3H4zm1 6v4h6V9H5z",
  trash: "M6 1h4l1 1h3v2H2V2h3l1-1zM3 5h10l-1 10H4L3 5z",
  close: "M3.5 2 8 6.5 12.5 2 14 3.5 9.5 8l4.5 4.5-1.5 1.5L8 9.5 3.5 14 2 12.5 6.5 8 2 3.5z",
  // A paper plane.
  send: "M1 7.5 15 1l-4 14-3.2-5.3L13 3.5 6.2 8.6 1 7.5z",
} as const;

export type IconName = keyof typeof ICONS;

type IconButtonProps = {
  /** Read by a screen reader, and shown as the tooltip. */
  label: string;
  icon: IconName;
  onClick: () => void;
  disabled?: boolean;
};

/** A square button with an icon, its label as tooltip. */
export function IconButton({ label, icon, onClick, disabled = false }: IconButtonProps) {
  return (
    <button type="button" className="icon" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d={ICONS[icon]} fill="currentColor" fillRule="evenodd" />
      </svg>
    </button>
  );
}
