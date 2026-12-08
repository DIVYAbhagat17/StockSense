"use client";

import { formatPaiseToINR } from "@/lib/money";
import type { HeadlineKpis } from "@/lib/scoring/health";
import type { HealthScoreResult } from "@/lib/types";

interface HealthDashboardProps {
  health: HealthScoreResult;
  kpis: HeadlineKpis;
}

export function HealthDashboard({ health, kpis }: HealthDashboardProps) {
  const scoreColor =
    health.score >= 80
      ? "text-emerald-700 dark:text-emerald-400"
      : health.score >= 55
        ? "text-amber-700 dark:text-amber-400"
        : "text-rose-700 dark:text-rose-400";

  return (
    <section
      id="dashboard"
      aria-labelledby="dashboard-heading"
      className="scroll-mt-20 space-y-4"
    >
      <div>
        <h2
          id="dashboard-heading"
          className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100"
        >
          Shop Health Dashboard
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Live snapshot of stock availability, cash tied up in slow items, and supplier billing accuracy.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Health Score Card */}
        <div
          data-testid="health-score"
          className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs flex flex-col justify-between gap-4"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Shop Health Score
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className={`text-4xl font-extrabold tabular-nums ${scoreColor}`}>
                  {health.score}
                </span>
                <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  / 100
                </span>
              </div>
              <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                {health.reason}
              </p>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3 text-xs">
            <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
              <span>Stock health ({health.breakdown.weights.stock}% weight)</span>
              <span className="font-mono font-semibold">{health.breakdown.stockHealthPct}%</span>
            </div>
            <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
              <span>Non-dead stock ({health.breakdown.weights.deadStock}% weight)</span>
              <span className="font-mono font-semibold">{health.breakdown.deadStockSharePct}%</span>
            </div>
            <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
              <span>
                Invoice accuracy (
                {health.breakdown.invoiceAccuracyPct === null
                  ? "reweighted"
                  : `${health.breakdown.weights.invoice}% weight`}
                )
              </span>
              <span className="font-mono font-semibold">
                {health.breakdown.invoiceAccuracyPct === null
                  ? "Not audited yet"
                  : `${health.breakdown.invoiceAccuracyPct}%`}
              </span>
            </div>
            <p className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Formula: {health.formula}
            </p>
          </div>
        </div>

        {/* 3 Headline KPIs */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Items to Reorder
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {kpis.itemsToReorderCount}
              </p>
            </div>
            <a
              href="#reorder"
              className="mt-4 inline-flex items-center text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 rounded"
            >
              View reorder queue →
            </a>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Dead-Stock Cash
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatPaiseToINR(kpis.deadStockCashPaise)}
              </p>
            </div>
            <a
              href="#reorder"
              className="mt-4 inline-flex items-center text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 rounded"
            >
              Inspect slow items →
            </a>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Overcharges Found
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-rose-700 dark:text-rose-400">
                {formatPaiseToINR(kpis.overchargesFoundPaise)}
              </p>
            </div>
            <a
              href="#invoice-audit"
              className="mt-4 inline-flex items-center text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 rounded"
            >
              Open invoice auditor →
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
