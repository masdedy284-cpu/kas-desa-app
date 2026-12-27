"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useStore } from "@/lib/store";
import {
  SlidersHorizontal,
  Database,
  Check,
  Copy,
  RefreshCw,
  RotateCcw,
  ExternalLink,
} from "lucide-react";

interface SupabaseConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SupabaseConfigModal({ isOpen, onClose }: SupabaseConfigModalProps) {
  const {
    settings,
    updateSettings,
    isSupabaseOnline,
    isSyncing,
    syncWithSupabase,
    resetToDefaultData,
  } = useStore();

  const [activeTab, setActiveTab] = useState<"desa" | "supabase">("desa");
  const [copied, setCopied] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverDiag, setServerDiag] = useState<{
    isConfigured: boolean;
    hasServiceRoleKey: boolean;
    serviceKeyRole?: string;
    projectRefMismatch?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetch("/api/store", { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          json: {
            success?: boolean;
            isConfigured?: boolean;
            hasServiceRoleKey?: boolean;
            serviceKeyRole?: string;
            projectRefMismatch?: boolean;
          } | null
        ) => {
          if (active && json?.success) {
            setServerDiag({
              isConfigured: Boolean(json.isConfigured),
              hasServiceRoleKey: Boolean(json.hasServiceRoleKey),
              serviceKeyRole: json.serviceKeyRole,
              projectRefMismatch: Boolean(json.projectRefMismatch),
            });
          }
        }
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Form states for village settings
  const [namaDesa, setNamaDesa] = useState(settings.nama_desa);
  const [kepalaDesa, setKepalaDesa] = useState(settings.kepala_desa);
  const [bendahara, setBendahara] = useState(settings.bendahara);
  const [sekretaris, setSekretaris] = useState(settings.sekretaris);
  const [nominalIuran, setNominalIuran] = useState(settings.nominal_iuran_bulanan);
  const [nominalIuranSosial, setNominalIuranSosial] = useState(
    settings.nominal_iuran_sosial || 5000
  );
  const [tahunAktif, setTahunAktif] = useState(settings.tahun_aktif);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaveError(null);
    setSaveSuccess(false);
    const validNominal = Number(nominalIuran) > 0 ? Number(nominalIuran) : settings.nominal_iuran_bulanan;
    const validNominalSosial =
      Number(nominalIuranSosial) > 0
        ? Number(nominalIuranSosial)
        : settings.nominal_iuran_sosial || 5000;
    const validTahun = Number(tahunAktif) >= 2020 ? Number(tahunAktif) : settings.tahun_aktif;
    setSaving(true);
    const res = await updateSettings({
      nama_desa: namaDesa.trim() || settings.nama_desa,
      kepala_desa: kepalaDesa.trim() || settings.kepala_desa,
      bendahara: bendahara.trim() || settings.bendahara,
      sekretaris: sekretaris.trim() || settings.sekretaris,
      nominal_iuran_bulanan: validNominal,
      nominal_iuran_sosial: validNominalSosial,
      tahun_aktif: validTahun,
    });
    setSaving(false);
    if (!res.success) {
      setSaveError(res.message || "Gagal menyimpan profil desa.");
      return;
    }
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  const handleCopySQL = () => {
    const sqlCode = `-- Skema Database Supabase untuk Sistem Informasi Kas Sosial & Absensi Desa
-- Jalankan di SQL Editor dashboard Supabase Anda:
CREATE TABLE IF NOT EXISTS warga (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    nik VARCHAR(25) UNIQUE NOT NULL,
    nama VARCHAR(150) NOT NULL,
    blok VARCHAR(50) DEFAULT 'Blok A1',
    rt VARCHAR(50) NOT NULL DEFAULT 'Blok A1',
    no_hp VARCHAR(25),
    alamat TEXT,
    status_kk VARCHAR(30) DEFAULT 'Kepala Keluarga',
    status_iuran VARCHAR(20) DEFAULT 'aktif',
    pekerjaan VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS iuran_bulanan (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    warga_id TEXT REFERENCES warga(id) ON DELETE CASCADE,
    tahun INTEGER NOT NULL,
    bulan INTEGER NOT NULL,
    nominal NUMERIC(12, 2) NOT NULL DEFAULT 35000,
    status VARCHAR(20) NOT NULL DEFAULT 'belum',
    tanggal_bayar DATE,
    metode_bayar VARCHAR(20),
    catatan TEXT,
    dicatat_oleh VARCHAR(100),
    kwitansi_no VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT unique_warga_bulan_tahun UNIQUE (warga_id, tahun, bulan)
);

CREATE TABLE IF NOT EXISTS iuran_dana_sosial (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    warga_id TEXT REFERENCES warga(id) ON DELETE CASCADE,
    tahun INTEGER NOT NULL,
    bulan INTEGER NOT NULL,
    nominal NUMERIC(12, 2) NOT NULL DEFAULT 5000,
    status VARCHAR(20) NOT NULL DEFAULT 'belum',
    tanggal_bayar DATE,
    metode_bayar VARCHAR(20),
    catatan TEXT,
    dicatat_oleh VARCHAR(100),
    kwitansi_no VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT unique_sosial_warga_bulan_tahun UNIQUE (warga_id, tahun, bulan)
);

CREATE TABLE IF NOT EXISTS transaksi_kas (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    tanggal DATE NOT NULL DEFAULT CURRENT_DATE,
    tipe VARCHAR(20) NOT NULL,
    kategori VARCHAR(100) NOT NULL,
    nominal NUMERIC(15, 2) NOT NULL,
    uraian TEXT NOT NULL,
    penanggung_jawab VARCHAR(150) NOT NULL,
    bukti_nota TEXT,
    saldo_setelah NUMERIC(15, 2),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS kegiatan_desa (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    nama_kegiatan VARCHAR(255) NOT NULL,
    tanggal DATE NOT NULL,
    waktu VARCHAR(50),
    lokasi VARCHAR(255) NOT NULL,
    kategori VARCHAR(50) NOT NULL DEFAULT 'musyawarah',
    deskripsi TEXT,
    penanggung_jawab VARCHAR(150),
    status_kegiatan VARCHAR(20) DEFAULT 'selesai',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS absensi_kegiatan (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    kegiatan_id TEXT REFERENCES kegiatan_desa(id) ON DELETE CASCADE,
    warga_id TEXT REFERENCES warga(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'hadir',
    waktu_absen VARCHAR(20),
    keterangan TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT unique_absensi_kegiatan_warga UNIQUE (kegiatan_id, warga_id)
);

CREATE TABLE IF NOT EXISTS pengaturan_desa (
    id INTEGER PRIMARY KEY DEFAULT 1,
    nama_desa VARCHAR(150) NOT NULL DEFAULT 'Villa Danupayan Permai',
    dusun VARCHAR(100) DEFAULT 'Villa Danupayan Permai',
    kecamatan VARCHAR(100) DEFAULT 'Kecamatan Bulu',
    kabupaten VARCHAR(100) DEFAULT 'Kabupaten Temanggung',
    provinsi VARCHAR(100) DEFAULT 'Jawa Tengah',
    kepala_desa VARCHAR(150) DEFAULT 'Drs. H. Mulyono',
    bendahara VARCHAR(150) DEFAULT 'Ahmad Fauzi, S.E.',
    sekretaris VARCHAR(150) DEFAULT 'Dian Wahyuni, S.Kom',
    nominal_iuran_bulanan NUMERIC(10, 2) DEFAULT 35000,
    nominal_iuran_sosial NUMERIC(10, 2) DEFAULT 5000,
    tahun_aktif INTEGER DEFAULT 2026,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE pengaturan_desa ADD COLUMN IF NOT EXISTS nominal_iuran_sosial NUMERIC(10, 2) DEFAULT 5000;

ALTER TABLE warga ENABLE ROW LEVEL SECURITY;
ALTER TABLE iuran_bulanan ENABLE ROW LEVEL SECURITY;
ALTER TABLE iuran_dana_sosial ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaksi_kas ENABLE ROW LEVEL SECURITY;
ALTER TABLE kegiatan_desa ENABLE ROW LEVEL SECURITY;
ALTER TABLE absensi_kegiatan ENABLE ROW LEVEL SECURITY;
ALTER TABLE pengaturan_desa ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public All warga" ON warga;
CREATE POLICY "Public Read Only warga" ON warga FOR SELECT USING (true);
DROP POLICY IF EXISTS "Public All iuran_bulanan" ON iuran_bulanan;
CREATE POLICY "Public Read Only iuran_bulanan" ON iuran_bulanan FOR SELECT USING (true);
DROP POLICY IF EXISTS "Public Read Only iuran_dana_sosial" ON iuran_dana_sosial;
CREATE POLICY "Public Read Only iuran_dana_sosial" ON iuran_dana_sosial FOR SELECT USING (true);
DROP POLICY IF EXISTS "Public All transaksi_kas" ON transaksi_kas;
CREATE POLICY "Public Read Only transaksi_kas" ON transaksi_kas FOR SELECT USING (true);
DROP POLICY IF EXISTS "Public All kegiatan_desa" ON kegiatan_desa;
CREATE POLICY "Public Read Only kegiatan_desa" ON kegiatan_desa FOR SELECT USING (true);
DROP POLICY IF EXISTS "Public All absensi_kegiatan" ON absensi_kegiatan;
CREATE POLICY "Public Read Only absensi_kegiatan" ON absensi_kegiatan FOR SELECT USING (true);
DROP POLICY IF EXISTS "Public All pengaturan_desa" ON pengaturan_desa;
CREATE POLICY "Public Read Only pengaturan_desa" ON pengaturan_desa FOR SELECT USING (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;`;

    navigator.clipboard.writeText(sqlCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleSync = async () => {
    setSyncStatus("Sedang menyinkronkan data...");
    const res = await syncWithSupabase();
    setSyncStatus(res.message);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-5 w-5 text-emerald-600" />
          <span>Pengaturan Sistem & Database Supabase</span>
        </div>
      }
      description="Konfigurasi identitas desa, tarif iuran, dan koneksi cloud Supabase"
      maxWidth="lg"
    >
      <div className="space-y-4">
        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 gap-4 text-xs font-bold">
          <button
            onClick={() => setActiveTab("desa")}
            className={`pb-2.5 transition-colors border-b-2 ${
              activeTab === "desa"
                ? "border-emerald-600 text-emerald-600 dark:text-emerald-400"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            Profil & Pengurus Desa
          </button>
          <button
            onClick={() => setActiveTab("supabase")}
            className={`pb-2.5 transition-colors border-b-2 flex items-center gap-1.5 ${
              activeTab === "supabase"
                ? "border-emerald-600 text-emerald-600 dark:text-emerald-400"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            Koneksi Supabase
          </button>
        </div>

        {/* Tab 1: Village Profile */}
        {activeTab === "desa" && (
          <form onSubmit={handleSaveSettings} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                  Nama Desa / Kelurahan
                </label>
                <Input
                  type="text"
                  value={namaDesa}
                  onChange={(e) => setNamaDesa(e.target.value)}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                  Tahun Anggaran Berjalan (Default)
                </label>
                <Input
                  type="number"
                  min="2020"
                  max="2100"
                  value={tahunAktif}
                  onChange={(e) => setTahunAktif(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                  Tarif Iuran Kas Bulanan Standar (Rp)
                </label>
                <Input
                  type="number"
                  min="1000"
                  step="1000"
                  value={nominalIuran}
                  onChange={(e) => setNominalIuran(Number(e.target.value))}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                  Tarif Iuran Dana Sosial Standar (Rp)
                </label>
                <Input
                  type="number"
                  min="1000"
                  step="1000"
                  value={nominalIuranSosial}
                  onChange={(e) => setNominalIuranSosial(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                  Nama Ketua Paguyuban
                </label>
                <Input
                  type="text"
                  value={kepalaDesa}
                  onChange={(e) => setKepalaDesa(e.target.value)}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                  Bendahara Kas Sosial
                </label>
                <Input
                  type="text"
                  value={bendahara}
                  onChange={(e) => setBendahara(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                Sekretaris Desa / Lingkungan
              </label>
              <Input
                type="text"
                value={sekretaris}
                onChange={(e) => setSekretaris(e.target.value)}
              />
            </div>

            {saveError && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                {saveError}
              </div>
            )}

            <div className="pt-2 flex items-center justify-between gap-3">
              <div>
                {saveSuccess && (
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    Profil desa berhasil diperbarui!
                  </span>
                )}
              </div>
              <Button type="submit" variant="primary" size="sm" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan Profil Desa"}
              </Button>
            </div>
          </form>
        )}

        {/* Tab 2: Supabase Setup */}
        {activeTab === "supabase" && (
          <div className="space-y-4 text-xs">
            {/* Status Card */}
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Database className="h-4 w-4 text-emerald-600" />
                  Status Backend Supabase
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isSupabaseOnline
                    ? "Terhubung ke database cloud Supabase Anda."
                    : "Berjalan dalam mode lokal / simulator browser yang tersimpan secara persisten di LocalStorage."}
                </p>
              </div>
              <Badge variant={isSupabaseOnline ? "success" : "secondary"}>
                {isSupabaseOnline ? "Online" : "Standalone Local"}
              </Badge>
            </div>

            {serverDiag && !serverDiag.hasServiceRoleKey && (
              <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-[11px] leading-relaxed">
                <strong>Catatan Server:</strong> <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> belum terpasang di environment server (Vercel / .env.local). Jika kebijakan RLS Read-Only di Supabase aktif, operasi tambah/edit akan ditolak oleh Supabase.
              </div>
            )}

            {serverDiag &&
              serverDiag.hasServiceRoleKey &&
              (serverDiag.serviceKeyRole === "anon" || serverDiag.serviceKeyRole === "publishable") && (
                <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-[11px] leading-relaxed">
                  <strong>Key Salah di Server:</strong> Variabel <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> terdeteksi berisi key <code className="font-mono">{serverDiag.serviceKeyRole}</code> (key publik), bukan key <code className="font-mono">service_role</code> / <code className="font-mono">sb_secret_</code>. Buka Supabase → Project Settings → API Keys, salin key <strong>Secret / service_role</strong> (klik Reveal), tempel ke Vercel lalu Redeploy.
                </div>
              )}

            {serverDiag?.projectRefMismatch && (
              <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-[11px] leading-relaxed">
                <strong>Proyek Tidak Cocok:</strong> <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> berasal dari proyek Supabase yang berbeda dengan URL Supabase yang aktif di server.
              </div>
            )}

            {/* Supabase .env.local setup guide */}
            <div className="space-y-2">
              <div className="font-bold text-slate-800 dark:text-slate-200">
                Cara Menghubungkan ke Supabase Cloud:
              </div>
              <ol className="list-decimal pl-4 space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                <li>
                  Buka akun di{" "}
                  <a
                    href="https://supabase.com"
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-600 underline inline-flex items-center gap-0.5"
                  >
                    Supabase.com <ExternalLink className="h-3 w-3" />
                  </a>{" "}
                  dan buat proyek baru.
                </li>
                <li>
                  Buka menu <strong>SQL Editor</strong> di dashboard Supabase Anda.
                </li>
                <li>
                  Salin skema SQL di bawah ini dan jalankan (Run) di SQL Editor Supabase:
                </li>
              </ol>

              <div className="flex items-center gap-2 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopySQL}
                  className="text-xs h-8"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                      Skema SQL Berhasil Disalin!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 mr-1" />
                      Salin SQL Schema (supabase-schema.sql)
                    </>
                  )}
                </Button>
              </div>

              <div className="mt-3 p-3 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto">
                <p className="text-slate-400"># Tambahkan ke file .env.local di direktori kas-desa-app:</p>
                <p className="text-emerald-400">NEXT_PUBLIC_SUPABASE_URL=https://proyek-anda.supabase.co</p>
                <p className="text-emerald-400">NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6...</p>
                <p className="text-amber-300">SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6... # Wajib untuk tulis data saat RLS aktif</p>
              </div>
            </div>

            {/* Sync Action */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                {syncStatus && (
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    {syncStatus}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSync}
                  disabled={isSyncing}
                  className="text-xs h-8"
                >
                  <RefreshCw className={`h-3 w-3 mr-1 ${isSyncing ? "animate-spin" : ""}`} />
                  Sinkronkan Sekarang
                </Button>
              </div>
            </div>

            {/* Factory Reset Demo Data */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">
                Reset seluruh data ke demo awal (15 KK, rekap 2026, agenda presensi)
              </span>
              <Button
                variant="destructive"
                size="sm"
                onClick={async () => {
                  if (confirm("Reset ulang semua data kas, iuran dan absensi ke kondisi awal?")) {
                    const res = await resetToDefaultData();
                    if (res.success) {
                      onClose();
                    } else {
                      setSyncStatus(res.message || "Gagal mereset data.");
                    }
                  }
                }}
                className="text-xs h-8"
              >
                <RotateCcw className="h-3 w-3 mr-1" />
                Reset Data Demo
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
