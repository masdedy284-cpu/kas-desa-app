"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStore } from "@/lib/store";
import { useAuth } from "@/lib/auth-context";
import { TipeTransaksi, TransaksiKas } from "@/lib/types";
import { getLocalDateString } from "@/lib/utils";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";

interface AddKasModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaksiToEdit?: TransaksiKas | null;
}

const CATEGORIES_INCOME = [
  "Iuran Kas Bulanan",
  "Iuran Dana Sosial",
  "Donasi / Sumbangan",
  "Dana Bantuan Sosial",
  "Kas Paguyuban",
  "Pendapatan Lainnya",
];

const CATEGORIES_EXPENSE = [
  "Santunan Kematian",
  "Bantuan Warga Sakit",
  "Kerja Bakti & Fasum",
  "Kegiatan Warga",
  "Konsumsi & Musyawarah",
  "Operasional & ATK",
];

function KasFormContent({
  onClose,
  transaksiToEdit,
}: {
  onClose: () => void;
  transaksiToEdit?: TransaksiKas | null;
}) {
  const { addTransaksi, updateTransaksi, settings } = useStore();
  const { canEdit } = useAuth();
  const isEditing = Boolean(transaksiToEdit);

  const [tipe, setTipe] = useState<TipeTransaksi>(() => transaksiToEdit?.tipe || "pemasukan");
  const [kategori, setKategori] = useState<string>(
    () => transaksiToEdit?.kategori || CATEGORIES_INCOME[0]
  );
  const [nominal, setNominal] = useState<string>(() =>
    transaksiToEdit ? String(transaksiToEdit.nominal) : ""
  );
  const [tanggal, setTanggal] = useState<string>(
    () => transaksiToEdit?.tanggal || getLocalDateString()
  );
  const [uraian, setUraian] = useState<string>(() => transaksiToEdit?.uraian || "");
  const [penanggungJawab, setPenanggungJawab] = useState<string>(
    () => transaksiToEdit?.penanggung_jawab || settings.bendahara || "Bendahara"
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const baseCategories = tipe === "pemasukan" ? CATEGORIES_INCOME : CATEGORIES_EXPENSE;
  const categoryOptions = baseCategories.includes(kategori)
    ? baseCategories
    : [kategori, ...baseCategories];

  const handleTypeChange = (newType: TipeTransaksi) => {
    setTipe(newType);
    const nextList = newType === "pemasukan" ? CATEGORIES_INCOME : CATEGORIES_EXPENSE;
    if (!nextList.includes(kategori)) {
      setKategori(nextList[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    setErrorMsg(null);
    if (!nominal || Number(nominal) <= 0 || !uraian.trim()) {
      setErrorMsg("Nominal harus lebih besar dari 0 dan uraian wajib diisi.");
      return;
    }

    const payload = {
      tanggal,
      tipe,
      kategori,
      nominal: Number(nominal),
      uraian: uraian.trim(),
      penanggung_jawab: penanggungJawab.trim() || settings.bendahara || "Bendahara",
    };

    setSaving(true);
    const res = transaksiToEdit
      ? await updateTransaksi(transaksiToEdit.id, payload)
      : await addTransaksi(payload);
    setSaving(false);

    if (!res.success) {
      setErrorMsg(res.message || "Gagal menyimpan transaksi kas.");
      return;
    }

    onClose();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}
      {/* Transaction Type Selector */}
      <div>
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5 block">
          Jenis Transaksi
        </label>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => handleTypeChange("pemasukan")}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold border transition-all ${
              tipe === "pemasukan"
                ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50"
            }`}
          >
            <ArrowDownLeft className="h-4 w-4" />
            Pemasukan (Kas Masuk)
          </button>
          <button
            type="button"
            onClick={() => handleTypeChange("pengeluaran")}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold border transition-all ${
              tipe === "pengeluaran"
                ? "bg-rose-600 text-white border-rose-600 shadow-sm"
                : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50"
            }`}
          >
            <ArrowUpRight className="h-4 w-4" />
            Pengeluaran (Kas Keluar)
          </button>
        </div>
      </div>

      {/* Amount & Date */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Nominal (Rp) *
          </label>
          <Input
            type="number"
            required
            min="1"
            step="any"
            placeholder="Contoh: 150000"
            value={nominal}
            onChange={(e) => setNominal(e.target.value)}
            className="font-semibold text-base"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Tanggal Transaksi *
          </label>
          <Input
            type="date"
            required
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
          />
        </div>
      </div>

      {/* Category & Person in Charge */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Kategori Kas *
          </label>
          <select
            value={kategori}
            onChange={(e) => setKategori(e.target.value)}
            className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            {categoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Penanggung Jawab
          </label>
          <Input
            type="text"
            placeholder="Nama penanggung jawab"
            value={penanggungJawab}
            onChange={(e) => setPenanggungJawab(e.target.value)}
          />
        </div>
      </div>

      {/* Description */}
      <div>
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
          Uraian / Keterangan Transaksi *
        </label>
        <Input
          type="text"
          required
          placeholder="Contoh: Santunan warga musibah sakit duka RT 02"
          value={uraian}
          onChange={(e) => setUraian(e.target.value)}
        />
      </div>

      <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
        <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={saving}>
          Batal
        </Button>
        <Button type="submit" variant="primary" size="sm" disabled={saving}>
          {saving ? "Menyimpan..." : isEditing ? "Simpan Perubahan" : "Simpan Transaksi"}
        </Button>
      </div>
    </form>
  );
}

export function AddKasModal({ isOpen, onClose, transaksiToEdit }: AddKasModalProps) {
  const { canEdit } = useAuth();
  if (!isOpen || !canEdit) return null;

  const isEditing = Boolean(transaksiToEdit);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Transaksi Kas Sosial" : "Catat Transaksi Kas Sosial"}
      description={
        isEditing
          ? "Perbarui rincian transaksi buku kas umum"
          : "Pencatatan buku kas umum kas sosial warga desa"
      }
      maxWidth="md"
    >
      <KasFormContent
        key={transaksiToEdit?.id || "new-kas"}
        onClose={onClose}
        transaksiToEdit={transaksiToEdit}
      />
    </Modal>
  );
}
