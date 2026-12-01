/**
 * SettingsPeriwinklePortalScopeGuard.test.mjs
 *
 * Regression guard for the accent-scoped Settings tokens. Written for the Soft
 * Orchid rebrand (2026-07); the accent was re-hued to Periwinkle (2026-08) and
 * this file moved with it. The risk it pins is structural, not chromatic, so
 * nothing about it changed with the hue.
 *
 * THE RISK THIS PINS: the accent is delivered by scoping CSS custom
 * properties to a DOM subtree — `[data-settings-theme="periwinkle"]` on the main
 * Settings modal root, `.pi-root` for Profile Intelligence, `.modes-manager-root`
 * for the Modes Manager. Custom-property resolution follows normal DOM
 * ancestry, so any element rendered via `createPortal(..., document.body)`
 * (or an equivalent escape hatch — a Radix UI Select/Popover/Tooltip/Dialog,
 * which portal by default) would mount OUTSIDE these scoped subtrees and
 * silently fall back to the root (blue) tokens. There is no runtime error —
 * it just renders the wrong color, which is easy to miss in review.
 *
 * At the time of the rebrand, none of these files used portals. This test
 * keeps it that way: it fails loudly the moment a portal is introduced,
 * forcing whoever adds one to either propagate the scope attribute onto the
 * portal container or consciously update this guard.
 *
 * Run: `node --test src/components/__tests__/SettingsPeriwinklePortalScopeGuard.test.mjs`
 * (no build step required — pure source-text scan)
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../..');

// Every file whose DOM subtree relies on one of the accent-scoped selectors
// ([data-settings-theme="periwinkle"], .pi-root, .modes-manager-root) resolving
// its CSS custom properties via normal ancestry.
const GUARDED_FILES = [
  'src/components/SettingsOverlay.tsx',
  ...readdirSync(resolve(REPO_ROOT, 'src/components/settings'))
    .filter(file => file.endsWith('.tsx')).sort()
    .map(file => `src/components/settings/${file}`),
  'src/components/LocalWhisperModelPanel.tsx',
  'src/components/ProfileIntelligenceSettings.tsx',
  'src/components/ui/AccordionSection.tsx', // shared disclosure primitive used by several guarded files above
  'premium/src/ModesSettings.tsx',
  'premium/src/PremiumUpgradeModal.tsx',
  'premium/src/ProfileVisualizer.tsx',
];

// Portal signatures to detect. `createPortal` covers the direct React API;
// the Radix import covers its portal-by-default primitives (Select, Popover,
// Tooltip, Dialog, DropdownMenu, ContextMenu, HoverCard) even if the call
// site never spells "Portal" explicitly.
const PORTAL_SIGNATURES = [
  /createPortal\s*\(/,
  /from\s+['"]react-dom['"]/,
  /@radix-ui\/react-(select|popover|tooltip|dialog|dropdown-menu|context-menu|hover-card)/,
];

// This file's own header intentionally documents `createPortal` in prose —
// exclude comment-only mentions by stripping // and /* */ comments before
// scanning, so the guard tests real usage, not documentation about itself.
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

describe('Periwinkle Settings — portal scope guard', () => {
  for (const relPath of GUARDED_FILES) {
    test(`${relPath} has no portal-rendered content escaping its accent scope`, () => {
      let source;
      try {
        source = readFileSync(resolve(REPO_ROOT, relPath), 'utf8');
      } catch (err) {
        if (err.code === 'ENOENT') {
          // premium/ is a submodule; some checkouts (source-available builds)
          // may not have it present. Absence is not a portal violation.
          return;
        }
        throw err;
      }

      let scanned = stripComments(source);
      if (relPath === 'src/components/settings/SkillsSettings.tsx') {
        // The intentionally portalled Skills dialog keeps the parent theme in
        // both DOM roots. Exempt only its dialog import from the generic trap.
        assert.equal(scanned.match(/<Dialog\.Portal(?:\s|>)/g)?.length, 1);
        for (const component of ['Content', 'Overlay']) {
          const tags = [...scanned.matchAll(new RegExp(`<Dialog\\.${component}\\b[^>]*>`, 'g'))];
          assert.equal(tags.length, 1);
          assert.match(tags[0][0], /data-settings-theme=\{settingsTheme\}/);
        }
        const parent = readFileSync(resolve(REPO_ROOT, 'src/components/SettingsOverlay.tsx'), 'utf8');
        assert.match(parent, /const settingsTheme = workspace \? undefined : 'periwinkle'/);
        assert.match(parent, /data-settings-theme=\{settingsTheme\}/);
        assert.match(parent, /<SkillsSettings settingsTheme=\{settingsTheme\}/);
        scanned = scanned.replace(/import \* as Dialog from ['"]@radix-ui\/react-dialog['"];?/, '');
      }
      if (relPath === 'src/components/settings/MyFilesPanel.tsx') {
        // These dialogs render Content and Overlay inline. A future Portal
        // must explicitly preserve the active Settings or Profile scope.
        assert.match(scanned, /<Dialog\.Content\b/);
        assert.doesNotMatch(scanned, /\bDialog\.(?!(?:Root|Content|Overlay|Title|Description|Close)\b)\w+/);
        scanned = scanned.replace(/import \* as Dialog from ['"]@radix-ui\/react-dialog['"];?/, '');
      }
      for (const sig of PORTAL_SIGNATURES) {
        assert.equal(
          sig.test(scanned),
          false,
          `${relPath} matches portal signature ${sig} — if you've added a ` +
          `portal-rendered element (createPortal, or a Radix primitive that ` +
          `portals by default), it will render OUTSIDE this file's accent ` +
          `scope and silently fall back to blue. Propagate the scope ` +
          `attribute/class onto the portal container, then update this guard.`
        );
      }
    });
  }

});
