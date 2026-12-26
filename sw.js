// Guarda una copia de la aplicación en el navegador para poder abrirla sin conexión.
//
// Con conexión siempre manda la red, así que los cambios se ven al recargar la página.
// Si se añade o se quita algún archivo, hay que ponerlo en la lista y cambiar el número de la copia.

const COPIA = 'isoenergias-3';
const ESPERA = 4000; // milisegundos antes de tirar de la copia si la red no contesta

const PARTES = ['0_25', '0_5', '0_75', '1', '1_5', '2', '3'];
const BATERIAS = ['0', '1', '2', '4', '8', '12', 'opt'];
const ARCHIVOS = [
  './',
  'manifest.webmanifest',
  'css/app.css',
  'fonts/archivo.woff2',
  'iconos/icono.svg',
  'iconos/icono-192.png',
  ...[
    'app',
    'campo',
    'datos',
    'estado',
    'infra',
    'panel',
    'red',
    'rotulos',
    'tabla',
    'util',
    'zoom',
  ].map((modulo) => `js/${modulo}.js`),
  ...['array', 'geo', 'contour'].map((parte) => `js/vendor/d3-${parte}.min.js`),
  ...['base', 'campo', 'tierra', 'semana-sol', 'semana-viento'].map((n) => `datos/${n}.json`),
  ...PARTES.flatMap((p) => [`datos/envios-sol-${p}.json`, `datos/envios-viento-${p}.json`]),
  ...BATERIAS.map((b) => `datos/horas-${b}.json`),
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(COPIA)
      .then((copia) => copia.addAll(ARCHIVOS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((nombres) =>
        Promise.all(
          nombres
            .filter((nombre) => nombre.startsWith('isoenergias-') && nombre !== COPIA)
            .map((nombre) => caches.delete(nombre)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  // Todas las vistas son la misma página: lo que cambia en la dirección lo lee la aplicación.
  const clave = request.mode === 'navigate' ? './' : request;

  const red = fetch(request).then(async (respuesta) => {
    if (respuesta.ok) {
      const copia = respuesta.clone();
      e.waitUntil(caches.open(COPIA).then((c) => c.put(clave, copia)));
    }
    return respuesta;
  });

  e.respondWith(
    caches.match(clave).then((guardada) => {
      if (!guardada) return red;
      const plazo = new Promise((sigue) => setTimeout(() => sigue(guardada), ESPERA));
      return Promise.race([red, plazo]).catch(() => guardada);
    }),
  );
});
