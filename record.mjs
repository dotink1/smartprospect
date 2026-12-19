// Filme demos/<slug>/index.html au format téléphone (≈ 25 s) puis ajoute l'écran de fin.
// Utilisé par .github/workflows/video.yml (copié dans tools/ du dépôt des démos).
// Méthode : une capture JPEG par image (25 i/s), puis assemblage avec ffmpeg.
// Le rendu est donc identique quelle que soit la version du navigateur.
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const slug = process.argv[2] || '';
if (!/^[a-z0-9-]{3,80}$/.test(slug)) throw new Error('Nom de démo invalide : ' + slug);
const dir = path.resolve('demos', slug);
if (!existsSync(path.join(dir, 'index.html'))) throw new Error('Démo introuvable : ' + dir);
const cfg = JSON.parse(readFileSync(path.join(dir, 'video.json'), 'utf8'));
const rtl = cfg.lang === 'ar';
const W = 390, H = 844, FPS = 25, STEP = 1000 / FPS;

const frames = path.resolve('out', 'frames');
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
let n = 0;
const fname = i => path.join(frames, String(i).padStart(5, '0') + '.jpg');

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  locale: cfg.lang === 'en' ? 'en-US' : cfg.lang === 'ar' ? 'ar-MA' : 'fr-FR'
});
const page = await ctx.newPage();
const shot = async () => { await page.screenshot({ path: fname(n++), type: 'jpeg', quality: 82 }); };
const hold = async sec => { if (!n) await shot(); const last = fname(n - 1); for (let i = 0; i < Math.round(sec * FPS); i++) copyFileSync(last, fname(n++)); };
const glide = async (to, ms) => {
  const from = await page.evaluate(() => scrollY);
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  to = Math.max(0, Math.min(max, to));
  const steps = Math.max(1, Math.round(ms / STEP));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    await page.evaluate(y => scrollTo(0, y), Math.round(from + (to - from) * e));
    await page.waitForTimeout(16);
    await shot();
  }
};

await page.goto('file://' + path.join(dir, 'index.html'), { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
await page.evaluate(() => document.fonts && document.fonts.ready);
// Défilement instantané (le site a un défilement doux qui fausserait les images) et éléments animés visibles
await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}.rv{opacity:1!important;transform:none!important}' });
await page.waitForTimeout(800);
await shot(); await hold(2);

const tops = await page.evaluate(() => [...document.querySelectorAll('section')].map(s => ({ y: s.getBoundingClientRect().top + scrollY - 56, form: s.id === 'form' })));
for (const s of tops) {
  await glide(s.y, 1200);
  if (s.form) {
    // Remplit le formulaire comme un client, puis l'envoie (la démo n'envoie rien)
    const type = async (sel, txt) => {
      const el = page.locator(sel); if (!(await el.count())) return;
      for (let i = 1; i <= txt.length; i++) { await el.fill(txt.slice(0, i)); await shot(); }
    };
    await type('#form [name=n]', cfg.lang === 'ar' ? 'سارة' : 'Sarah');
    await type('#form [name=t]', '06 12 34 56 78');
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
    await shot(); await hold(.5);
    await page.evaluate(() => { const b = document.querySelector('#form button'); b && b.click(); });
    await page.waitForTimeout(200); await shot(); await hold(1.8);
  } else {
    await hold(1.6);
  }
}

// Écran de fin (fondu image par image)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
await page.setContent(`<!DOCTYPE html><html lang="${esc(cfg.lang)}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=${rtl ? 'Tajawal:wght@500;700' : 'Fraunces:opsz,wght@9..144,600&family=Inter:wght@400;600'}&display=swap" rel="stylesheet">
<style>html,body{margin:0;height:100%;background:#102A43}body{display:flex;flex-direction:column;justify-content:center;gap:22px;padding:34px;box-sizing:border-box;color:#fff;font-family:${rtl ? 'Tajawal' : 'Inter'},sans-serif}
#c{display:flex;flex-direction:column;gap:22px;opacity:0;transform:translateY(16px)}
h1{font-family:${rtl ? 'Tajawal' : 'Fraunces'},serif;font-size:46px;line-height:1.05;margin:0}
.p{display:inline-block;background:#EEF25C;color:#102A43;font-weight:700;font-size:22px;padding:12px 18px;border-radius:16px}
.b{font-size:15px;opacity:.85;line-height:1.6}.b b{font-size:22px;display:block;color:#EEF25C}</style></head>
<body><div id="c"><h1>${esc(cfg.headline)}</h1>${cfg.price ? `<div><span class="p">${esc(cfg.price)}</span></div>` : ''}
<div class="b"><b>${esc(cfg.brand)}</b>${cfg.wa ? 'WhatsApp ' + esc(cfg.wa) : ''}</div></div></body></html>`, { waitUntil: 'networkidle' }).catch(() => {});
await page.evaluate(() => document.fonts && document.fonts.ready);
for (let i = 1; i <= 15; i++) {
  await page.evaluate(t => { const c = document.getElementById('c'); c.style.opacity = t; c.style.transform = `translateY(${16 * (1 - t)}px)`; }, i / 15);
  await shot();
}
await hold(3.4);
await browser.close();

execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(frames, '%05d.jpg'),
  '-vf', 'scale=720:-2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart', '-an', path.join('out', slug + '.mp4')], { stdio: 'inherit' });
rmSync(frames, { recursive: true, force: true });
console.log('Vidéo prête : out/' + slug + '.mp4 (' + n + ' images)');
