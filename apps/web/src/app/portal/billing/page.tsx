import { PortalShell } from '@/components/PortalShell';
import { BillingPortalView } from '@/components/portals/BillingPortalView';

export default function BillingPortalPage() {
  return (
    <PortalShell
      expectedPortal="billing"
      title="Hospital Billing & Statements"
      subtitle="Manage outpatient invoices and sandbox settlements with clinical data separation."
    >
      <BillingPortalView />
    </PortalShell>
  );
}
