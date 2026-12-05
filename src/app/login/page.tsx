import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth-server";
import { LoginForm } from "@/components/auth/LoginForm";

async function LoginGate() {
  const user = await getSessionUser();
  if (user) {
    redirect("/");
  }

  return <LoginForm />;
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-xs text-slate-500">
          Memuat halaman login...
        </div>
      }
    >
      <LoginGate />
    </Suspense>
  );
}
