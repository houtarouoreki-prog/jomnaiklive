import clsx from "clsx";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      role="img"
      aria-label="JomNaikLive"
      className={clsx("shrink-0", className)}
    >
      <rect width="40" height="40" rx="11" fill="#6B5CF2" />
      <path
        d="M12.5 29.5V15.8c0-1.9 1.6-3.4 3.5-3.4h8c1.9 0 3.5 1.5 3.5 3.4v13.7"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        fill="none"
        opacity="0.95"
      />
      <path
        d="M12.5 22h15"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        opacity="0.7"
      />
      <circle cx="12.5" cy="29.5" r="2.9" fill="#ECE9FF" stroke="#6B5CF2" strokeWidth="2" />
      <circle cx="27.5" cy="29.5" r="2.9" fill="#ECE9FF" stroke="#6B5CF2" strokeWidth="2" />
      <circle cx="20" cy="11" r="2.4" fill="#ECE9FF" />
    </svg>
  );
}

export function Wordmark({
  className,
  tone = "light",
  compact = false,
}: {
  className?: string;
  tone?: "light" | "dark";
  compact?: boolean;
}) {
  return (
    <span className={clsx("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={compact ? "size-8" : "size-9"} />
      <span
        className={clsx(
          "font-extrabold tracking-[-0.035em] leading-none",
          compact ? "text-[17px]" : "text-[19px]",
          tone === "light" ? "text-white" : "text-navy dark:text-white"
        )}
      >
        JomNaik
        <span className={tone === "light" ? "text-brand-bright" : "text-green"}>Live</span>
      </span>
    </span>
  );
}
