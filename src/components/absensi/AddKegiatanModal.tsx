"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStore } from "@/lib/store";
import { useAuth } from "@/lib/auth-context";
import { KategoriKegiatan, KegiatanDesa } from "@/lib/types";
import { getLocalDateString } from "@/lib/utils";

interface AddKegiatanModalProps {
  isOpen: boolean;
  onClose: () => void;
  kegiatanToEdit?: KegiatanDesa | null;
}

function KegiatanFormContent({
  onClose,
  kegiatanToEdit,
}: {
  onClose: () => void;
  kegiatanToEdit?: KegiatanDesa | null;
}) {
  const { addKegiatan, updateKegiatan, settings } = useStore();
  const { canEdit } = useAuth();
  const isEditing = Boolean(kegiatanToEdit);

  const [nama, setNama] = useState(() => kegiatanToEdit?.nama_kegiatan || "");
  const [tanggal, setTanggal] = useState(
    () => kegiatanToEdit?.tanggal || getLocalDateString()
  );
  const [waktu, setWaktu] = useState(() => kegiatanToEdit?.waktu || "19:30 - 21:30 WIB");
  const [lokasi, setLokasi] = useState(
    () => kegiatanToEdit?.lokasi || `Balai Warga ${settings.nama_desa}`
  );
  const [kategori, setKategori] = useState<KategoriKegiatan>(
    () => kegiatanToEdit?.kategori || "musyawarah"
  );
  const [statusKegiatan, setStatusKegiatan] = useState<
    "selesai" | "berlangsung" | "mendatang"
  >(() => kegiatanToEdit?.status_kegiatan || "mendatang");
  const [deskripsi, setDeskripsi] = useState(() => kegiatanToEdit?.deskripsi || "");
  const [penanggungJawab, setPenanggungJawab] = useState(
    () => kegiatanToEdit?.penanggung_jawab || settings.kepala_desa
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    if (!nama.trim() || !tanggal || !lokasi.trim()) return;

    const payload = {
      nama_kegiatan: nama.trim(),
      tanggal,
      waktu: waktu.trim(),
      lokasi: lokasi.trim(),
      kategori,
      deskripsi: deskripsi.trim(),
      penanggung_jawab: penanggungJawab.trim(),
      status_kegiatan: statusKegiatan,
    };

    if (kegiatanToEdit) {
      await updateKegiatan(kegiatanToEdit.id, payload);
    } else {
      await addKegiatan(payload);
    }

    onClose();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
          Nama Kegiatan *
        </label>
        <Input
          type="text"
          required
          placeholder="Contoh: Kerja Bakti Pembersihan Saluran Air RT 03"
          value={nama}
          onChange={(e) => setNama(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Kategori Kegiatan *
          </label>
          <select
            value={kategori}
            onChange={(e) => setKategori(e.target.value as KategoriKegiatan)}
            className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            <option value="musyawarah">Musyawarah Desa / RT</option>
            <option value="gotong_royong">Gotong Royong / Kerja Bakti</option>
            <option value="ronda">Ronda Poskamling</option>
            <option value="posyandu">Posyandu & Kesehatan</option>
            <option value="keagamaan">Kegiatan Keagamaan</option>
            <option value="lainnya">Lainnya</option>
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Tanggal Pelaksanaan *
          </label>
          <Input
            type="date"
            required
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Waktu / Jam
          </label>
          <Input
            type="text"
            placeholder="Contoh: 07:00 - 10:00 WIB"
            value={waktu}
            onChange={(e) => setWaktu(e.target.value)}
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Lokasi Tempat *
          </label>
          <Input
            type="text"
            required
            placeholder="Contoh: Pos Ronda RT 01"
            value={lokasi}
            onChange={(e) => setLokasi(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Penanggung Jawab Acara
          </label>
          <Input
            type="text"
            value={penanggungJawab}
            onChange={(e) => setPenanggungJawab(e.target.value)}
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
            Status Kegiatan
          </label>
          <select
            value={statusKegiatan}
            onChange={(e) =>
              setStatusKegiatan(e.target.value as "selesai" | "berlangsung" | "mendatang")
            }
            className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            <option value="mendatang">Mendatang</option>
            <option value="berlangsung">Berlangsung</option>
            <option value="selesai">Selesai</option>
          </select>
        </div>
      </div>

      <div>
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
          Deskripsi / Agenda Pembahasan
        </label>
        <textarea
          rows={3}
          placeholder="Keterangan singkat agenda kegiatan..."
          value={deskripsi}
          onChange={(e) => setDeskripsi(e.target.value)}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
      </div>

      <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          Batal
        </Button>
        <Button type="submit" variant="primary" size="sm">
          {isEditing ? "Simpan Perubahan" : "Jadwalkan Kegiatan"}
        </Button>
      </div>
    </form>
  );
}

export function AddKegiatanModal({ isOpen, onClose, kegiatanToEdit }: AddKegiatanModalProps) {
  const { canEdit } = useAuth();
  if (!isOpen || !canEdit) return null;

  const isEditing = Boolean(kegiatanToEdit);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Agenda / Kegiatan Desa" : "Buat Agenda / Kegiatan Desa Baru"}
      description={
        isEditing
          ? `Perbarui detail kegiatan ${kegiatanToEdit?.nama_kegiatan}`
          : "Jadwalkan kegiatan musyawarah, gotong royong, ronda, atau posyandu desa"
      }
      maxWidth="md"
    >
      <KegiatanFormContent
        key={kegiatanToEdit?.id || "new-kegiatan"}
        onClose={onClose}
        kegiatanToEdit={kegiatanToEdit}
      />
    </Modal>
  );
}
