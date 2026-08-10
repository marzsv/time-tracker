import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

const BORDER = "border-black/15 dark:border-white/20";

export function PageHeading({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle ? (
          <p className="mt-1 text-sm opacity-70">{subtitle}</p>
        ) : null}
      </div>
      {actions}
    </div>
  );
}

export function Card({
  title,
  actions,
  children,
}: {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`rounded-lg border ${BORDER} p-4`}>
      {title || actions ? (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title ? <h2 className="text-sm font-semibold">{title}</h2> : null}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint ? <span className="text-xs opacity-60">{hint}</span> : null}
    </label>
  );
}

const CONTROL_CLASS = `w-full rounded-md border ${BORDER} bg-transparent px-3 py-2 text-sm outline-none focus:border-black/40 focus-visible:ring-2 focus-visible:ring-black/20 dark:focus:border-white/50 dark:focus-visible:ring-white/30`;

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={`${CONTROL_CLASS} ${props.className ?? ""}`} />;
}

export function Textarea(props: ComponentProps<"textarea">) {
  return (
    <textarea {...props} className={`${CONTROL_CLASS} ${props.className ?? ""}`} />
  );
}

export function Select(props: ComponentProps<"select">) {
  return (
    <select {...props} className={`${CONTROL_CLASS} ${props.className ?? ""}`} />
  );
}

/**
 * A switch for one setting. The label sits beside the box rather than above it,
 * as `Field` lays one out, because a boolean reads as a sentence.
 */
export function Checkbox({
  label,
  hint,
  ...props
}: ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input
        {...props}
        type="checkbox"
        className={`mt-0.5 h-4 w-4 shrink-0 accent-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/40 dark:focus-visible:ring-white/50 ${props.className ?? ""}`}
      />
      <span>
        <span className="font-medium">{label}</span>
        {hint ? (
          <span className="mt-0.5 block text-xs opacity-60">{hint}</span>
        ) : null}
      </span>
    </label>
  );
}

export function Button({
  variant = "primary",
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "danger" }) {
  const styles = {
    primary:
      "bg-foreground text-background hover:opacity-85 disabled:opacity-40",
    secondary: `border ${BORDER} hover:bg-black/5 dark:hover:bg-white/10`,
    danger: "text-red-600 hover:bg-red-600/10 dark:text-red-400",
  } as const;

  return (
    <button
      {...props}
      className={`rounded-md px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/40 dark:focus-visible:ring-white/50 ${styles[variant]} ${props.className ?? ""}`}
    />
  );
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  if (!children) {
    return null;
  }

  return (
    <p className="rounded-md bg-red-600/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">
      {children}
    </p>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm opacity-60">{children}</p>;
}

/**
 * Marks a monetary figure so the eye toggle in the header can blur it. Every
 * amount the interface prints goes through this wrapper; the invoice PDF is
 * exempt because it is the document itself.
 */
export function MoneyAmount({ children }: { children: ReactNode }) {
  return <span className="money-amount">{children}</span>;
}

const FULL_PROGRESS = 1;
const PERCENT_SCALE = 100;

/**
 * A headline number for KPI rows: label above, value large, optional support
 * text below (e.g. the goal it is measured against) and an optional meter
 * showing a 0-1 ratio against that goal. With `href` the whole tile links to
 * the page where that number can be acted on, and wears a corner arrow so it
 * reads as a link before any hover.
 */
export function StatTile({
  label,
  value,
  support,
  progress,
  href,
}: {
  label: string;
  value: ReactNode;
  support?: string;
  progress?: number;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs opacity-70">{label}</p>
        {href ? (
          <span aria-hidden className="text-xs opacity-40">
            →
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      {support ? <p className="mt-0.5 text-xs opacity-60">{support}</p> : null}
      {progress === undefined ? null : (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
          <div
            className="h-full rounded-full bg-foreground"
            style={{
              width: `${Math.min(progress, FULL_PROGRESS) * PERCENT_SCALE}%`,
            }}
          />
        </div>
      )}
    </>
  );

  const tileClass = `rounded-lg border ${BORDER} p-4`;

  if (href) {
    return (
      <Link
        href={href}
        className={`${tileClass} block transition hover:bg-black/5 dark:hover:bg-white/10`}
      >
        {body}
      </Link>
    );
  }

  return <div className={tileClass}>{body}</div>;
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "warning" | "success";
}) {
  const tones = {
    neutral: "bg-black/8 dark:bg-white/15",
    warning: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
    success: "bg-emerald-500/20 text-emerald-800 dark:text-emerald-300",
  } as const;

  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
