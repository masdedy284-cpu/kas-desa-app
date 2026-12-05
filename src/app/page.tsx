import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth-server";
import { AuthProvider } from "@/lib/auth-context";
import { StoreProvider } from "@/lib/store";
import { DashboardClient } from "@/components/dashboard/DashboardClient";

async function AuthenticatedApp() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <AuthProvider user={user}>
      <StoreProvider>
        <DashboardClient />
      </StoreProvider>
    </AuthProvider>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-xs text-slate-500">
          Memuat aplikasi kas warga...
        </div>
      }
    >
      <AuthenticatedApp />
    </Suspense>
  );
}
