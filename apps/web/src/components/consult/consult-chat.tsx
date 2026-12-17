'use client';

import type React from 'react';
import { useEffect, useRef, useState } from 'react';

import { MarkdownLite } from '@/components/consult/markdown-lite';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  type AnalysisMetricItem,
  buildAnalysisMetrics,
  buildRiskNotes,
  formatHairAnalysisSummary,
  formatHairColorLabel,
  formatHairLengthShort,
  formatHairTextureLabel,
  formatHairTypeLabel,
  formatHairVolumeLabel,
  formatTiedStyleLabel,
} from '@/lib/hair-analysis-format';
import { cn } from '@/lib/utils';
import type {
  AnalyzeResponse,
  ChatResponse,
  HairContext,
  HairFeatures,
} from '@rag-salon/shared-types';

type AnalysisAttachment = {
  annotatedImage?: string | null;
  originalImageUrl?: string | null;
  metrics: AnalysisMetricItem[];
  riskNotes: string[];
};

type Message = {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  sources?: ChatResponse['sources'];
  uploadedImageUrl?: string | null;
  analysis?: AnalysisAttachment;
};

const WELCOME: Message = {
  id: 0,
  role: 'assistant',
  content:
    'Halo! Saya asisten TIEN SALON. Tanyakan rekomendasi perawatan rambut, atau unggah foto rambutmu untuk melihat pemetaan jenis, panjang, dan profil rambut secara otomatis.',
};

function nextMessageId(): number {
  return Date.now() + Math.floor(Math.random() * 1000);
}

const MAX_CLIENT_IMAGE_BYTES = 1_500_000;
const MAX_CLIENT_IMAGE_DIM = 1280;

async function prepareImageForUpload(file: File): Promise<File> {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    /jsdom/i.test(window.navigator?.userAgent ?? '')
  ) {
    return file;
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      const timer = window.setTimeout(() => resolve(null), 1500);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      el.src = objectUrl;
    });
    if (!img) return file;

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const maxDim = Math.max(width, height);
    if (
      !width ||
      !height ||
      (file.size <= MAX_CLIENT_IMAGE_BYTES && maxDim <= MAX_CLIENT_IMAGE_DIM)
    ) {
      return file;
    }

    const scale = maxDim > MAX_CLIENT_IMAGE_DIM ? MAX_CLIENT_IMAGE_DIM / maxDim : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((out) => resolve(out), 'image/jpeg', 0.85),
    );
    if (!blob || blob.size === 0 || (blob.size >= file.size && maxDim <= MAX_CLIENT_IMAGE_DIM)) {
      return file;
    }
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    if (objectUrl && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function AnalysisPreviewCard({
  analysis,
  summary,
  onExpand,
}: {
  analysis: AnalysisAttachment;
  summary: string;
  onExpand: (src: string, alt: string) => void;
}) {
  const hasBoth = Boolean(analysis.annotatedImage && analysis.originalImageUrl);
  const [viewMode, setViewMode] = useState<'annotated' | 'original'>(
    analysis.annotatedImage ? 'annotated' : 'original',
  );

  const activeSrc =
    viewMode === 'annotated'
      ? (analysis.annotatedImage ?? analysis.originalImageUrl)
      : (analysis.originalImageUrl ?? analysis.annotatedImage);

  const activeAlt =
    viewMode === 'annotated' ? 'Hasil pemetaan analisis geometri rambut' : 'Foto rambut asli';

  return (
    <div className="consult-analysis">
      {activeSrc ? (
        <figure className="consult-analysis__figure">
          <div className="consult-analysis__head">
            <span className="consult-analysis__eyebrow">Pemetaan Geometri Rambut</span>
            <div className="consult-analysis__controls">
              {hasBoth ? (
                <div className="consult-analysis__tabs" role="tablist" aria-label="Tampilan foto">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'annotated'}
                    className={cn(
                      'consult-analysis__tab',
                      viewMode === 'annotated' && 'consult-analysis__tab--active',
                    )}
                    onClick={() => setViewMode('annotated')}
                  >
                    Hasil Analisis
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'original'}
                    className={cn(
                      'consult-analysis__tab',
                      viewMode === 'original' && 'consult-analysis__tab--active',
                    )}
                    onClick={() => setViewMode('original')}
                  >
                    Foto Asli
                  </button>
                </div>
              ) : null}
              <button
                type="button"
                className="consult-analysis__expand"
                onClick={() => onExpand(activeSrc, activeAlt)}
              >
                Perbesar
              </button>
            </div>
          </div>
          <div className="consult-analysis__frame">
            <img src={activeSrc} alt={activeAlt} className="consult-analysis__img" />
          </div>
        </figure>
      ) : null}

      <div className="consult-analysis__body">
        {analysis.metrics.length > 0 ? (
          <dl className="consult-analysis__metrics">
            {analysis.metrics.map((item) => (
              <div key={item.label} className="consult-analysis__metric">
                <dt>{item.label}</dt>
                <dd>
                  <span>{item.value}</span>
                  {item.note ? <small>{item.note}</small> : null}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        <div className="consult-analysis__summary">
          <MarkdownLite content={summary} />
        </div>

        {analysis.riskNotes.length > 0 ? (
          <div className="consult-analysis__notes">
            {analysis.riskNotes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ConsultChat() {
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [contextId, setContextId] = useState<string>();
  const [hairContext, setHairContext] = useState<HairContext>();
  const [hairFeatures, setHairFeatures] = useState<HairFeatures>();
  const [hairVolume, setHairVolume] = useState<{ label: string; confidence: number } | null>(null);
  const [tiedHair, setTiedHair] = useState<{ tied: boolean | null; style: string | null } | null>(
    null,
  );
  const [isSending, setIsSending] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const objectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        for (const url of urls) {
          URL.revokeObjectURL(url);
        }
      }
    };
  }, []);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (messages.length > 1 && container) {
      if (typeof container.scrollTo === 'function') {
        container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      } else {
        container.scrollTop = container.scrollHeight;
      }
    }
  }, [messages.length]);

  const handleSend = async () => {
    const message = input.trim();
    if (!message || isSending) {
      return;
    }
    setError('');
    setInput('');
    setMessages((current) => [...current, { id: nextMessageId(), role: 'user', content: message }]);
    setIsSending(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message, hairContext, hairFeatures, contextId }),
      });
      const body = (await res.json().catch(() => null)) as {
        data?: ChatResponse;
        detail?: string;
        title?: string;
      } | null;

      if (!res.ok || !body?.data) {
        setError(body?.detail ?? body?.title ?? 'Gagal mendapatkan balasan.');
        setMessages((current) => [...current.slice(0, -1)]);
        return;
      }

      const data = body.data;
      setContextId(data.contextId);
      setMessages((current) => [
        ...current,
        { id: nextMessageId(), role: 'assistant', content: data.reply, sources: data.sources },
      ]);
    } catch {
      setError('Terjadi kesalahan jaringan. Silakan coba lagi.');
      setMessages((current) => [...current.slice(0, -1)]);
    } finally {
      setIsSending(false);
    }
  };

  const handleAnalyze = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || isAnalyzing) {
      return;
    }
    setError('');
    setIsAnalyzing(true);

    let previewUrl: string | null = null;
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      previewUrl = URL.createObjectURL(file);
      objectUrlsRef.current.push(previewUrl);
    }

    const userMsgId = nextMessageId();
    setMessages((current) => [
      ...current,
      {
        id: userMsgId,
        role: 'user',
        content: 'Foto rambut diunggah untuk dianalisis.',
        uploadedImageUrl: previewUrl,
      },
    ]);

    try {
      const preparedFile = await prepareImageForUpload(file);
      const formData = new FormData();
      formData.append('image', preparedFile);
      const res = await fetch('/api/analyze', {
        method: 'POST',
        body: formData,
      });
      const body = (await res.json().catch(() => null)) as {
        data?: AnalyzeResponse & {
          hairVolume?: { label: string; confidence: number } | null;
          tiedHair?: { tied: boolean | null; style: string | null } | null;
        };
        detail?: string;
        title?: string;
      } | null;

      if (!res.ok || !body?.data) {
        setError(body?.detail ?? body?.title ?? 'Gagal menganalisis foto.');
        setMessages((current) => current.filter((item) => item.id !== userMsgId));
        return;
      }

      const result = body.data;
      const context: HairContext = {
        hairLength: result.hairLength.label as HairContext['hairLength'],
        hairType: result.hairType.label as HairContext['hairType'],
      };
      setHairContext(context);
      setHairFeatures(result.hairFeatures);
      setHairVolume(result.hairVolume ?? null);
      setTiedHair(result.tiedHair ?? null);

      const riskNotes = buildRiskNotes(result);
      const summary = formatHairAnalysisSummary(result, {
        includeNotes: riskNotes.length === 0,
      });
      const analysisAttachment: AnalysisAttachment = {
        annotatedImage: result.annotatedImage ?? null,
        originalImageUrl: previewUrl,
        metrics: buildAnalysisMetrics(result),
        riskNotes,
      };

      setMessages((current) => [
        ...current,
        {
          id: nextMessageId(),
          role: 'assistant',
          content: summary,
          analysis: analysisAttachment,
        },
      ]);
    } catch {
      setError('Terjadi kesalahan jaringan saat menganalisis foto.');
      setMessages((current) => current.filter((item) => item.id !== userMsgId));
    } finally {
      setIsAnalyzing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <section className="consult-chat">
      {hairContext ? (
        <div className="consult-chat__context">
          <span>Profil rambut aktif:</span>
          <Badge>{formatHairTypeLabel(hairContext.hairType)}</Badge>
          <Badge>{formatHairLengthShort(hairContext.hairLength)}</Badge>
          {hairVolume ? (
            <Badge tone="amber">Volume: {formatHairVolumeLabel(hairVolume.label)}</Badge>
          ) : null}
          {tiedHair?.tied ? (
            <Badge tone="rose">{formatTiedStyleLabel(tiedHair.style)}</Badge>
          ) : null}
          {hairFeatures?.color ? (
            <Badge tone="amber">Warna: {formatHairColorLabel(hairFeatures.color)}</Badge>
          ) : null}
          {hairFeatures?.texture ? (
            <Badge tone="amber">Tekstur: {formatHairTextureLabel(hairFeatures.texture)}</Badge>
          ) : null}
          {hairFeatures?.riskSigns?.dry ? <Badge tone="rose">Indikasi kering</Badge> : null}
          {hairFeatures?.riskSigns?.bleach ? <Badge tone="rose">Indikasi bleaching</Badge> : null}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setHairContext(undefined);
              setHairFeatures(undefined);
              setHairVolume(null);
              setTiedHair(null);
            }}
            className="consult-chat__clear"
          >
            Hapus
          </Button>
        </div>
      ) : null}
      <div ref={messagesContainerRef} className="consult-chat__messages" aria-live="polite">
        {messages.map((message) => (
          <div
            key={message.id}
            className={cn(
              'consult-chat__bubble',
              message.role === 'user'
                ? 'consult-chat__bubble--user'
                : 'consult-chat__bubble--assistant',
              message.analysis && 'consult-chat__bubble--analysis',
            )}
          >
            {message.uploadedImageUrl ? (
              <div className="consult-chat__user-media">
                <img
                  src={message.uploadedImageUrl}
                  alt="Foto rambut yang diunggah pengguna"
                  className="consult-chat__user-thumb"
                />
              </div>
            ) : null}
            {message.analysis ? (
              <AnalysisPreviewCard
                analysis={message.analysis}
                summary={message.content}
                onExpand={(src, alt) => setLightbox({ src, alt })}
              />
            ) : (
              <MarkdownLite content={message.content} />
            )}
            {message.sources && message.sources.length > 0 ? (
              <div className="consult-chat__sources-block">
                <span className="consult-chat__sources-label">Sumber</span>
                <ul className="consult-chat__sources">
                  {message.sources.map((source, idx) => {
                    const isWeb = source.file.startsWith('web:');
                    const href =
                      source.url ||
                      (isWeb
                        ? `https://www.alodokter.com/${source.file.replace(/^web:/, '')}`
                        : undefined);
                    const title =
                      source.title ||
                      source.section ||
                      (isWeb ? 'Artikel web' : source.file.replace(/\.md$/, ''));
                    const label = source.citation_number
                      ? `[${source.citation_number}] ${title}`
                      : title;
                    return (
                      <li key={`${source.file}-${idx}`}>
                        {href && /^https?:\/\//i.test(href) ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="consult-chat__source-link"
                          >
                            {label}
                          </a>
                        ) : (
                          <span className="consult-chat__source-kb">{label}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        ))}
        {isAnalyzing ? (
          <p className="consult-chat__typing muted-text">Menganalisis geometri foto rambut...</p>
        ) : null}
        {isSending ? <p className="consult-chat__typing muted-text">Mengetik...</p> : null}
      </div>
      {error ? <p className="text-red-500 text-sm font-semibold">{error}</p> : null}
      <div className="consult-chat__composer">
        <input
          type="file"
          ref={fileInputRef}
          accept="image/jpeg,image/png,image/webp"
          onChange={handleAnalyze}
          hidden
        />
        <Button
          variant="outline"
          size="sm"
          className="consult-chat__upload-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={isAnalyzing}
        >
          {isAnalyzing ? 'Menganalisis...' : 'Analisis Foto'}
        </Button>
        <input
          type="text"
          value={input}
          placeholder="Tanya rekomendasi perawatan rambut..."
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void handleSend();
            }
          }}
        />
        <Button
          size="sm"
          className="consult-chat__send-btn"
          onClick={handleSend}
          disabled={isSending || !input.trim()}
        >
          Kirim
        </Button>
      </div>

      {lightbox ? (
        <dialog open className="consult-lightbox" aria-label="Pratinjau gambar analisis rambut">
          <button
            type="button"
            className="consult-lightbox__backdrop"
            aria-label="Tutup pratinjau"
            onClick={() => setLightbox(null)}
          />
          <div className="consult-lightbox__panel">
            <div className="consult-lightbox__bar">
              <span>{lightbox.alt}</span>
              <button
                type="button"
                className="consult-lightbox__close"
                onClick={() => setLightbox(null)}
              >
                Tutup
              </button>
            </div>
            <img src={lightbox.src} alt={lightbox.alt} className="consult-lightbox__img" />
          </div>
        </dialog>
      ) : null}
    </section>
  );
}
