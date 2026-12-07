import React from 'react';

export default function HrLoading() {
  return (
    <div className="mx-auto max-w-[1400px] space-y-6 animate-pulse">
      <div className="h-8 w-56 rounded-lg bg-slate-200/80" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div
            key={idx}
            className="h-28 rounded-xl border border-slate-200 bg-white"
          />
        ))}
      </div>
      <div className="h-64 rounded-xl border border-slate-200 bg-white" />
    </div>
  );
}
