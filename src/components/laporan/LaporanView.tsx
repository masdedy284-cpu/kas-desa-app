"use client";

import React, { useState, useMemo } from "react";
import { useStore } from "@/lib/store";
import {
  formatRupiah,
  formatDateIndo,
  formatMonthName,
  downloadCSV,
  getLocalDateString,
  parseDateParts,
} from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  FileSpreadsheet,
  Printer,
  Download,
  Calendar,
} from "lucide-react";

export function LaporanView() {
  const { settings, transaksiList, wargaList, iuranList, iuranSosialList, totalKas } = useStore();
  const [selectedYear, setSelectedYear] = useState<number>(settings.tahun_aktif);

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    const baseYear = settings.tahun_aktif || 2026;
    const minYear = 2024;
    const maxYear = Math.max(2035, baseYear + 10);

    for (let y = minYear; y <= maxYear; y++) {
      years.add(y);
    }
    iuranList.forEach((i) => {
      if (i.tahun) years.add(i.tahun);
    });
    iuranSosialList.forEach((i) => {
      if (i.tahun) years.add(i.tahun);
    });
    if (settings.tahun_aktif) years.add(settings.tahun_aktif);
    if (selectedYear) years.add(selectedYear);

    return Array.from(years).sort((a, b) => a - b);
  }, [settings.tahun_aktif, selectedYear, iuranList, iuranSosialList]);
  const currentDateStr = React.useSyncExternalStore(
    () => () => {},
    () => formatDateIndo(getLocalDateString()),
    () => ""
  );

  const yearTransaksi = useMemo(() => {
    return transaksiList
      .filter((t) => parseDateParts(t.tanggal)?.year === selectedYear)
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  }, [transaksiList, selectedYear]);

  const yearPemasukan = useMemo(
    () => yearTransaksi.filter((t) => t.tipe === "pemasukan").reduce((sum, t) => sum + t.nominal, 0),
    [yearTransaksi]
  );

  const yearPengeluaran = useMemo(
    () => yearTransaksi.filter((t) => t.tipe === "pengeluaran").reduce((sum, t) => sum + t.nominal, 0),
    [yearTransaksi]
  );

  const sosialRekapBulanan = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const bulan = idx + 1;
      let lunasCount = 0;
      let belumCount = 0;
      let bebasCount = 0;
      let totalNominal = 0;

      for (const w of wargaList) {
        const rec = iuranSosialList.find(
          (item) => item.warga_id === w.id && item.tahun === selectedYear && item.bulan === bulan
        );
        const isBebasFallback = w.status_iuran === "lansia" || w.status_iuran === "keringanan";

        if (rec?.status === "lunas") {
          lunasCount += 1;
          totalNominal += rec.nominal;
        } else if (rec?.status === "bebas" || ((!rec || rec.status === "belum") && isBebasFallback)) {
          bebasCount += 1;
        } else {
          belumCount += 1;
        }
      }

      return {
        bulan,
        namaBulan: formatMonthName(idx),
        lunasCount,
        belumCount,
        bebasCount,
        totalNominal,
      };
    });
  }, [wargaList, iuranSosialList, selectedYear]);

  const totalSosialTahun = useMemo(
    () => sosialRekapBulanan.reduce((sum, m) => sum + m.totalNominal, 0),
    [sosialRekapBulanan]
  );

  const totalSosialLunasTransaksi = useMemo(
    () => sosialRekapBulanan.reduce((sum, m) => sum + m.lunasCount, 0),
    [sosialRekapBulanan]
  );

  const activeWajibCount = useMemo(
    () => wargaList.filter((w) => w.status_iuran === "aktif").length,
    [wargaList]
  );

  const handlePrint = () => {
    window.print();
  };

  const desaSlug = settings.nama_desa.replace(/\s+/g, "_");

  const exportKasCSV = () => {
    const headers = ["No", "Tanggal", "Tipe", "Kategori", "Masuk (Rp)", "Keluar (Rp)", "Uraian", "Penanggung Jawab"];
    const rows = yearTransaksi.map((t, idx) => [
      idx + 1,
      t.tanggal,
      t.tipe,
      t.kategori,
      t.tipe === "pemasukan" ? t.nominal : 0,
      t.tipe === "pengeluaran" ? t.nominal : 0,
      t.uraian,
      t.penanggung_jawab,
    ]);

    downloadCSV(`LPJ_Keuangan_${desaSlug}_${selectedYear}.csv`, headers, rows);
  };

  const exportIuranCSV = () => {
    const headers = [
      "No",
      "Nama Kepala Keluarga",
      "NIK",
      "Blok",
      ...Array.from({ length: 12 }, (_, i) => formatMonthName(i)),
      "Total Bayar (Rp)",
    ];

    const rows = wargaList.map((w, idx) => {
      const monthValues = Array.from({ length: 12 }, (_, i) => {
        const rec = iuranList.find(
          (item) => item.warga_id === w.id && item.tahun === selectedYear && item.bulan === i + 1
        );
        if (rec) {
          return rec.status === "lunas" ? rec.nominal : rec.status === "bebas" ? "Bebas" : 0;
        }
        return w.status_iuran === "lansia" || w.status_iuran === "keringanan" ? "Bebas" : 0;
      });

      const totalPaid = iuranList
        .filter((item) => item.warga_id === w.id && item.tahun === selectedYear && item.status === "lunas")
        .reduce((sum, item) => sum + item.nominal, 0);

      return [idx + 1, w.nama, `'${w.nik}`, w.blok || w.rt || "", ...monthValues, totalPaid];
    });

    downloadCSV(`Rekap_Iuran_${desaSlug}_${selectedYear}.csv`, headers, rows);
  };

  const exportIuranSosialCSV = () => {
    const headers = [
      "No",
      "Nama Kepala Keluarga",
      "NIK",
      "Blok",
      ...Array.from({ length: 12 }, (_, i) => formatMonthName(i)),
      "Total Bayar (Rp)",
    ];

    const rows = wargaList.map((w, idx) => {
      const monthValues = Array.from({ length: 12 }, (_, i) => {
        const rec = iuranSosialList.find(
          (item) => item.warga_id === w.id && item.tahun === selectedYear && item.bulan === i + 1
        );
        if (rec) {
          return rec.status === "lunas" ? rec.nominal : rec.status === "bebas" ? "Bebas" : 0;
        }
        return w.status_iuran === "lansia" || w.status_iuran === "keringanan" ? "Bebas" : 0;
      });

      const totalPaid = iuranSosialList
        .filter((item) => item.warga_id === w.id && item.tahun === selectedYear && item.status === "lunas")
        .reduce((sum, item) => sum + item.nominal, 0);

      return [idx + 1, w.nama, `'${w.nik}`, w.blok || w.rt || "", ...monthValues, totalPaid];
    });

    downloadCSV(`Rekap_Iuran_Dana_Sosial_${desaSlug}_${selectedYear}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* Control Card (hidden during print) */}
      <Card className="no-print border-slate-200/80 dark:border-slate-800 shadow-sm">
        <CardContent className="p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
              Pusat Laporan & Ekspor Dokumen Resmi
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Cetak Laporan Pertanggungjawaban (LPJ) ber-kop surat resmi atau unduh file spreadsheet
            </p>
          </div>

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

            <Button
              variant="outline"
              size="sm"
              onClick={exportKasCSV}
              className="text-xs h-9 flex items-center gap-1.5"
            >
              <Download className="h-4 w-4 text-emerald-600" />
              CSV Buku Kas
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={exportIuranCSV}
              className="text-xs h-9 flex items-center gap-1.5"
            >
              <Download className="h-4 w-4 text-emerald-600" />
              CSV Iuran Kas
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={exportIuranSosialCSV}
              className="text-xs h-9 flex items-center gap-1.5"
            >
              <Download className="h-4 w-4 text-teal-600" />
              CSV Dana Sosial
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handlePrint}
              className="text-xs h-9 flex items-center gap-1.5"
            >
              <Printer className="h-4 w-4" />
              Cetak / Simpan PDF
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Official Printable Report Document */}
      <div className="bg-white text-slate-950 p-6 sm:p-10 rounded-2xl shadow-md border border-slate-200 dark:border-slate-800 dark:bg-white dark:text-slate-950 max-w-4xl mx-auto">
        {/* Kop Surat Resmi Desa */}
        <div className="text-center border-b-4 border-double border-slate-900 pb-4 mb-6">
          <h4 className="text-sm font-semibold tracking-wider uppercase text-slate-700">
            PEMERINTAH KABUPATEN {settings.kabupaten.toUpperCase()}
          </h4>
          <h3 className="text-base font-bold uppercase text-slate-800">
            {settings.kecamatan.toUpperCase()}
          </h3>
          <h2 className="text-2xl font-black uppercase tracking-tight text-slate-950">
            {settings.nama_desa.toUpperCase()}
          </h2>
          <p className="text-xs text-slate-600 mt-1 font-serif">
            Sekretariat: {settings.dusun}, {settings.nama_desa}, {settings.kecamatan}, {settings.kabupaten}, {settings.provinsi}
          </p>
        </div>

        {/* Document Title */}
        <div className="text-center my-6">
          <h3 className="text-lg font-black uppercase underline decoration-2 underline-offset-4 tracking-wide text-slate-900">
            LAPORAN PERTANGGUNGJAWABAN (LPJ) KEUANGAN WARGA
          </h3>
          <p className="text-xs text-slate-600 mt-1">
            Nomor: 045 / LPJ-KEU / {selectedYear}
          </p>
          <p className="text-xs text-slate-500">
            Tahun Anggaran {selectedYear} (Per {currentDateStr || "2026"})
          </p>
        </div>

        {/* Executive Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-3 mb-6">
          <div className="border border-slate-300 rounded-lg p-3 text-center bg-slate-50">
            <span className="text-[11px] font-bold text-slate-600 uppercase">
              Total Pemasukan ({selectedYear})
            </span>
            <div className="text-base font-black text-emerald-800 mt-1">
              {formatRupiah(yearPemasukan)}
            </div>
          </div>
          <div className="border border-slate-300 rounded-lg p-3 text-center bg-slate-50">
            <span className="text-[11px] font-bold text-slate-600 uppercase">
              Total Pengeluaran ({selectedYear})
            </span>
            <div className="text-base font-black text-rose-800 mt-1">
              {formatRupiah(yearPengeluaran)}
            </div>
          </div>
          <div className="border border-slate-900 rounded-lg p-3 text-center bg-emerald-50">
            <span className="text-[11px] font-extrabold text-slate-900 uppercase">
              Sisa Saldo Kas Aktif
            </span>
            <div className="text-base font-black text-emerald-900 mt-1">
              {formatRupiah(totalKas)}
            </div>
          </div>
        </div>

        {/* Table 1: Rincian Transaksi Terakhir */}
        <div className="mb-6">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 mb-2 border-l-4 border-slate-800 pl-2">
            A. Mutasi Buku Kas Umum ({selectedYear})
          </h4>
          <table className="w-full text-xs text-left border border-slate-300">
            <thead className="bg-slate-100 font-bold border-b border-slate-300">
              <tr>
                <th className="p-2 text-center w-10">No</th>
                <th className="p-2 w-24">Tanggal</th>
                <th className="p-2">Uraian / Keterangan</th>
                <th className="p-2 w-24">Kategori</th>
                <th className="p-2 text-right w-28">Pemasukan</th>
                <th className="p-2 text-right w-28">Pengeluaran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {yearTransaksi.map((tx, idx) => (
                <tr key={tx.id}>
                  <td className="p-2 text-center font-mono">{idx + 1}</td>
                  <td className="p-2 font-mono">{tx.tanggal}</td>
                  <td className="p-2 font-medium">{tx.uraian}</td>
                  <td className="p-2 text-slate-600">{tx.kategori}</td>
                  <td className="p-2 text-right font-semibold text-emerald-700">
                    {tx.tipe === "pemasukan" ? formatRupiah(tx.nominal) : "-"}
                  </td>
                  <td className="p-2 text-right font-semibold text-rose-700">
                    {tx.tipe === "pengeluaran" ? formatRupiah(tx.nominal) : "-"}
                  </td>
                </tr>
              ))}
              {yearTransaksi.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-500">
                    Belum ada transaksi kas pada tahun anggaran {selectedYear}.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot className="bg-slate-100 font-bold border-t border-slate-300">
              <tr>
                <td colSpan={4} className="p-2 text-center font-bold">
                  TOTAL TAHUN {selectedYear}
                </td>
                <td className="p-2 text-right text-emerald-800">
                  {formatRupiah(yearPemasukan)}
                </td>
                <td className="p-2 text-right text-rose-800">
                  {formatRupiah(yearPengeluaran)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Table 2: Ringkasan Iuran Dana Sosial */}
        <div className="mb-6">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 mb-2 border-l-4 border-teal-700 pl-2">
            B. Ringkasan Iuran Dana Sosial ({selectedYear})
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-2.5 mb-3">
            <div className="border border-slate-300 rounded-lg p-2.5 text-center bg-teal-50/70">
              <span className="text-[10px] font-bold text-slate-600 uppercase">
                Total Dana Sosial Terkumpul
              </span>
              <div className="text-sm font-black text-teal-900 mt-0.5">
                {formatRupiah(totalSosialTahun)}
              </div>
            </div>
            <div className="border border-slate-300 rounded-lg p-2.5 text-center bg-slate-50">
              <span className="text-[10px] font-bold text-slate-600 uppercase">
                Pembayaran Lunas (KK-Bulan)
              </span>
              <div className="text-sm font-black text-slate-900 mt-0.5">
                {totalSosialLunasTransaksi} / {activeWajibCount * 12}
              </div>
            </div>
            <div className="border border-slate-300 rounded-lg p-2.5 text-center bg-slate-50">
              <span className="text-[10px] font-bold text-slate-600 uppercase">
                Tarif Standar / Bulan
              </span>
              <div className="text-sm font-black text-slate-900 mt-0.5">
                {formatRupiah(settings.nominal_iuran_sosial || 5000)}
              </div>
            </div>
          </div>

          <table className="w-full text-xs text-left border border-slate-300">
            <thead className="bg-slate-100 font-bold border-b border-slate-300">
              <tr>
                <th className="p-2 text-center w-10">No</th>
                <th className="p-2">Bulan</th>
                <th className="p-2 text-center w-24">KK Lunas</th>
                <th className="p-2 text-center w-24">KK Belum</th>
                <th className="p-2 text-center w-24">KK Bebas</th>
                <th className="p-2 text-right w-36">Nominal Terkumpul</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sosialRekapBulanan.map((row) => (
                <tr key={row.bulan}>
                  <td className="p-1.5 text-center font-mono">{row.bulan}</td>
                  <td className="p-1.5 font-medium">{row.namaBulan} {selectedYear}</td>
                  <td className="p-1.5 text-center font-semibold text-teal-800">{row.lunasCount}</td>
                  <td className="p-1.5 text-center text-amber-700">{row.belumCount}</td>
                  <td className="p-1.5 text-center text-blue-700">{row.bebasCount}</td>
                  <td className="p-1.5 text-right font-semibold text-teal-800">
                    {row.totalNominal > 0 ? formatRupiah(row.totalNominal) : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-100 font-bold border-t border-slate-300">
              <tr>
                <td colSpan={2} className="p-2 text-center font-bold">
                  TOTAL IURAN DANA SOSIAL ({selectedYear})
                </td>
                <td className="p-2 text-center text-teal-900">{totalSosialLunasTransaksi}</td>
                <td colSpan={2} className="p-2 text-center text-slate-600 text-[10px]">
                  {activeWajibCount} KK Wajib Iuran
                </td>
                <td className="p-2 text-right text-teal-900">
                  {formatRupiah(totalSosialTahun)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Signatures Area */}
        <div className="mt-12 pt-6 border-t border-slate-300 text-xs text-slate-800">
          <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-6 text-center justify-items-center">
            {/* Left: Bendahara */}
            <div className="w-52">
              <p>Dibuat Oleh,</p>
              <p className="font-semibold">Bendahara Kas Sosial</p>
              <div className="h-20" />
              <p className="font-bold underline uppercase">{settings.bendahara}</p>
              <p className="text-[10px] text-slate-500">Pengurus {settings.nama_desa}</p>
            </div>

            {/* Center: Sekretaris */}
            <div className="w-52">
              <p>Diperiksa Oleh,</p>
              <p className="font-semibold">Sekretaris</p>
              <div className="h-20" />
              <p className="font-bold underline uppercase">{settings.sekretaris}</p>
              <p className="text-[10px] text-slate-500">Perangkat Lingkungan</p>
            </div>

            {/* Right: Ketua Paguyuban */}
            <div className="w-52">
              <p>{settings.nama_desa}, {currentDateStr || "November 2026"}</p>
              <p className="font-semibold">Mengetahui, Ketua Paguyuban</p>
              <div className="h-20" />
              <p className="font-bold underline uppercase">{settings.kepala_desa}</p>
              <p className="text-[10px] text-slate-500">Ketua Paguyuban {settings.nama_desa}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
