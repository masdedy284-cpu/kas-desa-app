"use client";

import React, { useMemo, useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useStore } from "@/lib/store";
import { Warga } from "@/lib/types";
import { formatMonthName, formatRupiah } from "@/lib/utils";
import {
  ResidentBillingSummary,
  buildTagihanWaMessage,
  buildWhatsAppUrl,
  formatShortMonthList,
  getMaxBulanTagihan,
  getSavedWaPaymentNote,
  getUnpaidResidentSummaries,
  saveWaPaymentNote,
} from "@/lib/whatsapp";
import {
  MessageCircle,
  Send,
  Copy,
  Check,
  Search,
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Eye,
  RotateCcw,
} from "lucide-react";

interface TagihanWaModalProps {
  isOpen: boolean;
  onClose: () => void;
  tahun: number;
  wargaScope: Warga[];
  scopeLabel?: string;
  jenis?: "bulanan" | "sosial";
}

export function TagihanWaModal({
  isOpen,
  onClose,
  tahun,
  wargaScope,
  scopeLabel,
  jenis = "bulanan",
}: TagihanWaModalProps) {
  const { iuranList, iuranSosialList, settings } = useStore();
  const isSosial = jenis === "sosial";
  const activeIuranList = isSosial ? iuranSosialList : iuranList;
  const defaultNominal = isSosial
    ? settings.nominal_iuran_sosial || 5000
    : settings.nominal_iuran_bulanan;

  const maxBulanDefault = getMaxBulanTagihan(tahun, settings.tahun_aktif);
  const [modeBulan, setModeBulan] = useState<"semua" | number>("semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [paymentNote, setPaymentNote] = useState<string>(() => getSavedWaPaymentNote());
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedGroupSummary, setCopiedGroupSummary] = useState(false);
  const [previewWargaId, setPreviewWargaId] = useState<string | null>(null);

  const handlePaymentNoteChange = (val: string) => {
    setPaymentNote(val);
    saveWaPaymentNote(val);
  };

  const summaries = useMemo(() => {
    const specificBulan = typeof modeBulan === "number" ? modeBulan : undefined;
    const effectiveMaxBulan = specificBulan ? 12 : maxBulanDefault;

    return getUnpaidResidentSummaries({
      wargaList: wargaScope,
      iuranList: activeIuranList,
      tahun,
      maxBulan: effectiveMaxBulan,
      nominalDefault: defaultNominal,
      specificBulan,
    });
  }, [wargaScope, activeIuranList, tahun, maxBulanDefault, defaultNominal, modeBulan]);

  const filteredSummaries = useMemo(() => {
    if (!searchQuery.trim()) return summaries;
    const q = searchQuery.toLowerCase();
    return summaries.filter(
      ({ warga }) =>
        warga.nama.toLowerCase().includes(q) ||
        (warga.blok || warga.rt || "").toLowerCase().includes(q) ||
        warga.no_hp.includes(q)
    );
  }, [summaries, searchQuery]);

  const totalTunggakan = useMemo(
    () => summaries.reduce((sum, item) => sum + item.totalAmount, 0),
    [summaries]
  );

  const validWaTargets = useMemo(
    () => filteredSummaries.filter((item) => Boolean(item.normalizedPhone)),
    [filteredSummaries]
  );

  const sentCount = useMemo(
    () => validWaTargets.filter((item) => sentIds[item.warga.id]).length,
    [validWaTargets, sentIds]
  );

  const nextUnsentTarget = useMemo(
    () => validWaTargets.find((item) => !sentIds[item.warga.id]) || null,
    [validWaTargets, sentIds]
  );

  const activePreviewSummary: ResidentBillingSummary | null = useMemo(() => {
    if (filteredSummaries.length === 0) return null;
    if (previewWargaId) {
      const found = filteredSummaries.find((s) => s.warga.id === previewWargaId);
      if (found) return found;
    }
    return nextUnsentTarget || filteredSummaries[0];
  }, [filteredSummaries, previewWargaId, nextUnsentTarget]);

  const openWhatsAppForResident = (summary: ResidentBillingSummary) => {
    const message = buildTagihanWaMessage({
      warga: summary.warga,
      unpaidItems: summary.unpaidItems,
      tahun,
      settings,
      paymentNote,
      jenis,
    });
    const url = buildWhatsAppUrl(summary.warga.no_hp, message);
    if (!url) return;

    window.open(url, "_blank", "noopener,noreferrer");
    setSentIds((prev) => ({ ...prev, [summary.warga.id]: true }));
    setPreviewWargaId(summary.warga.id);
  };

  const handleCopyMessage = async (summary: ResidentBillingSummary) => {
    const message = buildTagihanWaMessage({
      warga: summary.warga,
      unpaidItems: summary.unpaidItems,
      tahun,
      settings,
      paymentNote,
      jenis,
    });
    try {
      await navigator.clipboard.writeText(message);
      setCopiedId(summary.warga.id);
      setTimeout(() => setCopiedId((curr) => (curr === summary.warga.id ? null : curr)), 2500);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handleCopyGroupSummary = async () => {
    if (filteredSummaries.length === 0) return;

    const periodeText =
      typeof modeBulan === "number"
        ? `${formatMonthName(modeBulan - 1)} ${tahun}`
        : `s.d. ${formatMonthName(Math.max(0, maxBulanDefault - 1))} ${tahun}`;

    const lines = [
      `*${
        isSosial ? "REKAP PENGINGAT IURAN DANA SOSIAL" : "REKAP PENGINGAT IURAN KAS BULANAN"
      } - ${settings.nama_desa.toUpperCase()}*`,
      `Periode: ${periodeText}`,
      ``,
      ...filteredSummaries.map((item, idx) => {
        const blok = item.warga.blok || item.warga.rt || "-";
        return `${idx + 1}. ${item.warga.nama} (${blok}) — ${formatShortMonthList(
          item.unpaidItems
        )} (${formatRupiah(item.totalAmount)})`;
      }),
      ``,
      `Total ${filteredSummaries.length} KK • ${formatRupiah(totalTunggakan)}`,
      paymentNote.trim() ? `Info Pembayaran: ${paymentNote.trim()}` : "",
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedGroupSummary(true);
      setTimeout(() => setCopiedGroupSummary(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <div
            className={`p-1.5 rounded-lg ${
              isSosial
                ? "bg-teal-100 dark:bg-teal-950 text-teal-600 dark:text-teal-400"
                : "bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400"
            }`}
          >
            <MessageCircle className="h-5 w-5" />
          </div>
          <span>
            {isSosial
              ? "Tagih Iuran Dana Sosial via WhatsApp"
              : "Tagih Iuran Kas Bulanan via WhatsApp"}
          </span>
        </div>
      }
      description={`Pesan tagihan ${
        isSosial ? "iuran dana sosial " : "iuran kas bulanan "
      }otomatis dibuat dari daftar tunggakan tahun ${tahun}${
        scopeLabel ? ` (${scopeLabel})` : ""
      }`}
      maxWidth="3xl"
    >
      <div className="space-y-4">
        {/* Controls Row: Period & Payment Note */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
              Cakupan Bulan Tagihan
            </label>
            <select
              value={modeBulan}
              onChange={(e) => {
                const val = e.target.value;
                setModeBulan(val === "semua" ? "semua" : Number(val));
                setSentIds({});
              }}
              className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="semua">
                Semua Tunggakan (Januari – {formatMonthName(Math.max(0, maxBulanDefault - 1))} {tahun})
              </option>
              {Array.from({ length: 12 }, (_, idx) => (
                <option key={idx + 1} value={idx + 1}>
                  Khusus Bulan {formatMonthName(idx)} {tahun}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
              Info Rekening / Catatan Tambahan (Opsional)
            </label>
            <Input
              type="text"
              value={paymentNote}
              onChange={(e) => handlePaymentNoteChange(e.target.value)}
              placeholder="Contoh: Transfer BCA 1234567890 a.n. Bendahara"
              className="h-9 text-xs"
            />
          </div>
        </div>

        {/* Summary & Quick Queue Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-900/60">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <span>{summaries.length} Warga Belum Bayar</span>
              <span className="text-emerald-600/60">•</span>
              <span>Total {formatRupiah(totalTunggakan)}</span>
            </div>
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300/80">
              {validWaTargets.length > 0
                ? `Progres antrian: ${sentCount} dari ${validWaTargets.length} warga dengan No. WA valid sudah dibuka`
                : "Tidak ada warga menunggak dengan nomor WA valid pada periode ini."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {Object.keys(sentIds).length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSentIds({})}
                className="h-8 text-xs"
                title="Reset status progres pengiriman"
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                Reset Status
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={filteredSummaries.length === 0}
              onClick={handleCopyGroupSummary}
              className="h-8 text-xs"
            >
              {copiedGroupSummary ? (
                <>
                  <Check className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                  Rekap Disalin
                </>
              ) : (
                <>
                  <ClipboardList className="h-3.5 w-3.5 mr-1" />
                  Salin Rekap Grup
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!nextUnsentTarget}
              onClick={() => nextUnsentTarget && openWhatsAppForResident(nextUnsentTarget)}
              className="h-8 text-xs font-bold"
            >
              <Send className="h-3.5 w-3.5 mr-1.5" />
              {nextUnsentTarget
                ? `Tagih Berikutnya (${nextUnsentTarget.warga.nama.split(" ").slice(0, 2).join(" ")})`
                : validWaTargets.length > 0
                ? "Semua Sudah Ditagih"
                : "Tidak Ada Target"}
            </Button>
          </div>
        </div>

        {/* Search Input */}
        {summaries.length > 0 && (
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Cari nama warga, blok, atau nomor HP..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>
        )}

        {/* List of Unpaid Residents */}
        {filteredSummaries.length === 0 ? (
          <div className="py-10 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
            <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto" />
            <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
              {summaries.length === 0
                ? "Semua Warga Wajib Iuran Sudah Lunas!"
                : "Tidak ada warga yang cocok dengan pencarian."}
            </div>
            <p className="text-xs text-slate-500">
              {summaries.length === 0
                ? `Tidak ditemukan tunggakan iuran pada periode yang dipilih untuk tahun ${tahun}.`
                : "Coba ubah kata kunci pencarian Anda."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            {/* Resident Rows */}
            <div className="lg:col-span-3 max-h-[340px] overflow-y-auto space-y-2 pr-1">
              {filteredSummaries.map((item) => {
                const isSent = Boolean(sentIds[item.warga.id]);
                const hasValidPhone = Boolean(item.normalizedPhone);
                const isPreviewed = activePreviewSummary?.warga.id === item.warga.id;

                return (
                  <div
                    key={item.warga.id}
                    className={`p-3 rounded-xl border transition-colors ${
                      isSent
                        ? "bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900"
                        : isPreviewed
                        ? "bg-slate-50 dark:bg-slate-800/80 border-emerald-400/60 dark:border-emerald-600/60"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                            {item.warga.nama}
                          </span>
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                            {item.warga.blok || item.warga.rt}
                          </Badge>
                          {isSent && (
                            <Badge variant="success" className="text-[10px] px-1.5 py-0">
                              Sudah Dibuka
                            </Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono">
                            {hasValidPhone ? (
                              item.warga.no_hp
                            ) : (
                              <span className="text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 font-sans">
                                <AlertCircle className="h-3 w-3" />
                                No. HP belum valid
                              </span>
                            )}
                          </span>
                          <span>•</span>
                          <span className="text-amber-700 dark:text-amber-400 font-semibold">
                            {item.unpaidItems.length} bln ({formatShortMonthList(item.unpaidItems)})
                          </span>
                          <span>•</span>
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {formatRupiah(item.totalAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setPreviewWargaId(item.warga.id)}
                          className="h-8 px-2 text-xs"
                          title="Lihat pratinjau pesan"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopyMessage(item)}
                          className="h-8 px-2.5 text-xs"
                          title="Salin teks pesan WA"
                        >
                          {copiedId === item.warga.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>

                        <Button
                          type="button"
                          variant={isSent ? "outline" : "primary"}
                          size="sm"
                          disabled={!hasValidPhone}
                          onClick={() => openWhatsAppForResident(item)}
                          className={`h-8 px-3 text-xs font-semibold ${
                            isSent
                              ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                              : ""
                          }`}
                        >
                          <MessageCircle className="h-3.5 w-3.5 mr-1" />
                          {isSent ? "Kirim Lagi" : "Tagih WA"}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Message Preview Panel */}
            <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Pratinjau Pesan Otomatis
                </span>
                {activePreviewSummary && (
                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                    {activePreviewSummary.warga.nama}
                  </span>
                )}
              </div>

              <div className="flex-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-slate-700 dark:text-slate-300 font-sans max-h-[270px] overflow-y-auto">
                {activePreviewSummary
                  ? buildTagihanWaMessage({
                      warga: activePreviewSummary.warga,
                      unpaidItems: activePreviewSummary.unpaidItems,
                      tahun,
                      settings,
                      paymentNote,
                      jenis,
                    })
                  : "Pilih warga untuk melihat pratinjau pesan WhatsApp."}
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
          <span>
            Klik &quot;Tagih WA&quot; atau &quot;Tagih Berikutnya&quot; untuk membuka WhatsApp dengan pesan terisi otomatis.
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
}
