import { PortalShell } from '@/components/PortalShell';
import { ClinicianPortalView } from '@/components/portals/ClinicianPortalView';

export default function ClinicianPortalPage() {
  return (
    <PortalShell
      expectedPortal="clinician"
      title="Clinician Care Workspace"
      subtitle="Manage assigned consented patients, clinical encounters, prescriptions, and laboratory reviews."
    >
      <ClinicianPortalView />
    </PortalShell>
  );
}
