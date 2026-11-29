import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AtelierAsyncBanner,
  AtelierEmptyState,
  AtelierStatusBadge,
  AtelierSurfacePanel,
} from '../components/ui/AtelierPrimitives';
import {
  clampProseTypographyPreference,
  DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE,
  proseFontStack,
  readProseTypographyPreference,
  writeProseTypographyPreference,
} from '../lib/workspacePreference';
import { MockLocalStorage } from './helpers/mockBrowserStorage';

const ROOT = process.cwd();

function srgbChannels(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  assert.equal(clean.length, 6, `Expected 6-digit hex, got ${hex}`);
  return [0, 2, 4].map((offset) => {
    const channel = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = srgbChannels(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const ATELIER_LIGHT = {
  canvas: '#f5f2ea',
  sheet: '#fefcf7',
  mat: '#ece8dc',
  draft: '#eef3f1',
  textPrimary: '#1d2124',
  textSecondary: '#485056',
  textMuted: '#5a636a',
  borderControl: '#858278',
  accentPrimary: '#1e4d5c',
  accentPrimaryContrast: '#ffffff',
  accentCanon: '#1e5a46',
  accentCanonTint: '#e7f3ee',
  accentBelief: '#824e0e',
  accentBeliefTint: '#fbf2e1',
  accentInference: '#6b3f6b',
  accentInferenceTint: '#f3ebf3',
  accentDanger: '#9c2d2b',
  accentDangerTint: '#fcecec',
  selectionBg: '#cce2e6',
};

const ATELIER_DARK = {
  canvas: '#151717',
  sheet: '#1e2121',
  mat: '#111313',
  draft: '#1b2729',
  textPrimary: '#efece5',
  textSecondary: '#b5bebe',
  textMuted: '#9aa4a4',
  borderControl: '#7d8888',
  accentPrimary: '#7dc0ce',
  accentPrimaryContrast: '#121718',
  accentCanon: '#79c2a6',
  accentCanonTint: '#172b24',
  accentBelief: '#e4b15b',
  accentBeliefTint: '#2b2214',
  accentInference: '#d2a1d2',
  accentInferenceTint: '#291e2a',
  accentDanger: '#ee8886',
  accentDangerTint: '#301a1b',
  selectionBg: '#264b54',
};

describe('WP07 F1 — Atelier Linen & Indigo Hybrid Design System & Contrast', () => {
  it('passes WCAG 2.2 AA sRGB contrast math across all Light and Dark token pairs', () => {
    for (const [themeName, t] of [
      ['light', ATELIER_LIGHT],
      ['dark', ATELIER_DARK],
    ] as const) {
      const surfaces = [
        ['canvas', t.canvas],
        ['sheet', t.sheet],
        ['mat', t.mat],
        ['draft', t.draft],
      ] as const;

      for (const [surfaceName, bg] of surfaces) {
        assert.ok(
          contrastRatio(t.textPrimary, bg) >= 4.5,
          `${themeName} textPrimary on ${surfaceName} failed 4.5:1`
        );
        assert.ok(
          contrastRatio(t.textSecondary, bg) >= 4.5,
          `${themeName} textSecondary on ${surfaceName} failed 4.5:1`
        );
        assert.ok(
          contrastRatio(t.textMuted, bg) >= 4.5,
          `${themeName} textMuted on ${surfaceName} failed 4.5:1`
        );
        assert.ok(
          contrastRatio(t.accentPrimary, bg) >= 4.5,
          `${themeName} accentPrimary on ${surfaceName} failed 4.5:1`
        );
        assert.ok(
          contrastRatio(t.borderControl, bg) >= 3.0,
          `${themeName} borderControl on ${surfaceName} failed 3.0:1 (got ${contrastRatio(t.borderControl, bg).toFixed(2)})`
        );
      }

      assert.ok(contrastRatio(t.accentPrimaryContrast, t.accentPrimary) >= 4.5);
      assert.ok(contrastRatio(t.textPrimary, t.selectionBg) >= 4.5);
      assert.ok(contrastRatio(t.accentCanon, t.sheet) >= 4.5);
      assert.ok(contrastRatio(t.accentCanon, t.accentCanonTint) >= 4.5);
      assert.ok(contrastRatio(t.accentBelief, t.sheet) >= 4.5);
      assert.ok(contrastRatio(t.accentBelief, t.accentBeliefTint) >= 4.5);
      assert.ok(contrastRatio(t.accentInference, t.sheet) >= 4.5);
      assert.ok(contrastRatio(t.accentInference, t.accentInferenceTint) >= 4.5);
      assert.ok(contrastRatio(t.accentDanger, t.sheet) >= 4.5);
      assert.ok(contrastRatio(t.accentDanger, t.accentDangerTint) >= 4.5);
    }
  });

  it('index.css eliminates legacy D-27 plum/blue remapping and thick border-left bars', () => {
    const css = fs.readFileSync(path.join(ROOT, 'index.css'), 'utf8');
    assert.ok(css.includes('@import "tailwindcss";'));
    assert.ok(css.includes('@custom-variant dark (&:where(.dark, .dark *));'));
    assert.equal(css.includes('--color-blue-600'), false, 'Legacy plum --color-blue-* override must be removed');
    assert.equal(css.includes('#62445e'), false, 'Legacy plum #62445e hex must be removed from index.css');
    assert.equal(/border-left\s*:\s*3px/.test(css), false, 'Thick border-left bar must not be used on reference surface');
    assert.ok(css.includes('prefers-reduced-motion'));
  });

  it('verifies bundled local variable fonts, SIL OFL licenses, and full Turkish diacritic glyph coverage', () => {
    const fontsDir = path.join(ROOT, 'public/fonts');
    for (const notice of ['OFL-DM-Sans.txt', 'OFL-Literata.txt', 'OFL-JetBrains-Mono.txt']) {
      const txt = fs.readFileSync(path.join(fontsDir, notice), 'utf8');
      assert.ok(txt.includes('SIL OPEN FONT LICENSE'), `Expected SIL OFL header in ${notice}`);
    }

    const targets = ['İ', 'ı', 'Ş', 'ş', 'Ğ', 'ğ', 'Ç', 'ç', 'Ö', 'ö', 'Ü', 'ü'];
    for (const fontFile of [
      'dm-sans-variable.ttf',
      'literata-variable.ttf',
      'jetbrains-mono-variable.ttf',
    ]) {
      const buf = fs.readFileSync(path.join(fontsDir, fontFile));
      const numTables = buf.readUInt16BE(4);
      let cmapOffset = 0;
      for (let i = 0; i < numTables; i += 1) {
        const off = 12 + i * 16;
        if (buf.subarray(off, off + 4).toString('latin1') === 'cmap') {
          cmapOffset = buf.readUInt32BE(off + 8);
          break;
        }
      }
      assert.ok(cmapOffset > 0, `cmap table missing in ${fontFile}`);
      const subCount = buf.readUInt16BE(cmapOffset + 2);
      const codePoints = new Set<number>();
      for (let i = 0; i < subCount; i += 1) {
        const subOff = cmapOffset + buf.readUInt32BE(cmapOffset + 4 + i * 8 + 4);
        const fmt = buf.readUInt16BE(subOff);
        if (fmt === 4) {
          const segCount = buf.readUInt16BE(subOff + 6) / 2;
          for (let s = 0; s < segCount; s += 1) {
            const endCode = buf.readUInt16BE(subOff + 14 + s * 2);
            const startCode = buf.readUInt16BE(subOff + 16 + segCount * 2 + s * 2);
            if (startCode !== 0xffff) {
              for (let cp = startCode; cp <= endCode; cp += 1) codePoints.add(cp);
            }
          }
        } else if (fmt === 12) {
          const nGroups = buf.readUInt32BE(subOff + 12);
          for (let g = 0; g < nGroups; g += 1) {
            const s = buf.readUInt32BE(subOff + 16 + g * 12);
            const e = buf.readUInt32BE(subOff + 16 + g * 12 + 4);
            if (e - s < 50000) {
              for (let cp = s; cp <= e; cp += 1) codePoints.add(cp);
            }
          }
        }
      }
      for (const ch of targets) {
        assert.ok(codePoints.has(ch.codePointAt(0)!), `${fontFile} missing Turkish glyph ${ch}`);
      }
    }
  });

  it('clamps and persists user prose typography preferences independent of story canon', () => {
    const storage = new MockLocalStorage();
    assert.deepEqual(readProseTypographyPreference(storage), DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE);

    const clamped = clampProseTypographyPreference({
      font: 'dm-sans',
      fontSizePx: 99,
      lineHeight: 0.5,
      measureCh: 12,
    });
    assert.deepEqual(clamped, {
      font: 'dm-sans',
      fontSizePx: 22,
      lineHeight: 1.4,
      measureCh: 56,
    });
    assert.equal(writeProseTypographyPreference(clamped, storage), true);
    assert.deepEqual(readProseTypographyPreference(storage), clamped);
    assert.match(proseFontStack('literata'), /Literata/);
    assert.match(proseFontStack('dm-sans'), /DM Sans/);
  });

  it('renders Atelier semantic surface differentiation and CVD-safe glyphs explicitly', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        'div',
        null,
        React.createElement(AtelierSurfacePanel, { kind: 'canonical', showSurfaceLabel: true, children: 'Canon' }),
        React.createElement(AtelierSurfacePanel, { kind: 'reference', showSurfaceLabel: true, children: 'Ref' }),
        React.createElement(AtelierSurfacePanel, { kind: 'draft', showSurfaceLabel: true, children: 'Draft' }),
        React.createElement(AtelierStatusBadge, { tone: 'danger', label: 'Hard Lock Conflict' }),
        React.createElement(AtelierEmptyState, {
          title: 'Empty Sheet',
          description: 'Start writing.',
        }),
        React.createElement(AtelierAsyncBanner, {
          phaseLabel: 'Phase 2 of 3',
          detail: 'Checking canon context',
        })
      )
    );
    assert.match(html, /data-surface-kind="canonical"/);
    assert.match(html, /Accepted Canon/);
    assert.match(html, /data-surface-kind="reference"/);
    assert.match(html, /Read-Only Reference/);
    assert.match(html, /data-surface-kind="draft"/);
    assert.match(html, /Draft — Not Canonical/);
    assert.match(html, /◆/);
    assert.match(html, /Hard Lock Conflict/);
    assert.match(html, /Phase 2 of 3/);
  });
});
