"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  Warga,
  IuranBulanan,
  TransaksiKas,
  KegiatanDesa,
  AbsensiRecord,
  DesaSettings,
  StatusPembayaran,
  MetodePembayaran,
  StatusKehadiran,
} from "./types";
import {
  BLOK_OPTIONS,
  initialSettings,
  initialWarga,
  initialIuran,
  initialIuranSosial,
  initialTransaksi,
  initialKegiatan,
  initialAbsensi,
} from "./initialData";
import { supabase, isSupabaseConfigured } from "./supabase/client";
import { parseDateParts } from "./utils";
import { useAuth } from "./auth-context";

export interface StoreActionResult {
  success: boolean;
  message?: string;
  status?: number;
}

interface StoreContextType {
  settings: DesaSettings;
  updateSettings: (newSettings: Partial<DesaSettings>) => Promise<StoreActionResult>;
  wargaList: Warga[];
  addWarga: (warga: Omit<Warga, "id">) => Promise<StoreActionResult>;
  updateWarga: (id: string, warga: Partial<Warga>) => Promise<StoreActionResult>;
  deleteWarga: (id: string) => Promise<StoreActionResult>;
  iuranList: IuranBulanan[];
  updateIuranStatus: (params: {
    wargaId: string;
    tahun: number;
    bulan: number;
    status: StatusPembayaran;
    nominal?: number;
    metodeBayar?: MetodePembayaran | null;
    tanggalBayar?: string | null;
    catatan?: string;
  }) => Promise<StoreActionResult>;
  iuranSosialList: IuranBulanan[];
  updateIuranSosialStatus: (params: {
    wargaId: string;
    tahun: number;
    bulan: number;
    status: StatusPembayaran;
    nominal?: number;
    metodeBayar?: MetodePembayaran | null;
    tanggalBayar?: string | null;
    catatan?: string;
  }) => Promise<StoreActionResult>;
  transaksiList: TransaksiKas[];
  addTransaksi: (tx: Omit<TransaksiKas, "id" | "saldo_setelah">) => Promise<StoreActionResult>;
  updateTransaksi: (id: string, tx: Partial<Omit<TransaksiKas, "id">>) => Promise<StoreActionResult>;
  deleteTransaksi: (id: string) => Promise<StoreActionResult>;
  kegiatanList: KegiatanDesa[];
  addKegiatan: (kg: Omit<KegiatanDesa, "id">) => Promise<StoreActionResult>;
  updateKegiatan: (id: string, kg: Partial<KegiatanDesa>) => Promise<StoreActionResult>;
  deleteKegiatan: (id: string) => Promise<StoreActionResult>;
  absensiList: AbsensiRecord[];
  updateAbsensi: (kegiatanId: string, wargaId: string, status: StatusKehadiran, keterangan?: string) => Promise<StoreActionResult>;
  batchSetAbsensi: (kegiatanId: string, status: StatusKehadiran) => Promise<StoreActionResult>;
  isSupabaseOnline: boolean;
  isSyncing: boolean;
  lastError: string | null;
  clearError: () => void;
  syncWithSupabase: () => Promise<{ success: boolean; message: string }>;
  resetToDefaultData: () => Promise<StoreActionResult>;
  // Computed values
  totalKas: number;
  totalPemasukan: number;
  totalPengeluaran: number;
  pemasukanBulanIni: number;
  pengeluaranBulanIni: number;
  iuranBulanIniPersen: number;
  iuranSosialBulanIniPersen: number;
  totalIuranSosialBulanIni: number;
  totalIuranSosialTahunIni: number;
  tingkatKehadiranRataRata: number;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

const STORAGE_KEYS = {
  SETTINGS: "vdp_desa_settings_v2",
  WARGA: "vdp_desa_warga_v2",
  IURAN: "vdp_desa_iuran_v2",
  IURAN_SOSIAL: "vdp_desa_iuran_sosial_v1",
  TRANSAKSI: "vdp_desa_transaksi_v2",
  KEGIATAN: "vdp_desa_kegiatan_v2",
  ABSENSI: "vdp_desa_absensi_v2",
};

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { canEdit } = useAuth();
  const hasHydratedRef = useRef(false);
  const [settings, setSettings] = useState<DesaSettings>(initialSettings);
  const [wargaList, setWargaList] = useState<Warga[]>(initialWarga);
  const [iuranList, setIuranList] = useState<IuranBulanan[]>(initialIuran);
  const [iuranSosialList, setIuranSosialList] = useState<IuranBulanan[]>(initialIuranSosial);
  const [transaksiList, setTransaksiList] = useState<TransaksiKas[]>(initialTransaksi);
  const [kegiatanList, setKegiatanList] = useState<KegiatanDesa[]>(initialKegiatan);
  const [absensiList, setAbsensiList] = useState<AbsensiRecord[]>(initialAbsensi);
  const [isSupabaseOnline, setIsSupabaseOnline] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const clearError = useCallback(() => setLastError(null), []);

  // Synchronous mirrors so async mutations & chained operations
  // always read latest state and pass consistent data to the server API.
  const settingsRef = useRef(settings);
  const wargaListRef = useRef(wargaList);
  const iuranListRef = useRef(iuranList);
  const iuranSosialListRef = useRef(iuranSosialList);
  const transaksiListRef = useRef(transaksiList);
  const kegiatanListRef = useRef(kegiatanList);
  const absensiListRef = useRef(absensiList);

  const isSeedingRef = useRef(false);

  const callStoreApi = useCallback(
    async <T = unknown>(
      action: string,
      payload: Record<string, unknown>
    ): Promise<StoreActionResult & { data?: T }> => {
      if (!canEdit) {
        const msg = "Akses ditolak (mode hanya lihat). Masuk sebagai Bendahara untuk mengubah data.";
        setLastError(msg);
        return { success: false, message: msg, status: 403 };
      }

      try {
        const res = await fetch("/api/store", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          body: JSON.stringify({ action, payload }),
        });

        let json: { success?: boolean; data?: T; message?: string } = {};
        try {
          json = (await res.json()) as {
            success?: boolean;
            data?: T;
            message?: string;
          };
        } catch {
          // Response body was not valid JSON
        }

        if (!res.ok || !json.success) {
          const msg =
            res.status === 401
              ? "Sesi login Anda tidak valid atau sudah berakhir. Silakan masuk kembali sebagai Bendahara."
              : json.message || `Permintaan gagal (${res.status}).`;
          console.error(`Store API (${action}) gagal:`, msg);
          setLastError(msg);
          return {
            success: false,
            message: msg,
            status: res.status,
          };
        }

        setLastError(null);
        return { success: true, data: json.data, status: res.status };
      } catch (e) {
        console.error(`Store API (${action}) error:`, e);
        const msg = "Terjadi kesalahan jaringan saat menghubungi server.";
        setLastError(msg);
        return { success: false, message: msg };
      }
    },
    [canEdit]
  );

  // 1. Seed default data into Supabase via server API (Bendahara only)
  const seedInitialDataToSupabase = useCallback(
    async (forceOverwrite = false) => {
      if (!isSupabaseConfigured || !supabase || !canEdit) return false;
      const res = await callStoreApi("seedInitialData", { forceOverwrite });
      if (!res.success) return false;
      setIsSupabaseOnline(true);
      return true;
    },
    [canEdit, callStoreApi]
  );

  // 2. Fetch data from Supabase (read-only client query)
  const loadFromSupabase = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return false;

    try {
      const [
        { data: dbWarga, error: wargaErr },
        { data: dbIuran, error: iuranErr },
        { data: dbIuranSosial, error: iuranSosialErr },
        { data: dbTransaksi, error: txErr },
        { data: dbKegiatan, error: kgErr },
        { data: dbAbsensi, error: absErr },
        { data: dbSettings, error: setErr },
      ] = await Promise.all([
        supabase.from("warga").select("*").order("nama"),
        supabase.from("iuran_bulanan").select("*"),
        supabase.from("iuran_dana_sosial").select("*"),
        supabase.from("transaksi_kas").select("*").order("tanggal", { ascending: false }),
        supabase.from("kegiatan_desa").select("*").order("tanggal", { ascending: false }),
        supabase.from("absensi_kegiatan").select("*"),
        supabase.from("pengaturan_desa").select("*").eq("id", 1).maybeSingle(),
      ]);

      if (wargaErr || iuranErr || txErr || kgErr || absErr) {
        console.warn("Supabase fetch warning:", { wargaErr, iuranErr, txErr, kgErr, absErr, setErr });
        return false;
      }

      if (iuranSosialErr) {
        console.warn("Supabase iuran_dana_sosial fetch warning (pastikan SQL migrasi sudah dijalankan):", iuranSosialErr);
      }

      // Check if DB is completely empty (first time setup - Bendahara only)
      if ((!dbWarga || dbWarga.length === 0) && !isSeedingRef.current) {
        if (!canEdit) {
          setIsSupabaseOnline(true);
          return true;
        }
        isSeedingRef.current = true;
        console.log("Database Supabase masih kosong. Melakukan inisialisasi data awal (seeding)...");
        const seeded = await seedInitialDataToSupabase(false);
        isSeedingRef.current = false;
        return seeded;
      }

      if (dbWarga && dbWarga.length > 0) {
        const mappedWarga: Warga[] = dbWarga.map((w) => ({
          id: w.id,
          nik: w.nik,
          nama: w.nama,
          blok: w.blok || w.rt || "Blok A1",
          rt: w.rt || w.blok || "Blok A1",
          no_hp: w.no_hp || "",
          alamat: w.alamat || "",
          status_kk: w.status_kk || "Kepala Keluarga",
          status_iuran: w.status_iuran || "aktif",
          pekerjaan: w.pekerjaan || "",
          created_at: w.created_at,
        }));
        wargaListRef.current = mappedWarga;
        setWargaList(mappedWarga);
      }

      if (dbIuran) {
        const mappedIuran: IuranBulanan[] = dbIuran.map((i) => ({
          id: i.id,
          warga_id: i.warga_id,
          tahun: Number(i.tahun),
          bulan: Number(i.bulan),
          nominal: Number(i.nominal),
          status: i.status,
          tanggal_bayar: i.tanggal_bayar,
          metode_bayar: i.metode_bayar,
          catatan: i.catatan || "",
          dicatat_oleh: i.dicatat_oleh || "",
          kwitansi_no: i.kwitansi_no || "",
        }));
        iuranListRef.current = mappedIuran;
        setIuranList(mappedIuran);
      }

      if (!iuranSosialErr && dbIuranSosial) {
        const mappedIuranSosial: IuranBulanan[] = dbIuranSosial.map((i) => ({
          id: i.id,
          warga_id: i.warga_id,
          tahun: Number(i.tahun),
          bulan: Number(i.bulan),
          nominal: Number(i.nominal),
          status: i.status,
          tanggal_bayar: i.tanggal_bayar,
          metode_bayar: i.metode_bayar,
          catatan: i.catatan || "",
          dicatat_oleh: i.dicatat_oleh || "",
          kwitansi_no: i.kwitansi_no || "",
        }));
        iuranSosialListRef.current = mappedIuranSosial;
        setIuranSosialList(mappedIuranSosial);
      }

      if (dbTransaksi) {
        const mappedTx: TransaksiKas[] = dbTransaksi.map((t) => ({
          id: t.id,
          tanggal: t.tanggal,
          tipe: t.tipe,
          kategori: t.kategori,
          nominal: Number(t.nominal),
          uraian: t.uraian,
          penanggung_jawab: t.penanggung_jawab,
          bukti_nota: t.bukti_nota,
          saldo_setelah: Number(t.saldo_setelah),
          created_at: t.created_at,
        }));
        transaksiListRef.current = mappedTx;
        setTransaksiList(mappedTx);
      }

      if (dbKegiatan) {
        const mappedKg: KegiatanDesa[] = dbKegiatan.map((k) => ({
          id: k.id,
          nama_kegiatan: k.nama_kegiatan,
          tanggal: k.tanggal,
          waktu: k.waktu,
          lokasi: k.lokasi,
          kategori: k.kategori,
          deskripsi: k.deskripsi || "",
          penanggung_jawab: k.penanggung_jawab || "",
          status_kegiatan: k.status_kegiatan || "selesai",
        }));
        kegiatanListRef.current = mappedKg;
        setKegiatanList(mappedKg);
      }

      if (dbAbsensi) {
        const mappedAbs: AbsensiRecord[] = dbAbsensi.map((a) => ({
          id: a.id,
          kegiatan_id: a.kegiatan_id,
          warga_id: a.warga_id,
          status: a.status,
          waktu_absen: a.waktu_absen || "",
          keterangan: a.keterangan || "",
        }));
        absensiListRef.current = mappedAbs;
        setAbsensiList(mappedAbs);
      }

      if (dbSettings) {
        const nextSettings: DesaSettings = {
          ...settingsRef.current,
          nama_desa: dbSettings.nama_desa || settingsRef.current.nama_desa,
          dusun: dbSettings.dusun || settingsRef.current.dusun,
          kecamatan: dbSettings.kecamatan || settingsRef.current.kecamatan,
          kabupaten: dbSettings.kabupaten || settingsRef.current.kabupaten,
          provinsi: dbSettings.provinsi || settingsRef.current.provinsi,
          kepala_desa: dbSettings.kepala_desa || settingsRef.current.kepala_desa,
          bendahara: dbSettings.bendahara || settingsRef.current.bendahara,
          sekretaris: dbSettings.sekretaris || settingsRef.current.sekretaris,
          nominal_iuran_bulanan:
            Number(dbSettings.nominal_iuran_bulanan) || settingsRef.current.nominal_iuran_bulanan,
          nominal_iuran_sosial:
            Number(dbSettings.nominal_iuran_sosial) ||
            settingsRef.current.nominal_iuran_sosial ||
            initialSettings.nominal_iuran_sosial,
          tahun_aktif: Number(dbSettings.tahun_aktif) || settingsRef.current.tahun_aktif,
          blok_list: settingsRef.current.blok_list || BLOK_OPTIONS,
          rt_list: settingsRef.current.rt_list || BLOK_OPTIONS,
        };
        settingsRef.current = nextSettings;
        setSettings(nextSettings);
      }

      setIsSupabaseOnline(true);
      return true;
    } catch (err) {
      console.error("Gagal sinkronisasi data dari Supabase:", err);
      setIsSupabaseOnline(false);
      return false;
    }
  }, [canEdit, seedInitialDataToSupabase]);

  // Initialize from LocalStorage or Supabase
  useEffect(() => {
    let cancelled = false;
    let realtimeTimer: ReturnType<typeof setTimeout> | null = null;

    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const storedSettings = localStorage.getItem(STORAGE_KEYS.SETTINGS);
        if (storedSettings) {
          const parsed = { ...initialSettings, ...JSON.parse(storedSettings) };
          settingsRef.current = parsed;
          setSettings(parsed);
        }

        const storedWarga = localStorage.getItem(STORAGE_KEYS.WARGA);
        if (storedWarga) {
          const parsed = JSON.parse(storedWarga);
          wargaListRef.current = parsed;
          setWargaList(parsed);
        }

        const storedIuran = localStorage.getItem(STORAGE_KEYS.IURAN);
        if (storedIuran) {
          const parsed = JSON.parse(storedIuran);
          iuranListRef.current = parsed;
          setIuranList(parsed);
        }

        const storedIuranSosial = localStorage.getItem(STORAGE_KEYS.IURAN_SOSIAL);
        if (storedIuranSosial) {
          const parsed = JSON.parse(storedIuranSosial);
          iuranSosialListRef.current = parsed;
          setIuranSosialList(parsed);
        }

        const storedTransaksi = localStorage.getItem(STORAGE_KEYS.TRANSAKSI);
        if (storedTransaksi) {
          const parsed = JSON.parse(storedTransaksi);
          transaksiListRef.current = parsed;
          setTransaksiList(parsed);
        }

        const storedKegiatan = localStorage.getItem(STORAGE_KEYS.KEGIATAN);
        if (storedKegiatan) {
          const parsed = JSON.parse(storedKegiatan);
          kegiatanListRef.current = parsed;
          setKegiatanList(parsed);
        }

        const storedAbsensi = localStorage.getItem(STORAGE_KEYS.ABSENSI);
        if (storedAbsensi) {
          const parsed = JSON.parse(storedAbsensi);
          absensiListRef.current = parsed;
          setAbsensiList(parsed);
        }
      } catch (e) {
        console.warn("Error reading from localStorage:", e);
      } finally {
        hasHydratedRef.current = true;
      }
    });

    // Connect and load from Supabase if configured
    if (isSupabaseConfigured && supabase) {
      queueMicrotask(() => {
        if (!cancelled) {
          void loadFromSupabase();
        }
      });

      const scheduleReload = () => {
        if (isSeedingRef.current) return;
        if (realtimeTimer) clearTimeout(realtimeTimer);
        realtimeTimer = setTimeout(() => {
          loadFromSupabase();
        }, 350);
      };

      // Subscribe to Realtime updates for multi-device live sync
      const channel = supabase
        .channel("kas-desa-realtime-channel")
        .on("postgres_changes", { event: "*", schema: "public", table: "warga" }, scheduleReload)
        .on("postgres_changes", { event: "*", schema: "public", table: "iuran_bulanan" }, scheduleReload)
        .on("postgres_changes", { event: "*", schema: "public", table: "iuran_dana_sosial" }, scheduleReload)
        .on("postgres_changes", { event: "*", schema: "public", table: "transaksi_kas" }, scheduleReload)
        .on("postgres_changes", { event: "*", schema: "public", table: "kegiatan_desa" }, scheduleReload)
        .on("postgres_changes", { event: "*", schema: "public", table: "absensi_kegiatan" }, scheduleReload)
        .on("postgres_changes", { event: "*", schema: "public", table: "pengaturan_desa" }, scheduleReload)
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            setIsSupabaseOnline(true);
          }
        });

      return () => {
        cancelled = true;
        if (realtimeTimer) clearTimeout(realtimeTimer);
        if (supabase) {
          supabase.removeChannel(channel);
        }
      };
    }

    return () => {
      cancelled = true;
    };
  }, [loadFromSupabase]);

  // Save to LocalStorage whenever state updates (offline cache)
  useEffect(() => {
    settingsRef.current = settings;
    if (!hasHydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch (e) {
      console.error(e);
    }
  }, [settings]);

  useEffect(() => {
    wargaListRef.current = wargaList;
    if (!hasHydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.WARGA, JSON.stringify(wargaList));
    } catch (e) {
      console.error(e);
    }
  }, [wargaList]);

  useEffect(() => {
    iuranListRef.current = iuranList;
    if (!hasHydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.IURAN, JSON.stringify(iuranList));
    } catch (e) {
      console.error(e);
    }
  }, [iuranList]);

  useEffect(() => {
    iuranSosialListRef.current = iuranSosialList;
    if (!hasHydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.IURAN_SOSIAL, JSON.stringify(iuranSosialList));
    } catch (e) {
      console.error(e);
    }
  }, [iuranSosialList]);

  useEffect(() => {
    transaksiListRef.current = transaksiList;
    if (!hasHydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.TRANSAKSI, JSON.stringify(transaksiList));
    } catch (e) {
      console.error(e);
    }
  }, [transaksiList]);

  useEffect(() => {
    kegiatanListRef.current = kegiatanList;
    if (!hasHydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.KEGIATAN, JSON.stringify(kegiatanList));
    } catch (e) {
      console.error(e);
    }
  }, [kegiatanList]);

  useEffect(() => {
    absensiListRef.current = absensiList;
    if (!hasHydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.ABSENSI, JSON.stringify(absensiList));
    } catch (e) {
      console.error(e);
    }
  }, [absensiList]);

  // Operations (all mutations validated & executed through server /api/store for Bendahara role)
  const updateSettings = async (newSettings: Partial<DesaSettings>): Promise<StoreActionResult> => {
    const merged = { ...settingsRef.current, ...newSettings };
    const res = await callStoreApi("updateSettings", merged as Record<string, unknown>);
    if (!res.success) return res;

    settingsRef.current = merged;
    setSettings(merged);
    return { success: true };
  };

  const addWarga = async (data: Omit<Warga, "id">): Promise<StoreActionResult> => {
    const activeSettings = settingsRef.current;
    const res = await callStoreApi<{ warga: Warga; dues: IuranBulanan[]; duesSosial?: IuranBulanan[] }>("addWarga", {
      ...data,
      tahun_aktif: activeSettings.tahun_aktif,
      nominal_iuran_bulanan: activeSettings.nominal_iuran_bulanan,
      nominal_iuran_sosial: activeSettings.nominal_iuran_sosial,
    });
    if (!res.success || !res.data) return res;

    const nextWargaList = [...wargaListRef.current, res.data.warga];
    wargaListRef.current = nextWargaList;
    setWargaList(nextWargaList);

    const nextIuranList = [...iuranListRef.current, ...res.data.dues];
    iuranListRef.current = nextIuranList;
    setIuranList(nextIuranList);

    if (res.data.duesSosial && res.data.duesSosial.length > 0) {
      const nextIuranSosialList = [...iuranSosialListRef.current, ...res.data.duesSosial];
      iuranSosialListRef.current = nextIuranSosialList;
      setIuranSosialList(nextIuranSosialList);
    }
    return { success: true };
  };

  const updateWarga = async (id: string, updated: Partial<Warga>): Promise<StoreActionResult> => {
    const res = await callStoreApi("updateWarga", { id, updates: updated });
    if (!res.success) return res;

    const nextWargaList = wargaListRef.current.map((w) =>
      w.id === id ? { ...w, ...updated } : w
    );
    wargaListRef.current = nextWargaList;
    setWargaList(nextWargaList);
    return { success: true };
  };

  const deleteWarga = async (id: string): Promise<StoreActionResult> => {
    const res = await callStoreApi("deleteWarga", { id });
    if (!res.success) return res;

    wargaListRef.current = wargaListRef.current.filter((w) => w.id !== id);
    iuranListRef.current = iuranListRef.current.filter((i) => i.warga_id !== id);
    iuranSosialListRef.current = iuranSosialListRef.current.filter((i) => i.warga_id !== id);
    absensiListRef.current = absensiListRef.current.filter((a) => a.warga_id !== id);

    setWargaList(wargaListRef.current);
    setIuranList(iuranListRef.current);
    setIuranSosialList(iuranSosialListRef.current);
    setAbsensiList(absensiListRef.current);
    return { success: true };
  };

  const addTransaksi = async (data: Omit<TransaksiKas, "id" | "saldo_setelah">): Promise<StoreActionResult> => {
    const prevTx = transaksiListRef.current;
    const currentSaldo = prevTx.reduce((acc, t) => {
      return t.tipe === "pemasukan" ? acc + t.nominal : acc - t.nominal;
    }, 0);

    const res = await callStoreApi<{ transaksi: TransaksiKas }>("addTransaksi", {
      ...data,
      current_saldo: currentSaldo,
    });
    if (!res.success || !res.data) return res;

    const nextTx = [...prevTx, res.data.transaksi];
    transaksiListRef.current = nextTx;
    setTransaksiList(nextTx);
    return { success: true };
  };

  const updateTransaksi = async (
    id: string,
    updated: Partial<Omit<TransaksiKas, "id">>
  ): Promise<StoreActionResult> => {
    const res = await callStoreApi("updateTransaksi", { id, updates: updated });
    if (!res.success) return res;

    const nextTx = transaksiListRef.current.map((t) =>
      t.id === id ? { ...t, ...updated } : t
    );
    transaksiListRef.current = nextTx;
    setTransaksiList(nextTx);
    return { success: true };
  };

  const updateIuranStatus = async ({
    wargaId,
    tahun,
    bulan,
    status,
    nominal,
    metodeBayar,
    tanggalBayar,
    catatan,
  }: {
    wargaId: string;
    tahun: number;
    bulan: number;
    status: StatusPembayaran;
    nominal?: number;
    metodeBayar?: MetodePembayaran | null;
    tanggalBayar?: string | null;
    catatan?: string;
  }): Promise<StoreActionResult> => {
    const activeSettings = settingsRef.current;
    const warga = wargaListRef.current.find((w) => w.id === wargaId);
    const prevIuran = iuranListRef.current;
    const existingRecord =
      prevIuran.find((i) => i.warga_id === wargaId && i.tahun === tahun && i.bulan === bulan) ||
      null;
    const currentSaldo = transaksiListRef.current.reduce((acc, t) => {
      return t.tipe === "pemasukan" ? acc + t.nominal : acc - t.nominal;
    }, 0);

    const res = await callStoreApi<{ iuran: IuranBulanan; transaksi: TransaksiKas | null }>(
      "updateIuranStatus",
      {
        wargaId,
        tahun,
        bulan,
        status,
        nominal,
        metodeBayar,
        tanggalBayar,
        catatan,
        existingRecord,
        wargaNama: warga?.nama || "Warga",
        bendaharaName: activeSettings.bendahara,
        nominalDefault: activeSettings.nominal_iuran_bulanan,
        current_saldo: currentSaldo,
      }
    );
    if (!res.success || !res.data) return res;

    const savedIuran = res.data.iuran;
    const existingIdx = prevIuran.findIndex(
      (i) => i.warga_id === wargaId && i.tahun === tahun && i.bulan === bulan
    );
    const nextIuran =
      existingIdx >= 0
        ? prevIuran.map((item, idx) => (idx === existingIdx ? savedIuran : item))
        : [...prevIuran, savedIuran];
    iuranListRef.current = nextIuran;
    setIuranList(nextIuran);

    if (res.data.transaksi) {
      const nextTx = [...transaksiListRef.current, res.data.transaksi];
      transaksiListRef.current = nextTx;
      setTransaksiList(nextTx);
    }
    return { success: true };
  };

  const updateIuranSosialStatus = async ({
    wargaId,
    tahun,
    bulan,
    status,
    nominal,
    metodeBayar,
    tanggalBayar,
    catatan,
  }: {
    wargaId: string;
    tahun: number;
    bulan: number;
    status: StatusPembayaran;
    nominal?: number;
    metodeBayar?: MetodePembayaran | null;
    tanggalBayar?: string | null;
    catatan?: string;
  }): Promise<StoreActionResult> => {
    const activeSettings = settingsRef.current;
    const warga = wargaListRef.current.find((w) => w.id === wargaId);
    const prevIuran = iuranSosialListRef.current;
    const existingRecord =
      prevIuran.find((i) => i.warga_id === wargaId && i.tahun === tahun && i.bulan === bulan) ||
      null;
    const currentSaldo = transaksiListRef.current.reduce((acc, t) => {
      return t.tipe === "pemasukan" ? acc + t.nominal : acc - t.nominal;
    }, 0);

    const res = await callStoreApi<{ iuran: IuranBulanan; transaksi: TransaksiKas | null }>(
      "updateIuranSosialStatus",
      {
        wargaId,
        tahun,
        bulan,
        status,
        nominal,
        metodeBayar,
        tanggalBayar,
        catatan,
        existingRecord,
        wargaNama: warga?.nama || "Warga",
        bendaharaName: activeSettings.bendahara,
        nominalDefault: activeSettings.nominal_iuran_sosial,
        current_saldo: currentSaldo,
      }
    );
    if (!res.success || !res.data) return res;

    const savedIuran = res.data.iuran;
    const existingIdx = prevIuran.findIndex(
      (i) => i.warga_id === wargaId && i.tahun === tahun && i.bulan === bulan
    );
    const nextIuran =
      existingIdx >= 0
        ? prevIuran.map((item, idx) => (idx === existingIdx ? savedIuran : item))
        : [...prevIuran, savedIuran];
    iuranSosialListRef.current = nextIuran;
    setIuranSosialList(nextIuran);

    if (res.data.transaksi) {
      const nextTx = [...transaksiListRef.current, res.data.transaksi];
      transaksiListRef.current = nextTx;
      setTransaksiList(nextTx);
    }

    return { success: true };
  };

  const deleteTransaksi = async (id: string): Promise<StoreActionResult> => {
    const res = await callStoreApi("deleteTransaksi", { id });
    if (!res.success) return res;

    const nextTx = transaksiListRef.current.filter((t) => t.id !== id);
    transaksiListRef.current = nextTx;
    setTransaksiList(nextTx);
    return { success: true };
  };

  const addKegiatan = async (kg: Omit<KegiatanDesa, "id">): Promise<StoreActionResult> => {
    const res = await callStoreApi<{ kegiatan: KegiatanDesa }>("addKegiatan", { ...kg });
    if (!res.success || !res.data) return res;

    const nextKg = [res.data.kegiatan, ...kegiatanListRef.current];
    kegiatanListRef.current = nextKg;
    setKegiatanList(nextKg);
    return { success: true };
  };

  const updateKegiatan = async (id: string, updated: Partial<KegiatanDesa>): Promise<StoreActionResult> => {
    const res = await callStoreApi("updateKegiatan", { id, updates: updated });
    if (!res.success) return res;

    const nextKg = kegiatanListRef.current.map((k) =>
      k.id === id ? { ...k, ...updated } : k
    );
    kegiatanListRef.current = nextKg;
    setKegiatanList(nextKg);
    return { success: true };
  };

  const deleteKegiatan = async (id: string): Promise<StoreActionResult> => {
    const res = await callStoreApi("deleteKegiatan", { id });
    if (!res.success) return res;

    kegiatanListRef.current = kegiatanListRef.current.filter((k) => k.id !== id);
    absensiListRef.current = absensiListRef.current.filter((a) => a.kegiatan_id !== id);
    setKegiatanList(kegiatanListRef.current);
    setAbsensiList(absensiListRef.current);
    return { success: true };
  };

  const updateAbsensi = async (
    kegiatanId: string,
    wargaId: string,
    status: StatusKehadiran,
    keterangan?: string
  ): Promise<StoreActionResult> => {
    const prevAbsensi = absensiListRef.current;
    const existingRecord =
      prevAbsensi.find((a) => a.kegiatan_id === kegiatanId && a.warga_id === wargaId) || null;

    const res = await callStoreApi<{ absensi: AbsensiRecord }>("updateAbsensi", {
      kegiatanId,
      wargaId,
      status,
      keterangan,
      existingRecord,
    });
    if (!res.success || !res.data) return res;

    const saved = res.data.absensi;
    const idx = prevAbsensi.findIndex(
      (a) => a.kegiatan_id === kegiatanId && a.warga_id === wargaId
    );
    const nextAbs =
      idx >= 0
        ? prevAbsensi.map((item, i) => (i === idx ? saved : item))
        : [...prevAbsensi, saved];
    absensiListRef.current = nextAbs;
    setAbsensiList(nextAbs);
    return { success: true };
  };

  const batchSetAbsensi = async (kegiatanId: string, status: StatusKehadiran): Promise<StoreActionResult> => {
    const prevAbs = absensiListRef.current;
    const existingRecords = prevAbs.filter((a) => a.kegiatan_id === kegiatanId);

    const res = await callStoreApi<{ absensiList: AbsensiRecord[] }>("batchSetAbsensi", {
      kegiatanId,
      status,
      wargaIds: wargaListRef.current.map((w) => w.id),
      existingRecords,
    });
    if (!res.success || !res.data) return res;

    const otherAbs = prevAbs.filter((a) => a.kegiatan_id !== kegiatanId);
    const nextAbs = [...otherAbs, ...res.data.absensiList];
    absensiListRef.current = nextAbs;
    setAbsensiList(nextAbs);
    return { success: true };
  };

  const resetToDefaultData = async (): Promise<StoreActionResult> => {
    const res = await callStoreApi("seedInitialData", { forceOverwrite: true });
    if (!res.success) return res;
    if (isSupabaseConfigured && supabase) {
      setIsSupabaseOnline(true);
    }

    settingsRef.current = initialSettings;
    wargaListRef.current = initialWarga;
    iuranListRef.current = initialIuran;
    iuranSosialListRef.current = initialIuranSosial;
    transaksiListRef.current = initialTransaksi;
    kegiatanListRef.current = initialKegiatan;
    absensiListRef.current = initialAbsensi;

    setSettings(initialSettings);
    setWargaList(initialWarga);
    setIuranList(initialIuran);
    setIuranSosialList(initialIuranSosial);
    setTransaksiList(initialTransaksi);
    setKegiatanList(initialKegiatan);
    setAbsensiList(initialAbsensi);
    try {
      Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
    } catch (e) {
      console.error(e);
    }
    return { success: true };
  };

  const syncWithSupabase = async () => {
    if (!isSupabaseConfigured || !supabase) {
      return {
        success: false,
        message: "Supabase belum terhubung. Konfigurasikan NEXT_PUBLIC_SUPABASE_URL & ANON_KEY di Vercel atau .env.local.",
      };
    }

    setIsSyncing(true);
    try {
      const ok = await loadFromSupabase();
      if (!ok) {
        setIsSupabaseOnline(false);
        return {
          success: false,
          message: "Gagal menyinkronkan data dari Supabase. Periksa koneksi atau skema tabel Anda.",
        };
      }
      setIsSupabaseOnline(true);
      return {
        success: true,
        message: "Sinkronisasi berhasil! Data tersimpan di Supabase Cloud & tersinkronkan.",
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        message: `Gagal sinkronisasi: ${errorMsg}`,
      };
    } finally {
      setIsSyncing(false);
    }
  };

  // Calculations
  const totalPemasukan = transaksiList
    .filter((t) => t.tipe === "pemasukan")
    .reduce((sum, t) => sum + t.nominal, 0);

  const totalPengeluaran = transaksiList
    .filter((t) => t.tipe === "pengeluaran")
    .reduce((sum, t) => sum + t.nominal, 0);

  const totalKas = totalPemasukan - totalPengeluaran;

  const currentMonth = useSyncExternalStore(
    () => () => {},
    () => new Date().getMonth() + 1,
    () => 11
  );
  const currentYear = settings.tahun_aktif;

  const pemasukanBulanIni = transaksiList
    .filter((t) => {
      const parts = parseDateParts(t.tanggal);
      return (
        t.tipe === "pemasukan" &&
        parts?.month === currentMonth &&
        parts?.year === currentYear
      );
    })
    .reduce((sum, t) => sum + t.nominal, 0);

  const pengeluaranBulanIni = transaksiList
    .filter((t) => {
      const parts = parseDateParts(t.tanggal);
      return (
        t.tipe === "pengeluaran" &&
        parts?.month === currentMonth &&
        parts?.year === currentYear
      );
    })
    .reduce((sum, t) => sum + t.nominal, 0);

  const activeWarga = wargaList.filter((w) => w.status_iuran === "aktif");
  const paidDuesThisMonth = iuranList.filter(
    (i) =>
      i.tahun === currentYear &&
      i.bulan === currentMonth &&
      i.status === "lunas"
  ).length;

  const iuranBulanIniPersen = activeWarga.length > 0
    ? Math.round((paidDuesThisMonth / activeWarga.length) * 100)
    : 0;

  const paidSosialThisMonthRecords = iuranSosialList.filter(
    (i) =>
      i.tahun === currentYear &&
      i.bulan === currentMonth &&
      i.status === "lunas"
  );
  const iuranSosialBulanIniPersen = activeWarga.length > 0
    ? Math.round((paidSosialThisMonthRecords.length / activeWarga.length) * 100)
    : 0;
  const totalIuranSosialBulanIni = paidSosialThisMonthRecords.reduce(
    (sum, i) => sum + i.nominal,
    0
  );
  const totalIuranSosialTahunIni = iuranSosialList
    .filter((i) => i.tahun === currentYear && i.status === "lunas")
    .reduce((sum, i) => sum + i.nominal, 0);

  const totalPresensiRecords = absensiList.length;
  const totalHadir = absensiList.filter((a) => a.status === "hadir").length;
  const tingkatKehadiranRataRata = totalPresensiRecords > 0
    ? Math.round((totalHadir / totalPresensiRecords) * 100)
    : 0;

  return (
    <StoreContext.Provider
      value={{
        settings,
        updateSettings,
        wargaList,
        addWarga,
        updateWarga,
        deleteWarga,
        iuranList,
        updateIuranStatus,
        iuranSosialList,
        updateIuranSosialStatus,
        transaksiList,
        addTransaksi,
        updateTransaksi,
        deleteTransaksi,
        kegiatanList,
        addKegiatan,
        updateKegiatan,
        deleteKegiatan,
        absensiList,
        updateAbsensi,
        batchSetAbsensi,
        isSupabaseOnline,
        isSyncing,
        lastError,
        clearError,
        syncWithSupabase,
        resetToDefaultData,
        totalKas,
        totalPemasukan,
        totalPengeluaran,
        pemasukanBulanIni,
        pengeluaranBulanIni,
        iuranBulanIniPersen,
        iuranSosialBulanIniPersen,
        totalIuranSosialBulanIni,
        totalIuranSosialTahunIni,
        tingkatKehadiranRataRata,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error("useStore must be used within a StoreProvider");
  }
  return context;
};
