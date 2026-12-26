// El mapa de fondo: proyección, manchas de energía solar, líneas de igual energía, sol y noche.

import { campo, tierra } from './datos.js';
import { estado, horaSolar, porHoras } from './estado.js';
import { $, limita } from './util.js';

const { d3 } = window;

// Rejilla de campo.json: 180 por 66 celdas de 2 grados desde 179° O y 55° S.
const COLUMNAS = 180;
const FILAS = 66;
const OESTE = -179;
const SUR = -55;
const CELDA = 2;
const KWH = 0.03; // cada unidad son 0,03 kWh al día por kW de placas

const HUECO = 4; // píxeles entre los puntos donde se calcula el campo en pantalla
const RAD = Math.PI / 180;

export const NIVELES_MES = [1, 2, 3, 4, 5, 6]; // kWh al día por kW de placas
export const NIVELES_HORA = [5, 15, 30, 45, 60, 75]; // % de la potencia de las placas

// Medidas y proyección del mapa en pantalla. Es null hasta que el mapa tiene ancho.
export let lienzo = null;

// Mes y hora universal que se dibujan. Llevan decimales mientras el mapa se mueve.
export const cursor = { mes: 11, hora: 0 };
export function ponCursor() {
  cursor.mes = estado.mes;
  cursor.hora = horaSolar();
}

export function preparaLienzo() {
  const svg = $('mapa');
  const ancho = svg.clientWidth;
  const proyeccion = d3.geoNaturalEarth1().rotate([-11, 0]).fitWidth(ancho, { type: 'Sphere' });
  // Se recorta por arriba en 76° N y por abajo en 56° S.
  const altura = (latitud) => proyeccion([11, latitud])[1];
  const arriba = altura(76);
  const alto = Math.round(altura(-56) - arriba);
  const [tx, ty] = proyeccion.translate();
  proyeccion.translate([tx, ty - arriba]);

  // Para cada punto de la pantalla, las cuatro celdas que lo rodean y cuánto pesa cada una.
  const nx = Math.ceil(ancho / HUECO) + 5;
  const ny = Math.ceil(alto / HUECO) + 5;
  const n = nx * ny;
  const celdas = new Int32Array(n * 4);
  const pesos = new Float32Array(n * 4);
  for (let j = 0, k = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++, k += 4) {
      let [lon, lat] = proyeccion.invert([(i - 2) * HUECO, (j - 2) * HUECO]);
      if (!isFinite(lon) || !isFinite(lat)) lon = lat = 0;
      const x = ((((lon - OESTE) / CELDA) % COLUMNAS) + COLUMNAS) % COLUMNAS;
      const y = limita((lat - SUR) / CELDA, 0, FILAS - 1);
      const y0 = Math.min(FILAS - 2, Math.floor(y));
      const x0 = Math.floor(x) % COLUMNAS;
      const x1 = (x0 + 1) % COLUMNAS;
      const dx = x % 1;
      const dy = y - y0;
      const f0 = y0 * COLUMNAS;
      const f1 = f0 + COLUMNAS;
      celdas.set([f0 + x0, f0 + x1, f1 + x0, f1 + x1], k);
      pesos.set([(1 - dx) * (1 - dy), dx * (1 - dy), (1 - dx) * dy, dx * dy], k);
    }
  }
  const escala = limita(ancho / 1150, 0.72, 1.1);
  lienzo = { ancho, alto, proyeccion, nx, ny, n, celdas, pesos, escala, valores: null, curvas: [] };

  const traza = d3.geoPath(proyeccion);
  const costa = traza(tierra);
  const globo = traza({ type: 'Sphere' });
  const seis = [1, 2, 3, 4, 5, 6];
  svg.setAttribute('viewBox', `0 0 ${ancho} ${alto}`);
  svg.style.height = `${alto}px`;
  svg.innerHTML = `
    <defs>
      <clipPath id="recorteTierra"><path d="${costa}"/></clipPath>
      <clipPath id="recorteGlobo"><path d="${globo}"/></clipPath>
    </defs>
    <path d="${globo}" fill="var(--mar)"/>
    <g clip-path="url(#recorteGlobo)">
      <g clip-path="url(#recorteTierra)">
        <path d="${costa}" fill="var(--c0)"/>
        ${seis.map((k) => `<path class="mancha${k}" fill="var(--c${k})"/>`).join('')}
      </g>
      <path d="${costa}" fill="none" stroke="var(--tinta)" stroke-opacity=".38" stroke-width=".8"/>
      <g class="isolineas">${seis.map((k) => `<path class="linea${k}"/>`).join('')}</g>
      <g id="capaSol"></g>
    </g>
    <g id="capaNumeros"></g><g id="capaRutas"></g><g id="capaPuntos"></g><g id="capaTextos"></g>`;
}

export const vaciaCapas = () => {
  for (const capa of ['capaNumeros', 'capaRutas', 'capaPuntos', 'capaTextos'])
    $(capa).innerHTML = '';
};

// De coordenadas de la rejilla de pantalla a píxeles.
export const aPixeles = ([x, y]) => [(x - 2.5) * HUECO, (y - 2.5) * HUECO];

// ¿Cae este píxel dentro del globo?
export function dentro(p) {
  const q = lienzo.proyeccion(lienzo.proyeccion.invert(p));
  return Math.hypot(q[0] - p[0], q[1] - p[1]) < 1;
}

export function valorEn([x, y]) {
  const i = Math.round(x / HUECO) + 2;
  const j = Math.round(y / HUECO) + 2;
  return lienzo.valores[j * lienzo.nx + i];
}

function muestrea(rejilla) {
  const { n, celdas, pesos } = lienzo;
  const valores = new Float32Array(n);
  for (let k = 0, q = 0; k < n; k++) {
    let total = 0;
    for (let e = 0; e < 4; e++, q++) total += pesos[q] * rejilla[celdas[q]];
    valores[k] = total;
  }
  return valores;
}

// kWh al día. Entre dos meses se mezclan los dos, para que el mapa se mueva sin saltos.
function delMes(t) {
  const a = Math.floor(t);
  const f = t - a;
  const este = campo[((a % 12) + 12) % 12];
  const otro = campo[(((a + 1) % 12) + 12) % 12];
  return Float32Array.from(este, (x, i) => x * (1 - f) * KWH + otro[i] * f * KWH);
}

// Día típico de cada mes, con su declinación y su ecuación del tiempo en minutos.
const DIA_TIPICO = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344];
const declinacion = (mes) => 23.45 * Math.sin((2 * Math.PI * (284 + DIA_TIPICO[mes])) / 365);
const ECUACION_TIEMPO = DIA_TIPICO.map((n) => {
  const b = (2 * Math.PI * (n - 81)) / 364;
  return 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
});

// Reparte la energía del día entre las horas de sol de cada lugar. Da la parte de su potencia.
function deLaHora(hora) {
  const parte = new Float32Array(FILAS * COLUMNAS);
  const dia = campo[estado.mes];
  const d = declinacion(estado.mes) * RAD;
  const giro = (15 * (hora - 12) + ECUACION_TIEMPO[estado.mes] / 4) * RAD;
  for (let i = 0, k = 0; i < FILAS; i++) {
    const lat = (SUR + CELDA * i) * RAD;
    const ocaso = Math.acos(limita(-Math.tan(lat) * Math.tan(d), -1, 1));
    const w = Math.min(ocaso, Math.PI / 2 + 0.12);
    const a = 0.409 + 0.5016 * Math.sin(w - 60 * RAD);
    const b = 0.6609 - 0.4767 * Math.sin(w - 60 * RAD);
    const z = Math.sin(w) - w * Math.cos(w);
    for (let j = 0; j < COLUMNAS; j++, k++) {
      const o = Math.cos(giro + (OESTE + CELDA * j) * RAD);
      const c = o - Math.cos(w);
      parte[k] =
        c > 0 && w > 0.12
          ? Math.min(0.95, (((dia[k] * KWH * Math.PI) / 24) * (a + b * o) * c) / z)
          : 0;
    }
  }
  return parte;
}

export function pintaCampo() {
  const horas = porHoras();
  const { nx, ny, proyeccion } = lienzo;
  lienzo.valores = muestrea(horas ? deLaHora(cursor.hora) : delMes(cursor.mes));
  lienzo.curvas = d3
    .contours()
    .size([nx, ny])
    .thresholds(horas ? NIVELES_HORA.map((n) => n / 100) : NIVELES_MES)(lienzo.valores);
  const traza = d3.geoPath(
    d3.geoTransform({
      point(x, y) {
        this.stream.point((x - 2.5) * HUECO, (y - 2.5) * HUECO);
      },
    }),
  );
  const svg = $('mapa');
  lienzo.curvas.forEach((curva, k) => {
    const d = traza(curva) || '';
    svg.querySelector(`.mancha${k + 1}`).setAttribute('d', d);
    svg.querySelector(`.linea${k + 1}`).setAttribute('d', d);
  });

  if (!horas) {
    $('capaSol').innerHTML = '';
    return;
  }
  const d = declinacion(estado.mes);
  const lon = -(15 * (cursor.hora - 12) + ECUACION_TIEMPO[estado.mes] / 4);
  const sombra = (radio) =>
    d3.geoPath(proyeccion)(
      d3
        .geoCircle()
        .center([lon + 180, -d])
        .radius(radio)(),
    );
  const [x, y] = proyeccion([lon, d]);
  $('capaSol').innerHTML =
    `<path class="noche" d="${sombra(90)}"/><path class="noche" d="${sombra(82)}"/>` +
    `<circle cx="${x}" cy="${y}" r="11" fill="var(--sol)" stroke="var(--tinta)" stroke-width="1.5"/>`;
}
