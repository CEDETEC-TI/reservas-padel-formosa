# Reservas de pádel (Formosa Capital) · hecho por CEDETEC-TI

Sistema de reservas de canchas para clubes chicos. Web para el celular, sin dependencias.

## Versión demostración (GitHub Pages)
Las páginas de `public/` se publican tal cual. En `github.io` corren en modo demostración: el motor (`public/motor.js`) se ejecuta en el navegador y los datos quedan solo en ese celular. Club de prueba: `club-demo`, PIN `1234`.

## Versión con servidor (para uso real, datos compartidos)
`node server.js` y abrir http://localhost:3000. Los datos quedan en `data/datos.json` (no se sube a GitHub). Variables: `PORT`, `DATA_DIR`, `TRUST_PROXY=1`.
- Dueño del club: `club.html?club=<club>` (con PIN). Jugadores: `reservar.html?club=<club>`.
- Para agregar un club, copiar un bloque de `clubes` en `data/datos.json`.

## Cómo está armado
- `public/motor.js`: toda la lógica (reservas, turnos fijos, caja, PIN). La usan el servidor y la demostración.
- `server.js`: servidor chico que guarda en un archivo.
- Próximo paso para uso real online: guardar los datos en una base (Supabase) en lugar del archivo.
