import { Menu, PhoneForwarded } from 'lucide-react';
import type { NavSection, SystemRuntimeStatus } from '../types/clinic';

interface TopBarProps {
  activeSection: NavSection;
  system: SystemRuntimeStatus;
  onOpenMobileNav: () => void;
  onOpenTestCall: () => void;
}

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Overview',
  'missed-calls': 'Missed Calls',
  enquiries: 'Patient Enquiries',
  conversations: 'Conversations',
  'message-logs': 'WhatsApp Message Logs',
  schedule: 'Clinic Schedule',
  devices: 'Device Status',
  settings: 'Settings',
};

export function TopBar({
  activeSection,
  system,
  onOpenMobileNav,
  onOpenTestCall,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-zinc-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 text-zinc-700 hover:text-zinc-950 transition-colors shrink-0"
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
        <span className="font-medium text-amber-700">
          {system.mode === 'demo_test' ? 'Demo Data · Test Mode' : 'Live Mode'}
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums text-zinc-600">{system.currentKolkataTime}</span>
      </div>

      <div className="shrink-0">
        <button
          type="button"
          onClick={onOpenTestCall}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <PhoneForwarded className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Test Missed Call</span>
        </button>
      </div>
    </header>
  );
}
