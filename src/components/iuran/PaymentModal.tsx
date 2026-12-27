"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Warga, IuranBulanan, StatusPembayaran, MetodePembayaran } from "@/lib/types";
import { useStore } from "@/lib/store";
import { useAuth } from "@/lib/auth-context";
import { formatRupiah, formatMonthName, formatDateIndo, getLocalDateString } from "@/lib/utils";
import {
  buildTagihanWaMessage,
  buildWhatsAppUrl,
  getMaxBulanTagihan,
  getSavedWaPaymentNote,
  getUnpaidMonthsForWarga,
  normalizePhoneToWa,
} from "@/lib/whatsapp";
import {
  CheckCircle2,
  XCircle,
  Printer,
  CreditCard,
  QrCode,
  Banknote,
  Receipt,
  MessageCircle,
} from "lucide-react";

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  warga: Warga | null;
  bulan: number;
  tahun: number;
  jenis?: "bulanan" | "sosial";
}

interface PaymentModalContentProps {
  onClose: () => void;
  warga: Warga;
  bulan: number;
  tahun: number;
  jenis: "bulanan" | "sosial";
}

function PaymentModalContent({ onClose, warga, bulan, tahun, jenis }: PaymentModalContentProps) {
  const {
    iuranList,
    iuranSosialList,
    updateIuranStatus,
    updateIuranSosialStatus,
    settings,
  } = useStore();
  const { canEdit } = useAuth();

  const isSosial = jenis === "sosial";
  const activeIuranList = isSosial ? iuranSosialList : iuranList;
  const defaultNominal = isSosial
    ? settings.nominal_iuran_sosial || 5000
    : settings.nominal_iuran_bulanan;
  const kwitansiPrefix = isSosial ? "KW-SOS" : "KW";

  const record: IuranBulanan | undefined = activeIuranList.find(
    (i) => i.warga_id === warga.id && i.tahun === tahun && i.bulan === bulan
  );

  const [status, setStatus] = useState<StatusPembayaran>(() => {
    if (record?.status) return record.status;
    if (warga.status_iuran === "lansia" || warga.status_iuran === "keringanan") return "bebas";
    return canEdit ? "lunas" : "belum";
  });
  const [nominal, setNominal] = useState<number>(() => record?.nominal || defaultNominal);
  const [metodeBayar, setMetodeBayar] = useState<MetodePembayaran>(() => record?.metode_bayar || "tunai");
  const [tanggalBayar, setTanggalBayar] = useState<string>(
    () => record?.tanggal_bayar || getLocalDateString()
  );
  const [catatan, setCatatan] = useState<string>(() => record?.catatan || "");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!canEdit || saving) return;
    setErrorMsg(null);
    const validNominal =
      status === "lunas" ? Math.max(0, Number(nominal) || 0) : Number(nominal) || defaultNominal;
    if (status === "lunas" && validNominal <= 0) {
      setErrorMsg("Nominal pembayaran harus lebih besar dari 0.");
      return;
    }

    setSaving(true);
    const updater = isSosial ? updateIuranSosialStatus : updateIuranStatus;
    const res = await updater({
      wargaId: warga.id,
      tahun,
      bulan,
      status,
      nominal: validNominal,
      metodeBayar: status === "lunas" ? metodeBayar : null,
      tanggalBayar: status === "lunas" ? tanggalBayar : null,
      catatan,
    });
    setSaving(false);

    if (!res.success) {
      setErrorMsg(
        res.message ||
          (isSosial
            ? "Gagal menyimpan status pembayaran iuran dana sosial."
            : "Gagal menyimpan status pembayaran iuran.")
      );
      return;
    }

    onClose();
  };

  const handlePrintReceipt = () => {
    window.print();
  };

  const handleTagihWa = () => {
    const maxBulan = getMaxBulanTagihan(tahun, settings.tahun_aktif);
    const unpaidItems = getUnpaidMonthsForWarga({
      warga,
      iuranList: activeIuranList,
      tahun,
      maxBulan: Math.max(maxBulan, bulan),
      nominalDefault: defaultNominal,
    });

    const itemsToBill =
      unpaidItems.length > 0
        ? unpaidItems
        : [{ bulan, nominal: Number(nominal) || defaultNominal }];

    const message = buildTagihanWaMessage({
      warga,
      unpaidItems: itemsToBill,
      tahun,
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

  const isLunas = status === "lunas";
  const hasValidWaPhone = Boolean(normalizePhoneToWa(warga.no_hp));

  return (
    <div className="space-y-4">
        {/* Resident Summary Banner */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold text-sm">
              {warga.nama.substring(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                {warga.nama}
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700">
                  {warga.blok || warga.rt}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                NIK: {warga.nik} • {warga.alamat}
              </div>
            </div>
          </div>
          <Badge
            variant={
              status === "lunas"
                ? "success"
                : status === "bebas"
                ? "info"
                : "warning"
            }
            className="uppercase text-[11px]"
          >
            {status}
          </Badge>
        </div>

        {/* Read-only notice for Warga */}
        {!canEdit && (
          <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-[11px] font-medium text-blue-700 dark:text-blue-300">
            Mode Lihat Saja: Anda login sebagai Warga sehingga tidak dapat mengubah status pembayaran.
          </div>
        )}

        {errorMsg && (
          <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Status Toggle Buttons */}
        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5 block">
            Status Pembayaran
          </label>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => canEdit && setStatus("lunas")}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold border transition-all disabled:cursor-default ${
                status === "lunas"
                  ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                  : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 disabled:opacity-60"
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              Lunas
            </button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => canEdit && setStatus("belum")}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold border transition-all disabled:cursor-default ${
                status === "belum"
                  ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                  : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 disabled:opacity-60"
              }`}
            >
              <XCircle className="h-4 w-4" />
              Belum Bayar
            </button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => canEdit && setStatus("bebas")}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold border transition-all disabled:cursor-default ${
                status === "bebas"
                  ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                  : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 disabled:opacity-60"
              }`}
            >
              Bebas Iuran
            </button>
          </div>
        </div>

        {/* If Lunas: Payment Details Form */}
        {isLunas && (
          <div className="space-y-3.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                  Nominal Iuran (Rp)
                </label>
                <Input
                  type="number"
                  disabled={!canEdit}
                  value={nominal}
                  onChange={(e) => setNominal(Number(e.target.value))}
                  placeholder={String(defaultNominal)}
                  className="font-semibold"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                  Tanggal Pembayaran
                </label>
                <Input
                  type="date"
                  disabled={!canEdit}
                  value={tanggalBayar}
                  onChange={(e) => setTanggalBayar(e.target.value)}
                />
              </div>
            </div>

            {/* Payment Method */}
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5 block">
                Metode Pembayaran
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => canEdit && setMetodeBayar("tunai")}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-semibold border transition-all disabled:cursor-default ${
                    metodeBayar === "tunai"
                      ? "bg-slate-900 text-white dark:bg-emerald-600 border-transparent shadow-xs"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 disabled:opacity-60"
                  }`}
                >
                  <Banknote className="h-3.5 w-3.5" />
                  Tunai
                </button>
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => canEdit && setMetodeBayar("transfer")}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-semibold border transition-all disabled:cursor-default ${
                    metodeBayar === "transfer"
                      ? "bg-slate-900 text-white dark:bg-emerald-600 border-transparent shadow-xs"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 disabled:opacity-60"
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  Transfer
                </button>
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => canEdit && setMetodeBayar("qris")}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-semibold border transition-all disabled:cursor-default ${
                    metodeBayar === "qris"
                      ? "bg-slate-900 text-white dark:bg-emerald-600 border-transparent shadow-xs"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 disabled:opacity-60"
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  QRIS Desa
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                Catatan Tambahan (Opsional)
              </label>
              <Input
                type="text"
                disabled={!canEdit}
                placeholder={canEdit ? "Contoh: Dititipkan melalui Pak RT 01" : "Tidak ada catatan"}
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* Digital Receipt Mini Preview Box */}
        {isLunas && (
          <div className="mt-3 p-3.5 rounded-xl border border-dashed border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20 text-xs text-slate-700 dark:text-slate-300">
            <div className="flex items-center justify-between font-bold text-emerald-800 dark:text-emerald-300 mb-2">
              <span className="flex items-center gap-1.5">
                <Receipt className="h-3.5 w-3.5" />
                Bukti Kwitansi Digital #{record?.kwitansi_no || `${kwitansiPrefix}-${tahun}-${String(bulan).padStart(2, "0")}-${warga.id.toUpperCase()}`}
              </span>
              <button
                type="button"
                onClick={handlePrintReceipt}
                className="text-[11px] underline flex items-center gap-1 hover:text-emerald-600"
              >
                <Printer className="h-3 w-3" />
                Cetak Struk
              </button>
            </div>
            <div className="grid grid-cols-2 gap-y-1 text-[11px]">
              <div>Jumlah Bayar: <span className="font-bold text-slate-900 dark:text-white">{formatRupiah(nominal)}</span></div>
              <div>Metode: <span className="capitalize font-semibold">{metodeBayar}</span></div>
              <div>Penerima: <span>{settings.bendahara}</span></div>
              <div>Tanggal: <span>{formatDateIndo(tanggalBayar)}</span></div>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-between gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            {canEdit && status === "belum" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasValidWaPhone}
                onClick={handleTagihWa}
                title={
                  hasValidWaPhone
                    ? "Kirim pesan tagihan WhatsApp otomatis ke warga ini"
                    : "Nomor HP/WA warga belum valid"
                }
                className="text-xs border-emerald-600/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
              >
                <MessageCircle className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                Tagih via WA
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
              {canEdit ? "Batal" : "Tutup"}
            </Button>
            {canEdit && (
              <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan Perubahan"}
              </Button>
            )}
          </div>
        </div>
      </div>
  );
}

export function PaymentModal({
  isOpen,
  onClose,
  warga,
  bulan,
  tahun,
  jenis = "bulanan",
}: PaymentModalProps) {
  const { canEdit } = useAuth();
  if (!isOpen || !warga) return null;

  const isSosial = jenis === "sosial";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <Receipt className={`h-5 w-5 ${isSosial ? "text-teal-600" : "text-emerald-600"}`} />
          <span>
            {isSosial
              ? canEdit
                ? "Konfirmasi Iuran Dana Sosial"
                : "Detail Iuran Dana Sosial"
              : canEdit
              ? "Konfirmasi Iuran Kas Bulanan"
              : "Detail Iuran Kas Bulanan"}
          </span>
        </div>
      }
      description={`Periode ${formatMonthName(bulan - 1)} ${tahun}`}
      maxWidth="md"
    >
      <PaymentModalContent
        key={`${jenis}-${warga.id}-${tahun}-${bulan}`}
        warga={warga}
        bulan={bulan}
        tahun={tahun}
        jenis={jenis}
        onClose={onClose}
      />
    </Modal>
  );
}
