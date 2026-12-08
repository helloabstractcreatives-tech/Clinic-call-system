import { useEffect, useState } from 'react';
import type { ClinicSettings, DaySchedule, SystemRuntimeStatus } from '../types/clinic';

interface ScheduleViewProps {
  settings: ClinicSettings;
  system: SystemRuntimeStatus;
  onSaveSchedule: (schedule: DaySchedule[]) => Promise<void>;
}

export function ScheduleView({ settings, system, onSaveSchedule }: ScheduleViewProps) {
  const [draft, setDraft] = useState<DaySchedule[]>(settings.schedule);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraft(settings.schedule);
  }, [settings.schedule]);

  function updateDay(index: number, patch: Partial<DaySchedule>) {
    setDraft((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (item.day === 'Sunday') {
          return { ...item, isOpen: false, openTime: '', closeTime: '' };
        }
        return { ...item, ...patch };
      })
    );
  }

  async function handleSave() {
    setSaving(true);
    setSavedNotice(null);
    try {
      await onSaveSchedule(draft);
      setSavedNotice('Clinic schedule saved for Asia/Kolkata.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <h2 className="text-xl font-semibold text-zinc-950">Clinic Schedule (Asia/Kolkata)</h2>
          <p className="text-xs text-zinc-500 mt-1">
            Tanvi Gastro &amp; Skin Clinic operates Monday to Saturday and is closed on Sundays. Configure exact weekday opening and closing hours here once finalized.
          </p>
        </div>

        <div className="text-xs text-zinc-600 sm:text-right">
          <p className="font-mono tabular-nums text-zinc-900">{system.currentKolkataTime}</p>
          <p>
            Active Routing:{' '}
            <strong className="font-medium text-zinc-900">
              {system.isCurrentlySunday
                ? 'Scenario 1 — Sunday Closed'
                : 'Scenario 2 — Monday–Saturday Missed Call'}
            </strong>
          </p>
        </div>
      </div>

      <div className="border border-zinc-200 rounded-lg bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                <th className="py-3 px-5">Day</th>
                <th className="py-3 px-4">Clinic Status</th>
                <th className="py-3 px-4">Opening Hour (IST)</th>
                <th className="py-3 px-4">Closing Hour (IST)</th>
                <th className="py-3 px-5">Routing Policy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-sm">
              {draft.map((day, idx) => {
                const isSunday = day.day === 'Sunday';
                return (
                  <tr key={day.day} className={isSunday ? 'bg-zinc-50/70' : 'hover:bg-zinc-50/40'}>
                    <td className="py-3.5 px-5 font-medium text-zinc-950 whitespace-nowrap">
                      {day.day}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {isSunday ? (
                        <span className="text-xs font-medium text-red-700">Closed (Sunday Lock)</span>
                      ) : (
                        <label className="inline-flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={day.isOpen}
                            onChange={(e) => updateDay(idx, { isOpen: e.target.checked })}
                            className="h-4 w-4 rounded border-zinc-300 accent-zinc-900"
                          />
                          <span>{day.isOpen ? 'Working Day' : 'Closed'}</span>
                        </label>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {isSunday ? (
                        <span className="text-xs text-zinc-400">—</span>
                      ) : (
                        <input
                          type="time"
                          aria-label={`${day.day} opening hour`}
                          disabled={!day.isOpen}
                          value={day.openTime}
                          onChange={(e) => updateDay(idx, { openTime: e.target.value })}
                          className="px-2.5 py-1.5 text-xs font-mono tabular-nums border border-zinc-300 rounded-md disabled:bg-zinc-100 disabled:text-zinc-400"
                        />
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {isSunday ? (
                        <span className="text-xs text-zinc-400">—</span>
                      ) : (
                        <input
                          type="time"
                          aria-label={`${day.day} closing hour`}
                          disabled={!day.isOpen}
                          value={day.closeTime}
                          onChange={(e) => updateDay(idx, { closeTime: e.target.value })}
                          className="px-2.5 py-1.5 text-xs font-mono tabular-nums border border-zinc-300 rounded-md disabled:bg-zinc-100 disabled:text-zinc-400"
                        />
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-xs text-zinc-500">
                      {isSunday
                        ? 'Sends Sunday closed template & queues callback for Monday'
                        : !day.openTime || !day.closeTime
                          ? 'Exact hours pending confirmation — weekday missed-call flow active'
                          : `Configured ${day.openTime}–${day.closeTime} IST`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-4 border-t border-zinc-200 bg-zinc-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-zinc-600">
            {savedNotice ? (
              <span className="text-emerald-700 font-medium">{savedNotice}</span>
            ) : (
              <span>All automated day checks execute strictly in Asia/Kolkata server-side.</span>
            )}
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 rounded-md disabled:opacity-50 whitespace-nowrap self-start sm:self-auto cursor-pointer"
          >
            {saving ? 'Saving Schedule...' : 'Save Clinic Schedule'}
          </button>
        </div>
      </div>
    </div>
  );
}
