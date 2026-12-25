import { firma, inputPlata, soloDigitos, telLocal, ahoraMin, aMin, $, h, api, ico, plata, diaCorto, diaNum, sumarDias, hoy, fechaLarga, finTurno, sheet, param, DIAS_LARGO } from './comun.js';
const app = $('#app'), tabs = $('#tabs'); const slug = param('club') || 'club-demo';
let pin = sessionStorage['pin_' + slug] || '', club, fecha = hoy(), tab = 'grilla';
// pone el contenido en pantalla (acepta listas y descarta vacíos)
const pon = (...c) => app.replaceChildren(...c.flat(Infinity).filter(x => x != null && x !== false), firma());
const A = (r, o = {}) => api(`admin/${slug}/${r}`, { ...o, pin });

function login(msg = '') {
  tabs.hidden = true;
  const i = h('input', { type: 'password', inputmode: 'numeric', placeholder: 'PIN del club' });
  const go = async () => { pin = i.value; try { const r = await A('login'); club = r.club; sessionStorage['pin_' + slug] = pin; entrar(); } catch (e) { login(e.message); } };
  i.addEventListener('keydown', e => e.key === 'Enter' && go());
  pon(h('h1', { class: 'tit' }, 'Panel del club'), h('p', { class: 'sub' }, 'Ingresá el PIN para administrar las reservas'), i, h('p', { class: 'err' }, msg), h('button', { class: 'pri', style: 'width:100%', onclick: go }, 'Entrar'));
}
async function entrar() {
  if (!club) club = (await A('login')).club;
  document.title = club.nombre + ' · Panel'; document.documentElement.style.setProperty('--ac', club.color);
  tabs.hidden = false;
  tabs.replaceChildren(...[['grilla', 'cal', 'Turnos'], ['fijos', 'repeat', 'Fijos'], ['caja', 'cash', 'Caja'], ['ajustes', 'gear', 'Ajustes']]
    .map(([k, i, t]) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; entrar(); } }, ico(i), t)));
  return ({ grilla, fijos, caja, ajustes })[tab]().catch(e => { if (/PIN/.test(e.message)) { delete sessionStorage['pin_' + slug]; login(e.message); } else pon(h('p', { class: 'err' }, e.message)); });
}
// Al confirmar, se abre WhatsApp con el aviso ya escrito para el cliente (el dueño solo aprieta enviar)
function avisarConfirmacion(r) {
  const tel = String(r.telefono || '').replace(/\D/g, ''); if (!tel) return;
  const msg = `Hola ${String(r.nombre || '').split(' ')[0]}! Tu reserva en ${club.nombre} quedó confirmada ✅\n${nombreCancha(r.cancha)} · ${fechaLarga(r.fecha)} · ${r.hora} a ${finTurno(r.hora, club.duracion)} hs\nSe paga en el club: ${plata(r.precio)}.\n¡Te esperamos!`;
  location.href = `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;
}
const nombreCancha = id => club.canchas.find(c => c.id === id)?.nombre || id;
const precioDe = hora => hora >= club.desdeNoche ? club.precioNoche : club.precioDia;

// ---------- Turnos (agenda del día) ----------
const etiquetaDia = f => f === hoy() ? `Hoy · ${fechaLarga(f)}` : f === sumarDias(hoy(), 1) ? `Mañana · ${fechaLarga(f)}` : fechaLarga(f);
async function grilla() {
  const [{ reservas }, { pendientes }] = await Promise.all([A(`dia?fecha=${fecha}`), A('pendientes')]);
  const orden = id => club.canchas.findIndex(c => c.id === id);
  const agenda = reservas.filter(r => r.estado !== 'pendiente').sort((x, y) => x.hora.localeCompare(y.hora) || orden(x.cancha) - orden(y.cancha));
  const turnos = agenda.filter(r => r.tipo !== 'bloqueo');
  const total = turnos.reduce((s, r) => s + r.precio, 0), cobrado = turnos.filter(r => r.pagado).reduce((s, r) => s + r.precio, 0);
  const libresDia = club.horas.filter(hs => fecha > hoy() || (fecha === hoy() && aMin(hs) > ahoraMin()))
    .map(hs => ({ hora: hs, n: club.canchas.filter(c => !reservas.some(r => r.cancha === c.id && r.hora === hs)).length })).filter(x => x.n);
  const ir = n => { fecha = sumarDias(fecha, n); entrar(); };
  const fila = r => {
    const bloq = r.tipo === 'bloqueo';
    const sub = bloq ? nombreCancha(r.cancha) + (r.nombre && r.nombre !== 'Bloqueado' ? ' · ' + r.nombre : '') : `${nombreCancha(r.cancha)} · ${plata(r.precio)}${r.tipo === 'fijo' ? ' · fijo' : ''}`;
    return h('div', { class: 'turno' + (bloq ? ' blo' : '') },
      h('div', { class: 'tcuerpo', onclick: () => detalle(r) }, h('div', { class: 'th' }, r.hora), h('div', { class: 'ti' }, h('b', {}, bloq ? 'Bloqueado' : r.nombre), h('span', {}, sub))),
      bloq ? null : r.pagado ? h('span', { class: 'okp' }, ico('check'), 'Cobrado')
        : h('button', { class: 'pri cobrar', onclick: async () => { await A('pagado', { metodo: 'POST', cuerpo: { id: r.id, origen: r.origen, fecha: r.fecha, pagado: true } }); entrar(); } }, 'Cobrar'));
  };
  pon(h('h1', { class: 'tit' }, club.nombre), bandeja(pendientes) || '',
    h('div', { class: 'nav' }, h('button', { class: 'nb', onclick: () => ir(-1) }, ico('l')),
      h('div', { class: 'fecha' }, h('b', {}, etiquetaDia(fecha)), h('input', { type: 'date', value: fecha, onchange: ev => { if (ev.target.value) { fecha = ev.target.value; entrar(); } } })),
      h('button', { class: 'nb', onclick: () => ir(1) }, ico('r'))),
    turnos.length ? h('p', { class: 'sub', style: 'text-align:center;margin:0 0 4px' }, `${turnos.length} ${turnos.length === 1 ? 'turno' : 'turnos'} · cobrado ${plata(cobrado)} de ${plata(total)}`) : null,
    h('h2', {}, 'Agenda'), h('div', {}, agenda.length ? agenda.map(fila) : h('p', { class: 'sub' }, 'No hay turnos cargados este día.')),
    h('h2', {}, 'Horarios libres'),
    h('div', { class: 'card' }, h('div', { class: 'row' }, h('b', {}, libresDia.length ? `${libresDia.length} ${libresDia.length === 1 ? 'horario' : 'horarios'}` : 'Sin horarios libres'),
      h('button', { class: 'pri', disabled: !libresDia.length, onclick: () => historia(libresDia) }, ico('img'), 'Historia')),
      libresDia.length ? [h('div', { class: 'libres' }, libresDia.map(x => h('button', { class: 'lib-chip', onclick: () => cargar(x.hora, reservas) }, x.hora, club.canchas.length > 1 ? h('small', {}, ` · ${x.n}`) : null))),
        h('p', { class: 'sub', style: 'margin:12px 0 0' }, 'Tocá un horario para cargar una reserva.' + (club.canchas.length > 1 ? ' El número son las canchas libres.' : ''))] : null));
}
function cargar(hora, reservas) {
  const libres = club.canchas.filter(c => !reservas.some(r => r.cancha === c.id && r.hora === hora));
  let cancha = libres[0].id;
  const botones = h('div', { class: 'canchas', style: 'margin:6px 0 4px' });
  const pintar = () => botones.replaceChildren(...libres.map(c => h('button', { class: 'cancha' + (c.id === cancha ? ' on' : ''), onclick: () => { cancha = c.id; pintar(); } }, c.nombre)));
  pintar();
  const nombre = h('input', { placeholder: 'Nombre (ej: Juan)' }), tel = h('input', { placeholder: 'WhatsApp, solo el número (opcional)', type: 'tel' });
  const precio = inputPlata(precioDe(hora)); const err = h('p', { class: 'err' });
  const enviar = async extra => { try { await A('reservar', { metodo: 'POST', cuerpo: { fecha, cancha, hora, nombre: nombre.value, telefono: tel.value, precio: soloDigitos(precio), ...extra } }); s.cerrar(); entrar(); } catch (e) { err.textContent = e.message; } };
  const s = sheet([h('h2', {}, `${hora} · ${fechaLarga(fecha)}`), libres.length > 1 ? [h('label', {}, 'Cancha'), botones] : h('p', { class: 'resumen' }, libres[0].nombre),
    h('label', {}, 'Nombre'), nombre, h('label', {}, 'WhatsApp'), tel, h('label', {}, 'Precio'), precio, err,
    h('button', { class: 'pri', style: 'width:100%;margin-bottom:8px', onclick: () => enviar({ tipo: 'club' }) }, 'Guardar reserva'),
    h('div', { class: 'fila' }, h('button', { onclick: () => enviar({ tipo: 'club', pagado: true }) }, 'Ya pagó'), h('button', { onclick: () => enviar({ tipo: 'bloqueo', nombre: nombre.value || 'Bloqueado' }) }, ico('ban'), 'Bloquear'))]);
}
function detalle(r) {
  const s = sheet([h('h2', {}, r.tipo === 'bloqueo' ? 'Horario bloqueado' : r.nombre), h('p', {}, `${nombreCancha(r.cancha)} · ${fechaLarga(r.fecha)} · ${r.hora} a ${finTurno(r.hora, club.duracion)}`),
    r.tipo === 'bloqueo' ? h('p', { class: 'sub' }, r.nombre) : [h('p', {}, plata(r.precio), ' ', h('span', { class: 'pill' }, r.estado === 'pendiente' ? 'por confirmar' : { online: 'reservó por la web', club: 'cargada por el club', fijo: 'turno fijo' }[r.tipo])),
      r.estado === 'pendiente' ? h('button', { class: 'pri', style: 'width:100%;margin-bottom:8px', onclick: async () => { await A('confirmar', { metodo: 'POST', cuerpo: { id: r.id } }); s.cerrar(); await entrar(); avisarConfirmacion(r); } }, [ico('check'), 'Confirmar turno']) : null,
      r.telefono ? h('p', {}, h('a', { href: 'tel:+' + r.telefono.replace(/\D/g, ''), class: 'a-link' }, [ico('phone'), ' ' + telLocal(r.telefono)]), ' · ', h('a', { href: 'https://wa.me/' + r.telefono.replace(/\D/g, ''), target: '_blank', class: 'a-link' }, 'WhatsApp')) : null,
      h('button', { class: 'pri', style: 'width:100%;margin-bottom:8px', onclick: async () => { await A('pagado', { metodo: 'POST', cuerpo: { id: r.id, origen: r.origen, fecha: r.fecha, pagado: !r.pagado } }); s.cerrar(); entrar(); } }, r.pagado ? 'Marcar como NO cobrado' : [ico('check'), 'Marcar como cobrado'])],
    h('button', { class: 'pel', style: 'width:100%', onclick: async () => {
      if (!confirm(r.tipo === 'fijo' ? 'Se cancela solo este día; el turno fijo sigue las otras semanas. ¿Seguro?' : '¿Cancelar este turno?')) return;
      await A('cancelar', { metodo: 'POST', cuerpo: { id: r.id, origen: r.origen, fecha: r.fecha } }); s.cerrar(); entrar(); } }, r.tipo === 'bloqueo' ? 'Desbloquear' : 'Cancelar turno')]);
}

// Historia para estados: imagen vertical 1080x1920 con los horarios libres del día
function historia(libres) {
  const W = 1080, H = 1920, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const ac = club.color, F = '-apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  g.fillStyle = '#07090d'; g.fillRect(0, 0, W, H);
  for (const [cx, cy, r, op] of [[W / 2, -80, 1100, '66'], [W, H, 900, '26']]) {
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, ac + op); gr.addColorStop(1, '#07090d00'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  const ls = v => { if ('letterSpacing' in g) g.letterSpacing = v; };
  g.textAlign = 'left'; g.fillStyle = '#8593a8'; g.font = `600 34px ${F}`; ls('8px'); g.fillText(club.nombre.toUpperCase(), 100, 330);
  const dia = fecha === hoy() ? 'HOY' : fecha === sumarDias(hoy(), 1) ? 'MAÑANA' : fechaLarga(fecha).toUpperCase();
  ls('-4px'); g.font = `800 124px ${F}`; g.fillStyle = '#f1f5f9'; g.fillText('Canchas libres', 100, 470);
  g.fillStyle = ac; g.fillText(dia, 100, 600); ls('0px');
  const n = libres.length, cols = n <= 9 ? 3 : 4, gap = 22, cw = (W - 200 - (cols - 1) * gap) / cols, rows = Math.ceil(n / cols);
  const top = 720, avail = 480, ch = Math.min(140, (avail - (rows - 1) * gap) / rows), bloque = rows * ch + (rows - 1) * gap, y0 = top + Math.max(0, (avail - bloque) / 2);
  g.textAlign = 'center';
  libres.forEach((x, i) => {
    const px = 100 + (i % cols) * (cw + gap), py = y0 + Math.floor(i / cols) * (ch + gap);
    g.beginPath(); g.roundRect(px, py, cw, ch, 28); g.fillStyle = '#0e1219'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#2a3547'; g.stroke();
    const conN = club.canchas.length > 1;
    g.fillStyle = '#fff'; g.font = `700 ${Math.min(64, ch * .46)}px ${F}`; g.fillText(x.hora, px + cw / 2, py + ch * (conN ? .56 : .64));
    if (conN) { g.fillStyle = ac; g.font = `600 ${Math.min(28, ch * .2)}px ${F}`; g.fillText(`${x.n} ${x.n > 1 ? 'canchas' : 'cancha'}`, px + cw / 2, py + ch * .86); }
  });
  g.fillStyle = ac; g.fillRect(W / 2 - 40, 1290, 80, 6);
  g.fillStyle = '#f1f5f9'; g.font = `600 54px ${F}`; ls('-1px'); g.fillText('Reservá en el link', W / 2, 1385); ls('0px');
  g.fillStyle = '#6b7a90'; g.font = `600 26px ${F}`; ls('6px'); g.fillText('HECHO POR CEDETEC-TI', W / 2, 1500); ls('0px');
  const url = cv.toDataURL('image/png');
  cv.toBlob(blob => {
    const file = new File([blob], `horarios-${fecha}.png`, { type: 'image/png' });
    const s = sheet([h('h2', {}, 'Tu historia está lista'), h('p', { class: 'resumen' }, 'Guardala o compartila en tus estados.'),
      h('img', { src: url, style: 'width:100%;max-height:56vh;object-fit:contain;border-radius:18px;border:1px solid var(--line);margin-top:6px' }),
      h('button', { class: 'pri', style: 'width:100%;margin-top:14px', onclick: async () => {
        if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch {} }
        else { const l = h('a', { href: url, download: file.name }); document.body.append(l); l.click(); l.remove(); } } }, ico('down'), 'Guardar / compartir'),
      h('button', { style: 'width:100%;margin-top:8px', onclick: () => s.cerrar() }, 'Cerrar')]);
  });
}

// Reservas que pidieron los jugadores y esperan la confirmación del club
function bandeja(lista) {
  if (!lista.length) return null;
  return h('div', { class: 'card pendientes' }, h('b', {}, `${lista.length} ${lista.length === 1 ? 'reserva por confirmar' : 'reservas por confirmar'}`),
    lista.map(r => h('div', { class: 'pend' }, h('div', {}, h('b', {}, r.nombre), h('div', { class: 'sub', style: 'margin:0' }, `${nombreCancha(r.cancha)} · ${fechaLarga(r.fecha)} · ${r.hora} · ${plata(r.precio)}`),
      r.telefono ? h('a', { class: 'a-link', style: 'font-size:13px', href: 'https://wa.me/' + r.telefono.replace(/\D/g, ''), target: '_blank' }, 'Escribirle por WhatsApp') : null),
      h('div', { class: 'fila', style: 'flex:none' },
        h('button', { class: 'pri', onclick: async () => { await A('confirmar', { metodo: 'POST', cuerpo: { id: r.id } }); await entrar(); avisarConfirmacion(r); } }, ico('check'), 'Confirmar'),
        h('button', { class: 'pel', onclick: async () => { if (confirm('¿Rechazar esta reserva? El horario queda libre.')) { await A('cancelar', { metodo: 'POST', cuerpo: { id: r.id } }); entrar(); } } }, 'Rechazar')))));
}

// ---------- Fijos ----------
async function fijos() {
  const { fijos: lista } = await A('fijos');
  lista.sort((a, b) => a.dia - b.dia || a.hora.localeCompare(b.hora));
  pon(h('h1', { class: 'tit' }, 'Turnos fijos'), h('p', { class: 'sub' }, 'Grupos que juegan siempre el mismo día y hora. Quedan reservados todas las semanas.'),
    h('button', { class: 'pri', style: 'width:100%', onclick: nuevoFijo }, [ico('plus'), 'Nuevo turno fijo']),
    lista.length ? lista.map(f => h('div', { class: 'card row' }, h('div', {}, h('b', {}, `${DIAS_LARGO[f.dia]} ${f.hora}`), h('div', { class: 'sub', style: 'margin:0' }, `${nombreCancha(f.cancha)} · ${f.nombre} · ${plata(f.precio)}`)),
      h('button', { class: 'pel', onclick: async () => { if (confirm('¿Borrar este turno fijo para siempre?')) { await A('fijos/' + f.id, { metodo: 'DELETE' }); fijos(); } } }, 'Borrar'))) : h('p', { class: 'sub' }, 'Todavía no hay turnos fijos.'));
}
function nuevoFijo() {
  const sel = new Set([1]); const orden = [1, 2, 3, 4, 5, 6, 0];
  const dia = h('div', { class: 'dchk' }, orden.map(i => { const b = h('button', { class: sel.has(i) ? 'on' : '', onclick: () => { sel.has(i) ? sel.delete(i) : sel.add(i); b.classList.toggle('on'); } }, DIAS_LARGO[i].slice(0, 3)); return b; }));
  const cancha = h('select', {}, club.canchas.map(c => h('option', { value: c.id }, c.nombre)));
  const hora = h('select', {}, club.horas.map(x => h('option', {}, x)));
  const nombre = h('input', { placeholder: 'Nombre del grupo / cliente' }), tel = h('input', { placeholder: 'WhatsApp, solo el número (opcional)', type: 'tel' });
  const precio = inputPlata('', { placeholder: 'Precio (vacío = el normal)' }); const err = h('p', { class: 'err' });
  const s = sheet([h('h2', {}, 'Nuevo turno fijo'), h('label', {}, 'Días (podés elegir varios)'), dia, h('label', {}, 'Cancha'), cancha, h('label', {}, 'Hora'), hora, h('label', {}, 'Nombre'), nombre, tel, precio, err,
    h('button', { class: 'pri', style: 'width:100%', onclick: async () => { try { if (!sel.size) throw new Error('Elegí al menos un día'); for (const d of sel) await A('fijos', { metodo: 'POST', cuerpo: { dia: d, cancha: cancha.value, hora: hora.value, nombre: nombre.value, telefono: tel.value, precio: soloDigitos(precio) } }); s.cerrar(); fijos(); } catch (e) { err.textContent = e.message; } } }, 'Guardar')]);
}

// ---------- Caja ----------
let rango = 'mes';
async function caja() {
  const t = hoy(); let desde, hasta = t;
  if (rango === 'hoy') desde = t; else if (rango === 'semana') desde = sumarDias(t, -6); else desde = t.slice(0, 8) + '01';
  const r = await A(`reporte?desde=${desde}&hasta=${hasta}`);
  const max = Math.max(1, ...Object.values(r.porHora));
  pon(h('h1', { class: 'tit' }, 'Caja y reportes'),
    h('div', { class: 'fila', style: 'margin:8px 0' }, [['hoy', 'Hoy'], ['semana', '7 días'], ['mes', 'Este mes']].map(([k, n]) => h('button', { class: rango === k ? 'pri' : '', onclick: () => { rango = k; caja(); } }, n))),
    h('div', { class: 'nums' }, num(plata(r.total), 'Facturado'), num(plata(r.cobrado), 'Cobrado'), num(plata(r.pendiente), 'Falta cobrar'), num(r.turnos + ' · ' + r.ocupacion + '%', 'Turnos · ocupación')),
    h('h2', {}, 'Horarios más pedidos'), Object.entries(r.porHora).map(([hr, n]) => h('div', { class: 'bar' }, h('span', { style: 'width:46px' }, hr), h('div', { style: `width:${n / max * 70}%` }), n)),
    h('h2', {}, 'Por día'), r.porDia.slice().reverse().filter(d => d.turnos).map(d => h('div', { class: 'card row', style: 'margin:6px 0' }, h('span', {}, fechaLarga(d.fecha)), h('span', {}, `${d.turnos} ${d.turnos === 1 ? 'turno' : 'turnos'} · ${plata(d.total)}`))));
}
const num = (b, s) => h('div', { class: 'num' }, h('b', {}, b), h('span', {}, s));

// ---------- Ajustes ----------
async function ajustes(aviso = '') {
  const canchas = club.canchas.map(c => ({ ...c }));
  const hh = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const sel = (opciones, valor) => { const s = h('select', {}, opciones.map(([v, t]) => h('option', { value: v }, t))); s.value = valor; return s; };
  const mitades = (desde, hasta) => Array.from({ length: (hasta - desde) / 30 + 1 }, (_, i) => hh(desde + i * 30)).map(x => [x, x]);
  const I = (v, o = {}) => h('input', { value: v ?? '', ...o });
  const nombre = I(club.nombre), dir = I(club.direccion, { placeholder: 'Calle y número' }), wa = I(telLocal(club.whatsapp), { type: 'tel', placeholder: 'Ej: 370 4123456' });
  const apertura = sel(mitades(0, 23 * 60 + 30), club.apertura), cierre = sel(mitades(30, 24 * 60), club.cierre), noche = sel(mitades(0, 23 * 60 + 30), club.desdeNoche);
  const durs = [...new Set([30, 45, 60, 75, 90, 120, club.duracion])].sort((x, y) => x - y);
  const dur = sel(durs.map(d => [d, d + ' min']), club.duracion);
  const pDia = inputPlata(club.precioDia), pNoche = inputPlata(club.precioNoche);
  const vence = I(club.vencePendiente ?? 120, { type: 'number', inputmode: 'numeric' }), color = I(club.color, { type: 'color', style: 'height:48px;padding:4px' }), pinNuevo = I('', { type: 'password', inputmode: 'numeric' });
  const lista = h('div');
  const pintarC = () => lista.replaceChildren(...canchas.map((c, i) => h('div', { class: 'fila', style: 'margin-bottom:8px;align-items:center' },
    h('input', { value: c.nombre, style: 'margin:0', oninput: e => { c.nombre = e.target.value; } }),
    h('button', { class: 'pel', style: 'flex:none;padding:13px', disabled: canchas.length <= 1, title: 'Sacar cancha', onclick: () => { canchas.splice(i, 1); pintarC(); } }, ico('x')))));
  pintarC();
  const msg = h('p', { class: 'sub', style: 'min-height:20px' }, aviso); const link = new URL('reservar.html?club=' + slug, location.href).href;
  const guardar = h('button', { class: 'pri', style: 'width:100%', onclick: async () => {
    msg.textContent = '';
    try { const r = await A('config', { metodo: 'POST', cuerpo: { nombre: nombre.value, direccion: dir.value, whatsapp: wa.value, canchas, apertura: apertura.value, cierre: cierre.value, duracion: dur.value,
        desdeNoche: noche.value, precioDia: soloDigitos(pDia), precioNoche: soloDigitos(pNoche), vencePendiente: vence.value, color: color.value, pin: pinNuevo.value } });
      club = r.club; document.documentElement.style.setProperty('--ac', club.color);
      if (pinNuevo.value) { pin = pinNuevo.value; sessionStorage['pin_' + slug] = pin; }
      ajustes('Guardado'); } catch (x) { msg.textContent = x.message; msg.style.color = 'var(--err)'; } } }, 'Guardar cambios');
  pon(h('h1', { class: 'tit' }, 'Ajustes'),
    h('div', { class: 'card' }, h('b', {}, 'Link para tus clientes'), h('p', { class: 'sub', style: 'margin:4px 0 0' }, 'Pegalo en tu Instagram, estados y grupos de WhatsApp'), h('input', { value: link, readonly: true, onclick: ev => ev.target.select() })),
    h('h2', {}, 'Tu club'), h('label', {}, 'Nombre'), nombre, h('label', {}, 'Dirección'), dir, h('label', {}, 'Tu WhatsApp, donde te llegan las reservas (solo el número, con código de área)'), wa,
    h('h2', {}, 'Canchas'), lista, h('button', { style: 'width:100%', onclick: () => { if (canchas.length < 12) { canchas.push({ nombre: `Cancha ${canchas.length + 1}` }); pintarC(); } } }, ico('plus'), 'Agregar cancha'),
    h('h2', {}, 'Horarios'), h('div', { class: 'fila' }, h('div', {}, h('label', {}, 'Abre'), apertura), h('div', {}, h('label', {}, 'Cierra'), cierre)),
    h('label', {}, 'Duración de cada turno'), dur,
    h('h2', {}, 'Precios (por turno, cancha completa)'), h('div', { class: 'fila' }, h('div', {}, h('label', {}, 'Precio de día'), pDia), h('div', {}, h('label', {}, 'Precio de noche'), pNoche)),
    h('label', {}, 'El precio de noche empieza a las'), noche,
    h('h2', {}, 'Otros'), h('label', {}, 'Si no confirmás una reserva, se libera sola a los (minutos, 0 = nunca)'), vence, h('label', {}, 'Color de tu club'), color,
    h('label', {}, 'Nuevo PIN (4 a 8 números, vacío = no cambiar)'), pinNuevo, msg, guardar,
    h('button', { style: 'width:100%;margin-top:10px', onclick: () => { delete sessionStorage['pin_' + slug]; pin = ''; login(); } }, 'Salir'));
}
// Si entra una reserva mientras el panel está abierto, o al volver a la pantalla, se actualiza solo
const refrescar = () => { if (!document.hidden && !tabs.hidden && tab === 'grilla' && !document.querySelector('.sheet-bg')) entrar(); };
document.addEventListener('visibilitychange', refrescar);
window.addEventListener('focus', refrescar);
window.addEventListener('storage', refrescar);
setInterval(refrescar, 20000);
pin ? entrar().catch(() => login()) : login();
