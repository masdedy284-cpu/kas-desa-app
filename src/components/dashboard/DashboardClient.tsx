"use client";

import React, { useState } from "react";
import { Navbar } from "@/components/layout/Navbar";
import { StatCards } from "@/components/dashboard/StatCards";
import { KasChart } from "@/components/dashboard/KasChart";
import { RecentActivity } from "@/components/dashboard/RecentActivity";
import { IuranRekapTable } from "@/components/iuran/IuranRekapTable";
import { KasTable } from "@/components/kas/KasTable";
import { KegiatanList } from "@/components/absensi/KegiatanList";
import { WargaTable } from "@/components/warga/WargaTable";
import { LaporanView } from "@/components/laporan/LaporanView";
import { SupabaseConfigModal } from "@/components/settings/SupabaseConfigModal";
import { AddKasModal } from "@/components/kas/AddKasModal";
import { AddKegiatanModal } from "@/components/absensi/AddKegiatanModal";
import { useStore } from "@/lib/store";
import { useAuth } from "@/lib/auth-context";
import { formatDateIndo, formatRupiah, getLocalDateString } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Coins,
  HeartHandshake,
  Building2,
  CalendarCheck2,
  FileSpreadsheet,
  Plus,
  ShieldCheck,
  Eye,
  AlertTriangle,
  X,
} from "lucide-react";

export function DashboardClient() {
  const { settings, lastError, clearError } = useStore();
  const { canEdit, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<string>("dashboard");

  // Modals (only openable when canEdit is true)
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [addKasModalOpen, setAddKasModalOpen] = useState(false);
  const [addKegiatanModalOpen, setAddKegiatanModalOpen] = useState(false);
  const todayStr = React.useSyncExternalStore(
    () => () => {},
    () => formatDateIndo(getLocalDateString()),
    () => ""
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Header & Navbar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenSettings={() => {
          if (canEdit) setSettingsModalOpen(true);
        }}
      />

      {/* Main Body */}
      <main className="flex-1 container mx-auto px-4 lg:px-8 py-6 space-y-6">
        {/* Global Save/API Error Banner */}
        {lastError && (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 shadow-xs">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{lastError}</span>
            </div>
            <div className="flex items-center gap-2">
              {lastError.toLowerCase().includes("sesi login") && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void logout()}
                  className="h-7 text-[11px] border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/50"
                >
                  Masuk Ulang
                </Button>
              )}
              <button
                type="button"
                onClick={clearError}
                className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-300"
                aria-label="Tutup pesan error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Read-Only Notice Banner for Warga */}
        {!canEdit && (
          <div className="no-print flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/80 text-xs text-blue-800 dark:text-blue-200">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>
                Anda login sebagai <strong>Warga (Mode Lihat Saja)</strong>. Seluruh data keuangan, iuran, dan absensi bersifat transparan dan tidak dapat diubah.
              </span>
            </div>
          </div>
        )}

        {/* Top Hero Banner (Welcome & Quick Actions) */}
        {activeTab === "dashboard" && (
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-emerald-700/30">
            {/* Background Decorative Circles */}
            <div className="absolute -right-12 -top-12 h-64 w-64 rounded-full bg-emerald-500/10 blur-2xl pointer-events-none" />
            <div className="absolute right-40 -bottom-20 h-48 w-48 rounded-full bg-teal-400/10 blur-xl pointer-events-none" />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-emerald-300 text-xs font-semibold border border-white/10">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Sistem Administrasi Keuangan dan Absensi terpadu</span>
                  <span className="text-white/40">•</span>
                  <span className="text-white/80">{todayStr}</span>
                </div>

                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
                  {settings.nama_desa}
                </h1>

                <p className="text-xs sm:text-sm text-slate-200 max-w-2xl leading-relaxed">
                  Platform transparansi administrasi keuangan warga, iuran pemeliharaan lingkungan perumahan,
                  pembukuan kas darurat, serta presensi musyawarah dan gotong royong secara terpadu.
                </p>
              </div>

              {/* Quick Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  onClick={() => setActiveTab("iuran")}
                  className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs h-9 shadow-md shadow-emerald-950/40"
                >
                  <Coins className="h-4 w-4 mr-1.5" />
                  Iuran Kas Bulanan
                </Button>

                <Button
                  onClick={() => setActiveTab("iuran-sosial")}
                  className="bg-teal-500/20 hover:bg-teal-500/30 text-teal-100 border border-teal-300/30 font-semibold text-xs h-9"
                >
                  <HeartHandshake className="h-4 w-4 mr-1.5" />
                  Rekap Dana Sosial
                </Button>

                {canEdit && (
                  <>
                    <Button
                      onClick={() => setAddKasModalOpen(true)}
                      className="bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs h-9"
                    >
                      <Plus className="h-3.5 w-3.5 mr-1.5" />
                      Catat Kas
                    </Button>

                    <Button
                      onClick={() => setAddKegiatanModalOpen(true)}
                      className="bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs h-9"
                    >
                      <CalendarCheck2 className="h-3.5 w-3.5 mr-1.5" />
                      Jadwal Kegiatan
                    </Button>
                  </>
                )}

                <Button
                  onClick={() => setActiveTab("laporan")}
                  className="bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs h-9"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" />
                  {canEdit ? "Cetak LPJ" : "Lihat LPJ"}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Tab 1: Dashboard Overview */}
        {activeTab === "dashboard" && (
          <div className="space-y-6">
            <StatCards />
            <KasChart />

            {/* Interactive Iuran Matrix Quick View directly on dashboard */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Coins className="h-5 w-5 text-emerald-600" />
                    Tabel Rekap Iuran Kas Bulanan Warga {canEdit ? "(Interaktif)" : ""}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {canEdit
                      ? "Klik pada kotak bulan untuk menandai lunas, melihat kwitansi, atau mengubah pembayaran"
                      : "Klik pada kotak bulan untuk melihat rincian status iuran atau kwitansi digital"}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveTab("iuran")}
                  className="text-xs h-8"
                >
                  Buka Tampilan Penuh
                </Button>
              </div>
              <IuranRekapTable />
            </div>

            <RecentActivity
              onNavigateTab={(tab) => setActiveTab(tab)}
              onOpenKasModal={() => {
                if (canEdit) setAddKasModalOpen(true);
              }}
              onOpenKegiatanModal={() => {
                if (canEdit) setAddKegiatanModalOpen(true);
              }}
            />
          </div>
        )}

        {/* Tab 2: Full Rekap Iuran Kas Bulanan */}
        {activeTab === "iuran" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Coins className="h-5 w-5 text-emerald-600" />
                  Matriks Rekapitulasi Iuran Kas Bulanan
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tabel rekap iuran kas bulanan warga Januari - Desember ({formatRupiah(settings.nominal_iuran_bulanan)} / bulan)
                </p>
              </div>
            </div>
            <IuranRekapTable />
          </div>
        )}

        {/* Tab 2b: Rekap Iuran Dana Sosial */}
        {activeTab === "iuran-sosial" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <HeartHandshake className="h-5 w-5 text-teal-600" />
                  Matriks Rekapitulasi Iuran Dana Sosial
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tabel rekap iuran dana sosial warga Januari - Desember ({formatRupiah(settings.nominal_iuran_sosial || 5000)} / bulan)
                </p>
              </div>
            </div>
            <IuranRekapTable jenis="sosial" />
          </div>
        )}

        {/* Tab 3: Kas Sosial (Buku Kas Umum) */}
        {activeTab === "kas" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-emerald-600" />
                  Buku Kas & Administrasi Keuangan
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Pencatatan real-time pemasukan iuran lingkungan/donasi & pengeluaran operasional perumahan
                </p>
              </div>
            </div>
            <KasTable />
          </div>
        )}

        {/* Tab 4: Absensi & Presensi Kegiatan */}
        {activeTab === "absensi" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <CalendarCheck2 className="h-5 w-5 text-emerald-600" />
                  Presensi Musyawarah & Gotong Royong
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Daftar kehadiran warga pada agenda musyawarah, ronda pos keamanan, dan kerja bakti
                </p>
              </div>
            </div>
            <KegiatanList />
          </div>
        )}

        {/* Tab 5: Master Data Warga */}
        {activeTab === "warga" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  Data Warga & Kepala Keluarga
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {canEdit ? "Pengelolaan master data warga" : "Daftar data warga"} {settings.nama_desa}
                </p>
              </div>
            </div>
            <WargaTable />
          </div>
        )}

        {/* Tab 6: Laporan & Ekspor Dokumen Resmi */}
        {activeTab === "laporan" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 no-print">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
                  Laporan Pertanggungjawaban (LPJ) & Ekspor
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Format cetak resmi pemerintah desa & pengelola siap tanda tangan
                </p>
              </div>
            </div>
            <LaporanView />
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="no-print mt-auto border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="container mx-auto px-4 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-800 dark:text-slate-200">
              {settings.nama_desa}
            </span>
            <span>-</span>
            <span>Sistem Administrasi Keuangan dan Absensi terpadu</span>
          </div>

          <div className="flex items-center gap-4 text-slate-400">
            <span>Next.js 16 • Tailwind CSS • shadcn/ui • Supabase</span>
            {canEdit && (
              <button
                onClick={() => setSettingsModalOpen(true)}
                className="text-emerald-600 dark:text-emerald-400 hover:underline font-semibold"
              >
                Pengaturan Database
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Global Modals (Bendahara only) */}
      {canEdit && settingsModalOpen && (
        <SupabaseConfigModal
          isOpen={settingsModalOpen}
          onClose={() => setSettingsModalOpen(false)}
        />
      )}

      {canEdit && addKasModalOpen && (
        <AddKasModal
          isOpen={addKasModalOpen}
          onClose={() => setAddKasModalOpen(false)}
        />
      )}

      {canEdit && addKegiatanModalOpen && (
        <AddKegiatanModal
          isOpen={addKegiatanModalOpen}
          onClose={() => setAddKegiatanModalOpen(false)}
        />
      )}
    </div>
  );
}
