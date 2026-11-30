import { PortalShell } from '@/components/PortalShell';
import { PatientPortalView } from '@/components/portals/PatientPortalView';

export default function PatientPortalPage() {
  return (
    <PortalShell
      expectedPortal="patient"
      title="Patient Health Workspace"
      subtitle="View your appointments, clinical encounters, laboratory results, billing statements, and care-team consent preferences."
    >
      <PatientPortalView />
    </PortalShell>
  );
}
