/**
 * Customizable pipeline stages for the Form CRM. Each channel has its own ordered list of stages
 * (label + colour). Users can add / rename / recolour / reorder / delete them. The per-contact stage
 * VALUE is stored server-side (the reserved "Stage" field, see forms.ts); the DEFINITIONS here are
 * kept per-channel in the browser for now (device-local — can be moved account-wide later).
 */
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';

import { CRM_STAGE_SLUG, type CrmContact } from '@/services/forms';

export type Stage = { key: string; label: string; color: string };

// A small, accessible palette users pick stage colours from.
export const STAGE_PALETTE = ['#6366F1', '#8B5CF6', '#3B82F6', '#14B8A6', '#10B981', '#F59E0B', '#F97316', '#EF4444', '#EC4899', '#6B7280'];

export const DEFAULT_STAGES: Stage[] = [
  { key: 'new', label: 'New', color: '#6366F1' },
  { key: 'contacted', label: 'Contacted', color: '#8B5CF6' },
  { key: 'qualified', label: 'Qualified', color: '#F59E0B' },
  { key: 'won', label: 'Won', color: '#10B981' },
  { key: 'lost', label: 'Lost', color: '#EF4444' },
];

const keyOf = (label: string) => label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || `s${Date.now().toString(36)}`;
const storeKey = (c: string | null) => `wacrm.stages.${c || 'x'}`;

const loadStages = (c: string | null): Stage[] => {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(storeKey(c));
      if (raw) { const arr = JSON.parse(raw); if (Array.isArray(arr) && arr.length) return arr.filter((s) => s && s.label).map((s) => ({ key: s.key || keyOf(s.label), label: String(s.label), color: s.color || STAGE_PALETTE[0] })); }
    }
  } catch { /* ignore */ }
  return DEFAULT_STAGES;
};
const saveStages = (c: string | null, stages: Stage[]) => {
  try { if (Platform.OS === 'web' && typeof localStorage !== 'undefined') localStorage.setItem(storeKey(c), JSON.stringify(stages)); } catch { /* ignore */ }
};

export function useStages(channelId: string | null) {
  const [stages, setStagesState] = useState<Stage[]>(() => loadStages(channelId));
  const save = useCallback((next: Stage[]) => { setStagesState(next); saveStages(channelId, next); }, [channelId]);
  const addStage = useCallback((label: string, color: string) => { const s = { key: keyOf(label), label: label.trim(), color }; save([...stages, s]); }, [stages, save]);
  const updateStage = useCallback((key: string, patch: Partial<Stage>) => save(stages.map((s) => (s.key === key ? { ...s, ...patch } : s))), [stages, save]);
  const removeStage = useCallback((key: string) => save(stages.filter((s) => s.key !== key)), [stages, save]);
  const moveStage = useCallback((key: string, dir: -1 | 1) => {
    const i = stages.findIndex((s) => s.key === key); if (i < 0) return;
    const j = i + dir; if (j < 0 || j >= stages.length) return;
    const next = [...stages]; [next[i], next[j]] = [next[j], next[i]]; save(next);
  }, [stages, save]);
  const reset = useCallback(() => save(DEFAULT_STAGES), [save]);
  return { stages, save, addStage, updateStage, removeStage, moveStage, reset };
}

export type StagesApi = ReturnType<typeof useStages>;

// The raw stage value stored on a contact (the reserved "Stage" field).
export const storedStageValue = (c: CrmContact): string => (c.fields?.[CRM_STAGE_SLUG]?.value || '').trim();

// Resolve a contact to one of the given stages. Falls back to the first stage, or — if the stored
// value matches no current stage (e.g. a deleted/renamed one) — shows it as-is in neutral grey.
export const resolveStage = (c: CrmContact, stages: Stage[]): Stage => {
  const raw = storedStageValue(c).toLowerCase();
  if (!raw) return stages[0] || DEFAULT_STAGES[0];
  const hit = stages.find((s) => s.key === raw || s.label.toLowerCase() === raw);
  if (hit) return hit;
  // Unknown stored stage (its definition was removed) — display it, neutral.
  return { key: raw, label: storedStageValue(c), color: '#6B7280' };
};
