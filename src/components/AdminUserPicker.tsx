import React, { useEffect, useMemo, useState } from 'react';
import { Check, Search, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export interface PickerUserItem {
  id: number;
  memberNumber: number | null;
  displayName: string;
  email: string;
  role: 'student' | 'admin';
  plan: 'free' | 'premium';
}

interface AdminUserPickerProps {
  selectedIds: number[];
  onChange: (nextIds: number[]) => void;
  disabled?: boolean;
  label?: string;
}

export function AdminUserPicker({
  selectedIds,
  onChange,
  disabled = false,
  label = 'Select Specific Users',
}: AdminUserPickerProps) {
  const { apiFetch } = useAuth();
  const [usersList, setUsersList] = useState<PickerUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<
    'all' | 'students' | 'free' | 'premium' | 'selected'
  >('all');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    apiFetch<{ users: PickerUserItem[] }>('/api/admin/users/picker')
      .then((res) => {
        if (active) setUsersList(res.users || []);
      })
      .catch((err) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load users list.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiFetch]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return usersList.filter((u) => {
      if (filterMode === 'students' && u.role !== 'student') return false;
      if (filterMode === 'free' && u.plan !== 'free') return false;
      if (filterMode === 'premium' && u.plan !== 'premium') return false;
      if (filterMode === 'selected' && !selectedSet.has(u.id)) return false;
      if (!q) return true;
      const memberStr = u.memberNumber ? `#${u.memberNumber}` : `#${u.id}`;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        memberStr.includes(q) ||
        String(u.memberNumber ?? u.id).includes(q)
      );
    });
  }, [filterMode, search, selectedSet, usersList]);

  const selectedUsers = useMemo(
    () => usersList.filter((u) => selectedSet.has(u.id)),
    [selectedSet, usersList]
  );

  const toggleUser = (userId: number) => {
    if (disabled) return;
    if (selectedSet.has(userId)) {
      onChange(selectedIds.filter((id) => id !== userId));
    } else {
      onChange([...selectedIds, userId]);
    }
  };

  const selectAllFiltered = () => {
    if (disabled) return;
    const next = new Set(selectedIds);
    for (const u of filteredUsers) {
      next.add(u.id);
    }
    onChange(Array.from(next));
  };

  const clearSelection = () => {
    if (disabled) return;
    onChange([]);
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            {label}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 text-[11px] font-mono font-semibold tabular-nums">
            {selectedIds.length} selected
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <button
            type="button"
            disabled={disabled || filteredUsers.length === 0}
            onClick={selectAllFiltered}
            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40"
          >
            Select Filtered ({filteredUsers.length})
          </button>
          {selectedIds.length > 0 && (
            <>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <button
                type="button"
                disabled={disabled}
                onClick={clearSelection}
                className="font-semibold text-rose-600 dark:text-rose-400 hover:underline disabled:opacity-40"
              >
                Clear All
              </button>
            </>
          )}
        </div>
      </div>

      {/* Selected user chips */}
      {selectedUsers.length > 0 && (
        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-0.5">
          {selectedUsers.map((u) => (
            <span
              key={u.id}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-[11px] text-blue-900 dark:text-blue-100"
            >
              <span className="font-mono text-blue-600 dark:text-blue-300">
                #{u.memberNumber ?? u.id}
              </span>
              <span className="font-medium truncate max-w-[140px]">{u.displayName}</span>
              <span className="text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                ({u.email})
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => toggleUser(u.id)}
                aria-label={`Remove ${u.displayName}`}
                className="text-blue-500 hover:text-rose-600 dark:hover:text-rose-400"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            disabled={disabled}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or #member..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
          />
        </div>
        <select
          value={filterMode}
          disabled={disabled}
          onChange={(e) =>
            setFilterMode(
              e.target.value as 'all' | 'students' | 'free' | 'premium' | 'selected'
            )
          }
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
        >
          <option value="all">All Active ({usersList.length})</option>
          <option value="students">Students Only</option>
          <option value="free">Free Plan</option>
          <option value="premium">Pro Plan</option>
          <option value="selected">Selected ({selectedIds.length})</option>
        </select>
      </div>

      {/* Scrollable user list */}
      {loadError ? (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          {loadError}
        </div>
      ) : loading ? (
        <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
          Loading active users...
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
          No matching users found.
        </div>
      ) : (
        <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
          {filteredUsers.map((u) => {
            const checked = selectedSet.has(u.id);
            return (
              <button
                key={u.id}
                type="button"
                disabled={disabled}
                onClick={() => toggleUser(u.id)}
                className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                  checked
                    ? 'bg-blue-50/70 dark:bg-blue-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                      checked
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950'
                    }`}
                  >
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      <span className="font-mono text-slate-400 mr-1.5 tabular-nums">
                        #{u.memberNumber ?? u.id}
                      </span>
                      {u.displayName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {u.email}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                      u.role === 'admin'
                        ? 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {u.role}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                      u.plan === 'premium'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {u.plan === 'premium' ? 'PRO' : 'FREE'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
