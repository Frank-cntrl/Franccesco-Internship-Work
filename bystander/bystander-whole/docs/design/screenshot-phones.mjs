#!/usr/bin/env node
/**
 * Screenshots every phone frame from m1-screen-reference.html.
 * Run: npx playwright test --config=... OR just: node docs/design/screenshot-phones.mjs
 *
 * Output: docs/design/screenshots/s##-label.png (one per phone frame)
 */

import { createRequire } from 'module';
const require = createRequire(import.meta.resolve('../../witness-validation/package.json'));
const { chromium } = require('playwright');
import { mkdirSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HTML_PATH = resolve(__dirname, 'm1-screen-reference.html');
const OUT_DIR = resolve(__dirname, 'screenshots');

if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .substring(0, 50);
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  await page.goto(`file://${HTML_PATH}`, { waitUntil: 'networkidle' });

  // Wait for fonts to load
  await page.waitForTimeout(2000);

  // Find all phone elements and their context
  const phones = await page.evaluate(() => {
    const results = [];
    const phoneElements = document.querySelectorAll('.phone');

    phoneElements.forEach((phone, index) => {
      // Walk up to find the parent section
      let section = phone.closest('section');
      let sectionNum = '00';
      let sectionTitle = 'unknown';

      if (section) {
        // Find section tag like "Section 5"
        const sectionTag = section.querySelector('.section-header .section-tag');
        if (sectionTag) {
          const match = sectionTag.textContent.match(/Section\s+(\d+)/);
          if (match) sectionNum = match[1].padStart(2, '0');
        }
        // Special case: Section 1 has no "Section 1" tag
        const h2 = section.querySelector('h2');
        if (h2) sectionTitle = h2.textContent.trim();
        if (sectionTitle === 'Recording State System') sectionNum = '01';
      }

      // Find the closest preceding section-tag for THIS phone's label
      let phoneLabel = '';
      let prev = phone.previousElementSibling;
      while (prev) {
        if (prev.classList && prev.classList.contains('section-tag')) {
          phoneLabel = prev.textContent.trim();
          break;
        }
        prev = prev.previousElementSibling;
      }
      // Also check parent's previous siblings
      if (!phoneLabel) {
        let parent = phone.parentElement;
        if (parent) {
          prev = parent.previousElementSibling;
          while (prev) {
            if (prev.classList && prev.classList.contains('section-tag')) {
              phoneLabel = prev.textContent.trim();
              break;
            }
            prev = prev.previousElementSibling;
          }
        }
      }

      // Fallback: use phone class variants
      if (!phoneLabel) {
        if (phone.classList.contains('phone-idle')) phoneLabel = 'Idle';
        else if (phone.classList.contains('phone-recording')) phoneLabel = 'Recording';
        else if (phone.classList.contains('phone-uploading')) phoneLabel = 'Uploading';
        else if (phone.classList.contains('phone-secured')) phoneLabel = 'Secured';
        else phoneLabel = `phone-${index}`;
      }

      results.push({ index, sectionNum, sectionTitle, phoneLabel });
    });
    return results;
  });

  console.log(`Found ${phones.length} phone frames. Screenshotting...`);

  const phoneElements = await page.$$('.phone');
  const usedNames = new Set();

  for (let i = 0; i < phoneElements.length; i++) {
    const info = phones[i];
    let slug = slugify(info.phoneLabel);

    // Deduplicate names within same section
    let name = `s${info.sectionNum}-${slug}`;
    if (usedNames.has(name)) {
      let suffix = 2;
      while (usedNames.has(`${name}-${suffix}`)) suffix++;
      name = `${name}-${suffix}`;
    }
    usedNames.add(name);

    const filename = `${name}.png`;
    const filepath = resolve(OUT_DIR, filename);

    try {
      await phoneElements[i].screenshot({ path: filepath });
      console.log(`  ✓ ${filename} (${info.sectionTitle} → ${info.phoneLabel})`);
    } catch (err) {
      console.log(`  ✗ ${filename} — ${err.message}`);
    }
  }

  await browser.close();
  console.log(`\nDone. Screenshots in: ${OUT_DIR}`);
})();
