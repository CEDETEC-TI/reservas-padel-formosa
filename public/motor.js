// Motor de reservas: toda la lógica del sistema. Funciona igual en el servidor (Node) y en el navegador (versión demo).
const TZ = 'America/Argentina/Cordoba'; // misma hora que Formosa (UTC-3)

// ---------- datos ----------
export const INICIAL = {
  clubes: {
    'club-demo': {
      nombre: 'Club Demo', pin: '1234', whatsapp: '5493704700739', direccion: 'Formosa Capital',
      canchas: [{ id: 'c1', nombre: 'Cancha 1' }, { id: 'c2', nombre: 'Cancha 2' }, { id: 'c3', nombre: 'Cancha 3' }],
      apertura: '08:00', cierre: '24:00', duracion: 60,
      precioDia: 14000, precioNoche: 18000, desdeNoche: '18:00', color: '#0f9d58',
    },
  },
  reservas: [], // {id,club,cancha,fecha,hora,nombre,telefono,precio,tipo:'online'|'club'|'bloqueo',pagado}
  fijos: [],    // {id,club,cancha,dia(0=dom..6=sab),hora,nombre,telefono,precio,saltear:[fechas]}
};
INICIAL.plataforma = { nombre: 'Reservá Pádel Formosa', whatsapp: '' };
export const datos = () => db;
let db;
let persistir = () => {};
// Recibe los datos (del archivo, de la base o de una semilla) y la función que los guarda
export function iniciar(datos, guardarFn) {
  db = datos; persistir = guardarFn;
  db.reservas ||= []; db.fijos ||= []; db.plataforma ||= INICIAL.plataforma;
  for (const f of db.fijos) f.desde ||= ahoraAR().fecha; // turnos fijos viejos: cuentan desde hoy
  for (const x of [...db.reservas, ...db.fijos]) { const n = x.telefono && normalizarTel(x.telefono); if (n) x.telefono = n; }
  return db;
}
function guardar() {
  if (db.reservas) db.reservas = db.reservas.filter(r => !vencida(r));
  persistir(db);
}

// ---------- utilidades ----------
const ahoraAR = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
};
// Teléfono argentino: la persona escribe solo su número (con o sin 0, 15 o +54 9) y se guarda listo para WhatsApp (549 + 10 dígitos)
function normalizarTel(raw) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('54') && d.length > 10) d = d.slice(2);
  if (d.startsWith('9') && d.length === 11) d = d.slice(1);
  d = d.replace(/^0+/, '');
  if (d.length === 12) for (const a of [2, 3, 4]) if (d.slice(a, a + 2) === '15') { d = d.slice(0, a) + d.slice(a + 2); break; }
  return d.length === 10 ? '549' + d : null;
}
const MSG_TEL = 'Poné tu número con código de área, sin 0 ni 15. Ej: 370 4123456';
const telOpc = raw => { const t = normalizarTel(raw); if (t === null) throw new Err(400, MSG_TEL); return t; };
const aMin = h => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const aHora = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const fechaValida = f => /^\d{4}-\d{2}-\d{2}$/.test(f) && !isNaN(new Date(f + 'T12:00:00Z'));
const diaSemana = f => new Date(f + 'T12:00:00Z').getUTCDay();
const uid = () => Math.random().toString(36).slice(2, 10);
const limpiar = (s, n = 60) => String(s ?? '').replace(/[<>]/g, '').trim().slice(0, n);

// Una reserva "pendiente" se libera sola si el club no la confirma a tiempo (por defecto 120 min; 0 = nunca)
const vencida = r => {
  if (r.estado !== 'pendiente') return false;
  const min = db.clubes[r.club]?.vencePendiente ?? 120;
  return min > 0 && Date.now() - Date.parse(r.creada) > min * 60000;
};
function horas(club) {
  const r = []; const fin = aMin(club.cierre);
  for (let m = aMin(club.apertura); m + club.duracion <= fin; m += club.duracion) r.push(aHora(m));
  return r;
}
const precioDe = (club, hora) => aMin(hora) >= aMin(club.desdeNoche) ? club.precioNoche : club.precioDia;

// Todo lo que ocupa un horario en una fecha (reservas + turnos fijos)
function ocupacion(slug, fecha) {
  const lista = db.reservas.filter(r => r.club === slug && r.fecha === fecha && !vencida(r))
    .map(r => ({ ...r, estado: r.estado || 'confirmada', origen: 'reserva' }));
  const dow = diaSemana(fecha);
  for (const f of db.fijos) {
    if (f.club === slug && f.dia === dow && fecha >= (f.desde || '0000-00-00') && !(f.saltear || []).includes(fecha))
      lista.push({ id: f.id, club: slug, cancha: f.cancha, fecha, hora: f.hora, nombre: f.nombre,
        telefono: f.telefono, precio: f.precio, tipo: 'fijo', estado: 'confirmada', origen: 'fijo', pagado: (f.pagados || []).includes(fecha) });
  }
  return lista;
}
const pasado = (fecha, hora) => { const a = ahoraAR(); return fecha < a.fecha || (fecha === a.fecha && aMin(hora) <= a.min - 0); };

// ---------- API ----------
export class Err extends Error { constructor(c, m) { super(m); this.c = c; } }

const clubDe = slug => { const c = db.clubes[slug]; if (!c) throw new Err(404, 'Club no encontrado'); return c; };
const publico = (slug, c) => ({ apertura: c.apertura, cierre: c.cierre, slug, color: c.color || '#0f9d58', nombre: c.nombre, direccion: c.direccion, whatsapp: c.whatsapp,
  vencePendiente: c.vencePendiente ?? 120, canchas: c.canchas, horas: horas(c), duracion: c.duracion, precioDia: c.precioDia, precioNoche: c.precioNoche, desdeNoche: c.desdeNoche });
function validarSlot(c, cancha, hora) {
  if (!c.canchas.some(x => x.id === cancha)) throw new Err(400, 'Cancha inválida');
  if (!horas(c).includes(hora)) throw new Err(400, 'Horario inválido');
}
function libre(slug, fecha, cancha, hora) {
  return !ocupacion(slug, fecha).some(o => o.cancha === cancha && o.hora === hora);
}
const intentos = new Map(); // ip -> {n, hasta}
const igual = (a, b) => { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; };
const checkPin = (pin, ip, c) => {
  const t = Date.now(), reg = (ip && intentos.get(ip)) || { n: 0, hasta: 0 };
  if (ip && reg.n >= 5 && t < reg.hasta) throw new Err(429, 'Demasiados intentos. Probá de nuevo en unos minutos.');
  if (t >= reg.hasta) reg.n = 0;
  if (!igual(pin || '', c.pin)) { if (ip) { reg.n++; reg.hasta = t + 10 * 60e3; intentos.set(ip, reg); } throw new Err(401, 'PIN incorrecto'); }
  if (ip) intentos.delete(ip);
};

// ctx: { metodo, ruta (partes del camino sin "api"), q (URLSearchParams), cuerpo, pin, ip }
export async function api({ metodo, ruta, q, cuerpo, pin, ip }) {
  const p = ruta;
  const m = metodo;

  if (p[0] === 'plataforma' && m === 'GET') return db.plataforma;
  if (p[0] === 'clubes' && m === 'GET')
    return Object.entries(db.clubes).map(([s, c]) => ({ slug: s, nombre: c.nombre, direccion: c.direccion }));

  // --- público ---
  if (p[0] === 'club' && p[1]) {
    const slug = p[1]; const c = clubDe(slug);
    if (!p[2] && m === 'GET') return publico(slug, c);
    if (p[2] === 'disponibilidad' && m === 'GET') {
      const fecha = q.get('fecha'); if (!fechaValida(fecha)) throw new Err(400, 'Fecha inválida');
      const ocupados = ocupacion(slug, fecha).map(o => `${o.cancha}|${o.hora}`);
      const pas = horas(c).filter(h => pasado(fecha, h));
      return { ocupados, pasadas: pas };
    }
    if (p[2] === 'reservar' && m === 'POST') {
      const b = cuerpo || {};
      if (!fechaValida(b.fecha)) throw new Err(400, 'Fecha inválida');
      validarSlot(c, b.cancha, b.hora);
      if (pasado(b.fecha, b.hora)) throw new Err(400, 'Ese horario ya pasó');
      const nombre = limpiar(b.nombre), tel = normalizarTel(b.telefono);
      if (nombre.length < 2) throw new Err(400, 'Poné tu nombre');
      if (!tel) throw new Err(400, MSG_TEL);
      const lim = db.reservas.filter(r => r.club === slug && r.tipo === 'online' && r.fecha >= ahoraAR().fecha
        && r.telefono === tel).length;
      if (lim >= 6) throw new Err(429, 'Ya tenés muchas reservas activas. Hablá con el club.');
      if (!libre(slug, b.fecha, b.cancha, b.hora)) throw new Err(409, 'Justo se ocupó ese horario. Elegí otro.');
      const r = { id: uid(), club: slug, cancha: b.cancha, fecha: b.fecha, hora: b.hora, nombre, telefono: tel,
        precio: precioDe(c, b.hora), tipo: 'online', estado: 'pendiente', pagado: false, creada: new Date().toISOString() };
      db.reservas.push(r); guardar();
      return { ok: true, reserva: { id: r.id, estado: 'pendiente', cancha: c.canchas.find(x => x.id === r.cancha).nombre, fecha: r.fecha, hora: r.hora, precio: r.precio } };
    }
  }

  // --- club (con PIN) ---
  if (p[0] === 'admin' && p[1]) {
    const slug = p[1]; const c = clubDe(slug); checkPin(pin, ip, c);
    const acc = p[2];
    if (acc === 'login' && m === 'GET') return { ok: true, club: publico(slug, c) };
    if (acc === 'dia' && m === 'GET') {
      const fecha = q.get('fecha'); if (!fechaValida(fecha)) throw new Err(400, 'Fecha inválida');
      return { reservas: ocupacion(slug, fecha) };
    }
    if (acc === 'reservar' && m === 'POST') {
      const b = cuerpo || {};
      if (!fechaValida(b.fecha)) throw new Err(400, 'Fecha inválida');
      validarSlot(c, b.cancha, b.hora);
      if (!libre(slug, b.fecha, b.cancha, b.hora)) throw new Err(409, 'Ese horario ya está ocupado');
      const bloqueo = b.tipo === 'bloqueo';
      const r = { id: uid(), club: slug, cancha: b.cancha, fecha: b.fecha, hora: b.hora,
        nombre: bloqueo ? (limpiar(b.nombre) || 'Bloqueado') : limpiar(b.nombre) || 'Sin nombre',
        telefono: telOpc(b.telefono), precio: bloqueo ? 0 : (Number(b.precio) >= 0 && b.precio !== '' && b.precio != null ? Number(b.precio) : precioDe(c, b.hora)),
        tipo: bloqueo ? 'bloqueo' : 'club', estado: 'confirmada', pagado: !!b.pagado, creada: new Date().toISOString() };
      db.reservas.push(r); guardar(); return { ok: true, reserva: r };
    }
    if (acc === 'pendientes' && m === 'GET') {
      const t = ahoraAR().fecha;
      return { pendientes: db.reservas.filter(r => r.club === slug && r.estado === 'pendiente' && !vencida(r) && r.fecha >= t)
        .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)) };
    }
    if (acc === 'confirmar' && m === 'POST') {
      const b = cuerpo || {};
      const r = db.reservas.find(x => x.id === b.id && x.club === slug); if (!r || vencida(r)) throw new Err(404, 'Esa reserva ya no existe o venció');
      r.estado = 'confirmada'; guardar(); return { ok: true };
    }
    if (acc === 'cancelar' && m === 'POST') {
      const b = cuerpo || {};
      if (b.origen === 'fijo') {
        const f = db.fijos.find(x => x.id === b.id && x.club === slug); if (!f) throw new Err(404, 'No existe');
        (f.saltear ||= []).push(b.fecha);
      } else {
        const i = db.reservas.findIndex(x => x.id === b.id && x.club === slug); if (i < 0) throw new Err(404, 'No existe');
        db.reservas.splice(i, 1);
      }
      guardar(); return { ok: true };
    }
    if (acc === 'pagado' && m === 'POST') {
      const b = cuerpo || {};
      if (b.origen === 'fijo') {
        const f = db.fijos.find(x => x.id === b.id && x.club === slug); if (!f) throw new Err(404, 'No existe');
        f.pagados ||= []; const i = f.pagados.indexOf(b.fecha);
        if (b.pagado && i < 0) f.pagados.push(b.fecha); if (!b.pagado && i >= 0) f.pagados.splice(i, 1);
      } else {
        const r = db.reservas.find(x => x.id === b.id && x.club === slug); if (!r) throw new Err(404, 'No existe');
        r.pagado = !!b.pagado;
      }
      guardar(); return { ok: true };
    }
    if (acc === 'fijos' && m === 'GET') return { fijos: db.fijos.filter(f => f.club === slug) };
    if (acc === 'fijos' && m === 'POST') {
      const b = cuerpo || {}; validarSlot(c, b.cancha, b.hora);
      const dia = Number(b.dia); if (!(dia >= 0 && dia <= 6)) throw new Err(400, 'Día inválido');
      if (db.fijos.some(f => f.club === slug && f.dia === dia && f.cancha === b.cancha && f.hora === b.hora))
        throw new Err(409, 'Ese turno fijo ya existe');
      const f = { id: uid(), club: slug, cancha: b.cancha, dia, hora: b.hora, nombre: limpiar(b.nombre) || 'Turno fijo',
        telefono: telOpc(b.telefono), precio: Number(b.precio) >= 0 && b.precio !== '' && b.precio != null ? Number(b.precio) : precioDe(c, b.hora), saltear: [], pagados: [], desde: ahoraAR().fecha };
      db.fijos.push(f); guardar(); return { ok: true, fijo: f };
    }
    if (acc === 'fijos' && p[3] && m === 'DELETE') {
      const i = db.fijos.findIndex(f => f.id === p[3] && f.club === slug); if (i < 0) throw new Err(404, 'No existe');
      db.fijos.splice(i, 1); guardar(); return { ok: true };
    }
    if (acc === 'config' && m === 'POST') {
      const b = cuerpo || {};
      const waNuevo = b.whatsapp !== undefined ? telOpc(b.whatsapp) : undefined;
      // --- validar todo antes de cambiar nada ---
      const hhmm = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;
      const nueva = { apertura: b.apertura ?? c.apertura, cierre: b.cierre ?? c.cierre, desdeNoche: b.desdeNoche ?? c.desdeNoche,
        duracion: b.duracion !== undefined ? Number(b.duracion) : c.duracion };
      if (![nueva.apertura, nueva.cierre, nueva.desdeNoche].every(x => hhmm.test(String(x)))) throw new Err(400, 'Horario inválido');
      if (!(nueva.duracion >= 30 && nueva.duracion <= 180 && nueva.duracion % 15 === 0)) throw new Err(400, 'La duración del turno tiene que estar entre 30 y 180 minutos');
      if (aMin(nueva.apertura) >= aMin(nueva.cierre)) throw new Err(400, 'La apertura tiene que ser antes del cierre');
      const horasNuevas = horas(nueva);
      if (!horasNuevas.length) throw new Err(400, 'Con esa duración no entra ningún turno');
      const hoyAR = ahoraAR().fecha;
      const futuras = db.reservas.filter(r => r.club === slug && r.fecha >= hoyAR && !vencida(r));
      const fijosClub = db.fijos.filter(f => f.club === slug);
      if ([...futuras, ...fijosClub].some(x => !horasNuevas.includes(x.hora)))
        throw new Err(409, 'Hay reservas o turnos fijos que quedarían fuera de ese horario. Cancelalos primero o elegí otro horario.');
      let canchasNuevas = null;
      if (b.canchas !== undefined) {
        if (!Array.isArray(b.canchas) || b.canchas.length < 1 || b.canchas.length > 12) throw new Err(400, 'El club tiene que tener entre 1 y 12 canchas');
        const usados = new Set();
        canchasNuevas = b.canchas.map((x, i) => {
          let id = c.canchas.some(o => o.id === x.id) && !usados.has(x.id) ? x.id : 'c' + uid();
          usados.add(id); return { id, nombre: limpiar(x.nombre, 30) || `Cancha ${i + 1}` };
        });
        for (const vieja of c.canchas.filter(o => !usados.has(o.id)))
          if (futuras.some(r => r.cancha === vieja.id) || fijosClub.some(f => f.cancha === vieja.id))
            throw new Err(409, `${vieja.nombre} tiene reservas o turnos fijos. Cancelalos antes de sacarla.`);
      }
      Object.assign(c, nueva); if (canchasNuevas) c.canchas = canchasNuevas;
      if (b.direccion !== undefined) c.direccion = limpiar(b.direccion, 80);
      if (b.nombre) c.nombre = limpiar(b.nombre);
      if (waNuevo !== undefined) c.whatsapp = waNuevo;
      for (const k of ['precioDia', 'precioNoche']) if (b[k] !== undefined && b[k] !== '' && Number(b[k]) >= 0) c[k] = Number(b[k]);
      if (b.vencePendiente !== undefined && Number(b.vencePendiente) >= 0) c.vencePendiente = Math.min(1440, Number(b.vencePendiente));
      if (b.pin && /^\d{4,8}$/.test(String(b.pin))) c.pin = String(b.pin);
      if (/^#[0-9a-fA-F]{6}$/.test(b.color || '')) c.color = b.color;
      guardar(); return { ok: true, club: publico(slug, c) };
    }
    if (acc === 'reporte' && m === 'GET') {
      const desde = q.get('desde'), hasta = q.get('hasta');
      if (!fechaValida(desde) || !fechaValida(hasta) || hasta < desde) throw new Err(400, 'Fechas inválidas');
      const dias = []; for (let d = new Date(desde + 'T12:00:00Z'); d <= new Date(hasta + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) dias.push(d.toISOString().slice(0, 10));
      if (dias.length > 400) throw new Err(400, 'Rango muy largo');
      const hs = horas(c); const porDia = [], porHora = Object.fromEntries(hs.map(h => [h, 0]));
      let total = 0, cobrado = 0, turnos = 0;
      for (const f of dias) {
        const o = ocupacion(slug, f).filter(x => x.tipo !== 'bloqueo' && x.estado !== 'pendiente');
        const t = o.reduce((s, x) => s + x.precio, 0), cb = o.filter(x => x.pagado).reduce((s, x) => s + x.precio, 0);
        o.forEach(x => porHora[x.hora]++);
        porDia.push({ fecha: f, turnos: o.length, total: t, cobrado: cb });
        total += t; cobrado += cb; turnos += o.length;
      }
      const capacidad = dias.length * hs.length * c.canchas.length;
      return { turnos, total, cobrado, pendiente: total - cobrado, ocupacion: capacidad ? Math.round(turnos * 100 / capacidad) : 0, porDia, porHora };
    }
  }
  throw new Err(404, 'No existe');
}
