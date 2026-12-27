import { DesaSettings, IuranBulanan, Warga } from "./types";
import { formatMonthName, formatRupiah, getShortMonthName } from "./utils";

export interface UnpaidMonthItem {
  bulan: number;
  nominal: number;
}

export interface ResidentBillingSummary {
  warga: Warga;
  unpaidItems: UnpaidMonthItem[];
  totalAmount: number;
  normalizedPhone: string | null;
}

/**
 * Normalize Indonesian phone numbers (e.g., "0812-3456-7890", "+62 812...")
 * into WhatsApp-compatible international format ("6281234567890").
 */
export function normalizePhoneToWa(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;

  let normalized = digits;
  if (normalized.startsWith("0")) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith("8")) {
    normalized = `62${normalized}`;
  } else if (!normalized.startsWith("62")) {
    return null;
  }

  // Indonesian mobile numbers with 62 prefix are typically 11 to 15 digits
  if (normalized.length < 10 || normalized.length > 16) {
    return null;
  }

  return normalized;
}

/**
 * Determine the highest month index (1-12) considered due for a given year.
 * Mirrors the overdue logic in IuranRekapTable so counts always match.
 */
export function getMaxBulanTagihan(selectedYear: number, activeYear?: number): number {
  const now = new Date();
  const currentYear = activeYear || now.getFullYear();

  if (selectedYear > currentYear) return 0;
  if (selectedYear < currentYear) return 12;
  return now.getMonth() + 1;
}

/**
 * Collect unpaid dues months for a resident in a specific year.
 * Only residents with `status_iuran === "aktif"` are billed.
 */
export function getUnpaidMonthsForWarga(params: {
  warga: Warga;
  iuranList: IuranBulanan[];
  tahun: number;
  maxBulan: number;
  nominalDefault: number;
  specificBulan?: number;
}): UnpaidMonthItem[] {
  const { warga, iuranList, tahun, maxBulan, nominalDefault, specificBulan } = params;

  if (warga.status_iuran !== "aktif") return [];

  const targetMonths: number[] = specificBulan
    ? [specificBulan]
    : Array.from({ length: Math.max(0, maxBulan) }, (_, idx) => idx + 1);

  const unpaid: UnpaidMonthItem[] = [];

  for (const bulan of targetMonths) {
    const rec = iuranList.find(
      (i) => i.warga_id === warga.id && i.tahun === tahun && i.bulan === bulan
    );
    if (!rec || rec.status === "belum") {
      unpaid.push({
        bulan,
        nominal: rec?.nominal || nominalDefault,
      });
    }
  }

  return unpaid;
}

/**
 * Build summaries for all residents who currently have unpaid dues.
 */
export function getUnpaidResidentSummaries(params: {
  wargaList: Warga[];
  iuranList: IuranBulanan[];
  tahun: number;
  maxBulan: number;
  nominalDefault: number;
  specificBulan?: number;
}): ResidentBillingSummary[] {
  const { wargaList, iuranList, tahun, maxBulan, nominalDefault, specificBulan } = params;

  const summaries: ResidentBillingSummary[] = [];

  for (const warga of wargaList) {
    const unpaidItems = getUnpaidMonthsForWarga({
      warga,
      iuranList,
      tahun,
      maxBulan,
      nominalDefault,
      specificBulan,
    });

    if (unpaidItems.length === 0) continue;

    const totalAmount = unpaidItems.reduce((sum, item) => sum + item.nominal, 0);
    summaries.push({
      warga,
      unpaidItems,
      totalAmount,
      normalizedPhone: normalizePhoneToWa(warga.no_hp),
    });
  }

  return summaries;
}

/**
 * Generate a polite, structured Indonesian WhatsApp billing message.
 */
export function buildTagihanWaMessage(params: {
  warga: Warga;
  unpaidItems: UnpaidMonthItem[];
  tahun: number;
  settings: DesaSettings;
  paymentNote?: string;
  jenis?: "bulanan" | "sosial";
}): string {
  const { warga, unpaidItems, tahun, settings, paymentNote, jenis = "bulanan" } = params;
  const blok = warga.blok || warga.rt || "-";
  const totalAmount = unpaidItems.reduce((sum, item) => sum + item.nominal, 0);
  const labelIuran = jenis === "sosial" ? "iuran dana sosial" : "iuran kas bulanan";

  const monthLines = unpaidItems
    .map(
      (item) =>
        `• ${formatMonthName(item.bulan - 1)} ${tahun}: ${formatRupiah(item.nominal)}`
    )
    .join("\n");

  const lines = [
    `Assalamu'alaikum / Selamat pagi/siang,`,
    `Yth. Bapak/Ibu *${warga.nama}* (${blok}),`,
    ``,
    `Kami dari pengurus kas lingkungan *${settings.nama_desa}* izin mengingatkan tagihan ${labelIuran} tahun *${tahun}* yang belum tercatat lunas:`,
    ``,
    monthLines,
    ``,
    `*Total Tagihan (${unpaidItems.length} bulan): ${formatRupiah(totalAmount)}*`,
  ];

  if (paymentNote && paymentNote.trim()) {
    lines.push(``, `Info Pembayaran: ${paymentNote.trim()}`);
  }

  lines.push(
    ``,
    `Pembayaran dapat dilakukan melalui Bendahara (*${settings.bendahara}*) atau metode pembayaran lingkungan yang tersedia.`,
    `Apabila sudah melakukan pembayaran, mohon abaikan pesan ini atau kirimkan bukti pembayarannya. Terima kasih atas perhatian dan kerja samanya.`
  );

  return lines.join("\n");
}

/**
 * Build a WhatsApp Web / App URL (`https://wa.me/...`) with pre-filled text.
 */
export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string | null {
  const normalized = normalizePhoneToWa(phone);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export const WA_PAYMENT_NOTE_STORAGE_KEY = "vdp_wa_payment_note_v1";

export function getSavedWaPaymentNote(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(WA_PAYMENT_NOTE_STORAGE_KEY) || "";
}

export function saveWaPaymentNote(note: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(WA_PAYMENT_NOTE_STORAGE_KEY, note);
}

/**
 * Format unpaid months compactly for UI display (e.g. "Okt, Nov").
 */
export function formatShortMonthList(unpaidItems: UnpaidMonthItem[]): string {
  return unpaidItems.map((item) => getShortMonthName(item.bulan - 1)).join(", ");
}
