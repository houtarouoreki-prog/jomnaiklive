import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { useApp } from "@/context/AppContext";

export function ToastStack() {
  const { toasts, dismissToast } = useApp();
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[84px] z-[1300] flex flex-col items-center gap-2 px-4 lg:bottom-6">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="animate-fade-up pointer-events-auto flex w-auto max-w-sm items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[12.5px] font-medium text-ink shadow-[0_12px_40px_rgba(20,43,59,0.2)]"
        >
          {toast.tone === "success" && <CircleCheck className="size-4 shrink-0 text-green" />}
          {toast.tone === "warning" && <Info className="size-4 shrink-0 text-amber" />}
          {toast.tone === "error" && <CircleAlert className="size-4 shrink-0 text-red" />}
          <span className="min-w-0">{toast.message}</span>
          <button
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="ml-1 rounded p-0.5 text-muted hover:text-ink"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
