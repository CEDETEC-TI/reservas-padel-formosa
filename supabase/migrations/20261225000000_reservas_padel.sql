-- Reservá Pádel Formosa: tablas + una única función pública "api".
-- Las tablas NO se pueden leer ni escribir directo desde internet (RLS + sin permisos).
-- Todo pasa por public.api(), que valida el PIN del club y hace las mismas reglas que public/motor.js.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists interno;
revoke all on schema interno from public, anon, authenticated;

create table public.clubes (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  nombre text not null, direccion text not null default '', whatsapp text not null default '',
  color text not null default '#0f9d58', apertura text not null default '08:00', cierre text not null default '24:00',
  duracion int not null default 60, precio_dia int not null default 0, precio_noche int not null default 0,
  desde_noche text not null default '18:00', vence_pendiente int not null default 120,
  visible boolean not null default false,
  pin_hash text not null, pin_fallos int not null default 0, pin_bloqueado_hasta timestamptz
);
create table public.canchas (
  id text primary key default 'c' || substr(md5(random()::text), 1, 8),
  club text not null references public.clubes(slug) on delete cascade,
  nombre text not null, orden int not null default 0, activa boolean not null default true
);
create table public.reservas (
  id text primary key default substr(md5(random()::text || clock_timestamp()::text), 1, 8),
  club text not null references public.clubes(slug) on delete cascade,
  cancha text not null references public.canchas(id),
  fecha date not null, hora text not null, nombre text not null, telefono text not null default '',
  precio int not null default 0, tipo text not null check (tipo in ('online','club','bloqueo')),
  estado text not null check (estado in ('pendiente','confirmada')), pagado boolean not null default false,
  creada timestamptz not null default now(),
  unique (cancha, fecha, hora)
);
create table public.fijos (
  id text primary key default substr(md5(random()::text || clock_timestamp()::text), 1, 8),
  club text not null references public.clubes(slug) on delete cascade,
  cancha text not null references public.canchas(id),
  dia int not null check (dia between 0 and 6), hora text not null,
  nombre text not null, telefono text not null default '', precio int not null default 0,
  desde date not null default current_date, saltear date[] not null default '{}', pagados date[] not null default '{}',
  unique (cancha, dia, hora)
);
create index on public.reservas (club, fecha);

alter table public.clubes enable row level security;
alter table public.canchas enable row level security;
alter table public.reservas enable row level security;
alter table public.fijos enable row level security;
revoke all on public.clubes, public.canchas, public.reservas, public.fijos from anon, authenticated;
create policy sin_acceso_directo on public.clubes for all to anon, authenticated using (false) with check (false);
create policy sin_acceso_directo on public.canchas for all to anon, authenticated using (false) with check (false);
create policy sin_acceso_directo on public.reservas for all to anon, authenticated using (false) with check (false);
create policy sin_acceso_directo on public.fijos for all to anon, authenticated using (false) with check (false);

-- ---------- ayudas internas ----------
create function interno.amin(h text) returns int language sql immutable as
$$ select split_part(h, ':', 1)::int * 60 + split_part(h, ':', 2)::int $$;

create function interno.ahora() returns timestamp language sql stable as
$$ select now() at time zone 'America/Argentina/Cordoba' $$;

create function interno.horas(ap text, ci text, dur int) returns text[] language sql immutable as
$$ select coalesce(array_agg(lpad(((m / 60) % 24)::text, 2, '0') || ':' || lpad((m % 60)::text, 2, '0') order by m), '{}')
   from generate_series(interno.amin(ap), interno.amin(ci) - dur, dur) m $$;

create function interno.normalizar_tel(raw text) returns text language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(raw, ''), '\D', '', 'g'); a int;
begin
  if d = '' then return ''; end if;
  if d like '54%' and length(d) > 10 then d := substr(d, 3); end if;
  if d like '9%' and length(d) = 11 then d := substr(d, 2); end if;
  d := regexp_replace(d, '^0+', '');
  if length(d) = 12 then
    for a in 2..4 loop
      if substr(d, a + 1, 2) = '15' then d := substr(d, 1, a) || substr(d, a + 3); exit; end if;
    end loop;
  end if;
  return case when length(d) = 10 then '549' || d else null end;
end $$;

create function interno.limpiar(s text, n int default 60) returns text language sql immutable as
$$ select left(btrim(regexp_replace(coalesce(s, ''), '[<>]', '', 'g')), n) $$;

create function interno.err(c int, m text) returns void language plpgsql as
$$ begin raise exception '%', m using errcode = 'PT' || c; end $$;

create function interno.fecha_ok(f text) returns boolean language plpgsql immutable as $$
begin
  if f is null or f !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
  perform f::date; return true;
exception when others then return false; end $$;

create function interno.pasado(f date, h text) returns boolean language sql stable as
$$ select f < interno.ahora()::date
       or (f = interno.ahora()::date and interno.amin(h) <= extract(hour from interno.ahora())::int * 60 + extract(minute from interno.ahora())::int) $$;

create function interno.purgar(slug text) returns void language sql as
$$ delete from public.reservas r using public.clubes c
   where r.club = slug and c.slug = r.club and r.estado = 'pendiente' and c.vence_pendiente > 0
     and now() - r.creada > make_interval(mins => c.vence_pendiente) $$;

create function interno.rj(r public.reservas) returns jsonb language sql immutable as
$$ select jsonb_build_object('id', r.id, 'club', r.club, 'cancha', r.cancha, 'fecha', r.fecha::text, 'hora', r.hora,
     'nombre', r.nombre, 'telefono', r.telefono, 'precio', r.precio, 'tipo', r.tipo, 'estado', r.estado,
     'pagado', r.pagado, 'creada', r.creada, 'origen', 'reserva') $$;

create function interno.fj(f public.fijos) returns jsonb language sql immutable as
$$ select jsonb_build_object('id', f.id, 'club', f.club, 'cancha', f.cancha, 'dia', f.dia, 'hora', f.hora, 'nombre', f.nombre,
     'telefono', f.telefono, 'precio', f.precio, 'desde', f.desde::text,
     'saltear', to_jsonb(coalesce((select array_agg(x::text) from unnest(f.saltear) x), '{}'::text[])),
     'pagados', to_jsonb(coalesce((select array_agg(x::text) from unnest(f.pagados) x), '{}'::text[]))) $$;

-- Todo lo que ocupa un horario en una fecha (reservas + turnos fijos)
create function interno.ocupacion(slug text, fec date) returns setof jsonb language sql stable as $$
  select interno.rj(r) from public.reservas r where r.club = slug and r.fecha = fec
  union all
  select jsonb_build_object('id', f.id, 'club', f.club, 'cancha', f.cancha, 'fecha', fec::text, 'hora', f.hora, 'nombre', f.nombre,
     'telefono', f.telefono, 'precio', f.precio, 'tipo', 'fijo', 'estado', 'confirmada', 'origen', 'fijo', 'pagado', fec = any(f.pagados))
  from public.fijos f where f.club = slug and f.dia = extract(dow from fec)::int and fec >= f.desde and not (fec = any(f.saltear)) $$;

create function interno.libre(slug text, fec date, cancha text, hora text) returns boolean language sql stable as $$
  select not exists (select 1 from public.reservas r where r.cancha = libre.cancha and r.fecha = fec and r.hora = libre.hora)
     and not exists (select 1 from public.fijos f where f.cancha = libre.cancha and f.dia = extract(dow from fec)::int and f.hora = libre.hora
                     and fec >= f.desde and not (fec = any(f.saltear))) $$;

create function interno.publico(c public.clubes) returns jsonb language sql stable as $$
  select jsonb_build_object('apertura', c.apertura, 'cierre', c.cierre, 'slug', c.slug, 'color', c.color, 'nombre', c.nombre,
    'direccion', c.direccion, 'whatsapp', c.whatsapp, 'vencePendiente', c.vence_pendiente,
    'canchas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre) order by x.orden, x.id)
                         from public.canchas x where x.club = c.slug and x.activa), '[]'::jsonb),
    'horas', to_jsonb(interno.horas(c.apertura, c.cierre, c.duracion)), 'duracion', c.duracion,
    'precioDia', c.precio_dia, 'precioNoche', c.precio_noche, 'desdeNoche', c.desde_noche) $$;

create function interno.precio_de(c public.clubes, h text) returns int language sql immutable as
$$ select case when interno.amin(h) >= interno.amin(c.desde_noche) then c.precio_noche else c.precio_dia end $$;

create function interno.validar_slot(c public.clubes, cancha text, hora text) returns void language plpgsql stable as $$
begin
  if not exists (select 1 from public.canchas x where x.id = cancha and x.club = c.slug and x.activa) then perform interno.err(400, 'Cancha inválida'); end if;
  if not (hora = any(interno.horas(c.apertura, c.cierre, c.duracion))) then perform interno.err(400, 'Horario inválido'); end if;
end $$;

-- Devuelve null si el PIN está bien; si no, un error ya armado (se devuelve en vez de lanzarlo para que el contador de fallos se guarde)
create function interno.chequear_pin(slug text, pin text) returns jsonb language plpgsql as $$
declare c public.clubes;
begin
  select * into c from public.clubes where public.clubes.slug = chequear_pin.slug for update;
  if c.pin_bloqueado_hasta is not null and now() >= c.pin_bloqueado_hasta then
    update public.clubes set pin_fallos = 0, pin_bloqueado_hasta = null where public.clubes.slug = c.slug; c.pin_fallos := 0; c.pin_bloqueado_hasta := null;
  end if;
  if c.pin_fallos >= 5 then return jsonb_build_object('_error', 429, 'message', 'Demasiados intentos. Probá de nuevo en unos minutos.'); end if;
  if extensions.crypt(coalesce(pin, ''), c.pin_hash) <> c.pin_hash then
    update public.clubes set pin_fallos = pin_fallos + 1, pin_bloqueado_hasta = now() + interval '10 minutes' where public.clubes.slug = c.slug;
    return jsonb_build_object('_error', 401, 'message', 'PIN incorrecto');
  end if;
  update public.clubes set pin_fallos = 0, pin_bloqueado_hasta = null where public.clubes.slug = c.slug and pin_fallos > 0;
  return null;
end $$;

-- ---------- la única puerta de entrada ----------
create function public.api(metodo text, ruta text[], q jsonb default '{}', cuerpo jsonb default '{}', pin text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  p text[] := ruta; m text := upper(metodo); b jsonb := coalesce(cuerpo, '{}'); qq jsonb := coalesce(q, '{}');
  c public.clubes; r public.reservas; f public.fijos; v jsonb; fec date; i int;
  hoy date := interno.ahora()::date; hs text[]; n int; hhmm text := '^(([01]\d|2[0-3]):[0-5]\d|24:00)$';
begin
  if p[1] = 'plataforma' and m = 'GET' then return jsonb_build_object('nombre', 'Reservá Pádel Formosa', 'whatsapp', ''); end if;
  if p[1] = 'clubes' and m = 'GET' then
    return coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'nombre', nombre, 'direccion', direccion) order by nombre) from clubes where visible), '[]'::jsonb);
  end if;
  if p[1] not in ('club', 'admin') or p[2] is null then perform interno.err(404, 'No existe'); end if;

  select * into c from clubes where slug = p[2];
  if not found then perform interno.err(404, 'Club no encontrado'); end if;
  perform interno.purgar(c.slug);

  -- --- público ---
  if p[1] = 'club' then
    if p[3] is null and m = 'GET' then return interno.publico(c); end if;
    if p[3] = 'disponibilidad' and m = 'GET' then
      if not interno.fecha_ok(qq->>'fecha') then perform interno.err(400, 'Fecha inválida'); end if;
      fec := (qq->>'fecha')::date;
      return jsonb_build_object(
        'ocupados', coalesce((select jsonb_agg((o->>'cancha') || '|' || (o->>'hora')) from interno.ocupacion(c.slug, fec) o), '[]'::jsonb),
        'pasadas', coalesce((select jsonb_agg(h) from unnest(interno.horas(c.apertura, c.cierre, c.duracion)) h where interno.pasado(fec, h)), '[]'::jsonb));
    end if;
    if p[3] = 'reservar' and m = 'POST' then
      declare nom text := interno.limpiar(b->>'nombre'); tel text := interno.normalizar_tel(b->>'telefono');
      begin
        if not interno.fecha_ok(b->>'fecha') then perform interno.err(400, 'Fecha inválida'); end if;
        fec := (b->>'fecha')::date;
        perform interno.validar_slot(c, b->>'cancha', b->>'hora');
        if interno.pasado(fec, b->>'hora') then perform interno.err(400, 'Ese horario ya pasó'); end if;
        if length(nom) < 2 then perform interno.err(400, 'Poné tu nombre'); end if;
        if tel is null or tel = '' then perform interno.err(400, 'Poné tu número con código de área, sin 0 ni 15. Ej: 370 4123456'); end if;
        perform pg_advisory_xact_lock(hashtext(c.slug || fec::text));
        select count(*) into n from reservas where club = c.slug and tipo = 'online' and fecha >= hoy and telefono = tel;
        if n >= 6 then perform interno.err(429, 'Ya tenés muchas reservas activas. Hablá con el club.'); end if;
        if not interno.libre(c.slug, fec, b->>'cancha', b->>'hora') then perform interno.err(409, 'Justo se ocupó ese horario. Elegí otro.'); end if;
        insert into reservas (club, cancha, fecha, hora, nombre, telefono, precio, tipo, estado)
          values (c.slug, b->>'cancha', fec, b->>'hora', nom, tel, interno.precio_de(c, b->>'hora'), 'online', 'pendiente') returning * into r;
        return jsonb_build_object('ok', true, 'reserva', jsonb_build_object('id', r.id, 'estado', 'pendiente',
          'cancha', (select nombre from canchas where id = r.cancha), 'fecha', r.fecha::text, 'hora', r.hora, 'precio', r.precio));
      exception when unique_violation then perform interno.err(409, 'Justo se ocupó ese horario. Elegí otro.');
      end;
    end if;
    perform interno.err(404, 'No existe');
  end if;

  -- --- club (con PIN) ---
  v := interno.chequear_pin(c.slug, pin);
  if v is not null then return v; end if;
  if p[3] = 'login' and m = 'GET' then return jsonb_build_object('ok', true, 'club', interno.publico(c)); end if;
  if p[3] = 'dia' and m = 'GET' then
    if not interno.fecha_ok(qq->>'fecha') then perform interno.err(400, 'Fecha inválida'); end if;
    return jsonb_build_object('reservas', coalesce((select jsonb_agg(o) from interno.ocupacion(c.slug, (qq->>'fecha')::date) o), '[]'::jsonb));
  end if;
  if p[3] = 'reservar' and m = 'POST' then
    declare bloq boolean := b->>'tipo' = 'bloqueo'; tel text := interno.normalizar_tel(b->>'telefono'); pr int; nom text := interno.limpiar(b->>'nombre');
    begin
      if not interno.fecha_ok(b->>'fecha') then perform interno.err(400, 'Fecha inválida'); end if;
      fec := (b->>'fecha')::date;
      perform interno.validar_slot(c, b->>'cancha', b->>'hora');
      if tel is null then perform interno.err(400, 'Poné el número con código de área, sin 0 ni 15. Ej: 370 4123456'); end if;
      perform pg_advisory_xact_lock(hashtext(c.slug || fec::text));
      if not interno.libre(c.slug, fec, b->>'cancha', b->>'hora') then perform interno.err(409, 'Ese horario ya está ocupado'); end if;
      pr := case when bloq then 0 when coalesce(b->>'precio', '') ~ '^\d+(\.\d+)?$' then round((b->>'precio')::numeric)::int else interno.precio_de(c, b->>'hora') end;
      insert into reservas (club, cancha, fecha, hora, nombre, telefono, precio, tipo, estado, pagado)
        values (c.slug, b->>'cancha', fec, b->>'hora', case when bloq then coalesce(nullif(nom, ''), 'Bloqueado') else coalesce(nullif(nom, ''), 'Sin nombre') end,
                tel, pr, case when bloq then 'bloqueo' else 'club' end, 'confirmada', coalesce((b->>'pagado')::boolean, false)) returning * into r;
      return jsonb_build_object('ok', true, 'reserva', interno.rj(r));
    exception when unique_violation then perform interno.err(409, 'Ese horario ya está ocupado');
    end;
  end if;
  if p[3] = 'pendientes' and m = 'GET' then
    return jsonb_build_object('pendientes', coalesce((select jsonb_agg(interno.rj(x) order by x.fecha, x.hora) from reservas x
      where x.club = c.slug and x.estado = 'pendiente' and x.fecha >= hoy), '[]'::jsonb));
  end if;
  if p[3] = 'confirmar' and m = 'POST' then
    update reservas set estado = 'confirmada' where id = b->>'id' and club = c.slug;
    if not found then perform interno.err(404, 'Esa reserva ya no existe o venció'); end if;
    return jsonb_build_object('ok', true);
  end if;
  if p[3] = 'cancelar' and m = 'POST' then
    if b->>'origen' = 'fijo' then
      if not interno.fecha_ok(b->>'fecha') then perform interno.err(400, 'Fecha inválida'); end if;
      update fijos set saltear = array_append(saltear, (b->>'fecha')::date) where id = b->>'id' and club = c.slug;
    else
      delete from reservas where id = b->>'id' and club = c.slug;
    end if;
    if not found then perform interno.err(404, 'No existe'); end if;
    return jsonb_build_object('ok', true);
  end if;
  if p[3] = 'pagado' and m = 'POST' then
    declare pag boolean := coalesce((b->>'pagado')::boolean, false);
    begin
      if b->>'origen' = 'fijo' then
        if not interno.fecha_ok(b->>'fecha') then perform interno.err(400, 'Fecha inválida'); end if;
        update fijos set pagados = case when pag then (select coalesce(array_agg(distinct d), '{}') from unnest(array_append(pagados, (b->>'fecha')::date)) d)
                                        else array_remove(pagados, (b->>'fecha')::date) end
          where id = b->>'id' and club = c.slug;
      else
        update reservas set pagado = pag where id = b->>'id' and club = c.slug;
      end if;
      if not found then perform interno.err(404, 'No existe'); end if;
      return jsonb_build_object('ok', true);
    end;
  end if;
  if p[3] = 'fijos' and m = 'GET' then
    return jsonb_build_object('fijos', coalesce((select jsonb_agg(interno.fj(x) order by x.dia, x.hora) from fijos x where x.club = c.slug), '[]'::jsonb));
  end if;
  if p[3] = 'fijos' and m = 'POST' then
    declare tel text := interno.normalizar_tel(b->>'telefono'); pr int; nom text := interno.limpiar(b->>'nombre');
    begin
      perform interno.validar_slot(c, b->>'cancha', b->>'hora');
      if coalesce(b->>'dia', '') !~ '^[0-6]$' then perform interno.err(400, 'Día inválido'); end if;
      if tel is null then perform interno.err(400, 'Poné el número con código de área, sin 0 ni 15. Ej: 370 4123456'); end if;
      pr := case when coalesce(b->>'precio', '') ~ '^\d+(\.\d+)?$' then round((b->>'precio')::numeric)::int else interno.precio_de(c, b->>'hora') end;
      insert into fijos (club, cancha, dia, hora, nombre, telefono, precio, desde)
        values (c.slug, b->>'cancha', (b->>'dia')::int, b->>'hora', coalesce(nullif(nom, ''), 'Turno fijo'), tel, pr, hoy) returning * into f;
      return jsonb_build_object('ok', true, 'fijo', interno.fj(f));
    exception when unique_violation then perform interno.err(409, 'Ese turno fijo ya existe');
    end;
  end if;
  if p[3] = 'fijos' and p[4] is not null and m = 'DELETE' then
    delete from fijos where id = p[4] and club = c.slug;
    if not found then perform interno.err(404, 'No existe'); end if;
    return jsonb_build_object('ok', true);
  end if;
  if p[3] = 'config' and m = 'POST' then
    declare
      wa text := case when b ? 'whatsapp' then interno.normalizar_tel(b->>'whatsapp') end;
      ap text := coalesce(b->>'apertura', c.apertura); ci text := coalesce(b->>'cierre', c.cierre); dn text := coalesce(b->>'desdeNoche', c.desde_noche);
      du numeric := case when b ? 'duracion' then (b->>'duracion')::numeric else c.duracion end;
      usados text[] := '{}'; el jsonb; idc text; k int := 0; vieja record;
    begin
      if b ? 'whatsapp' and wa is null then perform interno.err(400, 'Poné el número con código de área, sin 0 ni 15. Ej: 370 4123456'); end if;
      if ap !~ hhmm or ci !~ hhmm or dn !~ hhmm then perform interno.err(400, 'Horario inválido'); end if;
      if not (du >= 30 and du <= 180 and du % 15 = 0) then perform interno.err(400, 'La duración del turno tiene que estar entre 30 y 180 minutos'); end if;
      if interno.amin(ap) >= interno.amin(ci) then perform interno.err(400, 'La apertura tiene que ser antes del cierre'); end if;
      hs := interno.horas(ap, ci, du::int);
      if coalesce(array_length(hs, 1), 0) = 0 then perform interno.err(400, 'Con esa duración no entra ningún turno'); end if;
      if exists (select 1 from reservas where club = c.slug and fecha >= hoy and not (hora = any(hs)))
         or exists (select 1 from fijos where club = c.slug and not (hora = any(hs))) then
        perform interno.err(409, 'Hay reservas o turnos fijos que quedarían fuera de ese horario. Cancelalos primero o elegí otro horario.');
      end if;
      if b ? 'canchas' then
        if jsonb_typeof(b->'canchas') <> 'array' or jsonb_array_length(b->'canchas') not between 1 and 12 then perform interno.err(400, 'El club tiene que tener entre 1 y 12 canchas'); end if;
        for el in select * from jsonb_array_elements(b->'canchas') loop
          k := k + 1;
          idc := el->>'id';
          if idc is null or idc = any(usados) or not exists (select 1 from canchas where id = idc and club = c.slug and activa) then idc := null; end if;
          if idc is null then
            insert into canchas (club, nombre, orden) values (c.slug, coalesce(nullif(interno.limpiar(el->>'nombre', 30), ''), 'Cancha ' || k), k) returning id into idc;
          else
            update canchas set nombre = coalesce(nullif(interno.limpiar(el->>'nombre', 30), ''), 'Cancha ' || k), orden = k where id = idc;
          end if;
          usados := array_append(usados, idc);
        end loop;
        for vieja in select * from canchas where club = c.slug and activa and not (id = any(usados)) loop
          if exists (select 1 from reservas where cancha = vieja.id and fecha >= hoy) or exists (select 1 from fijos where cancha = vieja.id) then
            perform interno.err(409, vieja.nombre || ' tiene reservas o turnos fijos. Cancelalos antes de sacarla.');
          end if;
          update canchas set activa = false where id = vieja.id;
        end loop;
      end if;
      update clubes set apertura = ap, cierre = ci, desde_noche = dn, duracion = du::int,
        direccion = case when b ? 'direccion' then interno.limpiar(b->>'direccion', 80) else direccion end,
        nombre = coalesce(nullif(interno.limpiar(b->>'nombre'), ''), nombre),
        whatsapp = coalesce(wa, whatsapp),
        precio_dia = case when coalesce(b->>'precioDia', '') ~ '^\d+(\.\d+)?$' then round((b->>'precioDia')::numeric)::int else precio_dia end,
        precio_noche = case when coalesce(b->>'precioNoche', '') ~ '^\d+(\.\d+)?$' then round((b->>'precioNoche')::numeric)::int else precio_noche end,
        vence_pendiente = case when coalesce(b->>'vencePendiente', '') ~ '^\d+$' then least(1440, (b->>'vencePendiente')::int) else vence_pendiente end,
        pin_hash = case when coalesce(b->>'pin', '') ~ '^\d{4,8}$' then crypt(b->>'pin', gen_salt('bf')) else pin_hash end,
        color = case when coalesce(b->>'color', '') ~ '^#[0-9a-fA-F]{6}$' then b->>'color' else color end
      where slug = c.slug returning * into c;
      return jsonb_build_object('ok', true, 'club', interno.publico(c));
    end;
  end if;
  if p[3] = 'reporte' and m = 'GET' then
    declare d1 date; d2 date; dia date; o jsonb[]; t int; cb int; tt int := 0; cc int := 0; tn int := 0; por_dia jsonb := '[]'; por_hora jsonb; cap int;
    begin
      if not interno.fecha_ok(qq->>'desde') or not interno.fecha_ok(qq->>'hasta') or (qq->>'hasta') < (qq->>'desde') then perform interno.err(400, 'Fechas inválidas'); end if;
      d1 := (qq->>'desde')::date; d2 := (qq->>'hasta')::date;
      if d2 - d1 + 1 > 400 then perform interno.err(400, 'Rango muy largo'); end if;
      hs := interno.horas(c.apertura, c.cierre, c.duracion);
      select coalesce(jsonb_object_agg(h, 0), '{}') into por_hora from unnest(hs) h;
      for dia in select generate_series(d1, d2, interval '1 day')::date loop
        select count(*), coalesce(sum((x->>'precio')::int), 0), coalesce(sum((x->>'precio')::int) filter (where (x->>'pagado')::boolean), 0)
          into n, t, cb from interno.ocupacion(c.slug, dia) x where x->>'tipo' <> 'bloqueo' and x->>'estado' <> 'pendiente';
        select por_hora || coalesce(jsonb_object_agg(h, (por_hora->>h)::int + k), '{}') into por_hora
          from (select x->>'hora' h, count(*) k from interno.ocupacion(c.slug, dia) x where x->>'tipo' <> 'bloqueo' and x->>'estado' <> 'pendiente' group by 1) s;
        por_dia := por_dia || jsonb_build_object('fecha', dia::text, 'turnos', n, 'total', t, 'cobrado', cb);
        tt := tt + t; cc := cc + cb; tn := tn + n;
      end loop;
      cap := (d2 - d1 + 1) * coalesce(array_length(hs, 1), 0) * (select count(*) from canchas where club = c.slug and activa);
      return jsonb_build_object('turnos', tn, 'total', tt, 'cobrado', cc, 'pendiente', tt - cc,
        'ocupacion', case when cap > 0 then round(tn * 100.0 / cap) else 0 end, 'porDia', por_dia, 'porHora', por_hora);
    end;
  end if;
  perform interno.err(404, 'No existe');
end $$;

revoke all on function public.api(text, text[], jsonb, jsonb, text) from public;
grant execute on function public.api(text, text[], jsonb, jsonb, text) to anon, authenticated;
