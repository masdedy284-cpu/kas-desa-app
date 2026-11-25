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
  initialTransaksi,
  initialKegiatan,
  initialAbsensi,
} from "./initialData";
import { supabase, isSupabaseConfigured } from "./supabase/client";
import { getLocalDateString, parseDateParts } from "./utils";

interface StoreContextType {
  settings: DesaSettings;
  updateSettings: (newSettings: Partial<DesaSettings>) => void;
  wargaList: Warga[];
  addWarga: (warga: Omit<Warga, "id">) => void;
  updateWarga: (id: string, warga: Partial<Warga>) => void;
  deleteWarga: (id: string) => void;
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
  }) => void;
  transaksiList: TransaksiKas[];
  addTransaksi: (tx: Omit<TransaksiKas, "id" | "saldo_setelah">) => void;
  deleteTransaksi: (id: string) => void;
  kegiatanList: KegiatanDesa[];
  addKegiatan: (kg: Omit<KegiatanDesa, "id">) => void;
  updateKegiatan: (id: string, kg: Partial<KegiatanDesa>) => void;
  deleteKegiatan: (id: string) => void;
  absensiList: AbsensiRecord[];
  updateAbsensi: (kegiatanId: string, wargaId: string, status: StatusKehadiran, keterangan?: string) => void;
  batchSetAbsensi: (kegiatanId: string, status: StatusKehadiran) => void;
  isSupabaseOnline: boolean;
  isSyncing: boolean;
  syncWithSupabase: () => Promise<{ success: boolean; message: string }>;
  resetToDefaultData: () => void;
  // Computed values
  totalKas: number;
  totalPemasukan: number;
  totalPengeluaran: number;
  pemasukanBulanIni: number;
  pengeluaranBulanIni: number;
  iuranBulanIniPersen: number;
  tingkatKehadiranRataRata: number;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

const STORAGE_KEYS = {
  SETTINGS: "vdp_desa_settings_v2",
  WARGA: "vdp_desa_warga_v2",
  IURAN: "vdp_desa_iuran_v2",
  TRANSAKSI: "vdp_desa_transaksi_v2",
  KEGIATAN: "vdp_desa_kegiatan_v2",
  ABSENSI: "vdp_desa_absensi_v2",
};

const createUniqueId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const hasHydratedRef = useRef(false);
  const [settings, setSettings] = useState<DesaSettings>(initialSettings);
  const [wargaList, setWargaList] = useState<Warga[]>(initialWarga);
  const [iuranList, setIuranList] = useState<IuranBulanan[]>(initialIuran);
  const [transaksiList, setTransaksiList] = useState<TransaksiKas[]>(initialTransaksi);
  const [kegiatanList, setKegiatanList] = useState<KegiatanDesa[]>(initialKegiatan);
  const [absensiList, setAbsensiList] = useState<AbsensiRecord[]>(initialAbsensi);
  const [isSupabaseOnline, setIsSupabaseOnline] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  // Synchronous mirrors so async mutations & chained operations (e.g. updateIuranStatus -> addTransaksi)
  // always read latest state and pass real records to Supabase.
  const settingsRef = useRef(settings);
  const wargaListRef = useRef(wargaList);
  const iuranListRef = useRef(iuranList);
  const transaksiListRef = useRef(transaksiList);
  const kegiatanListRef = useRef(kegiatanList);
  const absensiListRef = useRef(absensiList);

  const isSeedingRef = useRef(false);

  // 1. Seed default data into Supabase if freshly created (or on explicit reset)
  const seedInitialDataToSupabase = useCallback(async (forceOverwrite = false) => {
    if (!isSupabaseConfigured || !supabase) return false;
    try {
      const upsertOpts = forceOverwrite ? undefined : { ignoreDuplicates: true };

      const results = await Promise.all([
        supabase.from("pengaturan_desa").upsert(
          {
            id: 1,
            nama_desa: initialSettings.nama_desa,
            dusun: initialSettings.dusun,
            rw: initialSettings.rw || "RW 01",
            kecamatan: initialSettings.kecamatan,
            kabupaten: initialSettings.kabupaten,
            provinsi: initialSettings.provinsi,
            kepala_desa: initialSettings.kepala_desa,
            bendahara: initialSettings.bendahara,
            sekretaris: initialSettings.sekretaris,
            nominal_iuran_bulanan: initialSettings.nominal_iuran_bulanan,
            tahun_aktif: initialSettings.tahun_aktif,
          },
          upsertOpts
        ),
        supabase.from("warga").upsert(
          initialWarga.map((w) => ({
            id: w.id,
            nik: w.nik,
            nama: w.nama,
            blok: w.blok,
            rt: w.rt || w.blok,
            rw: w.rw || "RW 01",
            no_hp: w.no_hp,
            alamat: w.alamat,
            status_kk: w.status_kk,
            status_iuran: w.status_iuran,
            pekerjaan: w.pekerjaan,
          })),
          upsertOpts
        ),
        supabase.from("iuran_bulanan").upsert(
          initialIuran.map((i) => ({
            id: i.id,
            warga_id: i.warga_id,
            tahun: i.tahun,
            bulan: i.bulan,
            nominal: i.nominal,
            status: i.status,
            tanggal_bayar: i.tanggal_bayar,
            metode_bayar: i.metode_bayar,
            catatan: i.catatan,
            dicatat_oleh: i.dicatat_oleh,
            kwitansi_no: i.kwitansi_no,
          })),
          upsertOpts
        ),
        supabase.from("transaksi_kas").upsert(
          initialTransaksi.map((t) => ({
            id: t.id,
            tanggal: t.tanggal,
            tipe: t.tipe,
            kategori: t.kategori,
            nominal: t.nominal,
            uraian: t.uraian,
            penanggung_jawab: t.penanggung_jawab,
            saldo_setelah: t.saldo_setelah,
          })),
          upsertOpts
        ),
        supabase.from("kegiatan_desa").upsert(
          initialKegiatan.map((k) => ({
            id: k.id,
            nama_kegiatan: k.nama_kegiatan,
            tanggal: k.tanggal,
            waktu: k.waktu,
            lokasi: k.lokasi,
            kategori: k.kategori,
            deskripsi: k.deskripsi,
            penanggung_jawab: k.penanggung_jawab,
            status_kegiatan: k.status_kegiatan,
          })),
          upsertOpts
        ),
        supabase.from("absensi_kegiatan").upsert(
          initialAbsensi.map((a) => ({
            id: a.id,
            kegiatan_id: a.kegiatan_id,
            warga_id: a.warga_id,
            status: a.status,
            waktu_absen: a.waktu_absen,
            keterangan: a.keterangan,
          })),
          upsertOpts
        ),
      ]);

      const firstError = results.find((r) => r.error)?.error;
      if (firstError) {
        console.error("Gagal melakukan seeding data ke Supabase:", firstError);
        return false;
      }

      setIsSupabaseOnline(true);
      return true;
    } catch (e) {
      console.error("Gagal melakukan seeding data ke Supabase:", e);
      return false;
    }
  }, []);

  // 2. Fetch data from Supabase
  const loadFromSupabase = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return false;

    try {
      const [
        { data: dbWarga, error: wargaErr },
        { data: dbIuran, error: iuranErr },
        { data: dbTransaksi, error: txErr },
        { data: dbKegiatan, error: kgErr },
        { data: dbAbsensi, error: absErr },
        { data: dbSettings, error: setErr },
      ] = await Promise.all([
        supabase.from("warga").select("*").order("nama"),
        supabase.from("iuran_bulanan").select("*"),
        supabase.from("transaksi_kas").select("*").order("tanggal", { ascending: false }),
        supabase.from("kegiatan_desa").select("*").order("tanggal", { ascending: false }),
        supabase.from("absensi_kegiatan").select("*"),
        supabase.from("pengaturan_desa").select("*").eq("id", 1).maybeSingle(),
      ]);

      if (wargaErr || iuranErr || txErr || kgErr || absErr) {
        console.warn("Supabase fetch warning:", { wargaErr, iuranErr, txErr, kgErr, absErr, setErr });
        return false;
      }

      // Check if DB is completely empty (first time setup)
      if ((!dbWarga || dbWarga.length === 0) && !isSeedingRef.current) {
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
          rw: w.rw || "RW 01",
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
          rw: dbSettings.rw || settingsRef.current.rw,
          kecamatan: dbSettings.kecamatan || settingsRef.current.kecamatan,
          kabupaten: dbSettings.kabupaten || settingsRef.current.kabupaten,
          provinsi: dbSettings.provinsi || settingsRef.current.provinsi,
          kepala_desa: dbSettings.kepala_desa || settingsRef.current.kepala_desa,
          bendahara: dbSettings.bendahara || settingsRef.current.bendahara,
          sekretaris: dbSettings.sekretaris || settingsRef.current.sekretaris,
          nominal_iuran_bulanan:
            Number(dbSettings.nominal_iuran_bulanan) || settingsRef.current.nominal_iuran_bulanan,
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
  }, [seedInitialDataToSupabase]);

  // Initialize from LocalStorage or Supabase
  useEffect(() => {
    let cancelled = false;
    let realtimeTimer: ReturnType<typeof setTimeout> | null = null;

    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const storedSettings = localStorage.getItem(STORAGE_KEYS.SETTINGS);
        if (storedSettings) {
          const parsed = JSON.parse(storedSettings);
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

  // Operations
  const updateSettings = async (newSettings: Partial<DesaSettings>) => {
    const merged = { ...settingsRef.current, ...newSettings };
    settingsRef.current = merged;
    setSettings(merged);

    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from("pengaturan_desa").upsert({
          id: 1,
          nama_desa: merged.nama_desa,
          dusun: merged.dusun,
          rw: merged.rw || "RW 01",
          kecamatan: merged.kecamatan,
          kabupaten: merged.kabupaten,
          provinsi: merged.provinsi,
          kepala_desa: merged.kepala_desa,
          bendahara: merged.bendahara,
          sekretaris: merged.sekretaris,
          nominal_iuran_bulanan: merged.nominal_iuran_bulanan,
          tahun_aktif: merged.tahun_aktif,
          updated_at: new Date().toISOString(),
        });
        if (error) console.error("Gagal menyimpan pengaturan ke Supabase:", error);
      } catch (e) {
        console.error("Gagal menyimpan pengaturan ke Supabase:", e);
      }
    }
  };

  const addWarga = async (data: Omit<Warga, "id">) => {
    const id = createUniqueId("w");
    const newWarga: Warga = { ...data, id };
    const nextWargaList = [...wargaListRef.current, newWarga];
    wargaListRef.current = nextWargaList;
    setWargaList(nextWargaList);

    const activeSettings = settingsRef.current;
    // Generate dues records for current active year
    const newDues: IuranBulanan[] = [];
    for (let b = 1; b <= 12; b++) {
      newDues.push({
        id: `iuran-${id}-${b}-${activeSettings.tahun_aktif}`,
        warga_id: id,
        tahun: activeSettings.tahun_aktif,
        bulan: b,
        nominal: activeSettings.nominal_iuran_bulanan,
        status: data.status_iuran === "lansia" || data.status_iuran === "keringanan" ? "bebas" : "belum",
        tanggal_bayar: null,
        metode_bayar: null,
      });
    }
    const nextIuranList = [...iuranListRef.current, ...newDues];
    iuranListRef.current = nextIuranList;
    setIuranList(nextIuranList);

    if (isSupabaseConfigured && supabase) {
      try {
        const { error: wErr } = await supabase.from("warga").insert({
          id: newWarga.id,
          nik: newWarga.nik,
          nama: newWarga.nama,
          blok: newWarga.blok,
          rt: newWarga.rt || newWarga.blok,
          rw: newWarga.rw || "RW 01",
          no_hp: newWarga.no_hp,
          alamat: newWarga.alamat,
          status_kk: newWarga.status_kk,
          status_iuran: newWarga.status_iuran,
          pekerjaan: newWarga.pekerjaan,
        });
        if (wErr) {
          console.error("Gagal menyimpan warga ke Supabase:", wErr);
          return;
        }

        const { error: iErr } = await supabase.from("iuran_bulanan").insert(
          newDues.map((i) => ({
            id: i.id,
            warga_id: i.warga_id,
            tahun: i.tahun,
            bulan: i.bulan,
            nominal: i.nominal,
            status: i.status,
            tanggal_bayar: i.tanggal_bayar,
            metode_bayar: i.metode_bayar,
          }))
        );
        if (iErr) console.error("Gagal menyimpan iuran awal warga ke Supabase:", iErr);
      } catch (e) {
        console.error("Gagal menyimpan warga ke Supabase:", e);
      }
    }
  };

  const updateWarga = async (id: string, updated: Partial<Warga>) => {
    const nextWargaList = wargaListRef.current.map((w) =>
      w.id === id ? { ...w, ...updated } : w
    );
    wargaListRef.current = nextWargaList;
    setWargaList(nextWargaList);

    if (isSupabaseConfigured && supabase) {
      try {
        const payload: Record<string, unknown> = { ...updated };
        if (updated.blok) {
          payload.rt = updated.blok;
        }
        const { error } = await supabase.from("warga").update(payload).eq("id", id);
        if (error) console.error("Gagal mengupdate warga ke Supabase:", error);
      } catch (e) {
        console.error("Gagal mengupdate warga ke Supabase:", e);
      }
    }
  };

  const deleteWarga = async (id: string) => {
    wargaListRef.current = wargaListRef.current.filter((w) => w.id !== id);
    iuranListRef.current = iuranListRef.current.filter((i) => i.warga_id !== id);
    absensiListRef.current = absensiListRef.current.filter((a) => a.warga_id !== id);

    setWargaList(wargaListRef.current);
    setIuranList(iuranListRef.current);
    setAbsensiList(absensiListRef.current);

    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from("warga").delete().eq("id", id);
        if (error) console.error("Gagal menghapus warga dari Supabase:", error);
      } catch (e) {
        console.error("Gagal menghapus warga dari Supabase:", e);
      }
    }
  };

  const addTransaksi = async (data: Omit<TransaksiKas, "id" | "saldo_setelah">) => {
    const prevTx = transaksiListRef.current;
    const currentSaldo = prevTx.reduce((acc, t) => {
      return t.tipe === "pemasukan" ? acc + t.nominal : acc - t.nominal;
    }, 0);

    const delta = data.tipe === "pemasukan" ? data.nominal : -data.nominal;
    const newSaldo = currentSaldo + delta;

    const newTx: TransaksiKas = {
      ...data,
      id: createUniqueId("tx"),
      saldo_setelah: newSaldo,
      created_at: new Date().toISOString(),
    };

    const nextTx = [...prevTx, newTx];
    transaksiListRef.current = nextTx;
    setTransaksiList(nextTx);

    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from("transaksi_kas").insert(newTx);
        if (error) console.error("Gagal mencatat transaksi ke Supabase:", error);
      } catch (e) {
        console.error("Gagal mencatat transaksi ke Supabase:", e);
      }
    }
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
  }) => {
    const activeSettings = settingsRef.current;
    const warga = wargaListRef.current.find((w) => w.id === wargaId);
    const today = getLocalDateString();
    const isNowLunas = status === "lunas";

    const prevIuran = iuranListRef.current;
    const existingIdx = prevIuran.findIndex(
      (i) => i.warga_id === wargaId && i.tahun === tahun && i.bulan === bulan
    );

    let recordToSave: IuranBulanan;
    let shouldAddTx = false;
    let txNominal = 0;

    if (existingIdx >= 0) {
      const old = prevIuran[existingIdx];
      const wasLunas = old.status === "lunas";

      recordToSave = {
        ...old,
        status,
        nominal: nominal !== undefined ? nominal : old.nominal,
        tanggal_bayar: isNowLunas ? (tanggalBayar || old.tanggal_bayar || today) : null,
        metode_bayar: isNowLunas ? (metodeBayar || old.metode_bayar || "tunai") : null,
        catatan: catatan !== undefined ? catatan : old.catatan,
        dicatat_oleh: isNowLunas ? activeSettings.bendahara : undefined,
        kwitansi_no: isNowLunas
          ? old.kwitansi_no || `KW-${tahun}-${String(bulan).padStart(2, "0")}-${wargaId.toUpperCase()}`
          : undefined,
      };

      const nextIuran = [...prevIuran];
      nextIuran[existingIdx] = recordToSave;
      iuranListRef.current = nextIuran;
      setIuranList(nextIuran);

      if (isNowLunas && !wasLunas) {
        shouldAddTx = true;
        txNominal = nominal !== undefined ? nominal : old.nominal;
      }
    } else {
      recordToSave = {
        id: `iuran-${wargaId}-${bulan}-${tahun}`,
        warga_id: wargaId,
        tahun,
        bulan,
        nominal: nominal !== undefined ? nominal : activeSettings.nominal_iuran_bulanan,
        status,
        tanggal_bayar: isNowLunas ? (tanggalBayar || today) : null,
        metode_bayar: isNowLunas ? (metodeBayar || "tunai") : null,
        catatan,
        dicatat_oleh: isNowLunas ? activeSettings.bendahara : undefined,
        kwitansi_no: isNowLunas
          ? `KW-${tahun}-${String(bulan).padStart(2, "0")}-${wargaId.toUpperCase()}`
          : undefined,
      };

      const nextIuran = [...prevIuran, recordToSave];
      iuranListRef.current = nextIuran;
      setIuranList(nextIuran);

      if (isNowLunas) {
        shouldAddTx = true;
        txNominal = recordToSave.nominal;
      }
    }

    if (shouldAddTx && txNominal > 0) {
      await addTransaksi({
        tanggal: tanggalBayar || today,
        tipe: "pemasukan",
        kategori: "Iuran Bulanan",
        nominal: txNominal,
        uraian: `Iuran Bulanan ${warga?.nama || "Warga"} - Bln ${bulan}/${tahun}`,
        penanggung_jawab: activeSettings.bendahara,
      });
    }

    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from("iuran_bulanan").upsert(
          {
            id: recordToSave.id,
            warga_id: recordToSave.warga_id,
            tahun: recordToSave.tahun,
            bulan: recordToSave.bulan,
            nominal: recordToSave.nominal,
            status: recordToSave.status,
            tanggal_bayar: recordToSave.tanggal_bayar,
            metode_bayar: recordToSave.metode_bayar,
            catatan: recordToSave.catatan || null,
            dicatat_oleh: recordToSave.dicatat_oleh || null,
            kwitansi_no: recordToSave.kwitansi_no || null,
          },
          { onConflict: "warga_id,tahun,bulan" }
        );
        if (error) console.error("Gagal mengupdate status iuran di Supabase:", error);
      } catch (e) {
        console.error("Gagal mengupdate status iuran di Supabase:", e);
      }
    }
  };

  const deleteTransaksi = async (id: string) => {
    const nextTx = transaksiListRef.current.filter((t) => t.id !== id);
    transaksiListRef.current = nextTx;
    setTransaksiList(nextTx);

    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from("transaksi_kas").delete().eq("id", id);
        if (error) console.error("Gagal menghapus transaksi dari Supabase:", error);
      } catch (e) {
        console.error("Gagal menghapus transaksi dari Supabase:", e);
      }
    }
  };

  const addKegiatan = async (kg: Omit<KegiatanDesa, "id">) => {
    const id = createUniqueId("kg");
    const newKg: KegiatanDesa = { ...kg, id };
    const nextKg = [newKg, ...kegiatanListRef.current];
    kegiatanListRef.current = nextKg;
    setKegiatanList(nextKg);

    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from("kegiatan_desa").insert(newKg);
        if (error) console.error("Gagal menambah kegiatan ke Supabase:", error);
      } catch (e) {
        console.error("Gagal menambah kegiatan ke Supabase:", e);
      }
    }
  };

  const updateKegiatan = async (id: string, updated: Partial<KegiatanDesa>) => {
    const nextKg = kegiatanListRef.current.map((k) =>
      k.id === id ? { ...k, ...updated } : k
    );
    kegiatanListRef.current = nextKg;
    setKegiatanList(nextKg);

    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from("kegiatan_desa").update(updated).eq("id", id);
        if (error) console.error("Gagal mengupdate kegiatan di Supabase:", error);
      } catch (e) {
        console.error("Gagal mengupdate kegiatan di Supabase:", e);
      }
    }
  };

  const deleteKegiatan = async (id: string) => {
    kegiatanListRef.current = kegiatanListRef.current.filter((k) => k.id !== id);
    absensiListRef.current = absensiListRef.current.filter((a) => a.kegiatan_id !== id);
    setKegiatanList(kegiatanListRef.current);
    setAbsensiList(absensiListRef.current);

    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from("kegiatan_desa").delete().eq("id", id);
        if (error) console.error("Gagal menghapus kegiatan dari Supabase:", error);
      } catch (e) {
        console.error("Gagal menghapus kegiatan dari Supabase:", e);
      }
    }
  };

  const updateAbsensi = async (
    kegiatanId: string,
    wargaId: string,
    status: StatusKehadiran,
    keterangan?: string
  ) => {
    const currentTime = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const prevAbsensi = absensiListRef.current;
    const idx = prevAbsensi.findIndex(
      (a) => a.kegiatan_id === kegiatanId && a.warga_id === wargaId
    );

    let recordToSave: AbsensiRecord;
    if (idx >= 0) {
      const existingTime = prevAbsensi[idx].waktu_absen;
      const validExistingTime = existingTime && existingTime !== "-" ? existingTime : currentTime;
      recordToSave = {
        ...prevAbsensi[idx],
        status,
        waktu_absen: status === "alpa" ? "-" : validExistingTime,
        keterangan: keterangan !== undefined ? keterangan : prevAbsensi[idx].keterangan,
      };
      const copy = [...prevAbsensi];
      copy[idx] = recordToSave;
      absensiListRef.current = copy;
      setAbsensiList(copy);
    } else {
      recordToSave = {
        id: `ab-${kegiatanId}-${wargaId}`,
        kegiatan_id: kegiatanId,
        warga_id: wargaId,
        status,
        waktu_absen: status === "alpa" ? "-" : currentTime,
        keterangan: keterangan || "",
      };
      const nextAbs = [...prevAbsensi, recordToSave];
      absensiListRef.current = nextAbs;
      setAbsensiList(nextAbs);
    }

    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase
          .from("absensi_kegiatan")
          .upsert(recordToSave, { onConflict: "kegiatan_id,warga_id" });
        if (error) console.error("Gagal mengupdate absensi di Supabase:", error);
      } catch (e) {
        console.error("Gagal mengupdate absensi di Supabase:", e);
      }
    }
  };

  const batchSetAbsensi = async (kegiatanId: string, status: StatusKehadiran) => {
    const currentTime = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const prevAbs = absensiListRef.current;
    const existingMap = new Map(
      prevAbs
        .filter((a) => a.kegiatan_id === kegiatanId)
        .map((a) => [a.warga_id, a])
    );

    const upsertedForKegiatan: AbsensiRecord[] = wargaListRef.current.map((w) => {
      const existing = existingMap.get(w.id);
      const validTime =
        existing?.waktu_absen && existing.waktu_absen !== "-"
          ? existing.waktu_absen
          : currentTime;
      return {
        id: existing?.id || `ab-${kegiatanId}-${w.id}`,
        kegiatan_id: kegiatanId,
        warga_id: w.id,
        status,
        waktu_absen: status === "alpa" ? "-" : validTime,
        keterangan: existing?.keterangan || "",
      };
    });

    const otherAbs = prevAbs.filter((a) => a.kegiatan_id !== kegiatanId);
    const nextAbs = [...otherAbs, ...upsertedForKegiatan];
    absensiListRef.current = nextAbs;
    setAbsensiList(nextAbs);

    if (isSupabaseConfigured && supabase && upsertedForKegiatan.length > 0) {
      try {
        const { error } = await supabase
          .from("absensi_kegiatan")
          .upsert(upsertedForKegiatan, { onConflict: "kegiatan_id,warga_id" });
        if (error) console.error("Gagal batch update absensi di Supabase:", error);
      } catch (e) {
        console.error("Gagal batch update absensi di Supabase:", e);
      }
    }
  };

  const resetToDefaultData = async () => {
    settingsRef.current = initialSettings;
    wargaListRef.current = initialWarga;
    iuranListRef.current = initialIuran;
    transaksiListRef.current = initialTransaksi;
    kegiatanListRef.current = initialKegiatan;
    absensiListRef.current = initialAbsensi;

    setSettings(initialSettings);
    setWargaList(initialWarga);
    setIuranList(initialIuran);
    setTransaksiList(initialTransaksi);
    setKegiatanList(initialKegiatan);
    setAbsensiList(initialAbsensi);
    try {
      Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
    } catch (e) {
      console.error(e);
    }

    if (isSupabaseConfigured && supabase) {
      try {
        // Re-seed Supabase with overwrite
        await seedInitialDataToSupabase(true);
      } catch (e) {
        console.error("Gagal reset data di Supabase:", e);
      }
    }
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
        transaksiList,
        addTransaksi,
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
        syncWithSupabase,
        resetToDefaultData,
        totalKas,
        totalPemasukan,
        totalPengeluaran,
        pemasukanBulanIni,
        pengeluaranBulanIni,
        iuranBulanIniPersen,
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
