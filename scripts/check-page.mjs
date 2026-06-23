#!/usr/bin/env node
/**
 * Opens the local ALONLIFE page and reports console/network/runtime errors.
 * Usage: node scripts/check-page.mjs [url]
 */

import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const url = process.argv[2] || 'http://localhost:8080/';
const waitMs = Number(process.env.WAIT_MS || 15000);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const reportDir = join(root, 'scripts', 'reports');

const logs = [];
const pageErrors = [];
const requestFailures = [];
const badResponses = [];

function log(type, message, extra = {}) {
  const entry = { type, message, at: new Date().toISOString(), ...extra };
  logs.push(entry);
}

async function ensureServer() {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return true;
  } catch (err) {
    console.error(`Server not reachable at ${url}: ${err.message}`);
    console.error('Start it first: python3 -m http.server 8080');
    process.exit(2);
  }
}

await ensureServer();

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

page.on('console', (msg) => {
  const type = msg.type();
  const text = msg.text();
  log('console', text, { level: type });
  if (type === 'error' || type === 'warning') {
    pageErrors.push({ level: type, text });
  }
});

page.on('pageerror', (err) => {
  log('pageerror', err.message, { stack: err.stack || null });
  pageErrors.push({ level: 'pageerror', text: err.message, stack: err.stack || null });
});

page.on('requestfailed', (req) => {
  const failure = req.failure();
  const entry = {
    url: req.url(),
    method: req.method(),
    error: failure?.errorText || 'unknown',
  };
  requestFailures.push(entry);
  log('requestfailed', entry.error, entry);
});

page.on('response', (res) => {
  const status = res.status();
  const resUrl = res.url();
  if (status >= 400) {
    const entry = { url: resUrl, status };
    badResponses.push(entry);
    log('bad-response', `${status} ${resUrl}`, entry);
  }
});

console.log(`Opening ${url} ...`);
const started = Date.now();

try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
} catch (err) {
  log('navigation', `domcontentloaded failed: ${err.message}`);
}

console.log(`Waiting ${waitMs}ms for runtime errors ...`);
await page.waitForTimeout(waitMs);

const snapshot = await page.evaluate(() => {
  const boot = document.querySelector('#boot-screen');
  const app = document.querySelector('#app');
  const preloader = document.querySelector('#preloader');
  const canvas = document.querySelector('canvas');

  return {
    title: document.title,
    readyState: document.readyState,
    bootScreen: boot
      ? {
          hidden: boot.classList.contains('hidden'),
          opacity: getComputedStyle(boot).opacity,
          display: getComputedStyle(boot).display,
        }
      : null,
    preloader: preloader
      ? {
          display: getComputedStyle(preloader).display,
          childCount: preloader.childNodes.length,
        }
      : null,
    app: {
      childCount: app?.children.length || 0,
      htmlLength: app?.innerHTML?.length || 0,
    },
    canvas: canvas
      ? {
          width: canvas.width,
          height: canvas.height,
          visible: getComputedStyle(canvas).display !== 'none',
        }
      : null,
    bodyBackground: getComputedStyle(document.body).backgroundColor,
  };
});

await mkdir(reportDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const screenshotPath = join(reportDir, `page-${stamp}.png`);
const reportPath = join(reportDir, `report-${stamp}.json`);

await page.screenshot({ path: screenshotPath, fullPage: true });

const report = {
  url,
  waitedMs: waitMs,
  elapsedMs: Date.now() - started,
  snapshot,
  summary: {
    consoleErrors: pageErrors.filter((e) => e.level === 'error' || e.level === 'pageerror').length,
    consoleWarnings: pageErrors.filter((e) => e.level === 'warning').length,
    requestFailures: requestFailures.length,
    badResponses: badResponses.length,
  },
  pageErrors,
  requestFailures,
  badResponses,
  logs,
};

await writeFile(reportPath, JSON.stringify(report, null, 2));
await browser.close();

console.log('\n=== PAGE SNAPSHOT ===');
console.log(JSON.stringify(snapshot, null, 2));

console.log('\n=== ERRORS ===');
if (pageErrors.length === 0 && requestFailures.length === 0 && badResponses.length === 0) {
  console.log('No JS console errors, failed requests, or 4xx/5xx responses detected.');
} else {
  for (const err of pageErrors) {
    console.log(`[${err.level}] ${err.text}`);
    if (err.stack) console.log(err.stack.split('\n').slice(0, 3).join('\n'));
  }
  for (const fail of requestFailures) {
    console.log(`[requestfailed] ${fail.method} ${fail.url} -> ${fail.error}`);
  }
  for (const bad of badResponses) {
    console.log(`[http ${bad.status}] ${bad.url}`);
  }
}

console.log(`\nScreenshot: ${screenshotPath}`);
console.log(`Report:     ${reportPath}`);

const stuck =
  !snapshot.canvas ||
  snapshot.canvas.width <= 300 ||
  snapshot.app.childCount === 0 ||
  (!snapshot.bootScreen || !snapshot.bootScreen.hidden);

process.exit(stuck ? 1 : 0);
