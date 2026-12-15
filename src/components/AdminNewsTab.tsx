import React, { useCallback, useEffect, useState } from 'react';
import {
  Eye,
  Megaphone,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  NewsAnnouncementDTO,
  NewsCategory,
  NewsCtaRoute,
  NewsTargetAudience,
} from '../lib/newsTypes.ts';
import { normalizeDiscountCode } from '../lib/discountCodes.ts';
import { AdminUserPicker } from './AdminUserPicker.tsx';

export interface AdminNewsDiscountOption {
  id: number;
  code: string;
  description: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  isActive: boolean;
}

interface AdminNewsTabProps {
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
  discountCodes: AdminNewsDiscountOption[];
  onNotice: (msg: string) => void;
  onError: (msg: string | null) => void;
}

const CATEGORY_OPTIONS: Array<{ value: NewsCategory; label: string }> = [
  { value: 'promo', label: 'Promo / Discount' },
  { value: 'news', label: 'News' },
  { value: 'update', label: 'Platform Update' },
  { value: 'alert', label: 'Important Alert' },
];

const AUDIENCE_OPTIONS: Array<{ value: NewsTargetAudience; label: string }> = [
  { value: 'all', label: 'All Users' },
  { value: 'new_users', label: 'New Users (≤ 7 days)' },
  { value: 'free_users', label: 'Free Plan Users' },
  { value: 'premium_users', label: 'Pro Subscribers' },
  { value: 'specific_users', label: 'Specific Users (Select Accounts)' },
];

const CTA_ROUTE_OPTIONS: Array<{ value: NewsCtaRoute; label: string }> = [
  { value: 'none', label: 'No Button' },
  { value: 'subscribe', label: 'Subscribe / Checkout Page' },
  { value: 'question-bank', label: 'Question Bank' },
  { value: 'rush', label: 'FLASH Mode' },
  { value: 'tests', label: 'Full-Length Practice Tests' },
  { value: 'planner', label: 'Study Planner' },
  { value: 'referral', label: 'Referral Program' },
  { value: 'settings', label: 'Account Settings' },
];

function toDatetimeLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function getNewsStatusInfo(item: NewsAnnouncementDTO): { label: string; className: string } {
  if (!item.isActive) {
    return {
      label: 'Paused',
      className: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    };
  }
  const now = Date.now();
  if (item.startsAt && new Date(item.startsAt).getTime() > now) {
    return {
      label: 'Scheduled',
      className: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
    };
  }
  if (item.expiresAt && new Date(item.expiresAt).getTime() < now) {
    return {
      label: 'Expired',
      className: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    };
  }
  return {
    label: 'Live',
    className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  };
}

export function AdminNewsTab({
  apiFetch,
  discountCodes,
  onNotice,
  onError,
}: AdminNewsTabProps) {
  const [items, setItems] = useState<NewsAnnouncementDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [badgeLabel, setBadgeLabel] = useState('Promo');
  const [category, setCategory] = useState<NewsCategory>('promo');
  const [promoCode, setPromoCode] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaRoute, setCtaRoute] = useState<NewsCtaRoute>('none');
  const [targetAudience, setTargetAudience] = useState<NewsTargetAudience>('all');
  const [targetUserIds, setTargetUserIds] = useState<number[]>([]);
  const [showToGuests, setShowToGuests] = useState(true);
  const [showAsPopup, setShowAsPopup] = useState(true);
  const [showOnce, setShowOnce] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const loadNews = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ news: NewsAnnouncementDTO[] }>('/api/admin/news');
      setItems(res.news || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load news & promotional popups.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, onError]);

  useEffect(() => {
    void loadNews();
  }, [loadNews]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setBody('');
    setBadgeLabel('Promo');
    setCategory('promo');
    setPromoCode('');
    setCtaLabel('');
    setCtaRoute('none');
    setTargetAudience('all');
    setTargetUserIds([]);
    setShowToGuests(true);
    setShowAsPopup(true);
    setShowOnce(true);
    setIsActive(true);
    setStartsAt('');
    setExpiresAt('');
  };

  const applyNewUser50Preset = () => {
    const fiftyPercentCode =
      discountCodes.find(
        (dc) => dc.isActive && dc.discountType === 'percent' && dc.discountValue === 50
      )?.code ||
      discountCodes.find((dc) => dc.isActive)?.code ||
      'WELCOME50';

    setEditingId(null);
    setTitle('50% Off SatlyPrep Pro for New Students');
    setBadgeLabel('50% OFF');
    setCategory('promo');
    setBody(
      'Welcome to SatlyPrep! Use your exclusive new-student code below at checkout to unlock unlimited Digital SAT questions, step-by-step explanations, and adaptive tests at 50% off.'
    );
    setPromoCode(fiftyPercentCode);
    setCtaLabel('Claim 50% Off');
    setCtaRoute('subscribe');
    setTargetAudience('new_users');
    setTargetUserIds([]);
    setShowToGuests(true);
    setShowAsPopup(true);
    setShowOnce(true);
    setIsActive(true);
  };

  const applyUpdatePreset = () => {
    setEditingId(null);
    setTitle('New Digital SAT Practice Questions Live');
    setBadgeLabel('NEW');
    setCategory('update');
    setBody(
      'We just published fresh SAT-style Reading & Writing and Math problems with full step-by-step explanations.'
    );
    setPromoCode('');
    setCtaLabel('Open Question Bank');
    setCtaRoute('question-bank');
    setTargetAudience('all');
    setTargetUserIds([]);
    setShowToGuests(false);
    setShowAsPopup(true);
    setShowOnce(true);
    setIsActive(true);
  };

  const startEditing = (item: NewsAnnouncementDTO) => {
    setEditingId(item.id);
    setTitle(item.title);
    setBody(item.body);
    setBadgeLabel(item.badgeLabel);
    setCategory(item.category);
    setPromoCode(item.promoCode || '');
    setCtaLabel(item.ctaLabel || '');
    setCtaRoute(item.ctaRoute);
    setTargetAudience(item.targetAudience);
    setTargetUserIds(Array.isArray(item.targetUserIds) ? [...item.targetUserIds] : []);
    setShowToGuests(item.targetAudience === 'specific_users' ? false : item.showToGuests);
    setShowAsPopup(item.showAsPopup);
    setShowOnce(item.showOnce);
    setIsActive(item.isActive);
    setStartsAt(toDatetimeLocalInput(item.startsAt));
    setExpiresAt(toDatetimeLocalInput(item.expiresAt));
  };

  const previewPopupItem = (item: NewsAnnouncementDTO) => {
    window.dispatchEvent(new CustomEvent('satly:preview-news', { detail: { item } }));
  };

  const handlePreviewDraft = () => {
    const cleanCode = promoCode.trim() ? normalizeDiscountCode(promoCode) : null;
    previewPopupItem({
      id: editingId ?? -1,
      title: title.trim() || '50% Off SatlyPrep Pro',
      body:
        body.trim() ||
        'Preview of how your promotional announcement or discount code popup will look to students.',
      badgeLabel: badgeLabel.trim() || 'Promo',
      category,
      promoCode: cleanCode,
      ctaLabel: ctaLabel.trim() || (ctaRoute !== 'none' ? 'Learn More' : null),
      ctaRoute,
      targetAudience,
      targetUserIds: targetAudience === 'specific_users' ? targetUserIds : [],
      showToGuests: targetAudience === 'specific_users' ? false : showToGuests,
      showAsPopup: true,
      showOnce,
      isActive,
      startsAt: startsAt ? new Date(startsAt).toISOString() : null,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    if (!title.trim()) {
      onError('Please enter a headline title for the announcement.');
      return;
    }
    if (targetAudience === 'specific_users' && targetUserIds.length === 0) {
      onError('Please select at least one user for a specific-users pop-out or announcement.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        body: body.trim(),
        badgeLabel: badgeLabel.trim() || 'News',
        category,
        promoCode: promoCode.trim() ? normalizeDiscountCode(promoCode) : null,
        ctaLabel: ctaLabel.trim() || null,
        ctaRoute,
        targetAudience,
        targetUserIds: targetAudience === 'specific_users' ? targetUserIds : [],
        showToGuests: targetAudience === 'specific_users' ? false : showToGuests,
        showAsPopup,
        showOnce,
        isActive,
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      };

      if (editingId) {
        await apiFetch(`/api/admin/news/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onNotice('Announcement updated.');
      } else {
        await apiFetch('/api/admin/news', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotice('Announcement published.');
      }
      resetForm();
      await loadNews();
      window.dispatchEvent(new CustomEvent('satly:news-updated'));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save announcement.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: NewsAnnouncementDTO) => {
    onError(null);
    try {
      await apiFetch(`/api/admin/news/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      onNotice(item.isActive ? 'Announcement paused.' : 'Announcement activated.');
      await loadNews();
      window.dispatchEvent(new CustomEvent('satly:news-updated'));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to toggle announcement.');
    }
  };

  const handleDelete = async (id: number) => {
    onError(null);
    try {
      await apiFetch(`/api/admin/news/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      if (editingId === id) resetForm();
      onNotice('Announcement deleted.');
      await loadNews();
      window.dispatchEvent(new CustomEvent('satly:news-updated'));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete announcement.');
    }
  };

  const hasMatchingDiscountCode =
    !promoCode.trim() ||
    discountCodes.some(
      (dc) => dc.code.toUpperCase() === normalizeDiscountCode(promoCode) && dc.isActive
    );

  return (
    <div className="space-y-6">
      {/* Create / Edit Card */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>
                {editingId ? 'Edit News or Promotional Pop-Up' : 'Create News or Promotional Pop-Up'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Publish dashboard news cards and targeted pop-up offers (such as a 50% welcome promo code for new users).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={applyNewUser50Preset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>50% Off New Users Preset</span>
            </button>
            <button
              type="button"
              onClick={applyUpdatePreset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <span>Platform Update Preset</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Headline Title
            </label>
            <input
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., 50% Off SatlyPrep Pro for New Students"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Badge Label
            </label>
            <input
              type="text"
              maxLength={40}
              value={badgeLabel}
              onChange={(e) => setBadgeLabel(e.target.value)}
              placeholder="e.g., 50% OFF"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as NewsCategory)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Message Body
          </label>
          <textarea
            rows={3}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Describe the offer, announcement, or update..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4 space-y-1.5">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Promo / Discount Code (Optional)
            </label>
            <input
              type="text"
              maxLength={40}
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              placeholder="e.g., WELCOME50"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono uppercase"
            />
            {discountCodes.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) setPromoCode(e.target.value);
                }}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-600 dark:text-slate-300"
              >
                <option value="">Quick-fill from existing Discount Codes...</option>
                {discountCodes.map((dc) => (
                  <option key={dc.id} value={dc.code}>
                    {dc.code} ({dc.discountType === 'percent' ? `${dc.discountValue}%` : `${dc.discountValue} EGP`}
                    {dc.isActive ? '' : ' — Paused'})
                  </option>
                ))}
              </select>
            )}
            {!hasMatchingDiscountCode && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Note: Code <span className="font-mono font-semibold">{normalizeDiscountCode(promoCode)}</span> is not an active code under Pricing &amp; Codes yet.
              </p>
            )}
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Target Audience
            </label>
            <select
              value={targetAudience}
              onChange={(e) => {
                const next = e.target.value as NewsTargetAudience;
                setTargetAudience(next);
                if (next === 'specific_users') {
                  setShowToGuests(false);
                }
              }}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              {AUDIENCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {targetAudience === 'specific_users'
                ? 'Only the selected signed-in users below will see this announcement or pop-out.'
                : '“New Users” targets non-Pro accounts created within the last 7 days.'}
            </p>
          </div>

          <div className="md:col-span-4 grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                CTA Button Text
              </label>
              <input
                type="text"
                maxLength={60}
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                placeholder="Claim 50% Off"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                CTA Destination
              </label>
              <select
                value={ctaRoute}
                onChange={(e) => setCtaRoute(e.target.value as NewsCtaRoute)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {CTA_ROUTE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {targetAudience === 'specific_users' && (
          <AdminUserPicker
            selectedIds={targetUserIds}
            onChange={setTargetUserIds}
            disabled={saving}
            label="Pop-Out & News Recipients"
          />
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Starts At (Optional Schedule)
            </label>
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Expires At (Optional)
            </label>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-200">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showAsPopup}
                onChange={(e) => setShowAsPopup(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Show as Pop-Up</span>
            </label>
            <label
              className={`inline-flex items-center gap-2 ${
                targetAudience === 'specific_users'
                  ? 'opacity-50 cursor-not-allowed'
                  : 'cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                disabled={targetAudience === 'specific_users'}
                checked={targetAudience === 'specific_users' ? false : showToGuests}
                onChange={(e) => setShowToGuests(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>
                Show to Guests
                {targetAudience === 'specific_users' ? ' (Disabled for specific users)' : ''}
              </span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showOnce}
                onChange={(e) => setShowOnce(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Show Once per User</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Active Immediately</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePreviewDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Preview Pop-Up</span>
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>
                {saving
                  ? 'Saving...'
                  : editingId
                  ? 'Save Changes'
                  : 'Publish Announcement'}
              </span>
            </button>
          </div>
        </div>
      </form>

      {/* Existing Announcements List */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
            Published &amp; Scheduled Announcements ({items.length})
          </h3>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
            Loading announcements...
          </p>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center">
            <Megaphone className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No announcements created yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Click &ldquo;50% Off New Users Preset&rdquo; above or create a custom news popup.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const status = getNewsStatusInfo(item);
              const audienceLabel =
                item.targetAudience === 'specific_users'
                  ? `Specific Users (${item.targetUserIds?.length ?? item.targetUsers?.length ?? 0})`
                  : AUDIENCE_OPTIONS.find((a) => a.value === item.targetAudience)?.label ||
                    item.targetAudience;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${status.className}`}
                      >
                        {status.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                        {item.badgeLabel}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-200/70 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {audienceLabel}
                      </span>
                      {item.showAsPopup && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                          Pop-Up
                        </span>
                      )}
                      {item.showToGuests && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-200/70 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          Guests Visible
                        </span>
                      )}
                      {item.promoCode && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          <Tag className="h-3 w-3" />
                          {item.promoCode}
                        </span>
                      )}
                    </div>

                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </h4>
                    {item.body && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {item.body}
                      </p>
                    )}
                    {item.targetAudience === 'specific_users' &&
                      item.targetUsers &&
                      item.targetUsers.length > 0 && (
                        <p className="text-[11px] text-blue-700 dark:text-blue-300 truncate">
                          Recipients:{' '}
                          {item.targetUsers
                            .slice(0, 4)
                            .map((u) => `${u.displayName} (${u.email})`)
                            .join(', ')}
                          {item.targetUsers.length > 4
                            ? ` +${item.targetUsers.length - 4} more`
                            : ''}
                        </p>
                      )}

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5 tabular-nums">
                      <span>Dismissed: {item.dismissalCount ?? 0}</span>
                      {item.ctaRoute !== 'none' && (
                        <span>
                          CTA: {item.ctaLabel || 'Open'} → #{item.ctaRoute}
                        </span>
                      )}
                      {item.expiresAt && (
                        <span>Expires: {new Date(item.expiresAt).toLocaleString()}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => previewPopupItem(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditing(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                    >
                      {item.isActive ? (
                        <>
                          <PauseCircle className="h-3.5 w-3.5 text-amber-500" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <PlayCircle className="h-3.5 w-3.5 text-emerald-500" />
                          <span>Activate</span>
                        </>
                      )}
                    </button>
                    {confirmDeleteId === item.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
