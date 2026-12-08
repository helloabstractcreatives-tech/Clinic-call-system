import { LogOut, Menu, Smartphone } from 'lucide-react';
import type { NavSection, SystemRuntimeStatus } from '../types/clinic';

interface TopBarProps {
  activeSection: NavSection;
  system: SystemRuntimeStatus;
  onOpenMobileNav: () => void;
  onOpenMacroDroidGuide: () => void;
  userEmail: string;
  onSignOut: () => void;
}

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Overview',
  'missed-calls': 'Missed Calls',
  enquiries: 'Patient Enquiries',
  conversations: 'Conversations',
  'message-logs': 'WhatsApp Message Logs',
  schedule: 'Clinic Schedule',
  devices: 'MacroDroid',
  settings: 'Settings',
};

export function TopBar({
  activeSection,
  system,
  onOpenMobileNav,
  onOpenMacroDroidGuide,
  userEmail,
  onSignOut,
}: TopBarProps) {
  const allReady =
    system.whatsappCredentialsConfigured &&
    system.whatsappWebhookConfigured &&
    system.macrodroidSecretConfigured &&
    system.firebaseConnected;

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-zinc-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 text-zinc-700 hover:text-zinc-950 transition-colors shrink-0 cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-zinc-500 whitespace-nowrap">
            Tanvi Call Assistant
          </span>
          <span className="hidden sm:inline text-zinc-300" aria-hidden="true">
            /
          </span>
          <h1 className="font-semibold text-zinc-950 truncate">
            {SECTION_LABELS[activeSection]}
          </h1>
        </div>
      </div>

      <div className="hidden md:flex items-center gap-2 text-xs text-zinc-500 whitespace-nowrap shrink-0">
        <span className={`font-medium ${allReady ? 'text-emerald-700' : 'text-amber-700'}`}>
          {allReady ? 'Live Integration Active' : 'Server Configuration Required'}
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums text-zinc-600">{system.currentKolkataTime}</span>
      </div>

      <div className="shrink-0 flex items-center gap-2">
        <span className="hidden xl:block max-w-48 truncate text-[11px] text-zinc-500">{userEmail}</span>
        <button
          type="button"
          onClick={onOpenMacroDroidGuide}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>MacroDroid Setup</span>
        </button>
        <button
          type="button"
          onClick={onSignOut}
          aria-label="Sign out"
          title="Sign out"
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Sign out</span>
        </button>
      </div>
    </header>
  );
}
