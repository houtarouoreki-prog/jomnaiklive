import type { ReactNode } from "react";
import clsx from "clsx";

/**
 * Shared page heading. The app shell keeps only utility controls, so every
 * page owns exactly one <h1> and one introduction. This removes the repeated
 * "eyebrow + title" pair that used to appear in both the header and the page.
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={clsx("page-header animate-fade-up", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-lede">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
