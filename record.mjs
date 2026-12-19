// Filme demos/<slug>/index.html au format téléphone (≈ 30 s) puis ajoute l'écran de fin.
// Utilisé par .github/workflows/video.yml (copié dans tools/ du dépôt des démos). Sortie : out/<slug>.mp4 (H.264, compatible WhatsApp).
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const slug = process.argv[2] || '';
if (!/^[a-z0-9-]{3,80}$/.test(slug)) throw new Error('Nom de démo invalide : ' + slug);
const dir = path.resolve('demos', slug);
if (!existsSync(path.join(dir, 'index.html'))) throw new Error('Démo introuvable : ' + dir);
const cfg = JSON.parse(readFileSync(path.join(dir, 'video.json'), 'utf8'));
const rtl = cfg.lang === 'ar';
const W = 390, H = 844;

mkdirSync('out', { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  locale: cfg.lang === 'en' ? 'en-US' : cfg.lang === 'ar' ? 'ar-MA' : 'fr-FR',
  recordVideo: { dir: 'tmpvid', size: { width: W * 2, height: H * 2 } }
});
const page = await ctx.newPage();
const t0 = Date.now();
await page.goto('file://' + path.join(dir, 'index.html'), { waitUntil: 'networkidle' }).catch(() => {});
await page.evaluate(() => document.fonts && document.fonts.ready);
const lead = (Date.now() - t0) / 1000; // temps de chargement, coupé au montage
await page.waitForTimeout(2200);

// Défilement doux, section par section
const glide = (y, ms) => page.evaluate(([y, ms]) => new Promise(res => {
  const s = scrollY, max = document.documentElement.scrollHeight - innerHeight, to = Math.max(0, Math.min(max, y)), t0 = performance.now();
  const f = n => { const t = Math.min(1, (n - t0) / ms), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; scrollTo(0, s + (to - s) * e); t < 1 ? requestAnimationFrame(f) : res(); };
  requestAnimationFrame(f);
}), [y, ms]);
const tops = await page.evaluate(() => [...document.querySelectorAll('section')].map(s => s.getBoundingClientRect().top + scrollY - 34));
for (const y of tops) {
  const isForm = await page.evaluate(y => { const f = document.getElementById('form'); return f && Math.abs(f.getBoundingClientRect().top + scrollY - 34 - y) < 2; }, y);
  await glide(y, 1300);
  if (isForm) {
    // Remplit le formulaire comme un client, puis l'envoie (la démo n'envoie rien)
    const demoName = cfg.lang === 'ar' ? 'سارة' : cfg.lang === 'en' ? 'Sarah' : 'Sarah';
    try { await page.locator('#form [name=n]').pressSequentially(demoName, { delay: 110 }); } catch {}
    try { await page.locator('#form [name=t]').pressSequentially('06 12 34 56 78', { delay: 70 }); } catch {}
    await page.evaluate(() => {
      const f = document.querySelector('#form form'); if (!f) return;
      const d = new Date(Date.now() + 864e5);
      for (const el of f.elements) {
        if (!el.name || el.value) continue;
        if (el.type === 'date') el.value = d.toISOString().slice(0, 10);
        else if (el.type === 'time') el.value = '19:30';
        else if (el.tagName === 'TEXTAREA') el.value = '…';
      }
    });
    await page.waitForTimeout(500);
    try { await page.locator('#form button').click(); } catch {}
    await page.waitForTimeout(1800);
  } else {
    await page.waitForTimeout(2100);
  }
}

// Écran de fin
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
await page.setContent(`<!DOCTYPE html><html lang="${esc(cfg.lang)}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=${rtl ? 'Tajawal:wght@500;700' : 'Fraunces:opsz,wght@9..144,600&family=Inter:wght@400;600'}&display=swap" rel="stylesheet">
<style>body{margin:0;height:100vh;display:flex;flex-direction:column;justify-content:center;gap:22px;padding:34px;box-sizing:border-box;background:#102A43;color:#fff;font-family:${rtl ? 'Tajawal' : 'Inter'},sans-serif}
h1{font-family:${rtl ? 'Tajawal' : 'Fraunces'},serif;font-size:44px;line-height:1.05;margin:0}
.p{display:inline-block;background:#EEF25C;color:#102A43;font-weight:700;font-size:22px;padding:12px 18px;border-radius:16px}
.b{font-size:15px;opacity:.85;line-height:1.6}.b b{font-size:22px;display:block;opacity:1;color:#EEF25C}
*{animation:in .7s ease both}.p{animation-delay:.25s}.b{animation-delay:.5s}@keyframes in{from{opacity:0;transform:translateY(14px)}}</style></head>
<body><h1>${esc(cfg.headline)}</h1>${cfg.price ? `<div><span class="p">${esc(cfg.price)}</span></div>` : ''}
<div class="b"><b>${esc(cfg.brand)}</b>${cfg.wa ? 'WhatsApp ' + esc(cfg.wa) : ''}</div></body></html>`, { waitUntil: 'networkidle' }).catch(() => {});
await page.waitForTimeout(3800);

const raw = await page.video().path();
await ctx.close();
await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, lead).toFixed(2)), '-i', raw,
  '-vf', 'scale=720:-2,fps=30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart', '-an', path.join('out', slug + '.mp4')], { stdio: 'inherit' });
console.log('Vidéo prête : out/' + slug + '.mp4');
