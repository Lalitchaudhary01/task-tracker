import React from 'react';

export default function FinanceLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-8 w-56 rounded-lg bg-slate-200/80" />
      <div className="h-24 rounded-xl border border-slate-200 bg-white" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="h-32 rounded-xl border border-slate-200 bg-white"
          />
        ))}
      </div>
    </div>
  );
}
