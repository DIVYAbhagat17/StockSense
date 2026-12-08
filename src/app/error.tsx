"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[StockSense] Unhandled UI error:", error.message);
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
      <div
        role="alert"
        className="max-w-md w-full rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4"
      >
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Something went wrong in StockSense
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Your saved data in this browser is safe. You can recover immediately below.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-lg bg-teal-700 hover:bg-teal-800 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => {
              window.location.href = "/";
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Reload dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
