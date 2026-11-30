import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/lib/authContext';
import { PortalShell } from '@/components/PortalShell';
import LoginPage from '@/app/login/page';

function mockFetchJson(payload: unknown, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(payload),
  } as Response);
}

describe('MediCore Frontend — Role-Based Portals & Validation', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows validation error on invalid login input without calling API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      if (String(url).includes('/auth/demo-directory')) {
        return mockFetchJson({ success: true, data: { accounts: [] }, meta: { requestId: '1' } });
      }
      return mockFetchJson({ success: true, data: {}, meta: { requestId: '1' } });
    });

    const user = userEvent.setup();
    render(
      <AppProviders>
        <LoginPage />
      </AppProviders>,
    );

    await user.type(screen.getByLabelText(/email address/i), 'invalid-email');
    await user.type(screen.getByLabelText(/password/i), '123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/valid email/i);
    expect(fetchSpy).not.toHaveBeenCalledWith(
      expect.stringContaining('/auth/login'),
      expect.anything(),
    );
  });

  it('displays safe API error banner when login fails or server is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      if (String(url).includes('/auth/demo-directory')) {
        return mockFetchJson({ success: true, data: { accounts: [] }, meta: { requestId: '1' } });
      }
      return mockFetchJson(
        {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' },
          meta: { requestId: 'req-err-1' },
        },
        false,
        401,
      );
    });

    const user = userEvent.setup();
    render(
      <AppProviders>
        <LoginPage />
      </AppProviders>,
    );

    await user.type(
      screen.getByLabelText(/email address/i),
      'maya.lin@synthetic.medicore.local',
    );
    await user.type(screen.getByLabelText(/password/i), 'WrongPass123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/invalid email or password/i);
    expect(alert).toHaveTextContent(/req-err-1/i);
  });

  it('renders authorized portal for matching role and blocks mismatched role', async () => {
    window.sessionStorage.setItem('medicore_access_token', 'fake-jwt-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          success: true,
          data: {
            user: {
              id: 'usr-lab-1',
              email: 'devon.cho@synthetic.medicore.local',
              fullName: 'Devon Cho',
              role: 'LAB_TECHNICIAN',
              portal: 'lab',
            },
          },
          meta: { requestId: 'req-me-1' },
        }),
    } as Response);

    render(
      <AppProviders>
        <PortalShell
          expectedPortal="clinician"
          title="Clinician Care Workspace"
          subtitle="Clinician view"
        >
          <div>Secret Clinician Content</div>
        </PortalShell>
      </AppProviders>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Access Restricted for Role: LAB_TECHNICIAN/i,
      );
    });
    expect(screen.queryByText('Secret Clinician Content')).not.toBeInTheDocument();
  });

  it('allows matching role into its own portal workspace', async () => {
    window.sessionStorage.setItem('medicore_access_token', 'fake-jwt-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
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
          meta: { requestId: 'req-me-2' },
        }),
    } as Response);

    render(
      <AppProviders>
        <PortalShell
          expectedPortal="patient"
          title="Patient Health Workspace"
          subtitle="Personal health summary"
        >
          <div>Patient Authorized Dashboard</div>
        </PortalShell>
      </AppProviders>,
    );

    expect(await screen.findByText('Patient Authorized Dashboard')).toBeInTheDocument();
  });
});
