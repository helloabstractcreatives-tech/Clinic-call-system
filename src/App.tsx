import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { LoginView } from './components/LoginView';
import { firebaseAuth, firebaseClientConfigured } from './lib/firebaseClient';
import { ConversationsView } from './components/ConversationsView';
import { DeviceStatusView } from './components/DeviceStatusView';
import { EnquiriesView } from './components/EnquiriesView';
import { MessageLogsView } from './components/MessageLogsView';
import { MissedCallsView } from './components/MissedCallsView';
import { OverviewView } from './components/OverviewView';
import { ScheduleView } from './components/ScheduleView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import type {
  ClinicSettings,
  ConsentSource,
  ConsentStatus,
  DashboardStatePayload,
  DaySchedule,
  EnquiryFollowUpStatus,
  NavSection,
} from './types/clinic';

async function authenticatedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers ?? {});
  const user = firebaseAuth?.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(input, { ...init, headers });
}

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [data, setData] = useState<DashboardStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [selectedEnquiryId, setSelectedEnquiryId] = useState<string | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);

  const fetchDashboardState = useCallback(async () => {
    try {
      const response = await authenticatedFetch('/api/dashboard/state');
      if (!response.ok) {
        throw new Error(`Server returned ${response.status}`);
      }
      const payload = (await response.json()) as DashboardStatePayload;
      setData(payload);
      setLoadError(null);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load dashboard state from backend.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!firebaseAuth) {
      setAuthLoading(false);
      return;
    }

    return onAuthStateChanged(firebaseAuth, (user) => {
      if (user && !user.emailVerified) {
        setCurrentUser(null);
        setAuthLoading(false);
        setLoading(false);
        if (firebaseAuth) void signOut(firebaseAuth);
        return;
      }

      setCurrentUser(user);
      setAuthLoading(false);
      setLoading(Boolean(user));
      if (!user) {
        setData(null);
        setLoadError(null);
      }
    });
  }, []);

  useEffect(() => {
    if (currentUser) {
      void fetchDashboardState();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [currentUser, authLoading, fetchDashboardState]);

  function flashBanner(message: string) {
    setStatusBanner(message);
    window.setTimeout(() => {
      setStatusBanner((prev) => (prev === message ? null : prev));
    }, 6000);
  }

  async function handleUpdateEnquiry(
    id: string,
    patch: { followUpStatus: EnquiryFollowUpStatus; preferredDoctor: string; staffNotes: string }
  ) {
    const response = await authenticatedFetch(`/api/enquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!response.ok) {
      throw new Error('Failed to update enquiry.');
    }
    await fetchDashboardState();
    flashBanner('Patient enquiry follow-up status updated.');
  }

  async function handleSaveConsent(payload: {
    phoneNumber: string;
    patientName: string;
    status: ConsentStatus;
    source: ConsentSource;
    notes: string;
  }) {
    const response = await authenticatedFetch('/api/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const resData = (await response.json()) as { error?: string };
    if (!response.ok) {
      throw new Error(resData.error ?? 'Unable to save consent record.');
    }
    await fetchDashboardState();
    flashBanner(`Consent record saved for ${payload.phoneNumber}.`);
  }

  async function handleSendManualTemplate(phoneNumber: string, isSunday: boolean) {
    const response = await authenticatedFetch('/api/whatsapp/send-template', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumber,
        templateType: isSunday ? 'sunday_closed' : 'weekday_missed',
      }),
    });
    const resData = (await response.json()) as { error?: string };
    await fetchDashboardState();
    if (!response.ok) {
      flashBanner(resData.error ?? 'Template dispatch failed or Meta credentials are not configured.');
      return;
    }
    flashBanner(`Approved WhatsApp template sent to ${phoneNumber} via Meta Cloud API.`);
  }

  async function handleSaveSchedule(schedule: DaySchedule[]) {
    const response = await authenticatedFetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schedule }),
    });
    if (!response.ok) {
      throw new Error('Failed to save schedule.');
    }
    await fetchDashboardState();
    flashBanner('Clinic working schedule updated.');
  }

  async function handleSaveSettings(patch: Partial<ClinicSettings>) {
    const response = await authenticatedFetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!response.ok) {
      throw new Error('Failed to save settings.');
    }
    await fetchDashboardState();
    flashBanner('Clinic configuration saved.');
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-sm font-semibold text-zinc-950">Tanvi Call Assistant</p>
          <p className="text-xs text-zinc-500">Checking secure clinic session…</p>
        </div>
      </div>
    );
  }

  if (!firebaseClientConfigured || !firebaseAuth) {
    return (
      <div className="min-h-screen bg-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-lg rounded-xl border border-zinc-200 bg-white p-7 space-y-3">
          <h1 className="text-lg font-semibold text-zinc-950">Firebase sign-in is not configured</h1>
          <p className="text-sm text-zinc-600">
            Add the Firebase Web App settings to the build environment before the dashboard can be opened.
            These values are public Firebase app configuration, not server secrets.
          </p>
          <p className="rounded-lg bg-zinc-50 p-3 font-mono text-xs text-zinc-700 leading-6">
            VITE_FIREBASE_API_KEY<br />
            VITE_FIREBASE_AUTH_DOMAIN<br />
            VITE_FIREBASE_PROJECT_ID<br />
            VITE_FIREBASE_APP_ID
          </p>
          <p className="text-xs text-zinc-500">
            Enable Email/Password sign-in in Firebase Authentication. The backend separately checks the authorised clinic email and staff role.
          </p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginView />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-sm font-semibold text-zinc-950">Tanvi Call Assistant</p>
          <p className="text-xs text-zinc-500">Loading clinic dashboard...</p>
        </div>
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="max-w-md border border-zinc-200 rounded-lg p-6 space-y-4 text-center">
          <p className="text-sm font-semibold text-zinc-950">Unable to connect to backend</p>
          <p className="text-xs text-red-700">{loadError ?? 'Dashboard state unavailable.'}</p>
          <button
            type="button"
            onClick={fetchDashboardState}
            className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-zinc-900 flex">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        openEnquiriesCount={data.metrics.pendingEnquiries + data.metrics.contactedEnquiries}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          system={data.system}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenMacroDroidGuide={() => setActiveSection('devices')}
          userEmail={currentUser.email ?? ''}
          onSignOut={() => {
            if (firebaseAuth) void signOut(firebaseAuth);
          }}
        />

        {statusBanner && (
          <div
            role="status"
            className="px-4 sm:px-6 lg:px-8 py-2.5 bg-zinc-900 text-white text-xs flex items-center justify-between gap-4"
          >
            <span>{statusBanner}</span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="text-zinc-300 hover:text-white underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-[1440px] w-full">
          {activeSection === 'overview' && (
            <OverviewView
              data={data}
              onNavigate={setActiveSection}
              onOpenEnquiry={(enquiryId) => {
                setSelectedEnquiryId(enquiryId);
                setActiveSection('enquiries');
              }}
            />
          )}

          {activeSection === 'missed-calls' && (
            <MissedCallsView
              calls={data.calls}
              onOpenMacroDroidGuide={() => setActiveSection('devices')}
              onSendManualTemplate={handleSendManualTemplate}
              onRecordConsent={async (phoneNumber, callerName) => {
                await handleSaveConsent({
                  phoneNumber,
                  patientName: callerName,
                  status: 'opted_in',
                  source: 'front_desk_registration',
                  notes: 'Documented by reception staff from Missed Calls log.',
                });
              }}
            />
          )}

          {activeSection === 'enquiries' && (
            <EnquiriesView
              enquiries={data.enquiries}
              initialSelectedId={selectedEnquiryId}
              onClearInitialSelected={() => setSelectedEnquiryId(null)}
              onUpdateEnquiry={handleUpdateEnquiry}
              onOpenConversation={(convId) => {
                setSelectedConversationId(convId);
                setActiveSection('conversations');
              }}
            />
          )}

          {activeSection === 'conversations' && (
            <ConversationsView
              conversations={data.conversations}
              messages={data.messages}
              initialConversationId={selectedConversationId}
              onClearInitialConversation={() => setSelectedConversationId(null)}
            />
          )}

          {activeSection === 'message-logs' && (
            <MessageLogsView
              messages={data.messages}
              consentRecords={data.consentRecords}
              onSaveConsent={handleSaveConsent}
            />
          )}

          {activeSection === 'schedule' && (
            <ScheduleView
              settings={data.settings}
              system={data.system}
              onSaveSchedule={handleSaveSchedule}
            />
          )}

          {activeSection === 'devices' && (
            <DeviceStatusView devices={data.devices} system={data.system} />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              settings={data.settings}
              system={data.system}
              onSaveSettings={handleSaveSettings}
            />
          )}
        </main>
      </div>
    </div>
  );
}
