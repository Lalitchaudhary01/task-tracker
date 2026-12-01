'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useWorkspace } from '@/components/providers/WorkspaceProvider';

export default function HomePage() {
  const router = useRouter();
  const { authReady, isAuthenticated } = useWorkspace();

  useEffect(() => {
    if (!authReady) return;
    router.replace(isAuthenticated ? '/dashboard' : '/login');
  }, [authReady, isAuthenticated, router]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#F8F9FB]">
      <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#635BDB]" />
        Loading ArthoVista Workspace...
      </div>
    </div>
  );
}
