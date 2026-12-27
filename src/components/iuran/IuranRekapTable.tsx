"use client";

import React, { useState, useMemo } from "react";
import { useStore } from "@/lib/store";
import { useAuth } from "@/lib/auth-context";
import { Warga, IuranBulanan } from "@/lib/types";
import {
  formatRupiah,
  getShortMonthName,
  formatMonthName,
  downloadCSV,
  getLocalDateString,
} from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PaymentModal } from "./PaymentModal";
import { TagihanWaModal } from "./TagihanWaModal";
import {
  buildTagihanWaMessage,
  buildWhatsAppUrl,
  getMaxBulanTagihan,
  getSavedWaPaymentNote,
  getUnpaidMonthsForWarga,
} from "@/lib/whatsapp";
import {
  Search,
  Check,
  FileSpreadsheet,
  Calendar,
  MessageCircle,
} from "lucide-react";

interface IuranRekapTableProps {
  jenis?: "bulanan" | "sosial";
}

export function IuranRekapTable({ jenis = "bulanan" }: IuranRekapTableProps) {
  const { wargaList, iuranList, iuranSosialList, settings } = useStore();
  const { canEdit } = useAuth();

  const isSosial = jenis === "sosial";
  const activeIuranList = isSosial ? iuranSosialList : iuranList;
  const defaultNominal = isSosial
    ? settings.nominal_iuran_sosial || 5000
    : settings.nominal_iuran_bulanan;

  const [selectedYear, setSelectedYear] = useState<number>(settings.tahun_aktif);
  const [selectedBlok, setSelectedBlok] = useState<string>("ALL");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedWarga, setSelectedWarga] = useState<Warga | null>(null);
  const [selectedBulan, setSelectedBulan] = useState<number>(1);
  const [waModalOpen, setWaModalOpen] = useState(false);

  const maxBulanTagihan = useMemo(
    () => getMaxBulanTagihan(selectedYear, settings.tahun_aktif),
    [selectedYear, settings.tahun_aktif]
  );

  // Dynamic available years list (supports past years, current, and years after 2027 up to 2035+)
  const availableYears = useMemo(() => {
    const years = new Set<number>();
    const baseYear = settings.tahun_aktif || 2026;
    const minYear = 2024;
    const maxYear = Math.max(2035, baseYear + 10);

    for (let y = minYear; y <= maxYear; y++) {
      years.add(y);
    }
    activeIuranList.forEach((i) => {
      if (i.tahun) years.add(i.tahun);
    });
    if (settings.tahun_aktif) years.add(settings.tahun_aktif);
    if (selectedYear) years.add(selectedYear);

    return Array.from(years).sort((a, b) => a - b);
  }, [settings.tahun_aktif, selectedYear, activeIuranList]);

  // Filtered residents
  const filteredWarga = useMemo(() => {
    return wargaList.filter((w) => {
      // Blok filter
      const wBlok = w.blok || w.rt;
      if (selectedBlok !== "ALL" && wBlok !== selectedBlok) return false;

      // Status filter
      if (filterStatus === "aktif" && w.status_iuran !== "aktif") return false;
      if (filterStatus === "keringanan" && w.status_iuran !== "keringanan" && w.status_iuran !== "lansia") return false;

      // Dues compliance filter: "menunggak"
      if (filterStatus === "menunggak") {
        const unpaid = getUnpaidMonthsForWarga({
          warga: w,
          iuranList: activeIuranList,
          tahun: selectedYear,
          maxBulan: maxBulanTagihan,
          nominalDefault: defaultNominal,
        });
        if (unpaid.length === 0) return false;
      }

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = w.nama.toLowerCase().includes(q);
        const matchNik = w.nik.includes(q);
        const matchAlamat = w.alamat.toLowerCase().includes(q);
        if (!matchName && !matchNik && !matchAlamat) return false;
      }

      return true;
    });
  }, [wargaList, selectedBlok, filterStatus, searchQuery, activeIuranList, selectedYear, maxBulanTagihan, defaultNominal]);

  const unpaidByWargaId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getUnpaidMonthsForWarga>>();
    for (const w of filteredWarga) {
      const items = getUnpaidMonthsForWarga({
        warga: w,
        iuranList: activeIuranList,
        tahun: selectedYear,
        maxBulan: maxBulanTagihan,
        nominalDefault: defaultNominal,
      });
      if (items.length > 0) {
        map.set(w.id, items);
      }
    }
    return map;
  }, [filteredWarga, activeIuranList, selectedYear, maxBulanTagihan, defaultNominal]);

  const handleQuickTagihWa = (warga: Warga) => {
    const unpaidItems = unpaidByWargaId.get(warga.id);
    if (!unpaidItems || unpaidItems.length === 0) return;

    const message = buildTagihanWaMessage({
      warga,
      unpaidItems,
      tahun: selectedYear,
      settings,
      paymentNote: getSavedWaPaymentNote(),
      jenis,
    });
    const url = buildWhatsAppUrl(warga.no_hp, message);
    if (!url) {
      alert(`Nomor HP / WA untuk "${warga.nama}" belum diisi atau formatnya tidak valid.`);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  // Handle cell click
  const handleCellClick = (warga: Warga, bulan: number) => {
    setSelectedWarga(warga);
    setSelectedBulan(bulan);
    setModalOpen(true);
  };

  // Helper to get dues record for cell
  const getDuesRecord = (wargaId: string, bulan: number): IuranBulanan | undefined => {
    return activeIuranList.find(
      (i) => i.warga_id === wargaId && i.tahun === selectedYear && i.bulan === bulan
    );
  };

  // Calculate annual total for resident
  const calculateAnnualTotal = (wargaId: string): number => {
    return activeIuranList
      .filter((i) => i.warga_id === wargaId && i.tahun === selectedYear && i.status === "lunas")
      .reduce((sum, i) => sum + i.nominal, 0);
  };

  // Monthly totals across filtered residents
  const monthlyTotals = useMemo(() => {
    const totals: { [key: number]: number } = {};
    for (let b = 1; b <= 12; b++) {
      totals[b] = filteredWarga.reduce((sum, w) => {
        const rec = activeIuranList.find(
          (i) => i.warga_id === w.id && i.tahun === selectedYear && i.bulan === b
        );
        return rec?.status === "lunas" ? sum + rec.nominal : sum;
      }, 0);
    }
    return totals;
  }, [filteredWarga, activeIuranList, selectedYear]);

  const grandAnnualTotal = Object.values(monthlyTotals).reduce((a, b) => a + b, 0);

  // Export to CSV Function
  const handleExportCSV = () => {
    const headers = [
      "No",
      "Nama Kepala Keluarga",
      "NIK",
      "Blok",
      "Status Iuran",
      ...Array.from({ length: 12 }, (_, i) => formatMonthName(i)),
      "Total Bayar (Rp)",
    ];

    const rows = filteredWarga.map((w, idx) => {
      const monthValues = Array.from({ length: 12 }, (_, i) => {
        const rec = getDuesRecord(w.id, i + 1);
        if (!rec) {
          if (w.status_iuran === "lansia" || w.status_iuran === "keringanan") return "Bebas Iuran";
          return "Belum Bayar";
        }
        if (rec.status === "lunas") return `Lunas (${rec.nominal})`;
        if (rec.status === "bebas") return "Bebas Iuran";
        return "Belum Bayar";
      });

      return [
        idx + 1,
        w.nama,
        `'${w.nik}`,
        w.blok || w.rt || "",
        w.status_iuran,
        ...monthValues,
        calculateAnnualTotal(w.id),
      ];
    });

    const desaSlug = settings.nama_desa.replace(/\s+/g, "_");
    const prefix = isSosial ? "Rekap_Iuran_Dana_Sosial" : "Rekap_Iuran";
    downloadCSV(`${prefix}_${desaSlug}_${selectedYear}_${getLocalDateString()}.csv`, headers, rows);
  };

  return (
    <div className="space-y-4">
      {/* Top Banner / Filter Controls */}
      <Card className="border-slate-200/80 dark:border-slate-800 shadow-sm">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Cari nama warga, NIK, alamat..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9"
              />
            </div>

            {/* Filter Pills / Dropdowns */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Year Selector */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700">
                <Calendar className="h-3.5 w-3.5 text-slate-500" />
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
                >
                  {availableYears.map((y) => (
                    <option
                      key={y}
                      value={y}
                      className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                    >
                      Tahun {y}
                    </option>
                  ))}
                </select>
              </div>

              {/* Blok Selector */}
              <select
                value={selectedBlok}
                onChange={(e) => setSelectedBlok(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
              >
                <option value="ALL">Semua Blok</option>
                {(settings.blok_list || settings.rt_list || []).map((blok) => (
                  <option key={blok} value={blok}>
                    {blok}
                  </option>
                ))}
              </select>

              {/* Status Filter */}
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
              >
                <option value="ALL">Semua Status Warga</option>
                <option value="aktif">Wajib Iuran (Aktif)</option>
                <option value="menunggak">Ada Tunggakan</option>
                <option value="keringanan">Bebas / Keringanan</option>
              </select>

              {/* Export to CSV Button */}
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCSV}
                className="h-9 text-xs flex items-center gap-1.5 border-emerald-600/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                Ekspor Excel / CSV
              </Button>

              {/* Tagih WA Otomatis Button (Bendahara only) */}
              {canEdit && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setWaModalOpen(true)}
                  className="h-9 text-xs flex items-center gap-1.5 font-semibold"
                  title="Kirim pengingat tagihan WhatsApp otomatis ke warga yang belum bayar"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Tagih WA</span>
                  {unpaidByWargaId.size > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] font-bold">
                      {unpaidByWargaId.size}
                    </span>
                  )}
                </Button>
              )}
            </div>
          </div>

          {/* Quick Legend & Hint */}
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Petunjuk:</span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> {canEdit ? "Lunas (Klik untuk kwitansi/ubah)" : "Lunas (Klik untuk kwitansi)"}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> {canEdit ? "Belum Bayar (Klik untuk bayar)" : "Belum Bayar"}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-500" /> Bebas Iuran
              </span>
            </div>

            <div className="font-semibold text-slate-700 dark:text-slate-200">
              Menampilkan {filteredWarga.length} Kepala Keluarga
            </div>
          </div>
        </CardContent>
      </Card>

      {/* The Interactive Table */}
      <Card className="border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse min-w-[950px]">
            {/* Table Header */}
            <thead className="bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-700 select-none">
              <tr>
                <th className="py-3 px-3 text-center w-12 sticky left-0 bg-slate-100 dark:bg-slate-800 z-10">
                  No
                </th>
                <th className="py-3 px-4 min-w-[180px] sticky left-12 bg-slate-100 dark:bg-slate-800 z-10">
                  Nama Warga / KK
                </th>
                <th className="py-3 px-3 text-center w-20">Blok</th>
                {Array.from({ length: 12 }, (_, i) => (
                  <th
                    key={i}
                    className="py-3 px-2 text-center min-w-[65px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {getShortMonthName(i)}
                  </th>
                ))}
                <th className={`py-3 px-3 text-right font-extrabold min-w-[100px] ${isSosial ? "text-teal-700 dark:text-teal-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                  Total {selectedYear}
                </th>
              </tr>
            </thead>

            {/* Table Body */}
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredWarga.map((warga, index) => {
                const annualSum = calculateAnnualTotal(warga.id);

                return (
                  <tr
                    key={warga.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    {/* Index */}
                    <td className="py-3 px-3 text-center text-slate-400 font-mono sticky left-0 bg-white dark:bg-slate-900 z-10">
                      {index + 1}
                    </td>

                    {/* Resident Info */}
                    <td className="py-3 px-4 sticky left-12 bg-white dark:bg-slate-900 z-10 border-r border-slate-100 dark:border-slate-800">
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span className="truncate max-w-[150px]">{warga.nama}</span>
                        {warga.status_iuran === "lansia" && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300">
                            Lansia
                          </span>
                        )}
                        {warga.status_iuran === "keringanan" && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300">
                            Khusus
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate max-w-[160px]">
                        {warga.alamat}
                      </div>
                      {canEdit && (() => {
                        const unpaidItems = unpaidByWargaId.get(warga.id);
                        if (!unpaidItems || unpaidItems.length === 0) return null;
                        const totalUnpaid = unpaidItems.reduce((sum, item) => sum + item.nominal, 0);
                        return (
                          <button
                            type="button"
                            onClick={() => handleQuickTagihWa(warga)}
                            title={`Kirim tagihan WA otomatis (${unpaidItems.length} bulan • ${formatRupiah(totalUnpaid)})`}
                            className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70 dark:hover:bg-emerald-900/60 transition-colors"
                          >
                            <MessageCircle className="h-2.5 w-2.5" />
                            <span>
                              Tagih WA ({unpaidItems.length} bln • {Math.round(totalUnpaid / 1000)}k)
                            </span>
                          </button>
                        );
                      })()}
                    </td>

                    {/* Blok */}
                    <td className="py-3 px-3 text-center font-medium text-slate-600 dark:text-slate-300">
                      {warga.blok || warga.rt}
                    </td>

                    {/* 12 Months Interactive Cells */}
                    {Array.from({ length: 12 }, (_, i) => {
                      const bulan = i + 1;
                      const record = getDuesRecord(warga.id, bulan);
                      const isLunas = record?.status === "lunas";
                      const isBebas =
                        record?.status === "bebas" ||
                        ((!record || record.status === "belum") &&
                          (warga.status_iuran === "lansia" || warga.status_iuran === "keringanan"));

                      return (
                        <td key={bulan} className="py-2 px-1 text-center">
                          <button
                            type="button"
                            onClick={() => handleCellClick(warga, bulan)}
                            title={
                              isLunas
                                ? `Lunas: ${formatRupiah(record.nominal)} (${record.metode_bayar || "Tunai"}) pada ${record.tanggal_bayar || "-"}`
                                : isBebas
                                ? "Bebas iuran dana sosial"
                                : canEdit
                                ? "Belum bayar - Klik untuk mencatat pembayaran"
                                : "Belum bayar - Klik untuk melihat rincian"
                            }
                            className={`w-full py-1 px-1 rounded-md text-[11px] font-bold transition-all duration-150 transform hover:scale-105 active:scale-95 focus:outline-none focus:ring-1 ${isSosial ? "focus:ring-teal-500" : "focus:ring-emerald-500"} ${
                              isLunas
                                ? isSosial
                                  ? "bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300 hover:bg-teal-200 shadow-2xs"
                                  : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 hover:bg-emerald-200 shadow-2xs"
                                : isBebas
                                ? "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 hover:bg-blue-200"
                                : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 hover:bg-amber-100 border border-dashed border-amber-300/50"
                            }`}
                          >
                            {isLunas ? (
                              <span className="flex items-center justify-center gap-0.5">
                                <Check className="h-3 w-3 stroke-[3]" />
                                {record?.nominal ? `${Math.round(record.nominal / 1000)}k` : `${Math.round(defaultNominal / 1000)}k`}
                              </span>
                            ) : isBebas ? (
                              <span>Bebas</span>
                            ) : (
                              <span className="text-[10px] text-amber-600/80 dark:text-amber-400/80">
                                Belum
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}

                    {/* Annual Total for Resident */}
                    <td className={`py-3 px-3 text-right font-bold ${isSosial ? "text-teal-700 dark:text-teal-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                      {formatRupiah(annualSum)}
                    </td>
                  </tr>
                );
              })}

              {filteredWarga.length === 0 && (
                <tr>
                  <td colSpan={16} className="py-12 text-center text-slate-400">
                    Tidak ada data warga yang cocok dengan filter yang dipilih.
                  </td>
                </tr>
              )}
            </tbody>

            {/* Table Footer / Summary Row */}
            <tfoot className="bg-slate-100/90 dark:bg-slate-800 font-extrabold text-slate-800 dark:text-slate-100 border-t-2 border-slate-300 dark:border-slate-600">
              <tr>
                <td
                  colSpan={3}
                  className="py-3 px-4 text-left font-black tracking-wider text-xs sticky left-0 bg-slate-100/95 dark:bg-slate-800 z-10"
                >
                  {isSosial
                    ? `TOTAL REKAPITULASI DANA SOSIAL (${selectedYear})`
                    : `TOTAL REKAPITULASI KAS (${selectedYear})`}
                </td>
                {Array.from({ length: 12 }, (_, i) => {
                  const mTotal = monthlyTotals[i + 1] || 0;
                  return (
                    <td
                      key={i}
                      className={`py-3 px-1 text-center font-bold text-[10px] ${isSosial ? "text-teal-700 dark:text-teal-400" : "text-emerald-700 dark:text-emerald-400"}`}
                    >
                      {mTotal > 0 ? `${(mTotal / 1000).toFixed(0)}k` : "-"}
                    </td>
                  );
                })}
                <td className={`py-3 px-3 text-right font-black text-sm ${isSosial ? "text-teal-600 dark:text-teal-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                  {formatRupiah(grandAnnualTotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      {/* Interactive Modal */}
      <PaymentModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        warga={selectedWarga}
        bulan={selectedBulan}
        tahun={selectedYear}
        jenis={jenis}
      />

      {canEdit && (
        <TagihanWaModal
          isOpen={waModalOpen}
          onClose={() => setWaModalOpen(false)}
          tahun={selectedYear}
          wargaScope={filteredWarga}
          scopeLabel={selectedBlok !== "ALL" ? selectedBlok : undefined}
          jenis={jenis}
        />
      )}
    </div>
  );
}
