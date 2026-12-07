import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Save, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import type { CouncilSettings } from '../types/invoice';
import { useToast } from '../components/ui/Toast';
import { SkeletonBox } from '../components/ui/Skeleton';

export function SettingsPage({ onSaved }: { onSaved?: () => void }) {
  const { addToast } = useToast();
  const [settings, setSettings] = useState<CouncilSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .getSettings()
      .then((res) => setSettings(res))
      .catch((err) => {
        addToast({
          variant: 'error',
          title: 'Failed to load settings',
          description: err instanceof Error ? err.message : 'Server error.',
        });
      })
      .finally(() => setLoading(false));
  }, [addToast]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const updated = await api.updateSettings(settings);
      setSettings(updated);
      onSaved?.();
      addToast({
        variant: 'success',
        title: 'Settings saved',
        description: 'Council validation rules and profile preferences updated.',
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Failed to save settings',
        description: err instanceof Error ? err.message : 'Server error.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="max-w-4xl space-y-5">
        <SkeletonBox className="h-7 w-48" />
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
          <SkeletonBox className="h-10 w-full" />
          <SkeletonBox className="h-10 w-full" />
          <SkeletonBox className="h-10 w-full" />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#0F172A]">Settings</h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Configure municipal organization identity, validation tolerances, and duplicate screening controls.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 self-start rounded-lg bg-[#172554] px-4 py-2 text-xs font-medium text-white shadow-subtle hover:bg-[#1E3A8A] disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save Settings
        </button>
      </div>

      {/* Organization & Officer Profile */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-subtle space-y-5">
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A]">Council Finance Identity</h3>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Appears on audit trails, approval records, and exported treasury summaries.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Council Name</label>
            <input
              type="text"
              value={settings.councilName}
              onChange={(e) => setSettings({ ...settings, councilName: e.target.value })}
              className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Department Name</label>
            <input
              type="text"
              value={settings.departmentName}
              onChange={(e) => setSettings({ ...settings, departmentName: e.target.value })}
              className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Default Currency</label>
            <select
              value={settings.defaultCurrency}
              onChange={(e) => setSettings({ ...settings, defaultCurrency: e.target.value })}
              className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            >
              <option value="USD">USD — US Dollar</option>
              <option value="AUD">AUD — Australian Dollar</option>
              <option value="GBP">GBP — British Pound</option>
              <option value="EUR">EUR — Euro</option>
              <option value="CAD">CAD — Canadian Dollar</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Fiscal Year Start</label>
            <select
              value={settings.fiscalYearStart}
              onChange={(e) => setSettings({ ...settings, fiscalYearStart: e.target.value })}
              className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            >
              <option value="January 1">January 1</option>
              <option value="April 1">April 1</option>
              <option value="July 1">July 1</option>
              <option value="October 1">October 1</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Active Finance Officer</label>
            <input
              type="text"
              value={settings.officerName}
              onChange={(e) => setSettings({ ...settings, officerName: e.target.value })}
              className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Officer Email</label>
            <input
              type="email"
              value={settings.officerEmail}
              onChange={(e) => setSettings({ ...settings, officerEmail: e.target.value })}
              className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Validation & Duplicate Controls */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-subtle space-y-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#172554]" />
          <h3 className="text-sm font-semibold text-[#0F172A]">Validation & Duplicate Controls</h3>
        </div>

        <div className="max-w-xs">
          <label className="block text-xs font-medium text-[#475569] mb-1">
            Rounding Tolerance Threshold ($)
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={settings.amountTolerance}
            onChange={(e) =>
              setSettings({ ...settings, amountTolerance: Number(e.target.value) })
            }
            className="h-9 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm font-mono tabular-nums text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
          />
          <p className="mt-1 text-[11px] text-[#64748B]">
            Variances exceeding this amount trigger a red total mismatch error.
          </p>
        </div>

        <div className="divide-y divide-[#E2E8F0] border-t border-[#E2E8F0] pt-2">
          {[
            {
              key: 'requirePurchaseOrder' as const,
              title: 'Require Purchase Order (PO) Number',
              desc: 'Mark missing Purchase Order numbers as missing/required across all council invoices.',
            },
            {
              key: 'strictDuplicateCheck' as const,
              title: 'Strict Cross-Invoice Duplicate Screening',
              desc: 'Flag matching vendor + identical grand total as a Possible Duplicate even when invoice numbers differ.',
            },
            {
              key: 'autoFlagMismatches' as const,
              title: 'Automatically Flag Math Discrepancies on Upload',
              desc: 'Route newly uploaded invoices with line-item or total errors directly to the Flagged queue.',
            },
            {
              key: 'emailNotifications' as const,
              title: 'Treasury Alert Digest',
              desc: 'Record high-priority alert notices for duplicate detections and flagged discrepancies.',
            },
          ].map((toggle) => (
            <label
              key={toggle.key}
              className="flex items-center justify-between gap-4 py-3.5 cursor-pointer"
            >
              <div>
                <p className="text-xs font-semibold text-[#0F172A]">{toggle.title}</p>
                <p className="text-xs text-[#64748B]">{toggle.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={settings[toggle.key]}
                onChange={(e) => setSettings({ ...settings, [toggle.key]: e.target.checked })}
                className="h-4 w-4 rounded border-[#CBD5E1] text-[#172554] focus:ring-[#2563EB]"
              />
            </label>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#475569]">
          <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" />
          <span>
            Changes immediately re-evaluate validation and duplicate rules across active invoices.
          </span>
        </div>
      </div>
    </form>
  );
}
