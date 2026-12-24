import type { AuditRecord } from '@/types/domain';

export const GENESIS_AUDIT_HASH =
  '0000000000000000000000000000000000000000000000000000000000000000';

/**
 * Compute a deterministic SHA-256 hex digest using Web Crypto API.
 * Used in the Audit Explorer frontend demonstration to verify hash-chain links.
 */
export async function computeSha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback for environments without Web Crypto subtle
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(64, '0');
}

export function buildAuditPayloadString(fields: {
  sequence: number;
  timestamp: string;
  agentName: string;
  tool: string;
  action: string;
  decision: string;
  previousHash: string;
}): string {
  return [
    fields.sequence,
    fields.timestamp,
    fields.agentName,
    fields.tool,
    fields.action,
    fields.decision,
    fields.previousHash,
  ].join('|');
}

export interface AuditChainVerificationResult {
  verifiedRecords: AuditRecord[];
  valid: boolean;
  brokenSequence: number | null;
}

/**
 * Verify a sequential SHA-256 audit log. Any broken link or modified record
 * invalidates that record and all downstream dependent records in the chain.
 */
export async function verifyAuditRecordsChain(
  records: AuditRecord[]
): Promise<AuditChainVerificationResult> {
  let brokenSequence: number | null = null;
  let expectedPrev = GENESIS_AUDIT_HASH;
  const verifiedRecords: AuditRecord[] = [];

  for (const rec of records) {
    const payload = buildAuditPayloadString({
      sequence: rec.sequence,
      timestamp: rec.timestamp,
      agentName: rec.agentName,
      tool: rec.tool,
      action: rec.action,
      decision: rec.decision,
      previousHash: rec.previousHash,
    });
    const recomputed = await computeSha256Hex(payload);
    const contentMatches = recomputed === rec.currentHash;
    const linkMatches = rec.previousHash === expectedPrev;

    if ((!contentMatches || !linkMatches) && brokenSequence === null) {
      brokenSequence = rec.sequence;
    }

    verifiedRecords.push({
      ...rec,
      verificationStatus: brokenSequence === null ? 'VALID' : 'TAMPERED',
    });

    expectedPrev = recomputed;
  }

  return {
    verifiedRecords,
    valid: brokenSequence === null,
    brokenSequence,
  };
}

export function truncateHash(hash: string, lead = 10, tail = 6): string {
  if (hash.length <= lead + tail + 3) return hash;
  return `${hash.slice(0, lead)}...${hash.slice(-tail)}`;
}

export function formatUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
