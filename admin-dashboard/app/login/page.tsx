"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { getTenant } from "@/lib/admin-api";
import { DEFAULT_TENANT_ID, setActiveTenantId } from "@/lib/admin-storage";

export default function LoginPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState(DEFAULT_TENANT_ID);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = tenantId.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);

    try {
      await getTenant(trimmed);
      setActiveTenantId(trimmed);
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to verify tenant ID.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-7 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white shadow-sm">
            CQ
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              CustomerQuick Admin
            </h1>
            <p className="text-xs text-slate-500">
              Enter your Tenant ID to open your store dashboard
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Tenant ID
            </label>
            <input
              type="text"
              required
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              placeholder="t-02"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-rose-600">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {loading ? "Verifying..." : "Continue to Dashboard"}
          </button>
        </form>
      </div>
    </main>
  );
}
