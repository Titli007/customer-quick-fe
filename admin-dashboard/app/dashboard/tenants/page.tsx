"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  CHAT_WIDGET_URL,
  getIngestionStatus,
  listTenants,
  registerTenant,
  retryIngestion,
  tenantIframeSnippet,
  type IngestionStatus,
  type TenantInfo,
  type TenantStatus,
} from "@/lib/admin-api";
import { getActiveTenantId, setActiveTenantId } from "@/lib/admin-storage";

const POLL_MS = 2000;

const STATUS_STYLES: Record<TenantStatus, string> = {
  processing: "border-amber-200 bg-amber-50 text-amber-700",
  ready: "border-emerald-200 bg-emerald-50 text-emerald-700",
  failed: "border-rose-200 bg-rose-50 text-rose-700",
};

const STATUS_LABELS: Record<TenantStatus, string> = {
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
};

function StatusBadge({ status }: { status: TenantStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STATUS_STYLES[status]}`}
    >
      {status === "processing" && (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
      )}
      {STATUS_LABELS[status]}
    </span>
  );
}

function ProgressBar({ progress }: { progress?: IngestionStatus }) {
  const total = progress?.total ?? 0;
  const processed = progress?.processed ?? 0;
  const pct = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;
  return (
    <div className="space-y-1.5">
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-amber-500 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-[11px] text-slate-500">
        {total > 0
          ? `${processed} / ${total} products ingested (${pct}%) • ${progress?.chunks ?? 0} chunks`
          : "Starting ingestion..."}
      </p>
    </div>
  );
}

/** Reads the picked file in the browser so obvious mistakes show before upload. */
async function inspectKnowledgeFile(file: File): Promise<string> {
  const data: unknown = JSON.parse(await file.text());
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("File must be a non-empty JSON array of products.");
  }
  return `${data.length} products found`;
}

export default function TenantsPage() {
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [progress, setProgress] = useState<Record<string, IngestionStatus>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTenantId, setActiveId] = useState("");

  const [showForm, setShowForm] = useState(true);
  const [tenantName, setTenantName] = useState("");
  const [domain, setDomain] = useState("");
  const [description, setDescription] = useState("");
  const [customId, setCustomId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileInfo, setFileInfo] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshTenants = useCallback(async () => {
    const data = await listTenants();
    setTenants(data);
    return data;
  }, []);

  useEffect(() => {
    let active = true;
    listTenants()
      .then((data) => {
        if (!active) return;
        setTenants(data);
        setActiveId(getActiveTenantId());
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load tenants.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Poll every tenant that is still processing; refresh the list when one finishes.
  const processingIds = tenants
    .filter((t) => t.status === "processing")
    .map((t) => t.tenant_id)
    .join(",");

  useEffect(() => {
    if (!processingIds) return;
    const ids = processingIds.split(",");
    let cancelled = false;

    const poll = async () => {
      const results = await Promise.allSettled(ids.map(getIngestionStatus));
      if (cancelled) return;
      const updates: Record<string, IngestionStatus> = {};
      let finished = false;
      results.forEach((r) => {
        if (r.status !== "fulfilled") return;
        updates[r.value.tenant_id] = r.value;
        if (r.value.status !== "processing") finished = true;
      });
      setProgress((prev) => ({ ...prev, ...updates }));
      if (finished) {
        refreshTenants().catch(() => undefined);
      }
    };

    poll();
    const timer = window.setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [processingIds, refreshTenants]);

  const handleFileChange = async (picked: File | null) => {
    setFile(picked);
    setFileInfo(null);
    setFileError(null);
    if (!picked) return;
    try {
      setFileInfo(await inspectKnowledgeFile(picked));
    } catch (err) {
      setFileError(
        err instanceof SyntaxError
          ? "This file is not valid JSON."
          : err instanceof Error
            ? err.message
            : "Could not read the file.",
      );
    }
  };

  const resetForm = () => {
    setTenantName("");
    setDomain("");
    setDescription("");
    setCustomId("");
    setFile(null);
    setFileInfo(null);
    setFileError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleRegister = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!tenantName.trim() || !file || fileError || submitting) return;

    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await registerTenant({
        tenant_name: tenantName.trim(),
        domain: domain.trim() || undefined,
        description: description.trim() || undefined,
        tenant_id: customId.trim() || undefined,
        knowledge_file: file,
      });
      setTenants((prev) => [
        result.tenant,
        ...prev.filter((t) => t.tenant_id !== result.tenant.tenant_id),
      ]);
      setProgress((prev) => ({ ...prev, [result.tenant.tenant_id]: result.ingestion }));
      setNotice(
        `"${result.tenant.tenant_name}" registered (ID ${result.tenant.tenant_id}). ` +
          "Ingesting the knowledge file in the background. The chatbot turns on when it finishes.",
      );
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = async (tenantId: string) => {
    setError(null);
    try {
      const status = await retryIngestion(tenantId);
      setProgress((prev) => ({ ...prev, [tenantId]: status }));
      setTenants((prev) =>
        prev.map((t) =>
          t.tenant_id === tenantId
            ? { ...t, status: "processing", ingestion_error: null }
            : t,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retry failed.");
    }
  };

  const handleCopy = async (tenantId: string) => {
    try {
      await navigator.clipboard.writeText(tenantIframeSnippet(tenantId));
      setCopiedId(tenantId);
      window.setTimeout(() => setCopiedId((id) => (id === tenantId ? null : id)), 1500);
    } catch {
      setError("Could not copy to clipboard.");
    }
  };

  const handleManage = (tenantId: string) => {
    setActiveTenantId(tenantId);
    // Full reload on purpose: DashboardShell reads the tenant only on mount,
    // so a client-side router.push would leave its header on the old tenant.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/dashboard";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Tenants</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Register a store with its product knowledge file. The chatbot answers only from that store&apos;s data.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-indigo-700"
        >
          {showForm ? "Close" : "+ Register Tenant"}
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleRegister}
          className="space-y-4 rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Tenant name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={tenantName}
                onChange={(e) => setTenantName(e.target.value)}
                placeholder="e.g., Aurelia Skin"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Domain</label>
              <input
                type="text"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="e.g., aurelia.com"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Short description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Clean, fragrance-free skincare for sensitive skin."
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-400">Added to the chatbot&apos;s instructions.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Knowledge file (Shopify products JSON) <span className="text-rose-500">*</span>
              </label>
              <input
                ref={fileInputRef}
                type="file"
                required
                accept=".json,application/json"
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                className="mt-1.5 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-indigo-700 hover:file:bg-indigo-100"
              />
              {fileInfo && <p className="mt-1 text-[11px] text-emerald-600">{fileInfo}</p>}
              {fileError && <p className="mt-1 text-[11px] text-rose-600">{fileError}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tenant ID (optional)</label>
              <input
                type="text"
                value={customId}
                onChange={(e) => setCustomId(e.target.value)}
                placeholder="Auto-generated if empty, e.g. t-03"
                pattern="[A-Za-z0-9_\-]{1,36}"
                title="Letters, digits, '-' and '_' only (max 36)"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Use the ID your site&apos;s iframe already points to.
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Clear
            </button>
            <button
              type="submit"
              disabled={submitting || !file || Boolean(fileError)}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? "Uploading..." : "Register & Ingest"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
          Loading tenants...
        </div>
      ) : tenants.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
          No tenants registered yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {tenants.map((tenant) => {
            const status: TenantStatus = tenant.status ?? "ready";
            const isActive = tenant.tenant_id === activeTenantId;
            return (
              <article
                key={tenant.tenant_id}
                className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-slate-900">
                      {tenant.tenant_name}
                      {isActive && (
                        <span className="ml-2 align-middle text-[11px] font-medium text-indigo-600">
                          (active)
                        </span>
                      )}
                    </h2>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                      {tenant.tenant_id}
                      {tenant.domain ? ` • ${tenant.domain}` : ""}
                    </p>
                  </div>
                  <StatusBadge status={status} />
                </div>

                {tenant.description && (
                  <p className="text-sm leading-relaxed text-slate-600">{tenant.description}</p>
                )}

                {status === "processing" && <ProgressBar progress={progress[tenant.tenant_id]} />}

                {tenant.ingestion_error && (
                  <p
                    className={`rounded-xl px-3 py-2 text-xs ${
                      status === "failed" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {tenant.ingestion_error}
                  </p>
                )}

                {status === "ready" && (
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">Embed on the store site</p>
                    <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-slate-900 px-3 py-2 font-mono text-[11px] text-slate-100">
                      {tenantIframeSnippet(tenant.tenant_id)}
                    </pre>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  {status === "ready" && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleCopy(tenant.tenant_id)}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        {copiedId === tenant.tenant_id ? "Copied!" : "Copy iframe"}
                      </button>
                      <a
                        href={`${CHAT_WIDGET_URL}/chat?tenant=${encodeURIComponent(tenant.tenant_id)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Test chat ↗
                      </a>
                    </>
                  )}
                  {status === "failed" && (
                    <button
                      type="button"
                      onClick={() => handleRetry(tenant.tenant_id)}
                      className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
                    >
                      Retry ingestion
                    </button>
                  )}
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => handleManage(tenant.tenant_id)}
                      className="ml-auto rounded-xl border border-indigo-200 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                    >
                      Manage →
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
