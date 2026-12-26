// Textos del mapa: cada uno busca un hueco donde no pise a otro texto ni a un punto.

import { NIVELES_HORA, NIVELES_MES, aPixeles, dentro, lienzo } from './campo.js';
import { porHoras } from './estado.js';
import { $ } from './util.js';

let ocupado = []; // rectángulos [x0, y0, x1, y1] que ya tienen algo
let escrito = []; // los de ocupado que son texto

export const vaciaRotulos = () => {
  ocupado = [];
  escrito = [];
};
export const reserva = (caja) => ocupado.push(caja);
const reservaTexto = (caja) => {
  reserva(caja);
  escrito.push(caja);
};
export const reservaPunto = ([x, y], radio) =>
  reserva([x - radio, y - radio, x + radio, y + radio]);

export const libre = (caja, cajas = ocupado) =>
  caja[0] > 4 &&
  caja[2] < lienzo.ancho - 4 &&
  caja[1] > 2 &&
  caja[3] < lienzo.alto - 2 &&
  !cajas.some((c) => caja[0] < c[2] && caja[2] > c[0] && caja[1] < c[3] && caja[3] > c[1]);

// Lo que ocupa un texto a lo ancho, con la misma letra que #mapa text en app.css.
const pincel = document.createElement('canvas').getContext('2d');
const mide = (texto, peso) => {
  pincel.font = `${peso} 13px Archivo, Arial, sans-serif`;
  return pincel.measureText(texto).width;
};

// Superficie que una caja pisa de otras.
const pisa = (caja, cajas) =>
  cajas.reduce((total, c) => {
    const ancho = Math.min(caja[2], c[2]) - Math.max(caja[0], c[0]);
    const alto = Math.min(caja[3], c[3]) - Math.max(caja[1], c[1]);
    return ancho > 0 && alto > 0 ? total + ancho * alto : total;
  }, 0);

// Sin hueco libre, el sitio cercano que menos estorba. Tapar un punto es mejor que tapar un texto.
function menosMalo([x, y], r, ancho, alto) {
  let mejor = null;
  let minimo = Infinity;
  for (let dy = -48; dy <= 48; dy += 4) {
    for (const [a, ancla] of [
      [x + r + 5, 'start'],
      [x - r - 5 - ancho, 'end'],
      [x - ancho / 2, 'middle'],
    ]) {
      const b = y - alto / 2 + dy;
      const caja = [a, b, a + ancho, b + alto];
      if (!libre(caja, [])) continue;
      const coste = pisa(caja, escrito) * 10 + pisa(caja, ocupado) + Math.abs(dy);
      if (coste < minimo) {
        minimo = coste;
        mejor = [a, b, ancla];
      }
    }
  }
  return mejor;
}

// Nombre junto a un punto, con una segunda línea si cabe. Los obligatorios salen siempre.
export function rotulo([x, y], radio, nombre, detalle, obligatorio) {
  const ancho = Math.max(mide(nombre, 600), detalle ? mide(detalle, 450) : 0);
  const alto = detalle ? 30 : 16;
  const r = radio;
  const sitios = [
    [x + r + 5, y - alto / 2, 'start'],
    [x - r - 5 - ancho, y - alto / 2, 'end'],
    [x - ancho / 2, y + r + 3, 'middle'],
    [x - ancho / 2, y - r - 3 - alto, 'middle'],
    [x + r, y + r - 2, 'start'],
    [x - r - ancho, y + r - 2, 'end'],
    [x + r, y - r - alto + 2, 'start'],
    [x - r - ancho, y - r - alto + 2, 'end'],
    [x - ancho / 2, y + r + 26, 'middle'],
    [x - ancho - r, y + r + 16, 'end'],
  ];
  let sitio = sitios.find(([a, b]) => libre([a, b, a + ancho, b + alto]));
  if (!sitio) {
    if (detalle) return rotulo([x, y], radio, nombre, '', obligatorio);
    if (!obligatorio) return '';
    sitio = menosMalo([x, y], r, ancho, alto) || sitios[0];
  }
  const [a, b, ancla] = sitio;
  reservaTexto([a - 3, b - 2, a + ancho + 3, b + alto + 2]);
  const tx = ancla === 'start' ? a : ancla === 'end' ? a + ancho : a + ancho / 2;
  return (
    `<text x="${tx}" y="${b + 12}" text-anchor="${ancla}">${nombre}</text>` +
    (detalle
      ? `<text class="detalle" x="${tx}" y="${b + 27}" text-anchor="${ancla}">${detalle}</text>`
      : '')
  );
}

// Letra A o B, como las altas y bajas presiones, con su valor debajo.
export function letra([x, y], cual, valor) {
  const caja = [x - 17, y - 19, x + 17, y + 20];
  if (!libre(caja)) return '';
  reservaTexto(caja);
  return (
    `<text class="letra" x="${x}" y="${y + 3}">${cual}</text>` +
    `<text class="detalle" x="${x}" y="${y + 18}" text-anchor="middle">${valor}</text>`
  );
}

// Valor de cada línea de igual energía, escrito sobre la propia línea.
export function pintaNumeros() {
  const horas = porHoras();
  const niveles = horas ? NIVELES_HORA : NIVELES_MES;
  const cajas = ocupado.slice();
  const salida = [];
  lienzo.curvas.forEach((curva, k) => {
    const puestos = [];
    const anillos = curva.coordinates.flat().sort((a, b) => b.length - a.length);
    for (const anillo of anillos.slice(0, 6)) {
      if (anillo.length < 50) break;
      for (let i = 8; i < anillo.length - 8 && puestos.length < (horas ? 1 : 4); i += 5) {
        const antes = aPixeles(anillo[i - 6]);
        const luego = aPixeles(anillo[i + 6]);
        const p = aPixeles(anillo[i]);
        let giro = (Math.atan2(luego[1] - antes[1], luego[0] - antes[0]) * 180) / Math.PI;
        if (giro > 90) giro -= 180;
        if (giro < -90) giro += 180;
        if (!horas && Math.abs(giro) > 40) continue;
        if (!libre([p[0] - 9, p[1] - 9, p[0] + 9, p[1] + 9], cajas)) continue;
        if (puestos.some((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) < lienzo.ancho / 4.5))
          continue;
        if (!dentro([p[0] - 12, p[1]]) || !dentro([p[0] + 12, p[1]])) continue;
        puestos.push(p);
        cajas.push([p[0] - 26, p[1] - 14, p[0] + 26, p[1] + 14]);
        salida.push(
          `<g transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)}) rotate(${horas ? 0 : giro.toFixed(0)})">` +
            `<circle r="${horas ? 10.5 : 8.5}" fill="var(--casco)"/>` +
            `<text class="valor" y="4.6">${niveles[k]}</text></g>`,
        );
      }
    }
  });
  $('capaNumeros').innerHTML = salida.join('');
}
