"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KegiatanDesa, StatusKehadiran } from "@/lib/types";
import { useStore } from "@/lib/store";
import { useAuth } from "@/lib/auth-context";
import { formatDateIndo, downloadCSV } from "@/lib/utils";
import {
  CalendarCheck,
  FileSpreadsheet,
  Check,
} from "lucide-react";

interface PresensiModalProps {
  isOpen: boolean;
  onClose: () => void;
  kegiatan: KegiatanDesa | null;
}

export function PresensiModal({
  isOpen,
  onClose,
  kegiatan,
}: PresensiModalProps) {
  const { wargaList, absensiList, updateAbsensi, batchSetAbsensi, settings } = useStore();
  const { canEdit } = useAuth();
  const [selectedBlok, setSelectedBlok] = useState<string>("ALL");
  const [search, setSearch] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savingBatch, setSavingBatch] = useState(false);

  if (!kegiatan) return null;

  const filteredWarga = wargaList.filter((w) => {
    const wBlok = w.blok || w.rt;
    if (selectedBlok !== "ALL" && wBlok !== selectedBlok) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return w.nama.toLowerCase().includes(q) || w.nik.includes(q);
    }
    return true;
  });

  const getRecord = (wargaId: string) => {
    return absensiList.find(
      (a) => a.kegiatan_id === kegiatan.id && a.warga_id === wargaId
    );
  };

  // Stats
  const currentAbsensi = absensiList.filter((a) => a.kegiatan_id === kegiatan.id);
  const hadirCount = currentAbsensi.filter((a) => a.status === "hadir").length;
  const izinCount = currentAbsensi.filter((a) => a.status === "izin").length;
  const sakitCount = currentAbsensi.filter((a) => a.status === "sakit").length;
  const totalWarga = wargaList.length;
  const alpaCount = Math.max(0, totalWarga - hadirCount - izinCount - sakitCount);
  const hadirPercent = totalWarga > 0 ? Math.round((hadirCount / totalWarga) * 100) : 0;

  const handleStatusChange = async (wargaId: string, status: StatusKehadiran) => {
    if (!canEdit) return;
    setErrorMsg(null);
    const res = await updateAbsensi(kegiatan.id, wargaId, status);
    if (!res.success) {
      setErrorMsg(res.message || "Gagal menyimpan presensi warga.");
    }
  };

  const handleBatchHadir = async () => {
    if (!canEdit || savingBatch) return;
    setErrorMsg(null);
    setSavingBatch(true);
    const res = await batchSetAbsensi(kegiatan.id, "hadir");
    setSavingBatch(false);
    if (!res.success) {
      setErrorMsg(res.message || "Gagal memperbarui presensi massal.");
    }
  };

  const handleExportCSV = () => {
    const headers = ["No", "Nama Warga", "NIK", "Blok", "Status Kehadiran", "Waktu Absen", "Keterangan"];
    const rows = wargaList.map((w, idx) => {
      const rec = getRecord(w.id);
      return [
        idx + 1,
        w.nama,
        `'${w.nik}`,
        w.blok || w.rt || "",
        rec?.status || "Belum Absen",
        rec?.waktu_absen || "-",
        rec?.keterangan || "",
      ];
    });

    downloadCSV(
      `Daftar_Presensi_${kegiatan.nama_kegiatan.replace(/\s+/g, "_")}_${kegiatan.tanggal}.csv`,
      headers,
      rows
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <CalendarCheck className="h-5 w-5 text-emerald-600" />
          <span>Daftar Presensi Kehadiran Warga</span>
        </div>
      }
      description={`${kegiatan.nama_kegiatan} • ${formatDateIndo(kegiatan.tanggal)} (${kegiatan.waktu})`}
      maxWidth="3xl"
    >
      <div className="space-y-4">
        {!canEdit && (
          <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-[11px] font-medium text-blue-700 dark:text-blue-300">
            Mode Lihat Saja: Anda login sebagai Warga sehingga tidak dapat mengubah daftar presensi.
          </div>
        )}

        {errorMsg && (
          <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Realtime Attendance KPI Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center">
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              Hadir ({hadirPercent}%)
            </span>
            <div className="text-xl font-black text-emerald-800 dark:text-emerald-200">
              {hadirCount} Warga
            </div>
          </div>
          <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-center">
            <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
              Izin
            </span>
            <div className="text-xl font-black text-blue-800 dark:text-blue-200">
              {izinCount} Warga
            </div>
          </div>
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-center">
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
              Sakit
            </span>
            <div className="text-xl font-black text-amber-800 dark:text-amber-200">
              {sakitCount} Warga
            </div>
          </div>
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-center">
            <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
              Alpa / Belum
            </span>
            <div className="text-xl font-black text-rose-800 dark:text-rose-200">
              {alpaCount} Warga
            </div>
          </div>
        </div>

        {/* Action & Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2 flex-1 max-w-sm">
            <Input
              type="text"
              placeholder="Cari nama warga..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 text-xs"
            />
            <select
              value={selectedBlok}
              onChange={(e) => setSelectedBlok(e.target.value)}
              className="h-8 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-slate-700 dark:text-slate-300"
            >
              <option value="ALL">Semua Blok</option>
              {settings.blok_list.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            {canEdit && (
              <Button
                variant="outline"
                size="sm"
                disabled={savingBatch}
                onClick={handleBatchHadir}
                className="h-8 text-xs border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50"
              >
                <Check className="h-3 w-3 mr-1" />
                {savingBatch ? "Menyimpan..." : "Tandai Semua Hadir"}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              className="h-8 text-xs"
            >
              <FileSpreadsheet className="h-3 w-3 mr-1 text-emerald-600" />
              Ekspor CSV
            </Button>
          </div>
        </div>

        {/* Resident Attendance List */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-[380px] overflow-y-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3 text-center w-12">No</th>
                <th className="py-2.5 px-3">Nama Warga / KK</th>
                <th className="py-2.5 px-2 text-center w-20">Blok</th>
                <th className="py-2.5 px-3 text-center min-w-[200px]">Status Presensi</th>
                <th className="py-2.5 px-2 text-center w-20">Jam Hadir</th>
                <th className="py-2.5 px-3">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredWarga.map((w, idx) => {
                const rec = getRecord(w.id);
                const currentStatus: StatusKehadiran | null = rec?.status || null;

                return (
                  <tr
                    key={w.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-2 px-3 text-center text-slate-400 font-mono">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                      <div>{w.nama}</div>
                      <div className="text-[10px] text-slate-400 font-normal">
                        NIK: {w.nik}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-center text-slate-600 dark:text-slate-300 font-medium">
                      {w.blok || w.rt}
                    </td>
                    <td className="py-2 px-3">
                      <div className="grid grid-cols-4 gap-1">
                        {(["hadir", "izin", "sakit", "alpa"] as StatusKehadiran[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => handleStatusChange(w.id, st)}
                            className={`py-1 px-1.5 rounded text-[10px] font-bold capitalize transition-all disabled:cursor-default ${
                              currentStatus === st
                                ? st === "hadir"
                                  ? "bg-emerald-600 text-white shadow-xs"
                                  : st === "izin"
                                  ? "bg-blue-600 text-white shadow-xs"
                                  : st === "sakit"
                                  ? "bg-amber-600 text-white shadow-xs"
                                  : "bg-rose-600 text-white shadow-xs"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 disabled:opacity-60"
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-center text-slate-500 font-mono text-[11px]">
                      {rec?.waktu_absen || "-"}
                    </td>
                    <td className="py-2 px-3 text-slate-500 text-[11px]">
                      <input
                        key={`${w.id}-${rec?.keterangan || ""}`}
                        type="text"
                        disabled={!canEdit}
                        placeholder={canEdit ? "Catatan..." : "-"}
                        defaultValue={rec?.keterangan || ""}
                        onBlur={(e) => {
                          if (!canEdit || e.target.value === (rec?.keterangan || "")) return;
                          updateAbsensi(kegiatan.id, w.id, currentStatus || "alpa", e.target.value);
                        }}
                        className="w-full bg-transparent border-b border-transparent hover:border-slate-300 focus:border-emerald-500 focus:outline-none text-xs disabled:hover:border-transparent"
                      />
                    </td>
                  </tr>
                );
              })}

              {filteredWarga.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Tidak ada data warga yang sesuai dengan filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
          <Button variant="primary" size="sm" onClick={onClose}>
            Selesai
          </Button>
        </div>
      </div>
    </Modal>
  );
}
