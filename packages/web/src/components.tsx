import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  ReactNode,
  Ref,
} from "react";
import { Icon } from "./icons.js";

const join = (...parts: (string | false | undefined)[]): string =>
  parts.filter(Boolean).join(" ");

type ButtonVariant = "secondary" | "primary" | "danger";

export interface ButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  variant?: ButtonVariant;
  compact?: boolean;
  block?: boolean;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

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

export function Chip({
  children,
  selected,
  onClick,
  disabled,
  className,
  label,
}: {
  children: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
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

export function FilterBar<T extends string | number | null>({
  label,
  heading,
  options,
  value,
  onChange,
}: {
  label: string;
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

export function PageHeader({
  title,
  tagline,
  leading,
  trailing,
  className,
}: {
  title: string;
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

export function Dialog({
  label,
  children,
  className,
  backdropClassName,
  boxRef,
  onBackdropClick,
  onKeyDown,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  backdropClassName?: string;
  boxRef?: Ref<HTMLDivElement>;
  onBackdropClick?: () => void;
  onKeyDown?: HTMLAttributes<HTMLDivElement>["onKeyDown"];
}) {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the dialog through useBack
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop click is a pointer shortcut for Close
    <div
      className={join("dialog-backdrop", backdropClassName)}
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

export function Notice({
  tone = "info",
  children,
  action,
  className,
}: {
  tone?: "info" | "problem";
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "problem" ? "alert" : "status"}
      className={join("notice", `notice--${tone}`, className)}
    >
      <Icon name={tone === "problem" ? "warning" : "info"} />
      <span className="notice__text">
        {tone === "problem" ? <b className="notice__label">Problem: </b> : null}
        {children}
      </span>
      {action}
    </div>
  );
}
