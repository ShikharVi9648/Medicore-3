import { PortalShell } from '@/components/PortalShell';
import { ReceptionistPortalView } from '@/components/portals/ReceptionistPortalView';

export default function ReceptionistPortalPage() {
  return (
    <PortalShell
      expectedPortal="receptionist"
      title="Front Desk & Scheduling"
      subtitle="Schedule conflict-free appointments and manage patient check-ins without exposing restricted clinical records."
    >
      <ReceptionistPortalView />
    </PortalShell>
  );
}
