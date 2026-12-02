"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  createTenantTool,
  deleteTenantTool,
  getTenant,
  getTenantTools,
  updateTenantTool,
  type AdminTool,
  type TenantInfo,
} from "@/lib/admin-api";
import { getActiveTenantId } from "@/lib/admin-storage";

export default function SettingsPage() {
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [tools, setTools] = useState<AdminTool[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [toolName, setToolName] = useState("");
  const [toolDesc, setToolDesc] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let active = true;
    const tenantId = getActiveTenantId();

    Promise.all([getTenant(tenantId), getTenantTools(tenantId)])
      .then(([tenantData, toolsData]) => {
        if (!active) return;
        setTenant(tenantData);
        setTools(toolsData);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load settings.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleCreateTool = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!toolName.trim() || creating) return;

    setCreating(true);
    setError(null);

    try {
      const tenantId = getActiveTenantId();
      const created = await createTenantTool(tenantId, {
        tool_name: toolName.trim(),
        description: toolDesc.trim() || undefined,
        enabled: true,
      });
      setTools((prev) => [...prev, created]);
      setToolName("");
      setToolDesc("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create tool.");
    } finally {
      setCreating(false);
    }
  };

  const handleToggleTool = async (tool: AdminTool) => {
    setError(null);
    try {
      const tenantId = getActiveTenantId();
      const updated = await updateTenantTool(tenantId, tool.tool_id, {
        enabled: !tool.enabled,
      });
      setTools((prev) =>
        prev.map((t) => (t.tool_id === updated.tool_id ? updated : t)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update tool.");
    }
  };

  const handleDeleteTool = async (toolId: string) => {
    setError(null);
    try {
      const tenantId = getActiveTenantId();
      await deleteTenantTool(tenantId, toolId);
      setTools((prev) => prev.filter((t) => t.tool_id !== toolId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete tool.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Settings
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Tenant profile and configured AI tools.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Tenant Info */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
        <h2 className="text-sm font-semibold text-slate-900">Tenant Details</h2>
        {loading ? (
          <p className="mt-3 text-sm text-slate-400">Loading...</p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Tenant ID</p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {tenant?.tenant_id || "—"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Tenant Name</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {tenant?.tenant_name || "—"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Domain</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {tenant?.domain || "—"}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Tools CRUD */}
      <section className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
        <h2 className="text-sm font-semibold text-slate-900">AI Tools</h2>

        <form
          onSubmit={handleCreateTool}
          className="grid grid-cols-1 gap-3 sm:grid-cols-12"
        >
          <input
            type="text"
            required
            value={toolName}
            onChange={(e) => setToolName(e.target.value)}
            placeholder="Tool name (e.g., order_status)"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none sm:col-span-4"
          />
          <input
            type="text"
            value={toolDesc}
            onChange={(e) => setToolDesc(e.target.value)}
            placeholder="Description (optional)"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none sm:col-span-6"
          />
          <button
            type="submit"
            disabled={creating}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-60 sm:col-span-2"
          >
            {creating ? "Adding..." : "+ Add Tool"}
          </button>
        </form>

        {loading ? (
          <p className="text-sm text-slate-400">Loading tools...</p>
        ) : tools.length === 0 ? (
          <p className="text-sm text-slate-400">
            No tools configured for this tenant yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {tools.map((tool) => (
              <div
                key={tool.tool_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {tool.tool_name}
                  </p>
                  {tool.description && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      {tool.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={tool.enabled}
                    onClick={() => handleToggleTool(tool)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      tool.enabled ? "bg-indigo-600" : "bg-slate-300"
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition ${
                        tool.enabled ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteTool(tool.tool_id)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
