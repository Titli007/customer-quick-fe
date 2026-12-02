"use client";

import Link from "next/link";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import SidebarNav from "./SidebarNav";
import { getTenant, type TenantInfo } from "@/lib/admin-api";
import { getActiveTenantId } from "@/lib/admin-storage";

interface DashboardShellProps {
  children: ReactNode;
}

export default function DashboardShell({ children }: DashboardShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [tenantId, setTenantId] = useState<string>("");
  const [tenant, setTenant] = useState<TenantInfo | null>(null);

  useEffect(() => {
    let active = true;
    const activeId = getActiveTenantId();

    getTenant(activeId)
      .then((info) => {
        if (active) {
          setTenantId(info.tenant_id);
          setTenant(info);
        }
      })
      .catch(() => {
        if (active) setTenantId(activeId);
      });

    return () => {
      active = false;
    };
  }, []);

  const displayName = tenant?.tenant_name || tenantId || "Store";

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200/90 bg-white lg:flex">
        <div className="flex h-16 items-center gap-3 border-b border-slate-200/80 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-xs font-bold text-white shadow-sm">
            CQ
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">CustomerQuick</p>
            <p className="text-[11px] text-slate-500">Admin</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <Suspense
            fallback={
              <div className="px-4 py-4 text-xs text-slate-400">Loading...</div>
            }
          >
            <SidebarNav />
          </Suspense>
        </div>

        <div className="border-t border-slate-200/80 p-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-800">{displayName}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              ID: {tenant?.tenant_id || tenantId || "t-02"}
              {tenant?.domain ? ` • ${tenant.domain}` : ""}
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 flex w-60 flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-xs font-bold text-white">
                  CQ
                </div>
                <span className="text-sm font-semibold text-slate-900">
                  CustomerQuick
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>
            <Suspense
              fallback={
                <div className="px-4 py-4 text-xs text-slate-400">Loading...</div>
              }
            >
              <SidebarNav onNavigate={() => setMobileOpen(false)} />
            </Suspense>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/90 bg-white/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              ☰
            </button>
            <div className="hidden items-center gap-2 text-xs text-slate-500 sm:flex">
              <span className="font-medium text-slate-800">{displayName}</span>
              <span>/</span>
              <span>Tenant Admin</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            >
              Switch Tenant
            </Link>
            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1.5 pr-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-semibold text-white">
                A
              </span>
              <span className="text-xs font-medium text-slate-700">Admin</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
