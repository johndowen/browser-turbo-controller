import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  ReactNode,
  Ref,
} from "react";

/**
 * The component catalogue: the only buttons, cards, chips, headers, dialogs,
 * empty states and stat pills a screen may use. Every state of each one is on
 * the catalogue page (Catalogue.tsx, reached at #catalogue). Styles are in
 * components.css and use the design tokens only.
 */

const join = (...parts: (string | false | undefined)[]): string =>
  parts.filter(Boolean).join(" ");

export type ButtonVariant = "secondary" | "primary" | "danger";

export interface ButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  /** primary: the one main action on a screen. danger: destroys something. */
  variant?: ButtonVariant;
  /** Smaller, for rows of controls inside an editor. */
  compact?: boolean;
  /** A full-width, left-aligned row, for a list of choices. */
  block?: boolean;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

/** The one button. Defaults to type="button" so it never submits by accident. */
export function Button({
  variant = "secondary",
  compact = false,
  block = false,
  className,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={join(
        "btn",
        variant !== "secondary" && `btn--${variant}`,
        compact && "btn--compact",
        block && "btn--block",
        className,
      )}
    />
  );
}

/** A raised panel that groups one thing. With onSelect the whole card is one button that opens what it shows (selected marks the chosen one). status colours the edge; compact tightens padding and gaps. */
export function Card({
  as: Tag = "div",
  className,
  onSelect,
  selected,
  status,
  compact,
  children,
  ...rest
}: HTMLAttributes<HTMLElement> & {
  as?: "div" | "section" | "nav" | "details" | "article";
  open?: boolean;
  onSelect?: () => void;
  selected?: boolean;
  status?: "success" | "danger" | "muted";
  compact?: boolean;
}) {
  const classes = join(
    "card",
    compact && "card--compact",
    status && `card--${status}`,
    selected && "card--selected",
    className,
  );
  if (onSelect)
    return (
      <button
        {...rest}
        type="button"
        className={join(classes, "card--select")}
        aria-pressed={selected === undefined ? undefined : selected}
        onClick={onSelect}
      >
        {children}
      </button>
    );
  return (
    <Tag {...rest} className={classes}>
      {children}
    </Tag>
  );
}

/** A collapsible panel on a card: the title is a native summary, so Enter and Space toggle it and focus is visible. */
export function Section({
  title,
  defaultOpen,
  open,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="card section" open={open ?? defaultOpen}>
      <summary className="section__title">
        <h3>{title}</h3>
      </summary>
      <div className="section__body">{children}</div>
    </details>
  );
}

/** A label, or (with onClick) a filter that is on or off. */
export function Chip({
  children,
  selected,
  onClick,
  disabled,
  className,
  label,
}: {
  children: ReactNode;
  /** Whether a filter is on. Leave out for a chip that just does something when pressed. */
  selected?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  /** Accessible name when the visible text is not enough. */
  label?: string;
}) {
  if (!onClick)
    return <span className={join("chip", className)}>{children}</span>;
  return (
    <button
      type="button"
      className={join("chip", "chip--filter", className)}
      aria-pressed={selected}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** A row of Chips where each one is a filter or tab; the Rider picks one value. */
export function FilterBar<T extends string | number | null>({
  label,
  heading,
  options,
  value,
  onChange,
}: {
  label: string;
  /** A muted uppercase row label shown before the chips. */
  heading?: string;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would bring its own border and legend
    <div
      role="group"
      aria-label={label}
      className={join("filter-bar", heading && "filter-bar--labelled")}
    >
      {heading ? (
        <span className="filter-bar__heading" aria-hidden="true">
          {heading}
        </span>
      ) : null}
      {options.map((o) => (
        <Chip
          key={String(o.value)}
          selected={o.value === value}
          disabled={o.disabled === true}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </Chip>
      ))}
    </div>
  );
}

/** A screen's heading row: optional leading control, the title, optional trailing control. */
export function PageHeader({
  title,
  tagline,
  leading,
  trailing,
  className,
}: {
  title: string;
  /** One short line under the title. */
  tagline?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  className?: string | undefined;
}) {
  return (
    <div className="page-header">
      {leading}
      <div className="page-header__text">
        <h2 className={className}>{title}</h2>
        {tagline ? <p className="page-header__tagline">{tagline}</p> : null}
      </div>
      {trailing}
    </div>
  );
}

/** A modal box over a dimmed backdrop. The caller owns focus handling and Back. */
export function Dialog({
  label,
  children,
  className,
  boxRef,
  onBackdropClick,
  onKeyDown,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  boxRef?: Ref<HTMLDivElement>;
  /** Called when the Rider presses the dimmed area outside the box. */
  onBackdropClick?: () => void;
  onKeyDown?: HTMLAttributes<HTMLDivElement>["onKeyDown"];
}) {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the dialog through useBack
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop click is a pointer shortcut for Close
    <div
      className="dialog-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onBackdropClick?.();
      }}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={join("dialog", className)}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>
    </div>
  );
}

/** What an empty screen says: an icon, one short sentence, and its next action(s). */
export function EmptyState({
  icon,
  title,
  children,
  actions,
  className,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={join("empty-state", className)}>
      {icon ? <span className="empty-state__icon">{icon}</span> : null}
      <h3>{title}</h3>
      {children ? <p>{children}</p> : null}
      {actions}
    </div>
  );
}

/** A small figure with its label, such as Load 52. */
export function StatPill({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="stat-pill">
      <span className="stat-pill__label">{label}</span>
      <b className="stat-pill__value">{value}</b>
    </div>
  );
}

/** A small state pill: a dot and a short word. ok is green, busy is amber, idle is grey. */
export function StatusPill({
  tone = "idle",
  children,
  className,
}: {
  tone?: "idle" | "ok" | "busy";
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={join("status-pill", `status-pill--${tone}`, className)}>
      <span className="status-pill__dot" aria-hidden="true" />
      {children}
    </span>
  );
}
