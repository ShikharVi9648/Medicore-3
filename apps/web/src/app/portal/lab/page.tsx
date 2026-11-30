import { PortalShell } from '@/components/PortalShell';
import { LabPortalView } from '@/components/portals/LabPortalView';

export default function LabPortalPage() {
  return (
    <PortalShell
      expectedPortal="lab"
      title="Laboratory Diagnostics Portal"
      subtitle="Review ordered panels and publish verified synthetic diagnostic results."
    >
      <LabPortalView />
    </PortalShell>
  );
}
