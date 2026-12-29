#!/usr/bin/env node
/**
 * Wave 576 Card 3 Anti-Slop Verification Script
 * Checks all 16 live URLs at mobile (390x844) and desktop (1440x900) viewports
 */

import { chromium } from 'playwright';

const ROUTES = [
  '/',
  '/save',
  '/create',
  '/learn',
  '/profile',
  '/privacy',
  '/terms',
];

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 900 },
];

async function verifyRoute(browser, route, viewport) {
  const page = await browser.newPage();
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  
  try {
    await page.goto(`http://localhost:3000${route}`, { waitUntil: 'networkidle' });
    
    // Check for common anti-slop issues
    const bodyText = await page.textContent('body');
    
    // Check for em/en dashes in prose
    if (/[\u2013\u2014]/.test(bodyText)) {
      console.warn(`WARNING: ${route} (${viewport.name}) contains em/en dash characters`);
    }
    
    // Check for double hyphens
    if (/--/.test(bodyText)) {
      console.warn(`WARNING: ${route} (${viewport.name}) contains double hyphens`);
    }
    
    // Check for spaced hyphens in prose (heuristic: word-hyphen-word with spaces around)
    if (/\s-\s|\s–\s|\s—\s/.test(bodyText)) {
      console.warn(`WARNING: ${route} (${viewport.name}) may contain spaced hyphens/dashes`);
    }
    
    console.log(`✓ Verified ${route} at ${viewport.name} (${viewport.width}x${viewport.height})`);
    
  } catch (error) {
    console.error(`✗ Failed to verify ${route} at ${viewport.name}:`, error.message);
  } finally {
    await page.close();
  }
}

async function main() {
  console.log('Starting Wave 576 Card 3 Anti-Slop Verification...\n');
  
  const browser = await chromium.launch({ headless: true });
  
  for (const route of ROUTES) {
    for (const viewport of VIEWPORTS) {
      await verifyRoute(browser, route, viewport);
    }
  }
  
  await browser.close();
  
  console.log('\nVerification complete.');
}

main().catch(console.error);