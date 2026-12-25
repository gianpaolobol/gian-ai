// Genera le icone dell'app dalla sfera (serve Chrome): node scripts/genera-icone.mjs
import { chromium } from 'playwright-core';

const alone = (id, c, x, y) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="98">
<stop offset="0" stop-color="${c}" stop-opacity="0"/><stop offset=".5" stop-color="${c}" stop-opacity=".02"/><stop offset=".72" stop-color="${c}" stop-opacity=".5"/>
<stop offset=".8" stop-color="${c}"/><stop offset=".86" stop-color="${c}" stop-opacity=".32"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
const svg = (lato, quota, fondo) => `<body style="margin:0;background:${fondo}"><svg width="${lato}" height="${lato}" viewBox="${100 - 100 / quota} ${100 - 100 / quota} ${200 / quota} ${200 / quota}">
<defs>${alone('f', '#FF24BC', 90, 107)}${alone('a', '#82EAFF', 111, 91)}</defs><circle cx="100" cy="100" r="99" fill="url(#f)"/><circle cx="100" cy="100" r="99" fill="url(#a)"/></svg>`;

const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' });
for (const [nome, lato, quota, fondo] of [['icona', 1024, 0.94, '#000'], ['icona-adattiva', 1024, 0.64, 'transparent'], ['favicon', 64, 1, 'transparent']]) {
  const p = await b.newPage({ viewport: { width: lato, height: lato } });
  await p.setContent(svg(lato, quota, fondo));
  await p.screenshot({ path: `assets/${nome}.png`, omitBackground: fondo === 'transparent' });
}
await b.close();
