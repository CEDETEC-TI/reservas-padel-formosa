// Funciones compartidas
export const $ = (s, r = document) => r.querySelector(s);
export function h(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of hijos.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
// Versión demostración (GitHub Pages): el motor corre en el navegador y los datos quedan solo en ese celular.
// Se activa sola en github.io, o en cualquier lado con ?demo=1 (y se apaga con ?demo=0).
const qd = new URLSearchParams(location.search).get('demo');
if (qd === '1') localStorage.padel_demo = '1'; if (qd === '0') localStorage.removeItem('padel_demo');
export const DEMO = location.hostname.endsWith('github.io') || localStorage.padel_demo === '1';
const CLAVE_DEMO = 'padel_demo_v1';
export const borrarDemo = () => localStorage.removeItem(CLAVE_DEMO);
let motorDemo;
const cargarMotor = () => motorDemo ||= import('./motor.js').then(m => {
  const guardado = localStorage.getItem(CLAVE_DEMO);
  m.iniciar(guardado ? JSON.parse(guardado) : structuredClone(m.INICIAL), d => localStorage.setItem(CLAVE_DEMO, JSON.stringify(d)));
  // quien ya había probado la demo sin WhatsApp: se le completa el número de la demostración
  const cd = m.datos().clubes['club-demo']; if (cd && !cd.whatsapp) { cd.whatsapp = m.INICIAL.clubes['club-demo'].whatsapp; localStorage.setItem(CLAVE_DEMO, JSON.stringify(m.datos())); }
  if (!guardado) localStorage.setItem(CLAVE_DEMO, JSON.stringify(m.datos()));
  return m;
});
// Clubes reales: viven en la base en la nube (Supabase). Solo el "club-demo" queda en el navegador.
async function nube(camino, qs, metodo, cuerpo, pin) {
  const { NUBE } = await import('./config.js');
  const r = await fetch(NUBE.url + '/rest/v1/rpc/api', { method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: NUBE.clave, Authorization: 'Bearer ' + NUBE.clave },
    body: JSON.stringify({ metodo, ruta: camino.split('/'), q: Object.fromEntries(new URLSearchParams(qs)), cuerpo: cuerpo || {}, pin: pin || null }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j?._error) throw new Error(j?.message && !/^(permission|function|relation)/i.test(j.message) ? j.message : 'Algo falló. Probá de nuevo.');
  return j;
}
export async function api(ruta, { metodo = 'GET', cuerpo, pin } = {}) {
  if (DEMO) {
    const [camino, qs = ''] = ruta.split('?'); const partes = camino.split('/');
    if ((partes[0] === 'club' || partes[0] === 'admin') && partes[1] !== 'club-demo') return nube(camino, qs, metodo, cuerpo, pin);
    if (partes[0] === 'clubes' && metodo === 'GET') {
      const local = await api0(ruta, { metodo, cuerpo, pin });
      const remotos = await nube(camino, qs, metodo, cuerpo, pin).catch(() => []);
      return [...local, ...remotos];
    }
  }
  return api0(ruta, { metodo, cuerpo, pin });
}
async function api0(ruta, { metodo = 'GET', cuerpo, pin } = {}) {
  if (DEMO) {
    const m = await cargarMotor(); const [camino, qs = ''] = ruta.split('?');
    const ultimo = localStorage.getItem(CLAVE_DEMO);
    if (ultimo) m.iniciar(JSON.parse(ultimo), d => localStorage.setItem(CLAVE_DEMO, JSON.stringify(d)));
    try { return structuredClone(await m.api({ metodo, ruta: camino.split('/'), q: new URLSearchParams(qs), cuerpo: cuerpo || {}, pin })); }
    catch (e) { throw new Error(e.c ? e.message : 'Algo falló'); }
  }
  const r = await fetch('/api/' + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...(pin ? { 'x-pin': pin } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Algo falló');
  return j;
}
const puntos = d => String(d).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const plata = n => '$' + puntos(Math.round(n));
// Campo de precio: mientras se escribe, pone los puntos solos (12000 -> 12.000)
export const inputPlata = (valor, o = {}) => {
  const i = h('input', { inputmode: 'numeric', autocomplete: 'off', value: valor === '' || valor == null ? '' : puntos(valor), ...o });
  i.addEventListener('input', () => { const d = i.value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''); i.value = d ? puntos(d) : ''; });
  return i;
};
export const soloDigitos = el => el.value.replace(/\D/g, '');
export const telLocal = t => String(t || '').replace(/^549/, '');
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const DIAS_LARGO = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const diaCorto = f => DIAS[new Date(f + 'T12:00:00Z').getUTCDay()];
export const diaNum = f => +f.slice(8);
export const sumarDias = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Cordoba' }).format(new Date());
export const fechaLarga = f => `${DIAS_LARGO[new Date(f + 'T12:00:00Z').getUTCDay()]} ${diaNum(f)}/${f.slice(5, 7)}`;
export const finTurno = (hora, dur) => { const [a, b] = hora.split(':').map(Number); const m = a * 60 + b + dur; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export function sheet(contenido, alVolver) {
  const volver = () => { bg.remove(); alVolver?.(); };
  const bg = h('div', { class: 'sheet-bg', onclick: e => { if (e.target === bg) volver(); } },
    h('div', { class: 'sheet' }, h('button', { class: 'volver', type: 'button', onclick: volver }, ico('l'), 'Volver'), contenido));
  document.body.append(bg); return { cerrar: () => bg.remove() };
}
export const param = k => new URLSearchParams(location.search).get(k);

// Íconos (SVG fijos, sin datos de usuarios)
const P = {
  cal: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 014-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 01-4 4H3"/>',
  cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M20 6L9 17l-5-5"/>', ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  l: '<path d="M15 18l-6-6 6-6"/>', r: '<path d="M9 18l6-6-6-6"/>', phone: '<path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.7 2z"/>',
  chat: '<path d="M21 11.5a8.4 8.4 0 01-12.4 7.4L3 21l1.9-5.5A8.4 8.4 0 1121 11.5z"/>', pin: '<path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/>',
  ball: '<circle cx="12" cy="12" r="10"/><path d="M4.5 6.5c4 1 6.5 4 7.5 5.500s3.500 4.500 7.500 5.500M19.500 6.500c-4 1-6.500 4-7.500 5.500S8.500 16.500 4.500 17.500"/>',
  img: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>', down: '<path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16"/>', rep: '<path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 014-4h14"/>',
};
export const ico = n => { const s = document.createElement('span'); s.style.display = 'contents'; s.innerHTML = `<svg viewBox="0 0 24 24">${P[n]}</svg>`; return s; };
export const bajarIcs = (r, club) => {
  const f = r.fecha.replaceAll('-', ''), d = x => x.replace(':', '') + '00';
  const txt = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Reservas Padel//ES', 'BEGIN:VEVENT', `UID:${r.id}@reservas-padel`, `DTSTAMP:${f}T000000Z`,
    `DTSTART;TZID=America/Argentina/Cordoba:${f}T${d(r.hora)}`, `DTEND;TZID=America/Argentina/Cordoba:${f}T${d(finTurno(r.hora, club.duracion))}`,
    `SUMMARY:Padel - ${club.nombre} (${r.cancha})`, `LOCATION:${club.nombre}${club.direccion ? ', ' + club.direccion : ''}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/calendar' })); a.download = 'padel.ics'; a.click();
};

export const ahoraMin = () => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Argentina/Cordoba', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':'); return +p[0] * 60 + +p[1]; };
export const aMin = x => { const [a, b] = x.split(':').map(Number); return a * 60 + b; };

export const firma = () => h('div', { class: 'firma' }, 'Hecho por ', h('b', {}, 'CEDETEC-TI'));
