// Reservas de pádel - servidor sin dependencias. Arrancar: node server.js
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { iniciar, api, Err, INICIAL } from './public/motor.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const DATOS = process.env.DATA_DIR || path.join(DIR, 'data');
const ARCHIVO = path.join(DATOS, 'datos.json');
const SEMILLA = path.join(DIR, 'semilla.json'); // opcional: clubes iniciales (no se sube a GitHub)
const PUBLIC = path.join(DIR, 'public');
const PUERTO = process.env.PORT || 3000;

function guardarArchivo(db) {
  const tmp = ARCHIVO + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, ARCHIVO);
}
fs.mkdirSync(DATOS, { recursive: true });
if (fs.existsSync(ARCHIVO)) iniciar(JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')), guardarArchivo);
else guardarArchivo(iniciar(fs.existsSync(SEMILLA) ? JSON.parse(fs.readFileSync(SEMILLA, 'utf8')) : structuredClone(INICIAL), guardarArchivo));

function leerCuerpo(req) {
  return new Promise((ok, mal) => {
    let t = ''; req.on('data', d => { t += d; if (t.length > 1e5) { mal(new Err(413, 'Muy grande')); req.destroy(); } });
    req.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch { mal(new Err(400, 'JSON inválido')); } });
  });
}
const ipDe = req => (process.env.TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress;

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) {
      const out = await api({ metodo: req.method, ruta: url.pathname.split('/').filter(Boolean).slice(1), q: url.searchParams,
        cuerpo: req.method === 'GET' ? {} : await leerCuerpo(req), pin: req.headers['x-pin'], ip: ipDe(req) });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(out));
    }
    // links viejos: /?club=x -> reservar.html, /club?club=x -> club.html
    if (url.pathname === '/' && url.searchParams.get('club')) { res.writeHead(302, { Location: '/reservar.html' + url.search }); return res.end(); }
    if (url.pathname === '/club') { res.writeHead(302, { Location: '/club.html' + url.search }); return res.end(); }
    const f = url.pathname === '/' ? '/index.html' : url.pathname;
    const ruta = path.normalize(path.join(PUBLIC, f));
    if (!ruta.startsWith(PUBLIC) || !fs.existsSync(ruta) || fs.statSync(ruta).isDirectory()) { res.writeHead(404); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(ruta)] || 'application/octet-stream' });
    fs.createReadStream(ruta).pipe(res);
  } catch (e) {
    res.writeHead(e.c || 500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: e.c ? e.message : 'Error interno' }));
    if (!e.c) console.error(e);
  }
}).listen(PUERTO, () => console.log(`Reservas de pádel andando en http://localhost:${PUERTO}`));
