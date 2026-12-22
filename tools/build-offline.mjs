// Сборка автономного файла patisserie-offline.html: стили, скрипты и шрифты внутрь одного HTML.
// Запуск из корня проекта: node tools/build-offline.mjs
import { readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => readFile(path.join(ROOT, rel), 'utf8');
const toBase64 = async (rel) => (await readFile(path.join(ROOT, rel))).toString('base64');

const FONTS = [
  'assets/fonts/playfair-cyr.woff2',
  'assets/fonts/playfair-lat.woff2',
  'assets/fonts/playfair-cyr-italic.woff2',
  'assets/fonts/playfair-lat-italic.woff2',
  'assets/fonts/onest-cyr.woff2',
  'assets/fonts/onest-lat.woff2'
];

let css = await read('styles.css');
for (const file of FONTS) {
  const b64 = await toBase64(file);
  const needle = `url('${file}')`;
  if (!css.includes(needle)) throw new Error(`Не найден ${needle} в styles.css`);
  css = css.split(needle).join(`url(data:font/woff2;base64,${b64})`);
}

let html = await read('index.html');
const favicon = (await readFile(path.join(ROOT, 'assets/favicon.svg'))).toString('base64');

html = html.replace(/\s*<link rel="apple-touch-icon"[^>]*>/g, '');
html = html.replace(/\s*<link rel="manifest"[^>]*>/g, '');
html = html.replace(/\s*<link rel="icon"[^>]*>/g, '');
html = html.replace('</title>', () => `</title>\n  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${favicon}">`);

const cssTag = '<link rel="stylesheet" href="styles.css">';
if (!html.includes(cssTag)) throw new Error('Не найдена ссылка на styles.css');
html = html.replace(cssTag, () => `<style>\n${css}\n  </style>\n  <style>.offline{display:none!important}</style>`);

const escapeScript = (s) => s.replace(/<\/script/gi, '<\\/script');
const dataJs = escapeScript(await read('data.js'));
const appJs = escapeScript(await read('app.js'));

const dataTag = '<script src="data.js"></script>';
const appTag = '<script src="app.js"></script>';
if (!html.includes(dataTag) || !html.includes(appTag)) throw new Error('Не найдены теги подключения скриптов');
html = html.replace(dataTag, () => `<script>window.__PATISSERIE_OFFLINE__ = true;</script>\n  <script>\n${dataJs}\n  </script>`);
html = html.replace(appTag, () => `<script>\n${appJs}\n  </script>`);

const outPath = path.join(ROOT, 'patisserie-offline.html');
await writeFile(outPath, html, 'utf8');
const info = await stat(outPath);
console.log(`patisserie-offline.html: ${(info.size / 1024).toFixed(0)} КБ`);

const leftovers = [...new Set(
  [...html.matchAll(/(?:src|href)="(?!data:|#|https?:|mailto:)([^"]+)"/g)].map((m) => m[1])
)];
console.log('Относительные ссылки в файле:', leftovers.join(', ') || 'нет');
