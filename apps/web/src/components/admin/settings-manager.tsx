'use client';

import { Plug, Plus, RefreshCw, Save, Sparkles, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { TestingModePanel } from '@/components/admin/testing-mode-panel';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tag } from '@/components/ui/tag';
import {
  type SocialLink,
  salonInfo as defaultSalonInfo,
  normalizeSocialLinks,
} from '@/data/salon-info';
import { adminApi } from '@/lib/admin-api';
import { invalidateSalonInfoCache } from '@/lib/use-salon-info';

interface EditableSocialLink extends SocialLink {
  _uid: string;
}

interface SiteInfo {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  mapUrl: string;
  mapEmbedUrl: string;
  operatingHours: Array<{ days: string; hours: string }>;
  socialLinks: EditableSocialLink[];
  stats: Array<{ label: string; value: string }>;
}

interface OpenAICompatibleSettingValue {
  baseUrl?: string;
  apiKey?: string;
  hasApiKey?: boolean;
  modelPrefix?: string;
  model?: string;
}

interface OpenAICompatibleTestResult {
  valid: boolean;
  method: 'models' | 'chat' | 'validation';
  latencyMs: number;
  resolvedModel: string;
  modelCount?: number;
  models?: string[];
  error?: string;
}

function normalizeModelPrefix(raw: string): string {
  return raw.trim().replace(/^\/+|\/+$/g, '');
}

function computeResolvedModel(prefix: string, model: string): string {
  const cleanPrefix = normalizeModelPrefix(prefix);
  const cleanModel = model.trim().replace(/^\/+/, '');
  if (!cleanModel) return '';
  if (!cleanPrefix) return cleanModel;
  if (cleanModel.startsWith(`${cleanPrefix}/`)) return cleanModel;
  return `${cleanPrefix}/${cleanModel}`;
}

let socialUidCounter = 0;

function withSocialUids(links: SocialLink[]): EditableSocialLink[] {
  return links.map((item) => ({ ...item, _uid: `social-${++socialUidCounter}` }));
}

const SOCIAL_ICON_OPTIONS = [
  { value: 'Instagram', label: 'Instagram' },
  { value: 'Facebook', label: 'Facebook' },
  { value: 'TikTok', label: 'TikTok' },
  { value: 'WhatsApp', label: 'WhatsApp' },
  { value: 'YouTube', label: 'YouTube' },
  { value: 'Website', label: 'Website' },
];

const EMPTY_SITE: SiteInfo = {
  name: defaultSalonInfo.name,
  tagline: defaultSalonInfo.tagline,
  address: defaultSalonInfo.address,
  phone: defaultSalonInfo.phone,
  email: defaultSalonInfo.email,
  mapUrl: defaultSalonInfo.mapUrl ?? '',
  mapEmbedUrl: defaultSalonInfo.mapEmbedUrl,
  operatingHours: defaultSalonInfo.operatingHours.map((item) => ({ ...item })),
  socialLinks: withSocialUids(defaultSalonInfo.socialLinks),
  stats: defaultSalonInfo.stats.map((item) => ({ ...item })),
};

export function SettingsManager() {
  const [tab, setTab] = useState('Profil salon');
  const [site, setSite] = useState<SiteInfo>(EMPTY_SITE);
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState('');
  const [openaiApiKeyMasked, setOpenaiApiKeyMasked] = useState('');
  const [openaiApiKeyInput, setOpenaiApiKeyInput] = useState('');
  const [openaiHasApiKey, setOpenaiHasApiKey] = useState(false);
  const [openaiClearApiKey, setOpenaiClearApiKey] = useState(false);
  const [openaiModelPrefix, setOpenaiModelPrefix] = useState('');
  const [openaiModel, setOpenaiModel] = useState('');
  const [testingOpenai, setTestingOpenai] = useState(false);
  const [openaiTestResult, setOpenaiTestResult] = useState<OpenAICompatibleTestResult | null>(null);
  const [geminiMasked, setGeminiMasked] = useState('');
  const [geminiInput, setGeminiInput] = useState('');
  const [crawlTargets, setCrawlTargets] = useState<string[]>([]);
  const [newTarget, setNewTarget] = useState('');
  const [crawling, setCrawling] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  const resolvedOpenaiModel = computeResolvedModel(openaiModelPrefix, openaiModel);

  const load = useCallback(async () => {
    try {
      const rows = await adminApi.list<{ key: string; value: unknown }>('settings');
      const siteRow = rows.find((r) => r.key === 'site');
      if (siteRow?.value && typeof siteRow.value === 'object') {
        const rawSite = siteRow.value as Partial<SiteInfo>;
        setSite({
          ...EMPTY_SITE,
          ...rawSite,
          socialLinks: withSocialUids(normalizeSocialLinks(rawSite.socialLinks)),
        });
      }
      const oaRow = rows.find((r) => r.key === 'openai_compatible');
      if (oaRow?.value && typeof oaRow.value === 'object') {
        const oa = oaRow.value as OpenAICompatibleSettingValue;
        setOpenaiBaseUrl(typeof oa.baseUrl === 'string' ? oa.baseUrl : '');
        setOpenaiApiKeyMasked(typeof oa.apiKey === 'string' ? oa.apiKey : '');
        setOpenaiHasApiKey(Boolean(oa.hasApiKey));
        setOpenaiModelPrefix(typeof oa.modelPrefix === 'string' ? oa.modelPrefix : '');
        setOpenaiModel(typeof oa.model === 'string' ? oa.model : '');
      }
      const gem = rows.find((r) => r.key === 'gemini_api_key');
      setGeminiMasked(typeof gem?.value === 'string' ? gem.value : '');
      const ct = rows.find((r) => r.key === 'crawl_targets');
      setCrawlTargets(Array.isArray(ct?.value) ? (ct?.value as string[]) : []);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const normalizedSite = {
        ...site,
        socialLinks: site.socialLinks
          .map(({ _uid: _ignored, ...item }) => ({
            platform: item.platform.trim(),
            url: item.url.trim(),
            icon: item.icon || 'Website',
            isActive: Boolean(item.isActive),
          }))
          .filter((item) => item.platform.length > 0 || item.url.length > 0),
      };
      const entries: Array<{ key: string; value: unknown }> = [
        { key: 'site', value: normalizedSite },
        { key: 'crawl_targets', value: crawlTargets },
        {
          key: 'openai_compatible',
          value: {
            baseUrl: openaiBaseUrl.trim(),
            apiKey: openaiApiKeyInput.trim() || openaiApiKeyMasked,
            modelPrefix: openaiModelPrefix.trim(),
            model: openaiModel.trim(),
            ...(openaiClearApiKey ? { clearApiKey: true } : {}),
          },
        },
      ];
      if (geminiInput.trim()) {
        entries.push({ key: 'gemini_api_key', value: geminiInput.trim() });
      }
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ entries }),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => null)) as {
          detail?: string;
          title?: string;
        } | null;
        throw new Error(b?.detail ?? b?.title ?? 'Gagal menyimpan.');
      }
      setOpenaiApiKeyInput('');
      setOpenaiClearApiKey(false);
      setGeminiInput('');
      invalidateSalonInfoCache();
      setNote('Pengaturan disimpan.');
      setTimeout(() => setNote(''), 2500);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const updateSocial = (uid: string, patch: Partial<SocialLink>) => {
    setSite((cur) => ({
      ...cur,
      socialLinks: cur.socialLinks.map((item) =>
        item._uid === uid ? { ...item, ...patch } : item,
      ),
    }));
  };

  const addSocial = () => {
    setSite((cur) => ({
      ...cur,
      socialLinks: [
        ...cur.socialLinks,
        {
          _uid: `social-${++socialUidCounter}`,
          platform: '',
          url: '',
          icon: 'Instagram',
          isActive: true,
        },
      ],
    }));
  };

  const removeSocial = (uid: string) => {
    setSite((cur) => ({
      ...cur,
      socialLinks: cur.socialLinks.filter((item) => item._uid !== uid),
    }));
  };

  const addTarget = () => {
    const v = newTarget.trim();
    if (!v) return;
    setCrawlTargets((cur) => [...new Set([...cur, v])]);
    setNewTarget('');
  };

  const runCrawl = async () => {
    setCrawling(true);
    setError('');
    setNote('');
    try {
      const res = await fetch('/api/admin/knowledge/crawl', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ targets: crawlTargets, reingest: true }),
      });
      const b = (await res.json().catch(() => null)) as {
        data?: { crawled: number; ingested: number };
        detail?: string;
        title?: string;
      } | null;
      if (!res.ok) throw new Error(b?.detail ?? b?.title ?? 'Crawl gagal.');
      setNote(
        `Crawl selesai: ${b?.data?.crawled ?? 0} halaman, ${b?.data?.ingested ?? 0} chunk di-index.`,
      );
      setTimeout(() => setNote(''), 4000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCrawling(false);
    }
  };

  const testOpenaiConnection = async (testInference = false) => {
    setTestingOpenai(true);
    setOpenaiTestResult(null);
    setError('');
    try {
      const res = await fetch('/api/admin/settings/openai-compatible/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          baseUrl: openaiBaseUrl.trim(),
          apiKey: openaiApiKeyInput.trim() || undefined,
          modelPrefix: openaiModelPrefix.trim(),
          model: openaiModel.trim(),
          testInference,
        }),
      });
      const b = (await res.json().catch(() => null)) as {
        data?: OpenAICompatibleTestResult;
        detail?: string;
        title?: string;
      } | null;
      if (!res.ok || !b?.data) {
        throw new Error(b?.detail ?? b?.title ?? 'Uji koneksi gagal.');
      }
      setOpenaiTestResult(b.data);
    } catch (e) {
      setOpenaiTestResult({
        valid: false,
        method: 'validation',
        latencyMs: 0,
        resolvedModel: resolvedOpenaiModel,
        error: (e as Error).message,
      });
    } finally {
      setTestingOpenai(false);
    }
  };

  const applyDiscoveredModel = (rawModelId: string) => {
    const cleanPrefix = normalizeModelPrefix(openaiModelPrefix);
    if (cleanPrefix && rawModelId.startsWith(`${cleanPrefix}/`)) {
      setOpenaiModel(rawModelId.slice(cleanPrefix.length + 1));
      return;
    }
    setOpenaiModel(rawModelId);
  };

  if (loading) return <LoadingSpinner label="Memuat pengaturan..." />;

  return (
    <section className="admin-panel">
      <div className="admin-panel__toolbar">
        <h1>Pengaturan</h1>
        <div className="admin-panel__toolbar-actions">
          {note ? <span className="admin-perm-saved">{note}</span> : null}
          <Button size="sm" onClick={() => void save()} disabled={saving}>
            <Save size={16} /> {saving ? 'Menyimpan...' : 'Simpan'}
          </Button>
        </div>
      </div>
      {error ? <p className="text-red-500 text-sm font-semibold">{error}</p> : null}

      <div className="ops-settings">
        <nav className="ops-card" aria-label="Bagian pengaturan">
          {['Profil salon', 'Jam buka', 'Kanal resmi', 'Sumber RAG', 'Model AI', 'Testing'].map(
            (title) => (
              <button
                type="button"
                key={title}
                aria-pressed={tab === title}
                onClick={() => setTab(title)}
              >
                {title}
              </button>
            ),
          )}
          <Link href="/admin/payments/qris">QRIS dinamis</Link>
        </nav>
        <div className="ops-card">
          {tab === 'Testing' ? <TestingModePanel /> : null}
          <div hidden={tab !== 'Profil salon'}>
            <h2 className="admin-panel__section-title">Profil salon</h2>
            <div className="admin-form">
              <label className="admin-form__field">
                <span>Nama Salon</span>
                <input
                  type="text"
                  value={site.name}
                  onChange={(e) => setSite({ ...site, name: e.target.value })}
                />
              </label>
              <label className="admin-form__field">
                <span>Tagline</span>
                <input
                  type="text"
                  value={site.tagline}
                  onChange={(e) => setSite({ ...site, tagline: e.target.value })}
                />
              </label>
              <label className="admin-form__field">
                <span>Telepon</span>
                <input
                  type="text"
                  value={site.phone}
                  onChange={(e) => setSite({ ...site, phone: e.target.value })}
                />
              </label>
              <label className="admin-form__field">
                <span>Email</span>
                <input
                  type="email"
                  value={site.email}
                  onChange={(e) => setSite({ ...site, email: e.target.value })}
                />
              </label>
              <label className="admin-form__field admin-form__field--full">
                <span>Alamat</span>
                <input
                  type="text"
                  value={site.address}
                  onChange={(e) => setSite({ ...site, address: e.target.value })}
                />
              </label>
              <label className="admin-form__field admin-form__field--full">
                <span>Google Maps Link</span>
                <input
                  type="text"
                  value={site.mapUrl}
                  onChange={(e) => setSite({ ...site, mapUrl: e.target.value })}
                  placeholder="https://maps.app.goo.gl/..."
                />
              </label>
              <label className="admin-form__field admin-form__field--full">
                <span>Google Maps Embed / Koordinat URL</span>
                <input
                  type="text"
                  value={site.mapEmbedUrl}
                  onChange={(e) => setSite({ ...site, mapEmbedUrl: e.target.value })}
                />
              </label>
            </div>
          </div>
          <div hidden={tab !== 'Jam buka'}>
            <h2 className="admin-panel__section-title">Jam buka</h2>
            {site.operatingHours.map((range, index) => (
              <div className="ops-hours" key={index}>
                {(['days', 'hours'] as const).map((key) => (
                  <label key={key} className="admin-form__field">
                    {key === 'days' ? 'Hari' : 'Jam (WIB)'}
                    <input
                      value={range[key]}
                      onChange={(e) =>
                        setSite({
                          ...site,
                          operatingHours: site.operatingHours.map((h, i) =>
                            i === index ? { ...h, [key]: e.target.value } : h,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
                <button
                  type="button"
                  aria-label="Hapus jam buka"
                  onClick={() =>
                    setSite({
                      ...site,
                      operatingHours: site.operatingHours.filter((_, i) => i !== index),
                    })
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="salon-link"
              onClick={() =>
                setSite({
                  ...site,
                  operatingHours: [...site.operatingHours, { days: '', hours: '' }],
                })
              }
            >
              + Tambah jam buka
            </button>
          </div>
          <div hidden={tab !== 'Kanal resmi'}>
            <div className="admin-section-row">
              <div>
                <h2 className="admin-panel__section-title">Kanal resmi</h2>
                <p className="muted-text">
                  Atur tautan dan status aktif setiap kanal. Kanal berstatus Nonaktif tidak akan
                  ditampilkan di halaman Kontak maupun Footer.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={addSocial}>
                <Plus size={16} /> Tambah Kanal
              </Button>
            </div>

            <div className="admin-socials">
              {site.socialLinks.length === 0 ? (
                <p className="muted-text">
                  Belum ada kanal sosial media. Klik &quot;Tambah Kanal&quot; untuk menambahkan.
                </p>
              ) : (
                site.socialLinks.map((social) => (
                  <div key={social._uid} className="admin-socials__row">
                    <label className="admin-form__field">
                      <span>Platform</span>
                      <input
                        type="text"
                        value={social.platform}
                        onChange={(e) => updateSocial(social._uid, { platform: e.target.value })}
                        placeholder="mis. Instagram"
                      />
                    </label>
                    <div className="admin-form__field">
                      <span>Ikon</span>
                      <Select
                        value={social.icon}
                        onValueChange={(value) => updateSocial(social._uid, { icon: value })}
                        options={SOCIAL_ICON_OPTIONS}
                      />
                    </div>
                    <label className="admin-form__field">
                      <span>URL</span>
                      <input
                        type="text"
                        value={social.url}
                        onChange={(e) => updateSocial(social._uid, { url: e.target.value })}
                        placeholder="https://instagram.com/tiensalon"
                      />
                    </label>
                    <div className="admin-form__field admin-socials__status">
                      <span>Status</span>
                      <Switch
                        checked={social.isActive}
                        onCheckedChange={(checked) =>
                          updateSocial(social._uid, { isActive: checked })
                        }
                        onLabel="Aktif"
                        offLabel="Nonaktif"
                      />
                    </div>
                    <button
                      type="button"
                      className="admin-icon-btn admin-icon-btn--danger admin-socials__remove"
                      aria-label={`Hapus kanal ${social.platform || 'baru'}`}
                      onClick={() => removeSocial(social._uid)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
          <div hidden={tab !== 'Sumber RAG'}>
            <h2 className="admin-panel__section-title">Sumber RAG</h2>
            <p className="muted-text">
              Daftar URL sumber yang di-crawl untuk knowledge base. Tekan &quot;Crawl Sekarang&quot;
              untuk menjalankan crawl + re-index.
            </p>
            <div className="admin-kb">
              <div className="admin-kb__editor" style={{ gridColumn: '1 / -1' }}>
                <div className="admin-form">
                  <div className="admin-form__field admin-form__field--full">
                    <span>Tambah URL target</span>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <input
                        type="text"
                        value={newTarget}
                        onChange={(e) => setNewTarget(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTarget();
                          }
                        }}
                        placeholder="https://contoh.com/rambut/"
                      />
                      <Button variant="outline" size="sm" onClick={addTarget}>
                        <Plus size={16} /> Tambah
                      </Button>
                    </div>
                  </div>
                </div>
                <div className="admin-kb__list" style={{ maxHeight: '12rem' }}>
                  {crawlTargets.map((t) => (
                    <div key={t} className="admin-kb__item">
                      <span>{t}</span>
                      <button
                        type="button"
                        className="admin-kb__del"
                        aria-label="Hapus"
                        onClick={() => setCrawlTargets((cur) => cur.filter((x) => x !== t))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                  {crawlTargets.length === 0 ? (
                    <span className="muted-text">Belum ada target. Pakai default (alodokter).</span>
                  ) : null}
                </div>
                <div
                  className="admin-panel__toolbar-actions"
                  style={{ justifyContent: 'flex-end' }}
                >
                  <Button size="sm" onClick={() => void runCrawl()} disabled={crawling}>
                    <RefreshCw size={16} /> {crawling ? 'Mencrawl...' : 'Crawl Sekarang'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
          <div hidden={tab !== 'Model AI'}>
            <h2 className="admin-panel__section-title">Model AI · OpenAI-compatible</h2>
            <p className="muted-text">
              Konfigurasi gateway LLM produksi. Nilai Base URL, API Key, Prefix, dan Model ID
              disimpan di database dan dibaca otomatis oleh brain engine (apps/ai).
            </p>
            <div className="admin-form">
              <label className="admin-form__field admin-form__field--full">
                <span>Base URL</span>
                <input
                  type="text"
                  value={openaiBaseUrl}
                  onChange={(e) => setOpenaiBaseUrl(e.target.value)}
                  placeholder="https://openrouter.ai/api/v1"
                />
              </label>
              <div className="admin-form__field admin-form__field--full">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--salon-ink)' }}>
                    API Key (saat ini:{' '}
                    {openaiClearApiKey ? (
                      <Tag tone="slate">akan dikosongkan</Tag>
                    ) : openaiHasApiKey ? (
                      <Tag tone="green">{openaiApiKeyMasked || 'tersimpan'}</Tag>
                    ) : (
                      <Tag tone="slate">kosong / opsional lokal</Tag>
                    )}
                    )
                  </span>
                  {openaiHasApiKey && !openaiClearApiKey ? (
                    <button
                      type="button"
                      className="text-xs text-red-600 hover:underline"
                      onClick={() => {
                        setOpenaiClearApiKey(true);
                        setOpenaiApiKeyInput('');
                      }}
                    >
                      Hapus API Key
                    </button>
                  ) : null}
                </div>
                <input
                  type="password"
                  value={openaiApiKeyInput}
                  onChange={(e) => {
                    setOpenaiApiKeyInput(e.target.value);
                    if (e.target.value) setOpenaiClearApiKey(false);
                  }}
                  placeholder="Isi untuk mengganti (kosongkan bila tidak diubah)"
                />
              </div>
              <label className="admin-form__field">
                <span>Model Prefix</span>
                <input
                  type="text"
                  value={openaiModelPrefix}
                  onChange={(e) => setOpenaiModelPrefix(e.target.value)}
                  placeholder="mis. oc-prod"
                />
              </label>
              <label className="admin-form__field">
                <span>Model ID</span>
                <input
                  type="text"
                  value={openaiModel}
                  onChange={(e) => setOpenaiModel(e.target.value)}
                  placeholder="mis. gpt-4o-mini"
                />
              </label>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                marginTop: '0.75rem',
                marginBottom: '0.75rem',
              }}
            >
              <div
                style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}
              >
                <span className="muted-text" style={{ fontSize: '0.82rem' }}>
                  Model efektif:{' '}
                </span>
                {resolvedOpenaiModel ? (
                  <Tag tone="blue">{resolvedOpenaiModel}</Tag>
                ) : (
                  <Tag tone="slate">belum diisi</Tag>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void testOpenaiConnection(false)}
                  disabled={testingOpenai || !openaiBaseUrl.trim()}
                >
                  <Plug size={15} /> {testingOpenai ? 'Menguji...' : 'Test Koneksi (/models)'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void testOpenaiConnection(true)}
                  disabled={testingOpenai || !openaiBaseUrl.trim() || !resolvedOpenaiModel}
                >
                  <Sparkles size={15} /> {testingOpenai ? 'Menguji...' : 'Uji Inferensi (/chat)'}
                </Button>
              </div>
            </div>

            {openaiTestResult ? (
              <div
                style={{
                  border: '1px solid rgba(226, 232, 240, 0.95)',
                  borderRadius: '0.6rem',
                  padding: '0.75rem',
                  marginBottom: '1.25rem',
                  background: '#fff',
                }}
              >
                <div
                  style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}
                >
                  {openaiTestResult.valid ? (
                    <Tag tone="green">
                      Terhubung via /{openaiTestResult.method} ({openaiTestResult.latencyMs} ms)
                    </Tag>
                  ) : (
                    <Tag tone="red">Gagal ({openaiTestResult.latencyMs} ms)</Tag>
                  )}
                  {typeof openaiTestResult.modelCount === 'number' ? (
                    <span className="muted-text" style={{ fontSize: '0.82rem' }}>
                      {openaiTestResult.modelCount} model tersedia
                    </span>
                  ) : null}
                  {openaiTestResult.error ? (
                    <span className="text-red-600 text-xs font-medium">
                      {openaiTestResult.error}
                    </span>
                  ) : null}
                </div>

                {openaiTestResult.valid &&
                openaiTestResult.models &&
                openaiTestResult.models.length > 0 ? (
                  <div style={{ marginTop: '0.6rem' }}>
                    <p
                      className="muted-text"
                      style={{ fontSize: '0.78rem', marginBottom: '0.4rem' }}
                    >
                      Klik salah satu model di bawah untuk mengisi Model ID:
                    </p>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.35rem',
                        maxHeight: '8rem',
                        overflowY: 'auto',
                      }}
                    >
                      {openaiTestResult.models.slice(0, 24).map((modelId) => (
                        <button
                          key={modelId}
                          type="button"
                          onClick={() => applyDiscoveredModel(modelId)}
                          style={{
                            fontSize: '0.75rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '999px',
                            border: '1px solid rgba(203, 213, 225, 0.9)',
                            background: resolvedOpenaiModel === modelId ? '#fce7f3' : '#f8fafc',
                            color: 'var(--salon-ink)',
                            cursor: 'pointer',
                          }}
                        >
                          {modelId}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <h2 className="admin-panel__section-title">Gemini API Key</h2>
            <div className="admin-form">
              <label className="admin-form__field admin-form__field--full">
                <span>
                  API Key (saat ini:{' '}
                  {geminiMasked ? (
                    <Tag tone="green">{geminiMasked}</Tag>
                  ) : (
                    <Tag tone="red">belum diset</Tag>
                  )}
                  )
                </span>
                <input
                  type="password"
                  value={geminiInput}
                  onChange={(e) => setGeminiInput(e.target.value)}
                  placeholder="Isi untuk mengganti (kosongkan bila tidak diubah)"
                />
              </label>
            </div>
            <p className="muted-text">
              Khusus mode lokal/pengembangan (AI_LLM_PROVIDER=gemini). Pada produksi Vercel
              (openai_compatible), aktifkan Gemini melalui bagian OpenAI-Compatible LLM di atas
              dengan Base URL https://generativelanguage.googleapis.com/v1beta/openai.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
