import React, { Suspense } from 'react';
import { HrSettingsClient } from '@/features/hr';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import { getHrSettings } from '@/features/hr/services/hr-settings.service';
import HrLoading from '../loading';

async function HrSettingsContent() {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  const settings = await getHrSettings(context.workspaceId);
  return <HrSettingsClient context={context} initialSettings={settings} />;
}

export default function HrSettingsPage() {
  return (
    <Suspense fallback={<HrLoading />}>
      <HrSettingsContent />
    </Suspense>
  );
}
