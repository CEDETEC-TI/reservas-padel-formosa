import { DEMO, firma, $, h, api, plata, diaCorto, diaNum, sumarDias, hoy, fechaLarga, finTurno, sheet, param, ico } from './comun.js';
const app = $('#app'); const slug = param('club');
let club, fecha = hoy(), ocupados = [], pasadas = [], hora = null, cancha = null;
const precio = hs => hs >= club.desdeNoche ? club.precioNoche : club.precioDia;
const libres = hs => club.canchas.filter(c => !ocupados.includes(`${c.id}|${hs}`));
const horasLibres = () => club.horas.filter(hs => !pasadas.includes(hs) && libres(hs).length);

async function inicio() {
  if (!slug) { location.replace('./'); return; }
  club = await api(`club/${slug}`); document.title = `${club.nombre} · Reservá tu cancha`;
  document.documentElement.style.setProperty('--ac', club.color);
  app.replaceChildren(h('main', { class: 'stage' },
    h('div', { class: 'marca' }, h('span', {}, club.nombre), h('a', { href: './' }, 'Clubes')),
    h('h1', { class: 'big' }, 'Reservá tu ', h('em', {}, 'cancha.')),
    h('div', { id: 'p1', class: 'paso', style: 'margin-top:8px' }), h('div', { id: 'p2', class: 'paso' }), h('div', { id: 'p3', class: 'paso' }), firma()),
    h('div', { class: 'barra', id: 'barra' }));
  await cargarDia();
}
async function cargarDia() {
  const r = await api(`club/${slug}/disponibilidad?fecha=${fecha}`); ocupados = r.ocupados; pasadas = r.pasadas; hora = null; cancha = null; pintar();
}
function pintar() {
  const dias = Array.from({ length: 14 }, (_, i) => sumarDias(hoy(), i));
  $('#p1').replaceChildren(h('h2', {}, h('b', {}, '1'), 'Día'),
    h('div', { class: 'dias' }, dias.map(d => h('button', { class: 'dia' + (d === fecha ? ' on' : ''), onclick: () => { fecha = d; cargarDia(); } }, h('small', {}, d === hoy() ? 'hoy' : diaCorto(d)), h('b', {}, diaNum(d))))));
  const hs = horasLibres();
  $('#p2').replaceChildren(h('h2', {}, h('b', {}, '2'), 'Horario'),
    hs.length ? h('div', { class: 'horas' }, hs.map((x, i) => h('button', { class: 'hora' + (x === hora ? ' on' : ''), style: `animation-delay:${i * 25}ms`, onclick: () => { hora = x; cancha = libres(x)[0].id; pintar(); } }, x)))
      : h('p', { class: 'nada' }, 'No quedan horarios libres este día. Probá con otro.'));
  $('#p2').classList.toggle('off', false);
  const p3 = $('#p3');
  if (hora) {
    const l = libres(hora);
    p3.replaceChildren(h('h2', {}, h('b', {}, '3'), 'Cancha'), h('div', { class: 'canchas' }, l.map(c => h('button', { class: 'cancha' + (c.id === cancha ? ' on' : ''), onclick: () => { cancha = c.id; pintar(); } }, c.nombre))));
    p3.style.display = l.length > 1 ? '' : 'none';
  } else p3.style.display = 'none';
  const b = $('#barra'); b.classList.toggle('on', !!hora);
  if (hora) { const cn = club.canchas.find(c => c.id === cancha).nombre;
    b.replaceChildren(h('div', { class: 'in' }, h('div', {}, h('div', { class: 't' }, `${fechaLarga(fecha)} · ${hora}`), h('div', { class: 's' }, `${cn} · ${plata(precio(hora))} en el club`)),
      h('button', { class: 'cta', onclick: pedir }, 'Reservar', ico('r')))); }
}
function pedir() {
  const cn = club.canchas.find(c => c.id === cancha);
  const nombre = h('input', { placeholder: 'Tu nombre', autocomplete: 'name', value: localStorage.nombre || '' });
  const tel = h('input', { placeholder: 'Ej: 370 4123456', type: 'tel', autocomplete: 'tel', value: localStorage.tel || '' });
  const err = h('p', { class: 'err' }); const btn = h('button', { class: 'cta' }, 'Confirmar turno', ico('r'));
  const s = sheet([h('h2', {}, 'Confirmá tu turno'), h('div', { class: 'ficha' }, h('b', {}, cn.nombre), h('span', {}, `${fechaLarga(fecha)} · ${hora} a ${finTurno(hora, club.duracion)} hs`), h('span', {}, `${plata(precio(hora))} · se paga en el club`)),
    h('label', {}, 'Nombre'), nombre, h('label', {}, 'Tu WhatsApp (solo el número, con código de área)'), tel, err, btn]);
  btn.onclick = async () => {
    btn.disabled = true; err.textContent = '';
    try { const r = await api(`club/${slug}/reservar`, { metodo: 'POST', cuerpo: { fecha, cancha, hora, nombre: nombre.value, telefono: tel.value } });
      localStorage.nombre = nombre.value; localStorage.tel = tel.value; s.cerrar(); listo(r.reserva, nombre.value);
    } catch (e) { err.textContent = e.message; btn.disabled = false; if (/ocup/.test(e.message)) { s.cerrar(); cargarDia(); } }
  };
}
function listo(r, nombre) {
  const msg = `Hola! Quiero confirmar mi reserva en ${club.nombre}:\n${r.cancha} · ${fechaLarga(r.fecha)} · ${r.hora} a ${finTurno(r.hora, club.duracion)} hs\nA nombre de ${nombre}\nTotal: ${plata(r.precio)} (se paga en el club)\nCód: ${r.id}`;
  const wa = club.whatsapp ? `https://wa.me/${club.whatsapp}?text=${encodeURIComponent(msg)}` : '';
  const bg = sheet([h('div', { class: 'ok-big' }, h('div', { class: 'tilde' }, ico('check')), h('h2', {}, 'Turno apartado'),
    h('p', {}, h('b', { style: 'color:var(--tx)' }, `${r.cancha} · ${fechaLarga(r.fecha)} · ${r.hora}`)),
    h('p', {}, wa ? 'Si no se abrió WhatsApp, tocá el botón. El club te confirma por ahí.' : DEMO ? 'En la demostración el club no tiene un WhatsApp cargado. En un club real, acá se abre WhatsApp con este mensaje para el dueño:' : 'Este club todavía no cargó su WhatsApp. Avisale directamente que reservaste.'),
      !wa && DEMO ? h('pre', { class: 'msg' }, msg) : null, h('p', {}, `Pagás ${plata(r.precio)} en el club.`)),
    wa ? h('a', { href: wa, class: 'cta', style: 'width:100%;justify-content:center;box-sizing:border-box' }, ico('chat'), 'Abrir WhatsApp') : null,
    h('button', { class: 'ghost', onclick: () => { bg.cerrar(); cargarDia(); } }, 'Cerrar')], cargarDia);
  if (wa) location.href = wa; // se abre WhatsApp en el momento en que tocó "Confirmar turno"
}
inicio().catch(e => app.replaceChildren(h('main', { class: 'stage' }, h('p', { class: 'err' }, e.message))));
