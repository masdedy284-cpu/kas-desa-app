import { NextRequest, NextResponse } from "next/server";
import { SupabaseClient } from "@supabase/supabase-js";
import { getSessionUser } from "@/lib/auth-server";
import { getSupabaseServerClient, SupabaseServerClientInfo } from "@/lib/supabase/server";
import {
  initialSettings,
  initialWarga,
  initialIuran,
  initialIuranSosial,
  initialTransaksi,
  initialKegiatan,
  initialAbsensi,
} from "@/lib/initialData";
import {
  AbsensiRecord,
  DesaSettings,
  IuranBulanan,
  KategoriKegiatan,
  KegiatanDesa,
  MetodePembayaran,
  StatusIuranWarga,
  StatusKehadiran,
  StatusPembayaran,
  TipeTransaksi,
  TransaksiKas,
  Warga,
} from "@/lib/types";

const VALID_STATUS_IURAN_WARGA = new Set<StatusIuranWarga>([
  "aktif",
  "keringanan",
  "pindah",
  "lansia",
]);
const VALID_STATUS_PEMBAYARAN = new Set<StatusPembayaran>(["lunas", "belum", "bebas"]);
const VALID_METODE_BAYAR = new Set<MetodePembayaran>(["tunai", "transfer", "qris"]);
const VALID_TIPE_TRANSAKSI = new Set<TipeTransaksi>(["pemasukan", "pengeluaran"]);
const VALID_KATEGORI_KEGIATAN = new Set<KategoriKegiatan>([
  "musyawarah",
  "gotong_royong",
  "ronda",
  "posyandu",
  "keagamaan",
  "lainnya",
]);
const VALID_STATUS_KEGIATAN = new Set<"selesai" | "berlangsung" | "mendatang">([
  "selesai",
  "berlangsung",
  "mendatang",
]);
const VALID_STATUS_KEHADIRAN = new Set<StatusKehadiran>(["hadir", "izin", "sakit", "alpa"]);

function createUniqueId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function getJakartaDateString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function getJakartaTimeString(): string {
  return new Date().toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

function isMissingSchemaError(
  error: { message?: string; code?: string } | null | undefined,
  identifier?: string
): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = error.message || "";
  const codeMatch =
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST205" ||
    code === "PGRST204";
  const textMatch = /does not exist|could not find the (table|column)/i.test(msg);
  if (!codeMatch && !textMatch) return false;
  if (!identifier) return true;
  return msg.toLowerCase().includes(identifier.toLowerCase());
}

function formatSupabaseWriteError(
  error: { message?: string; code?: string } | null | undefined,
  serverInfo: Pick<SupabaseServerClientInfo, "hasServiceRoleKey" | "serviceKeyRole" | "projectRefMismatch">
): string {
  const raw = error?.message || "Gagal menyimpan data ke Supabase.";
  const codePrefix = error?.code ? `[${error.code}] ` : "";

  if (error?.code === "23505") {
    return `Data duplikat: nilai unik (misalnya NIK atau periode) sudah terdaftar. (${codePrefix}${raw})`;
  }

  if (serverInfo.projectRefMismatch) {
    return `SUPABASE_SERVICE_ROLE_KEY berasal dari proyek Supabase yang berbeda dengan URL Supabase Anda. (${codePrefix}${raw})`;
  }

  const isRlsOrPerm =
    error?.code === "42501" ||
    /row-level security|permission denied/i.test(raw);
  if (isRlsOrPerm) {
    if (!serverInfo.hasServiceRoleKey) {
      return `Database Supabase menolak penulisan karena kebijakan RLS aktif dan SUPABASE_SERVICE_ROLE_KEY belum terpasang di Vercel/.env.local. (${codePrefix}${raw})`;
    }
    if (serverInfo.serviceKeyRole === "anon" || serverInfo.serviceKeyRole === "publishable") {
      return `Nilai SUPABASE_SERVICE_ROLE_KEY di Vercel terdeteksi sebagai key '${serverInfo.serviceKeyRole}' (key publik), bukan key 'service_role' / 'sb_secret_'. Salin key dari bagian Secret / Legacy service_role di Supabase lalu redeploy Vercel. (${codePrefix}${raw})`;
    }
    if (
      /permission denied for (table|schema|sequence)/i.test(raw) &&
      (serverInfo.serviceKeyRole === "service_role" || serverInfo.serviceKeyRole === "secret")
    ) {
      return `Role 'service_role' belum memiliki hak akses (GRANT) ke tabel Supabase (${codePrefix}${raw}). Jalankan GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role; dan GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role; di SQL Editor Supabase.`;
    }
    return `Database Supabase menolak penulisan: ${codePrefix}${raw}. Pastikan SUPABASE_SERVICE_ROLE_KEY di Vercel adalah secret/service_role key milik proyek yang sama lalu redeploy.`;
  }
  return `${codePrefix}${raw}`;
}

async function computeCurrentSaldo(client: SupabaseClient): Promise<number> {
  const { data, error } = await client
    .from("transaksi_kas")
    .select("tipe, nominal");
  if (error || !data) return 0;
  return data.reduce((acc, row) => {
    const nom = Number(row.nominal) || 0;
    return row.tipe === "pemasukan" ? acc + nom : acc - nom;
  }, 0);
}

async function seedDatabase(client: SupabaseClient, forceOverwrite: boolean) {
  const upsertOpts = forceOverwrite ? undefined : { ignoreDuplicates: true };

  const settingsPayload = {
    id: 1,
    nama_desa: initialSettings.nama_desa,
    dusun: initialSettings.dusun,
    kecamatan: initialSettings.kecamatan,
    kabupaten: initialSettings.kabupaten,
    provinsi: initialSettings.provinsi,
    kepala_desa: initialSettings.kepala_desa,
    bendahara: initialSettings.bendahara,
    sekretaris: initialSettings.sekretaris,
    nominal_iuran_bulanan: initialSettings.nominal_iuran_bulanan,
    nominal_iuran_sosial: initialSettings.nominal_iuran_sosial,
    tahun_aktif: initialSettings.tahun_aktif,
  };

  const results = await Promise.all([
    client.from("pengaturan_desa").upsert(settingsPayload, upsertOpts),
    client.from("warga").upsert(
      initialWarga.map((w) => ({
        id: w.id,
        nik: w.nik,
        nama: w.nama,
        blok: w.blok,
        rt: w.rt || w.blok,
        no_hp: w.no_hp,
        alamat: w.alamat,
        status_kk: w.status_kk,
        status_iuran: w.status_iuran,
        pekerjaan: w.pekerjaan,
      })),
      upsertOpts
    ),
    client.from("iuran_bulanan").upsert(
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
    client.from("transaksi_kas").upsert(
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
    client.from("kegiatan_desa").upsert(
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
    client.from("absensi_kegiatan").upsert(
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

  if (results[0].error && isMissingSchemaError(results[0].error, "nominal_iuran_sosial")) {
    const legacySettings = { ...settingsPayload } as Record<string, unknown>;
    delete legacySettings.nominal_iuran_sosial;
    const retrySettings = await client.from("pengaturan_desa").upsert(legacySettings, upsertOpts);
    if (retrySettings.error) return retrySettings.error;
  } else if (results[0].error) {
    return results[0].error;
  }

  const coreErr = results.slice(1).find((r) => r.error)?.error || null;
  if (coreErr) return coreErr;

  // Seed iuran_dana_sosial jika tabelnya sudah ada di Supabase
  const { error: sosialSeedErr } = await client.from("iuran_dana_sosial").upsert(
    initialIuranSosial.map((i) => ({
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
  );
  if (sosialSeedErr && !isMissingSchemaError(sosialSeedErr, "iuran_dana_sosial")) {
    return sosialSeedErr;
  }

  return null;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Sesi login tidak valid. Silakan masuk kembali." },
      { status: 401 }
    );
  }
  const serverInfo = getSupabaseServerClient();
  const { isConfigured, hasServiceRoleKey, serviceKeyRole, projectRefMismatch } = serverInfo;
  return NextResponse.json(
    {
      success: true,
      role: user.role,
      isConfigured,
      hasServiceRoleKey,
      serviceKeyRole,
      projectRefMismatch,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Sesi login tidak valid. Silakan masuk kembali." },
      { status: 401 }
    );
  }
  if (user.role !== "bendahara") {
    return NextResponse.json(
      { success: false, message: "Akses ditolak. Hanya Bendahara yang dapat mengubah data." },
      { status: 403 }
    );
  }

  let body: { action?: string; payload?: Record<string, unknown> };
  try {
    body = (await request.json()) as { action?: string; payload?: Record<string, unknown> };
  } catch {
    return NextResponse.json(
      { success: false, message: "Format permintaan tidak valid." },
      { status: 400 }
    );
  }

  const action = body.action;
  const payload = body.payload ?? {};
  const serverInfo = getSupabaseServerClient();
  const { client, isConfigured } = serverInfo;

  try {
    switch (action) {
      case "updateSettings": {
        const s = payload as Partial<DesaSettings>;
        const merged = {
          nama_desa: typeof s.nama_desa === "string" && s.nama_desa.trim() ? s.nama_desa.trim() : initialSettings.nama_desa,
          dusun: typeof s.dusun === "string" && s.dusun.trim() ? s.dusun.trim() : initialSettings.dusun,
          kecamatan: typeof s.kecamatan === "string" && s.kecamatan.trim() ? s.kecamatan.trim() : initialSettings.kecamatan,
          kabupaten: typeof s.kabupaten === "string" && s.kabupaten.trim() ? s.kabupaten.trim() : initialSettings.kabupaten,
          provinsi: typeof s.provinsi === "string" && s.provinsi.trim() ? s.provinsi.trim() : initialSettings.provinsi,
          kepala_desa: typeof s.kepala_desa === "string" && s.kepala_desa.trim() ? s.kepala_desa.trim() : initialSettings.kepala_desa,
          bendahara: typeof s.bendahara === "string" && s.bendahara.trim() ? s.bendahara.trim() : initialSettings.bendahara,
          sekretaris: typeof s.sekretaris === "string" && s.sekretaris.trim() ? s.sekretaris.trim() : initialSettings.sekretaris,
          nominal_iuran_bulanan:
            Number(s.nominal_iuran_bulanan) > 0
              ? Number(s.nominal_iuran_bulanan)
              : initialSettings.nominal_iuran_bulanan,
          nominal_iuran_sosial:
            Number(s.nominal_iuran_sosial) > 0
              ? Number(s.nominal_iuran_sosial)
              : initialSettings.nominal_iuran_sosial,
          tahun_aktif:
            Number(s.tahun_aktif) >= 2020 && Number(s.tahun_aktif) <= 2100
              ? Number(s.tahun_aktif)
              : initialSettings.tahun_aktif,
        };

        if (isConfigured && client) {
          const { error } = await client.from("pengaturan_desa").upsert({
            id: 1,
            ...merged,
            updated_at: new Date().toISOString(),
          });
          if (error) {
            if (isMissingSchemaError(error, "nominal_iuran_sosial")) {
              return NextResponse.json(
                {
                  success: false,
                  message:
                    "Kolom nominal_iuran_sosial belum ada di tabel pengaturan_desa Supabase. Jalankan SQL migrasi terbaru di SQL Editor Supabase terlebih dahulu.",
                },
                { status: 500 }
              );
            }
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }

        return NextResponse.json({ success: true, data: merged });
      }

      case "addWarga": {
        const nik = typeof payload.nik === "string" ? payload.nik.trim() : "";
        const nama = typeof payload.nama === "string" ? payload.nama.trim() : "";
        const blok = typeof payload.blok === "string" ? payload.blok.trim() : "Blok A1";
        const alamat = typeof payload.alamat === "string" ? payload.alamat.trim() : "";
        const noHp = typeof payload.no_hp === "string" ? payload.no_hp.trim() : "";
        const pekerjaan = typeof payload.pekerjaan === "string" ? payload.pekerjaan.trim() : "";
        const statusKk =
          payload.status_kk === "Anggota Keluarga" ? "Anggota Keluarga" : "Kepala Keluarga";
        const statusIuran = VALID_STATUS_IURAN_WARGA.has(payload.status_iuran as StatusIuranWarga)
          ? (payload.status_iuran as StatusIuranWarga)
          : "aktif";

        if (!nik || !nama || !alamat) {
          return NextResponse.json(
            { success: false, message: "NIK, nama, dan alamat wajib diisi." },
            { status: 400 }
          );
        }

        const tahunAktif =
          Number(payload.tahun_aktif) >= 2020 ? Number(payload.tahun_aktif) : initialSettings.tahun_aktif;
        const nominalDefault =
          Number(payload.nominal_iuran_bulanan) > 0
            ? Number(payload.nominal_iuran_bulanan)
            : initialSettings.nominal_iuran_bulanan;
        const nominalSosialDefault =
          Number(payload.nominal_iuran_sosial) > 0
            ? Number(payload.nominal_iuran_sosial)
            : initialSettings.nominal_iuran_sosial;

        const id = createUniqueId("w");
        const newWarga: Warga = {
          id,
          nik,
          nama,
          blok,
          rt: blok,
          no_hp: noHp,
          alamat,
          status_kk: statusKk,
          status_iuran: statusIuran,
          pekerjaan,
        };

        const newDues: IuranBulanan[] = [];
        const newDuesSosial: IuranBulanan[] = [];
        for (let b = 1; b <= 12; b++) {
          const initStatus = statusIuran === "lansia" || statusIuran === "keringanan" ? "bebas" : "belum";
          newDues.push({
            id: `iuran-${id}-${b}-${tahunAktif}`,
            warga_id: id,
            tahun: tahunAktif,
            bulan: b,
            nominal: nominalDefault,
            status: initStatus,
            tanggal_bayar: null,
            metode_bayar: null,
          });
          newDuesSosial.push({
            id: `iuran-sosial-${id}-${b}-${tahunAktif}`,
            warga_id: id,
            tahun: tahunAktif,
            bulan: b,
            nominal: nominalSosialDefault,
            status: initStatus,
            tanggal_bayar: null,
            metode_bayar: null,
          });
        }

        if (isConfigured && client) {
          const { error: wErr } = await client.from("warga").insert({
            id: newWarga.id,
            nik: newWarga.nik,
            nama: newWarga.nama,
            blok: newWarga.blok,
            rt: newWarga.rt,
            no_hp: newWarga.no_hp,
            alamat: newWarga.alamat,
            status_kk: newWarga.status_kk,
            status_iuran: newWarga.status_iuran,
            pekerjaan: newWarga.pekerjaan,
          });
          if (wErr) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(wErr, serverInfo) },
              { status: 500 }
            );
          }

          const { error: iErr } = await client.from("iuran_bulanan").insert(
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
          if (iErr) {
            await client.from("warga").delete().eq("id", newWarga.id);
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(iErr, serverInfo) },
              { status: 500 }
            );
          }

          const { error: isErr } = await client.from("iuran_dana_sosial").insert(
            newDuesSosial.map((i) => ({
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
          if (isErr && !isMissingSchemaError(isErr, "iuran_dana_sosial")) {
            console.warn("Gagal membuat baris iuran_dana_sosial untuk warga baru:", isErr.message);
          }
        }

        return NextResponse.json({
          success: true,
          data: { warga: newWarga, dues: newDues, duesSosial: newDuesSosial },
        });
      }

      case "updateWarga": {
        const id = typeof payload.id === "string" ? payload.id.trim() : "";
        const updates = (payload.updates ?? {}) as Partial<Warga>;
        if (!id) {
          return NextResponse.json({ success: false, message: "ID warga tidak valid." }, { status: 400 });
        }

        const sanitized: Record<string, unknown> = {};
        if (typeof updates.nik === "string") sanitized.nik = updates.nik.trim();
        if (typeof updates.nama === "string") sanitized.nama = updates.nama.trim();
        if (typeof updates.blok === "string") {
          sanitized.blok = updates.blok.trim();
          sanitized.rt = updates.blok.trim();
        }
        if (typeof updates.no_hp === "string") sanitized.no_hp = updates.no_hp.trim();
        if (typeof updates.alamat === "string") sanitized.alamat = updates.alamat.trim();
        if (updates.status_kk === "Kepala Keluarga" || updates.status_kk === "Anggota Keluarga") {
          sanitized.status_kk = updates.status_kk;
        }
        if (VALID_STATUS_IURAN_WARGA.has(updates.status_iuran as StatusIuranWarga)) {
          sanitized.status_iuran = updates.status_iuran;
        }
        if (typeof updates.pekerjaan === "string") sanitized.pekerjaan = updates.pekerjaan.trim();

        if (isConfigured && client && Object.keys(sanitized).length > 0) {
          const { error } = await client.from("warga").update(sanitized).eq("id", id);
          if (error) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }

        return NextResponse.json({ success: true, data: sanitized });
      }

      case "deleteWarga": {
        const id = typeof payload.id === "string" ? payload.id.trim() : "";
        if (!id) {
          return NextResponse.json({ success: false, message: "ID warga tidak valid." }, { status: 400 });
        }

        if (isConfigured && client) {
          const { error } = await client.from("warga").delete().eq("id", id);
          if (error) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }

        return NextResponse.json({ success: true });
      }

      case "addTransaksi": {
        const tanggal = typeof payload.tanggal === "string" && payload.tanggal.trim() ? payload.tanggal.trim() : getJakartaDateString();
        const tipe = payload.tipe as TipeTransaksi;
        const kategori = typeof payload.kategori === "string" ? payload.kategori.trim() : "";
        const nominal = Number(payload.nominal);
        const uraian = typeof payload.uraian === "string" ? payload.uraian.trim() : "";
        const penanggungJawab =
          typeof payload.penanggung_jawab === "string" && payload.penanggung_jawab.trim()
            ? payload.penanggung_jawab.trim()
            : initialSettings.bendahara;

        if (!VALID_TIPE_TRANSAKSI.has(tipe) || !kategori || !uraian || !Number.isFinite(nominal) || nominal <= 0) {
          return NextResponse.json(
            { success: false, message: "Data transaksi kas tidak lengkap atau nominal tidak valid." },
            { status: 400 }
          );
        }

        let currentSaldo = Number(payload.current_saldo) || 0;
        if (isConfigured && client) {
          currentSaldo = await computeCurrentSaldo(client);
        }

        const delta = tipe === "pemasukan" ? nominal : -nominal;
        const newTx: TransaksiKas = {
          id: createUniqueId("tx"),
          tanggal,
          tipe,
          kategori,
          nominal,
          uraian,
          penanggung_jawab: penanggungJawab,
          saldo_setelah: currentSaldo + delta,
          created_at: new Date().toISOString(),
        };

        if (isConfigured && client) {
          const { error } = await client.from("transaksi_kas").insert(newTx);
          if (error) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }

        return NextResponse.json({ success: true, data: { transaksi: newTx } });
      }

      case "updateTransaksi": {
        const id = typeof payload.id === "string" ? payload.id.trim() : "";
        const updates = (payload.updates ?? {}) as Partial<TransaksiKas>;
        if (!id) {
          return NextResponse.json({ success: false, message: "ID transaksi tidak valid." }, { status: 400 });
        }

        const sanitized: Record<string, unknown> = {};
        if (typeof updates.tanggal === "string" && updates.tanggal.trim()) {
          sanitized.tanggal = updates.tanggal.trim();
        }
        if (updates.tipe !== undefined) {
          if (!VALID_TIPE_TRANSAKSI.has(updates.tipe)) {
            return NextResponse.json({ success: false, message: "Tipe transaksi tidak valid." }, { status: 400 });
          }
          sanitized.tipe = updates.tipe;
        }
        if (typeof updates.kategori === "string" && updates.kategori.trim()) {
          sanitized.kategori = updates.kategori.trim();
        }
        if (updates.nominal !== undefined) {
          const nom = Number(updates.nominal);
          if (!Number.isFinite(nom) || nom <= 0) {
            return NextResponse.json({ success: false, message: "Nominal harus lebih besar dari 0." }, { status: 400 });
          }
          sanitized.nominal = nom;
        }
        if (typeof updates.uraian === "string" && updates.uraian.trim()) {
          sanitized.uraian = updates.uraian.trim();
        }
        if (typeof updates.penanggung_jawab === "string" && updates.penanggung_jawab.trim()) {
          sanitized.penanggung_jawab = updates.penanggung_jawab.trim();
        }

        if (isConfigured && client && Object.keys(sanitized).length > 0) {
          const { error } = await client.from("transaksi_kas").update(sanitized).eq("id", id);
          if (error) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }

        return NextResponse.json({ success: true, data: sanitized });
      }

      case "deleteTransaksi": {
        const id = typeof payload.id === "string" ? payload.id.trim() : "";
        if (!id) {
          return NextResponse.json({ success: false, message: "ID transaksi tidak valid." }, { status: 400 });
        }

        if (isConfigured && client) {
          const { error } = await client.from("transaksi_kas").delete().eq("id", id);
          if (error) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }

        return NextResponse.json({ success: true });
      }

      case "updateIuranStatus": {
        const wargaId = typeof payload.wargaId === "string" ? payload.wargaId.trim() : "";
        const tahun = Number(payload.tahun);
        const bulan = Number(payload.bulan);
        const status = payload.status as StatusPembayaran;
        const nominalInput = payload.nominal !== undefined ? Number(payload.nominal) : undefined;
        const metodeBayarInput = payload.metodeBayar as MetodePembayaran | null | undefined;
        const tanggalBayarInput = typeof payload.tanggalBayar === "string" ? payload.tanggalBayar.trim() : null;
        const catatanInput = typeof payload.catatan === "string" ? payload.catatan : undefined;

        if (
          !wargaId ||
          !Number.isInteger(tahun) ||
          !Number.isInteger(bulan) ||
          bulan < 1 ||
          bulan > 12 ||
          !VALID_STATUS_PEMBAYARAN.has(status)
        ) {
          return NextResponse.json(
            { success: false, message: "Parameter status iuran tidak valid." },
            { status: 400 }
          );
        }

        if (status === "lunas" && nominalInput !== undefined && (!Number.isFinite(nominalInput) || nominalInput <= 0)) {
          return NextResponse.json(
            { success: false, message: "Nominal pembayaran harus lebih besar dari 0." },
            { status: 400 }
          );
        }

        const today = getJakartaDateString();
        const isNowLunas = status === "lunas";

        let oldRecord: Partial<IuranBulanan> | null = (payload.existingRecord as Partial<IuranBulanan> | null) ?? null;
        let bendaharaName =
          typeof payload.bendaharaName === "string" && payload.bendaharaName.trim()
            ? payload.bendaharaName.trim()
            : initialSettings.bendahara;
        let defaultNominal =
          Number(payload.nominalDefault) > 0
            ? Number(payload.nominalDefault)
            : initialSettings.nominal_iuran_bulanan;
        let wargaNama =
          typeof payload.wargaNama === "string" && payload.wargaNama.trim()
            ? payload.wargaNama.trim()
            : "Warga";

        if (isConfigured && client) {
          const [{ data: dbOld }, { data: dbSet }, { data: dbWarga }] = await Promise.all([
            client
              .from("iuran_bulanan")
              .select("*")
              .eq("warga_id", wargaId)
              .eq("tahun", tahun)
              .eq("bulan", bulan)
              .maybeSingle(),
            client.from("pengaturan_desa").select("bendahara, nominal_iuran_bulanan").eq("id", 1).maybeSingle(),
            client.from("warga").select("nama").eq("id", wargaId).maybeSingle(),
          ]);

          if (dbOld) oldRecord = dbOld as Partial<IuranBulanan>;
          if (dbSet?.bendahara) bendaharaName = dbSet.bendahara;
          if (dbSet?.nominal_iuran_bulanan) defaultNominal = Number(dbSet.nominal_iuran_bulanan);
          if (dbWarga?.nama) wargaNama = dbWarga.nama;
        }

        const wasLunas = oldRecord?.status === "lunas";
        const resolvedNominal =
          nominalInput !== undefined
            ? nominalInput
            : oldRecord?.nominal !== undefined
            ? Number(oldRecord.nominal)
            : defaultNominal;
        const resolvedMetode: MetodePembayaran | null = isNowLunas
          ? VALID_METODE_BAYAR.has(metodeBayarInput as MetodePembayaran)
            ? (metodeBayarInput as MetodePembayaran)
            : oldRecord?.metode_bayar && VALID_METODE_BAYAR.has(oldRecord.metode_bayar)
            ? oldRecord.metode_bayar
            : "tunai"
          : null;
        const resolvedTanggalBayar = isNowLunas
          ? tanggalBayarInput || oldRecord?.tanggal_bayar || today
          : null;

        const recordToSave: IuranBulanan = {
          id: oldRecord?.id || `iuran-${wargaId}-${bulan}-${tahun}`,
          warga_id: wargaId,
          tahun,
          bulan,
          nominal: resolvedNominal,
          status,
          tanggal_bayar: resolvedTanggalBayar,
          metode_bayar: resolvedMetode,
          catatan: catatanInput !== undefined ? catatanInput : oldRecord?.catatan || "",
          dicatat_oleh: isNowLunas ? bendaharaName : undefined,
          kwitansi_no: isNowLunas
            ? oldRecord?.kwitansi_no ||
              `KW-${tahun}-${String(bulan).padStart(2, "0")}-${wargaId.toUpperCase()}`
            : undefined,
        };

        let createdTx: TransaksiKas | null = null;
        if (isNowLunas && !wasLunas && resolvedNominal > 0) {
          let currentSaldo = Number(payload.current_saldo) || 0;
          if (isConfigured && client) {
            currentSaldo = await computeCurrentSaldo(client);
          }

          createdTx = {
            id: createUniqueId("tx"),
            tanggal: tanggalBayarInput || today,
            tipe: "pemasukan",
            kategori: "Iuran Kas Bulanan",
            nominal: resolvedNominal,
            uraian: `Iuran Kas Bulanan ${wargaNama} - Bln ${bulan}/${tahun}`,
            penanggung_jawab: bendaharaName,
            saldo_setelah: currentSaldo + resolvedNominal,
            created_at: new Date().toISOString(),
          };
        }

        if (isConfigured && client) {
          const { error: iErr } = await client.from("iuran_bulanan").upsert(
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
          if (iErr) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(iErr, serverInfo) },
              { status: 500 }
            );
          }

          if (createdTx) {
            const { error: tErr } = await client.from("transaksi_kas").insert(createdTx);
            if (tErr) {
              return NextResponse.json(
                { success: false, message: formatSupabaseWriteError(tErr, serverInfo) },
                { status: 500 }
              );
            }
          }
        }

        return NextResponse.json({
          success: true,
          data: { iuran: recordToSave, transaksi: createdTx },
        });
      }

      case "updateIuranSosialStatus": {
        const wargaId = typeof payload.wargaId === "string" ? payload.wargaId.trim() : "";
        const tahun = Number(payload.tahun);
        const bulan = Number(payload.bulan);
        const status = payload.status as StatusPembayaran;
        const nominalInput = payload.nominal !== undefined ? Number(payload.nominal) : undefined;
        const metodeBayarInput = payload.metodeBayar as MetodePembayaran | null | undefined;
        const tanggalBayarInput = typeof payload.tanggalBayar === "string" ? payload.tanggalBayar.trim() : null;
        const catatanInput = typeof payload.catatan === "string" ? payload.catatan : undefined;

        if (
          !wargaId ||
          !Number.isInteger(tahun) ||
          !Number.isInteger(bulan) ||
          bulan < 1 ||
          bulan > 12 ||
          !VALID_STATUS_PEMBAYARAN.has(status)
        ) {
          return NextResponse.json(
            { success: false, message: "Parameter status iuran dana sosial tidak valid." },
            { status: 400 }
          );
        }

        if (status === "lunas" && nominalInput !== undefined && (!Number.isFinite(nominalInput) || nominalInput <= 0)) {
          return NextResponse.json(
            { success: false, message: "Nominal pembayaran harus lebih besar dari 0." },
            { status: 400 }
          );
        }

        const today = getJakartaDateString();
        const isNowLunas = status === "lunas";

        let oldRecord: Partial<IuranBulanan> | null = (payload.existingRecord as Partial<IuranBulanan> | null) ?? null;
        let bendaharaName =
          typeof payload.bendaharaName === "string" && payload.bendaharaName.trim()
            ? payload.bendaharaName.trim()
            : initialSettings.bendahara;
        let defaultNominal =
          Number(payload.nominalDefault) > 0
            ? Number(payload.nominalDefault)
            : initialSettings.nominal_iuran_sosial;
        let wargaNama =
          typeof payload.wargaNama === "string" && payload.wargaNama.trim()
            ? payload.wargaNama.trim()
            : "Warga";

        if (isConfigured && client) {
          const [{ data: dbOld, error: oldErr }, { data: dbSet }, { data: dbWarga }] = await Promise.all([
            client
              .from("iuran_dana_sosial")
              .select("*")
              .eq("warga_id", wargaId)
              .eq("tahun", tahun)
              .eq("bulan", bulan)
              .maybeSingle(),
            client.from("pengaturan_desa").select("*").eq("id", 1).maybeSingle(),
            client.from("warga").select("nama").eq("id", wargaId).maybeSingle(),
          ]);

          if (oldErr && isMissingSchemaError(oldErr, "iuran_dana_sosial")) {
            return NextResponse.json(
              {
                success: false,
                message:
                  "Tabel iuran_dana_sosial belum tersedia di Supabase. Jalankan SQL migrasi di SQL Editor Supabase terlebih dahulu.",
              },
              { status: 500 }
            );
          }

          if (dbOld) oldRecord = dbOld as Partial<IuranBulanan>;
          if (dbSet?.bendahara) bendaharaName = dbSet.bendahara;
          if (dbSet?.nominal_iuran_sosial) defaultNominal = Number(dbSet.nominal_iuran_sosial);
          if (dbWarga?.nama) wargaNama = dbWarga.nama;
        }

        const wasLunas = oldRecord?.status === "lunas";
        const resolvedNominal =
          nominalInput !== undefined
            ? nominalInput
            : oldRecord?.nominal !== undefined
            ? Number(oldRecord.nominal)
            : defaultNominal;
        const resolvedMetode: MetodePembayaran | null = isNowLunas
          ? VALID_METODE_BAYAR.has(metodeBayarInput as MetodePembayaran)
            ? (metodeBayarInput as MetodePembayaran)
            : oldRecord?.metode_bayar && VALID_METODE_BAYAR.has(oldRecord.metode_bayar)
            ? oldRecord.metode_bayar
            : "tunai"
          : null;
        const resolvedTanggalBayar = isNowLunas
          ? tanggalBayarInput || oldRecord?.tanggal_bayar || today
          : null;

        const recordToSave: IuranBulanan = {
          id: oldRecord?.id || `iuran-sosial-${wargaId}-${bulan}-${tahun}`,
          warga_id: wargaId,
          tahun,
          bulan,
          nominal: resolvedNominal,
          status,
          tanggal_bayar: resolvedTanggalBayar,
          metode_bayar: resolvedMetode,
          catatan: catatanInput !== undefined ? catatanInput : oldRecord?.catatan || "",
          dicatat_oleh: isNowLunas ? bendaharaName : undefined,
          kwitansi_no: isNowLunas
            ? oldRecord?.kwitansi_no ||
              `KW-SOS-${tahun}-${String(bulan).padStart(2, "0")}-${wargaId.toUpperCase()}`
            : undefined,
        };

        let createdTx: TransaksiKas | null = null;
        if (isNowLunas && !wasLunas && resolvedNominal > 0) {
          let currentSaldo = Number(payload.current_saldo) || 0;
          if (isConfigured && client) {
            currentSaldo = await computeCurrentSaldo(client);
          }

          createdTx = {
            id: createUniqueId("tx"),
            tanggal: tanggalBayarInput || today,
            tipe: "pemasukan",
            kategori: "Iuran Dana Sosial",
            nominal: resolvedNominal,
            uraian: `Iuran Dana Sosial ${wargaNama} - Bln ${bulan}/${tahun}`,
            penanggung_jawab: bendaharaName,
            saldo_setelah: currentSaldo + resolvedNominal,
            created_at: new Date().toISOString(),
          };
        }

        if (isConfigured && client) {
          const { error: iErr } = await client.from("iuran_dana_sosial").upsert(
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
          if (iErr) {
            if (isMissingSchemaError(iErr, "iuran_dana_sosial")) {
              return NextResponse.json(
                {
                  success: false,
                  message:
                    "Tabel iuran_dana_sosial belum tersedia di Supabase. Jalankan SQL migrasi di SQL Editor Supabase terlebih dahulu.",
                },
                { status: 500 }
              );
            }
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(iErr, serverInfo) },
              { status: 500 }
            );
          }

          if (createdTx) {
            const { error: tErr } = await client.from("transaksi_kas").insert(createdTx);
            if (tErr) {
              return NextResponse.json(
                { success: false, message: formatSupabaseWriteError(tErr, serverInfo) },
                { status: 500 }
              );
            }
          }
        }

        return NextResponse.json({
          success: true,
          data: { iuran: recordToSave, transaksi: createdTx },
        });
      }

      case "addKegiatan": {
        const namaKegiatan = typeof payload.nama_kegiatan === "string" ? payload.nama_kegiatan.trim() : "";
        const tanggal = typeof payload.tanggal === "string" && payload.tanggal.trim() ? payload.tanggal.trim() : getJakartaDateString();
        const waktu = typeof payload.waktu === "string" ? payload.waktu.trim() : "";
        const lokasi = typeof payload.lokasi === "string" ? payload.lokasi.trim() : "";
        const kategori = VALID_KATEGORI_KEGIATAN.has(payload.kategori as KategoriKegiatan)
          ? (payload.kategori as KategoriKegiatan)
          : "musyawarah";
        const deskripsi = typeof payload.deskripsi === "string" ? payload.deskripsi.trim() : "";
        const penanggungJawab = typeof payload.penanggung_jawab === "string" ? payload.penanggung_jawab.trim() : "";
        const statusKegiatan = VALID_STATUS_KEGIATAN.has(
          payload.status_kegiatan as "selesai" | "berlangsung" | "mendatang"
        )
          ? (payload.status_kegiatan as "selesai" | "berlangsung" | "mendatang")
          : "mendatang";

        if (!namaKegiatan || !lokasi) {
          return NextResponse.json(
            { success: false, message: "Nama kegiatan dan lokasi wajib diisi." },
            { status: 400 }
          );
        }

        const newKg: KegiatanDesa = {
          id: createUniqueId("kg"),
          nama_kegiatan: namaKegiatan,
          tanggal,
          waktu,
          lokasi,
          kategori,
          deskripsi,
          penanggung_jawab: penanggungJawab,
          status_kegiatan: statusKegiatan,
        };

        if (isConfigured && client) {
          const { error } = await client.from("kegiatan_desa").insert(newKg);
          if (error) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }

        return NextResponse.json({ success: true, data: { kegiatan: newKg } });
      }

      case "updateKegiatan": {
        const id = typeof payload.id === "string" ? payload.id.trim() : "";
        const updates = (payload.updates ?? {}) as Partial<KegiatanDesa>;
        if (!id) {
          return NextResponse.json({ success: false, message: "ID kegiatan tidak valid." }, { status: 400 });
        }

        const sanitized: Record<string, unknown> = {};
        if (typeof updates.nama_kegiatan === "string") sanitized.nama_kegiatan = updates.nama_kegiatan.trim();
        if (typeof updates.tanggal === "string") sanitized.tanggal = updates.tanggal.trim();
        if (typeof updates.waktu === "string") sanitized.waktu = updates.waktu.trim();
        if (typeof updates.lokasi === "string") sanitized.lokasi = updates.lokasi.trim();
        if (VALID_KATEGORI_KEGIATAN.has(updates.kategori as KategoriKegiatan)) {
          sanitized.kategori = updates.kategori;
        }
        if (typeof updates.deskripsi === "string") sanitized.deskripsi = updates.deskripsi.trim();
        if (typeof updates.penanggung_jawab === "string") {
          sanitized.penanggung_jawab = updates.penanggung_jawab.trim();
        }
        if (VALID_STATUS_KEGIATAN.has(updates.status_kegiatan as "selesai" | "berlangsung" | "mendatang")) {
          sanitized.status_kegiatan = updates.status_kegiatan;
        }

        if (isConfigured && client && Object.keys(sanitized).length > 0) {
          const { error } = await client.from("kegiatan_desa").update(sanitized).eq("id", id);
          if (error) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }

        return NextResponse.json({ success: true, data: sanitized });
      }

      case "deleteKegiatan": {
        const id = typeof payload.id === "string" ? payload.id.trim() : "";
        if (!id) {
          return NextResponse.json({ success: false, message: "ID kegiatan tidak valid." }, { status: 400 });
        }

        if (isConfigured && client) {
          const { error } = await client.from("kegiatan_desa").delete().eq("id", id);
          if (error) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }

        return NextResponse.json({ success: true });
      }

      case "updateAbsensi": {
        const kegiatanId = typeof payload.kegiatanId === "string" ? payload.kegiatanId.trim() : "";
        const wargaId = typeof payload.wargaId === "string" ? payload.wargaId.trim() : "";
        const status = payload.status as StatusKehadiran;
        const keterangan = typeof payload.keterangan === "string" ? payload.keterangan : undefined;

        if (!kegiatanId || !wargaId || !VALID_STATUS_KEHADIRAN.has(status)) {
          return NextResponse.json(
            { success: false, message: "Parameter presensi tidak valid." },
            { status: 400 }
          );
        }

        const currentTime = getJakartaTimeString();
        let existing: Partial<AbsensiRecord> | null = (payload.existingRecord as Partial<AbsensiRecord> | null) ?? null;

        if (isConfigured && client) {
          const { data: dbExisting } = await client
            .from("absensi_kegiatan")
            .select("*")
            .eq("kegiatan_id", kegiatanId)
            .eq("warga_id", wargaId)
            .maybeSingle();
          if (dbExisting) existing = dbExisting as Partial<AbsensiRecord>;
        }

        const validExistingTime =
          existing?.waktu_absen && existing.waktu_absen !== "-"
            ? existing.waktu_absen
            : currentTime;

        const recordToSave: AbsensiRecord = {
          id: existing?.id || `ab-${kegiatanId}-${wargaId}`,
          kegiatan_id: kegiatanId,
          warga_id: wargaId,
          status,
          waktu_absen: status === "alpa" ? "-" : validExistingTime,
          keterangan: keterangan !== undefined ? keterangan : existing?.keterangan || "",
        };

        if (isConfigured && client) {
          const { error } = await client
            .from("absensi_kegiatan")
            .upsert(recordToSave, { onConflict: "kegiatan_id,warga_id" });
          if (error) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }

        return NextResponse.json({ success: true, data: { absensi: recordToSave } });
      }

      case "batchSetAbsensi": {
        const kegiatanId = typeof payload.kegiatanId === "string" ? payload.kegiatanId.trim() : "";
        const status = payload.status as StatusKehadiran;
        if (!kegiatanId || !VALID_STATUS_KEHADIRAN.has(status)) {
          return NextResponse.json(
            { success: false, message: "Parameter batch presensi tidak valid." },
            { status: 400 }
          );
        }

        const currentTime = getJakartaTimeString();
        let targetWargaIds = Array.isArray(payload.wargaIds)
          ? payload.wargaIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
          : [];
        const existingMap = new Map<string, Partial<AbsensiRecord>>();

        if (Array.isArray(payload.existingRecords)) {
          for (const rec of payload.existingRecords as Partial<AbsensiRecord>[]) {
            if (rec?.warga_id) existingMap.set(rec.warga_id, rec);
          }
        }

        if (isConfigured && client) {
          const [{ data: dbWarga }, { data: dbAbs }] = await Promise.all([
            client.from("warga").select("id"),
            client.from("absensi_kegiatan").select("*").eq("kegiatan_id", kegiatanId),
          ]);
          if (dbWarga && dbWarga.length > 0) {
            targetWargaIds = dbWarga.map((w) => w.id);
          }
          if (dbAbs) {
            existingMap.clear();
            for (const rec of dbAbs as Partial<AbsensiRecord>[]) {
              if (rec?.warga_id) existingMap.set(rec.warga_id, rec);
            }
          }
        }

        const upsertedForKegiatan: AbsensiRecord[] = targetWargaIds.map((wargaId) => {
          const existing = existingMap.get(wargaId);
          const validTime =
            existing?.waktu_absen && existing.waktu_absen !== "-"
              ? existing.waktu_absen
              : currentTime;
          return {
            id: existing?.id || `ab-${kegiatanId}-${wargaId}`,
            kegiatan_id: kegiatanId,
            warga_id: wargaId,
            status,
            waktu_absen: status === "alpa" ? "-" : validTime,
            keterangan: existing?.keterangan || "",
          };
        });

        if (isConfigured && client && upsertedForKegiatan.length > 0) {
          const { error } = await client
            .from("absensi_kegiatan")
            .upsert(upsertedForKegiatan, { onConflict: "kegiatan_id,warga_id" });
          if (error) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }

        return NextResponse.json({ success: true, data: { absensiList: upsertedForKegiatan } });
      }

      case "seedInitialData": {
        const forceOverwrite = Boolean(payload.forceOverwrite);
        if (isConfigured && client) {
          const error = await seedDatabase(client, forceOverwrite);
          if (error) {
            return NextResponse.json(
              { success: false, message: formatSupabaseWriteError(error, serverInfo) },
              { status: 500 }
            );
          }
        }
        return NextResponse.json({ success: true });
      }

      default:
        return NextResponse.json(
          { success: false, message: `Aksi "${String(action)}" tidak dikenal.` },
          { status: 400 }
        );
    }
  } catch (err) {
    console.error("Error in POST /api/store:", err);
    return NextResponse.json(
      { success: false, message: "Terjadi kesalahan server saat memproses perubahan data." },
      { status: 500 }
    );
  }
}
