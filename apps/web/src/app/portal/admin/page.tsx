import { PortalShell } from '@/components/PortalShell';
import { AdminPortalView } from '@/components/portals/AdminPortalView';

export default function AdminPortalPage() {
  return (
    <PortalShell
      expectedPortal="admin"
      title="Hospital Administration & Audit"
      subtitle="Oversee hospital departments, staff directory, operational counts, and security access audit trails."
    >
      <AdminPortalView />
    </PortalShell>
  );
}
