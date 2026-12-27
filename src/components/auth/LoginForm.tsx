"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { UserRole } from "@/lib/types";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Building2,
  ShieldCheck,
  Users,
  Eye,
  EyeOff,
  LogIn,
  Lock,
  User,
} from "lucide-react";

export function LoginForm() {
  const router = useRouter();
  const [selectedRole, setSelectedRole] = useState<UserRole>("warga");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRoleTabChange = (role: UserRole) => {
    setSelectedRole(role);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password,
          role: selectedRole,
        }),
      });

      const data = (await res.json()) as { success?: boolean; message?: string };
      if (!res.ok || !data.success) {
        setErrorMsg(data.message || "Gagal masuk. Periksa username dan kata sandi Anda.");
        setLoading(false);
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan. Silakan coba lagi.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 relative overflow-hidden">
      {/* Subtle Background Accents */}
      <div className="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-teal-500/10 blur-3xl pointer-events-none" />

      {/* Top Bar */}
      <header className="relative z-10 w-full px-4 sm:px-8 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white shadow-md shadow-emerald-500/25">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <div className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
              Villa Danupayan Permai
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Sistem Administrasi Keuangan & Absensi Terpadu
            </div>
          </div>
        </div>
        <ThemeToggle />
      </header>

      {/* Main Centered Login Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md space-y-4">
          <Card className="border-slate-200/80 dark:border-slate-800 shadow-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
            <CardHeader className="text-center pb-4">
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400">
                <Lock className="h-6 w-6" />
              </div>
              <CardTitle className="text-xl font-extrabold">
                Masuk ke Sistem Kas Warga
              </CardTitle>
              <CardDescription>
                Pilih jenis akses sesuai peran Anda untuk melanjutkan
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              {/* Role Selector */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => handleRoleTabChange("warga")}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${
                    selectedRole === "warga"
                      ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <Users className="h-4 w-4" />
                  <span>Login Warga</span>
                  <span className="text-[10px] font-medium opacity-80">Hanya Melihat</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRoleTabChange("bendahara")}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${
                    selectedRole === "bendahara"
                      ? "bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Login Bendahara</span>
                  <span className="text-[10px] font-medium opacity-80">Lihat & Edit Data</span>
                </button>
              </div>

              {/* Role Access Explanation */}
              <div
                className={`p-3 rounded-xl text-xs border ${
                  selectedRole === "bendahara"
                    ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200"
                    : "bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/70 text-blue-800 dark:text-blue-200"
                }`}
              >
                {selectedRole === "bendahara" ? (
                  <span>
                    <strong>Akses Bendahara:</strong> Dapat mencatat iuran, transaksi kas, data warga, presensi kegiatan, dan mengatur database.
                  </span>
                ) : (
                  <span>
                    <strong>Akses Warga (Read-Only):</strong> Dapat memantau saldo kas, status iuran kas bulanan, jadwal kegiatan, presensi, dan laporan secara transparan tanpa dapat mengubah data.
                  </span>
                )}
              </div>

              {/* Error Message */}
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              {/* Login Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="username"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 block"
                  >
                    Username
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="username"
                      name="username"
                      type="text"
                      required
                      autoComplete="username"
                      placeholder={
                        selectedRole === "bendahara"
                          ? "Masukkan username bendahara"
                          : "Masukkan username warga"
                      }
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="pl-9 h-10"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 block"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      placeholder="Masukkan kata sandi"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-9 pr-10 h-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      aria-label={showPassword ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  disabled={loading}
                  className="w-full h-10 text-sm font-bold"
                >
                  <LogIn className="h-4 w-4 mr-2" />
                  {loading
                    ? "Memverifikasi..."
                    : selectedRole === "bendahara"
                    ? "Masuk sebagai Bendahara"
                    : "Masuk sebagai Warga"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
