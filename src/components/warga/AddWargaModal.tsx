"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStore } from "@/lib/store";
import { useAuth } from "@/lib/auth-context";
import { StatusIuranWarga, Warga } from "@/lib/types";
import { BLOK_OPTIONS } from "@/lib/initialData";

interface AddWargaModalProps {
  isOpen: boolean;
  onClose: () => void;
  wargaToEdit?: Warga | null;
}

function WargaFormContent({
  onClose,
  wargaToEdit,
}: {
  onClose: () => void;
  wargaToEdit?: Warga | null;
}) {
  const { addWarga, updateWarga, wargaList, settings } = useStore();
  const { canEdit } = useAuth();
  const isEditing = Boolean(wargaToEdit);

  const blokList = settings.blok_list || BLOK_OPTIONS;
  const initialBlok = wargaToEdit?.blok || wargaToEdit?.rt || blokList[0] || "Blok A1";

  const [nik, setNik] = useState(() => wargaToEdit?.nik || "");
  const [nama, setNama] = useState(() => wargaToEdit?.nama || "");
  const [blok, setBlok] = useState(() => initialBlok);
  const [noHp, setNoHp] = useState(() => wargaToEdit?.no_hp || "");
  const [alamat, setAlamat] = useState(() => wargaToEdit?.alamat || "");
  const [statusIuran, setStatusIuran] = useState<StatusIuranWarga>(
    () => wargaToEdit?.status_iuran || "aktif"
  );
  const [pekerjaan, setPekerjaan] = useState(() => wargaToEdit?.pekerjaan || "");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const blokOptions = blokList.includes(blok) ? blokList : [blok, ...blokList];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    setErrorMsg(null);
    const trimmedNik = nik.trim();
    if (!trimmedNik || !nama.trim() || !alamat.trim()) return;

    if (wargaList.some((w) => w.id !== wargaToEdit?.id && w.nik === trimmedNik)) {
      setErrorMsg("NIK sudah terdaftar di data warga.");
      return;
    }

    const payload = {
      nik: trimmedNik,
      nama: nama.trim(),
      blok,
      rt: blok,
      no_hp: noHp.trim(),
      alamat: alamat.trim(),
      status_kk: wargaToEdit?.status_kk || ("Kepala Keluarga" as const),
      status_iuran: statusIuran,
      pekerjaan: pekerjaan.trim(),
    };

    setSaving(true);
    const res = wargaToEdit
      ? await updateWarga(wargaToEdit.id, payload)
      : await addWarga(payload);
    setSaving(false);

    if (!res.success) {
      setErrorMsg(res.message || "Gagal menyimpan data warga.");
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
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            NIK (16 Digit) *
          </label>
          <Input
            type="text"
            required
            maxLength={16}
            placeholder="332301xxxxxxxxxx"
            value={nik}
            onChange={(e) => setNik(e.target.value)}
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Nama Lengkap *
          </label>
          <Input
            type="text"
            required
            placeholder="Contoh: Bpk. Ahmad Dahlan"
            value={nama}
            onChange={(e) => setNama(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Wilayah Blok *
          </label>
          <select
            value={blok}
            onChange={(e) => setBlok(e.target.value)}
            className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            {blokOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Nomor WhatsApp / HP
          </label>
          <Input
            type="tel"
            placeholder="0812-xxxx-xxxx"
            value={noHp}
            onChange={(e) => setNoHp(e.target.value)}
          />
        </div>
      </div>

      <div>
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
          Alamat Rumah *
        </label>
        <Input
          type="text"
          required
          placeholder="Contoh: Villa Danupayan Permai Blok A1 No. 05"
          value={alamat}
          onChange={(e) => setAlamat(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Status Iuran
          </label>
          <select
            value={statusIuran}
            onChange={(e) => setStatusIuran(e.target.value as StatusIuranWarga)}
            className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            <option value="aktif">Wajib Iuran (Aktif)</option>
            <option value="lansia">Bebas Iuran (Lansia / Dhuafa)</option>
            <option value="keringanan">Keringanan Khusus</option>
            <option value="pindah">Pindah Domisili</option>
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Pekerjaan
          </label>
          <Input
            type="text"
            placeholder="Contoh: Wiraswasta / Karyawan"
            value={pekerjaan}
            onChange={(e) => setPekerjaan(e.target.value)}
          />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
        <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={saving}>
          Batal
        </Button>
        <Button type="submit" variant="primary" size="sm" disabled={saving}>
          {saving ? "Menyimpan..." : isEditing ? "Simpan Perubahan" : "Simpan Warga"}
        </Button>
      </div>
    </form>
  );
}

export function AddWargaModal({ isOpen, onClose, wargaToEdit }: AddWargaModalProps) {
  const { canEdit } = useAuth();
  if (!isOpen || !canEdit) return null;

  const isEditing = Boolean(wargaToEdit);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Data Warga / Kepala Keluarga" : "Tambah Data Warga / Kepala Keluarga"}
      description={
        isEditing
          ? `Perbarui data warga ${wargaToEdit?.nama}`
          : "Pendaftaran data warga baru Villa Danupayan Permai"
      }
      maxWidth="md"
    >
      <WargaFormContent
        key={wargaToEdit?.id || "new-warga"}
        onClose={onClose}
        wargaToEdit={wargaToEdit}
      />
    </Modal>
  );
}
