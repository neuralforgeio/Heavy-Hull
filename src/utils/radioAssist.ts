import type { AiOrder } from '../types/game';

/**
 * Menentukan sisi pendampingan AI-USS saat pemain melaporkan darurat
 * (kebocoran lambung / mesin bermasalah).
 * - Jika pemain menyebut "kanan"/"starboard" atau "kiri"/"port" secara eksplisit, ikuti pesan tersebut.
 * - Jika tidak disebut, PERTAHANKAN posisi kawal yang sedang aktif (`escort_starboard`,
 *   `escort_port`, atau `escort_ahead`) — tidak pernah memaksa pindah ke sisi kiri!
 */
export function resolveAssistSide(rawText: string, currentOrder: AiOrder): Exclude<AiOrder, 'patrol' | 'keep_clear'> {
  const s = rawText.toLowerCase();
  if (s.includes('kanan') || s.includes('starboard')) return 'escort_starboard';
  if (s.includes('kiri') || s.includes('port')) return 'escort_port';
  if (s.includes('depan') || s.includes('haluan')) return 'escort_ahead';

  if (
    currentOrder === 'escort_starboard' ||
    currentOrder === 'escort_port' ||
    currentOrder === 'escort_ahead'
  ) {
    return currentOrder;
  }
  return 'escort_starboard';
}

export function describeAssistSideId(side: Exclude<AiOrder, 'patrol' | 'keep_clear'>): string {
  if (side === 'escort_starboard') return 'di sisi kanan';
  if (side === 'escort_ahead') return 'di depan haluan';
  return 'di sisi kiri';
}
