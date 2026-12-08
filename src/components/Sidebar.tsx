import {
  CalendarClock,
  ClipboardList,
  FileText,
  LayoutGrid,
  MessageSquare,
  PhoneMissed,
  Settings,
  Smartphone,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/clinic';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  openEnquiriesCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'missed-calls', label: 'Missed Calls', icon: PhoneMissed },
  { id: 'enquiries', label: 'Patient Enquiries', icon: ClipboardList },
  { id: 'conversations', label: 'Conversations', icon: MessageSquare },
  { id: 'message-logs', label: 'WhatsApp Message Logs', icon: FileText },
  { id: 'schedule', label: 'Clinic Schedule', icon: CalendarClock },
  { id: 'devices', label: 'MacroDroid & Device', icon: Smartphone },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelect,
  openEnquiriesCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-zinc-50 border-r border-zinc-200">
      <div className="flex h-16 items-center justify-between px-6 border-b border-zinc-200">
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-tight text-zinc-950 truncate">
            Tanvi Call Assistant
          </p>
          <p className="text-xs text-zinc-500 truncate">
            Tanvi Gastro &amp; Skin Clinic
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 -mr-2 text-zinc-500 hover:text-zinc-950 transition-colors"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm rounded-md transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-zinc-900 text-white font-medium'
                  : 'text-zinc-700 hover:bg-zinc-200/70 hover:text-zinc-950 font-normal'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'enquiries' && openEnquiriesCount > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive ? 'text-zinc-300' : 'text-zinc-500'
                  }`}
                >
                  {openEnquiriesCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-6 py-4 border-t border-zinc-200 text-xs text-zinc-500 space-y-1">
        <p className="font-medium text-zinc-800">Kurnool, Andhra Pradesh</p>
        <p>Mon–Sat Working · Sunday Closed</p>
        <p className="font-mono text-[11px] text-zinc-500">Timezone: Asia/Kolkata</p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-zinc-950/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
