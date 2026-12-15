import type { AgentStatus, AgentStatusKind } from '../../ai/types.js';
import type { BadgeVariant } from '../overlays/badge/badge.class.js';

/** Optional presentation metadata for application-defined agent lifecycle states. */
export interface AgentStatusPresentation extends AgentStatus {
  /** Caller-visible label. An explicitly empty label is preserved. */
  label?: string;
  /** Badge presentation for this state. Invalid runtime values fall back to the component map. */
  variant?: BadgeVariant;
  /** Whether this state counts as complete. Defaults to the built-in terminal-state map. */
  terminal?: boolean;
  /** Whether this state represents active work. Defaults to the built-in active-state map. */
  active?: boolean;
}

/** Compact lifecycle kinds remain accepted alongside the extensible presentation object. */
export type AgentStatusValue = AgentStatusKind | AgentStatusPresentation;

const BADGE_VARIANTS = new Set<BadgeVariant>([
  'neutral',
  'brand',
  'primary',
  'success',
  'warning',
  'danger',
]);

export function isBadgeVariant(value: unknown): value is BadgeVariant {
  return typeof value === 'string' && BADGE_VARIANTS.has(value as BadgeVariant);
}

export function agentStatusKind(status: AgentStatusValue): AgentStatusKind {
  if (typeof status === 'string') return status;
  return status !== null
    && typeof status === 'object'
    && typeof status.kind === 'string'
    ? status.kind
    : 'idle';
}

export function agentStatusLabel(status: AgentStatusValue): string | undefined {
  return status !== null && typeof status === 'object' && typeof status.label === 'string'
    ? status.label
    : undefined;
}

export function agentStatusMessage(status: AgentStatusValue): string | undefined {
  return status !== null && typeof status === 'object' && typeof status.message === 'string'
    ? status.message
    : undefined;
}

export function agentStatusVariant(
  status: AgentStatusValue,
  fallback: BadgeVariant,
): BadgeVariant {
  const variant = status !== null && typeof status === 'object' ? status.variant : undefined;
  return isBadgeVariant(variant) ? variant : fallback;
}

export function isAgentStatusTerminal(status: AgentStatusValue): boolean {
  if (status !== null && typeof status === 'object' && typeof status.terminal === 'boolean') return status.terminal;
  const kind = agentStatusKind(status);
  return kind === 'done' || kind === 'error' || kind === 'cancelled';
}

export function isAgentStatusActive(status: AgentStatusValue): boolean {
  if (status !== null && typeof status === 'object' && typeof status.active === 'boolean') return status.active;
  const kind = agentStatusKind(status);
  return kind === 'running' || kind === 'collecting';
}
