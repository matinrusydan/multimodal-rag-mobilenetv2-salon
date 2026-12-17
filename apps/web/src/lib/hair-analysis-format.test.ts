import type { AnalyzeResponse } from '@rag-salon/shared-types';
import { describe, expect, it } from 'vitest';

import {
  buildAnalysisMetrics,
  buildRiskNotes,
  formatHairAnalysisSummary,
} from './hair-analysis-format';

describe('hair-analysis-format', () => {
  it('menormalisasi kalimat analisis untuk rambut keriting panjang tanpa pengulangan kaku', () => {
    const result: AnalyzeResponse = {
      hairType: { label: 'keriting', confidence: 0.96 },
      hairLength: { label: 'panjang', confidence: 0.89 },
      hairVolume: { label: 'tebal', confidence: 0.84 },
      tiedHair: { tied: false, style: 'loose', confidence: 0.9 },
      hairFeatures: {
        color: 'terang',
        texture: 'sedang',
        health: 'tidak-diketahui',
        riskSigns: { bleach: false, dry: false },
      },
      geometry: {
        head_units: 2.15,
        relative_shoulder_ratio: 1.68,
        hair_coverage: 0.34,
      },
      analyzedAt: '2026-12-17T16:00:00Z',
      status: 'ok',
    };

    const summary = formatHairAnalysisSummary(result);
    expect(summary).not.toMatch(/panjang panjang/i);
    expect(summary).not.toMatch(/Analisis foto selesai:/i);
    expect(summary).not.toMatch(/Ketebalan\/volume:/i);
    expect(summary).not.toMatch(/Perkiraan visual:/i);
    expect(summary).not.toMatch(/teridentifikasi/i);
    expect(summary).not.toMatch(/Estimasi proporsi/i);
    expect(summary).not.toContain('**');
    expect(summary).toContain('Rambutmu terlihat keriting dan panjang melewati punggung tengah');
    expect(summary).toContain('dengan volume yang tebal');
    expect(summary).toContain('Warnanya tampak bernuansa terang dengan tekstur helai sedang');
    expect(summary).toContain('Profil ini sudah tersimpan');

    const metrics = buildAnalysisMetrics(result);
    expect(metrics).toEqual([
      { label: 'Jenis', value: 'Keriting', note: '96%' },
      { label: 'Panjang', value: 'Panjang', note: '2,15 HU' },
      { label: 'Volume', value: 'Tebal' },
      { label: 'Visual', value: 'Terang · Sedang' },
    ]);
  });

  it('menghasilkan catatan risiko dan tatanan terikat secara natural', () => {
    const result: AnalyzeResponse = {
      hairType: { label: 'lurus', confidence: 0.92 },
      hairLength: { label: 'menengah', confidence: 0.85 },
      tiedHair: { tied: true, style: 'ponytail', confidence: 0.91 },
      hairFeatures: {
        color: 'cokelat-terang',
        texture: 'halus',
        health: 'tidak-diketahui',
        riskSigns: { bleach: true, dry: true },
      },
      analyzedAt: '2026-12-17T16:00:00Z',
      status: 'ok',
    };

    const summary = formatHairAnalysisSummary(result);
    expect(summary).toContain('panjang sedang sekitar sebahu hingga punggung atas');
    expect(summary).toContain('(kuncir ekor kuda)');
    expect(summary).toContain('riwayat pewarnaan atau bleaching dan rambut cenderung kering');

    const summaryWithoutNotes = formatHairAnalysisSummary(result, { includeNotes: false });
    expect(summaryWithoutNotes).not.toMatch(/kuncir ekor kuda/i);
    expect(summaryWithoutNotes).not.toMatch(/bleaching/i);

    const notes = buildRiskNotes(result);
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatch(/kuncir ekor kuda/i);
    expect(notes[1]).toMatch(/bleaching/i);
  });
});
