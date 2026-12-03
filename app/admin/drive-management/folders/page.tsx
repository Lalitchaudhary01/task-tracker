import React, { Suspense } from 'react';
import { DriveFoldersDocumentsClient } from '@/features/drive-management';

export default function DriveFoldersPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading folders and documents...
        </div>
      }
    >
      <DriveFoldersDocumentsClient />
    </Suspense>
  );
}
