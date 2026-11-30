import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/lib/authContext';
import { PatientPortalView } from '@/components/portals/PatientPortalView';

describe('Assessment 12 — Frontend Patient Consent & Error Boundary Workflow', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('toggles care-team consent via API and updates UI state cleanly', async () => {
    window.sessionStorage.setItem('medicore_access_token', 'fake-patient-jwt');

    let consentState = true;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      const target = String(url);
      if (target.endsWith('/auth/me')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: {
                user: {
                  id: 'usr-pat-1',
                  email: 'maya.lin@synthetic.medicore.local',
                  fullName: 'Maya Lin',
                  role: 'PATIENT',
                  portal: 'patient',
                  patientProfileId: 'pat-001',
                },
              },
              meta: { requestId: 'req-me' },
            }),
        } as Response);
      }

      if (target.endsWith('/patients/pat-001/consent') && init?.method === 'PATCH') {
        consentState = false;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: {
                patient: {
                  id: 'pat-001',
                  mrn: 'MRN-SYN-1001',
                  fullName: 'Maya Lin',
                  dateOfBirth: '1988-04-12',
                  phone: '+1-555-0101',
                  email: 'maya.lin@synthetic.medicore.local',
                  insurancePlan: 'Sandbox Health Silver PPO',
                  primaryProviderId: 'prov-001',
                  primaryProviderName: 'Dr. Elena Vance',
                  consentGrantedToCareTeam: consentState,
                },
              },
              meta: { requestId: 'req-consent' },
            }),
        } as Response);
      }

      if (target.endsWith('/patients')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              data: {
                patients: [
                  {
                    id: 'pat-001',
                    mrn: 'MRN-SYN-1001',
                    fullName: 'Maya Lin',
                    dateOfBirth: '1988-04-12',
                    phone: '+1-555-0101',
                    email: 'maya.lin@synthetic.medicore.local',
                    insurancePlan: 'Sandbox Health Silver PPO',
                    primaryProviderId: 'prov-001',
                    primaryProviderName: 'Dr. Elena Vance',
                    consentGrantedToCareTeam: consentState,
                  },
                ],
              },
              meta: { requestId: 'req-pat' },
            }),
        } as Response);
      }

      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: { appointments: [], encounters: [], labOrders: [], invoices: [] },
            meta: { requestId: 'req-list' },
          }),
      } as Response);
    });

    const user = userEvent.setup();
    render(
      <AppProviders>
        <PatientPortalView />
      </AppProviders>,
    );

    const revokeBtn = await screen.findByRole('button', { name: /revoke consent/i });
    await user.click(revokeBtn);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /grant consent/i })).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/patients/pat-001/consent'),
      expect.objectContaining({ method: 'PATCH' }),
    );
  });
});
