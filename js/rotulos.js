// Textos del mapa: cada uno busca un hueco donde no pise a otro texto ni a un punto.

import { NIVELES_HORA, NIVELES_MES, aPixeles, dentro, lienzo } from './campo.js';
import { porHoras } from './estado.js';
import { $, limita } from './util.js';

let ocupado = []; // rectángulos [x0, y0, x1, y1] que ya tienen algo
let escrito = []; // los de ocupado que son texto
let marcas = []; // puntos dibujados: [x, y, radio]

export const vaciaRotulos = () => {
  ocupado = [];
  escrito = [];
  marcas = [];
};
export const reserva = (caja) => ocupado.push(caja);
const reservaTexto = (caja) => {
  reserva(caja);
  escrito.push(caja);
};
export const reservaPunto = ([x, y], radio) => {
  reserva([x - radio, y - radio, x + radio, y + radio]);
  marcas.push([x, y, radio]);
};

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

// Punto de una caja más cercano a otro punto.
const orilla = ([x, y], [x0, y0, x1, y1]) => [limita(x, x0, x1), limita(y, y0, y1)];

// ¿Se lee como el nombre de este punto? No, si la caja queda más cerca de otro.
function esSuyo([x, y], r, caja) {
  const hasta = (px, py, radio) => {
    const [ox, oy] = orilla([px, py], caja);
    return Math.hypot(ox - px, oy - py) - radio;
  };
  const propia = hasta(x, y, r);
  return marcas.every(
    ([px, py, radio]) => (px === x && py === y) || hasta(px, py, radio) >= propia,
  );
}

// Sitios alrededor de un punto, del más cercano al más lejano: [x, y, ancla].
function alrededor([x, y], r, ancho, alto) {
  const sitios = [];
  for (let dy = -48; dy <= 48; dy += 4) {
    const b = y - alto / 2 + dy;
    const pegado = Math.abs(dy) < alto / 2 + r; // a la altura del punto, solo cabe a los lados
    sitios.push([x + r + 5, b, 'start'], [x - r - 5 - ancho, b, 'end']);
    if (pegado) continue;
    for (const parte of [0, 0.25, 0.5, 0.75, 1]) sitios.push([x - ancho * parte, b, 'start']);
  }
  const lejos = ([a, b]) => {
    const [ox, oy] = orilla([x, y], [a, b, a + ancho, b + alto]);
    return Math.hypot(ox - x, oy - y);
  };
  return sitios.sort((p, q) => lejos(p) - lejos(q));
}

// Nombre junto a un punto, con una segunda línea si cabe. Los obligatorios salen siempre.
// Si el único sitio queda más cerca de otro punto, una línea fina lo une con el suyo.
export function rotulo([x, y], radio, nombre, detalle, obligatorio) {
  const r = radio;
  const medidas = (conDetalle) => {
    const delNombre = mide(nombre, 600);
    const ancho = Math.max(delNombre, conDetalle ? mide(detalle, 450) : 0);
    const alto = conDetalle ? 30 : 16;
    const sitios = [
      [x + r + 5, y - alto / 2, 'start'],
      [x - r - 5 - ancho, y - alto / 2, 'end'],
      [x - ancho / 2, y + r + 3, 'middle'],
      [x - ancho / 2, y - r - 3 - alto, 'middle'],
      ...alrededor([x, y], r, ancho, alto),
    ];
    const caja = ([a, b]) => [a, b, a + ancho, b + alto];
    // Solo la línea del nombre, que puede ser más corta que la del detalle.
    const cajaNombre = ([a, b, ancla]) => {
      const x0 = a + (ancho - delNombre) * { start: 0, middle: 0.5, end: 1 }[ancla];
      return [x0, b, x0 + delNombre, b + 16];
    };
    return { conDetalle, ancho, alto, sitios, caja, cajaNombre };
  };
  const formas = detalle ? [medidas(true), medidas(false)] : [medidas(false)];

  let forma;
  let sitio;
  const busca = (vale) => {
    for (forma of formas) {
      sitio = forma.sitios.find((s) => vale(forma.caja(s), forma.cajaNombre(s)));
      if (sitio) return true;
    }
    return false;
  };
  const suyo = busca(
    (caja, cajaNombre) => libre(caja) && esSuyo([x, y], r, caja) && esSuyo([x, y], r, cajaNombre),
  );
  if (!suyo && !busca((caja) => libre(caja))) {
    if (!obligatorio) return '';
    // Sin hueco libre, el que menos estorba. Tapar un punto es mejor que tapar un texto.
    const coste = (s) => pisa(forma.caja(s), escrito) * 10 + pisa(forma.caja(s), ocupado);
    const dentroDelMapa = forma.sitios.filter((s) => libre(forma.caja(s), []));
    sitio = dentroDelMapa.sort((p, q) => coste(p) - coste(q))[0] || forma.sitios[0];
  }

  const [a, b, ancla] = sitio;
  const { ancho, alto, conDetalle } = forma;
  reservaTexto([a - 3, b - 2, a + ancho + 3, b + alto + 2]);
  const tx = ancla === 'start' ? a : ancla === 'end' ? a + ancho : a + ancho / 2;
  return (
    (suyo ? '' : guia([x, y], r, forma.caja(sitio))) +
    `<text x="${tx}" y="${b + 12}" text-anchor="${ancla}">${nombre}</text>` +
    (conDetalle
      ? `<text class="detalle" x="${tx}" y="${b + 27}" text-anchor="${ancla}">${detalle}</text>`
      : '')
  );
}

// Línea fina del borde de un punto a su nombre.
function guia([x, y], r, caja) {
  const [ox, oy] = orilla([x, y], caja);
  const d = Math.hypot(ox - x, oy - y);
  if (d <= r) return '';
  const x0 = x + ((ox - x) * r) / d;
  const y0 = y + ((oy - y) * r) / d;
  return `<path class="guia" d="M${x0.toFixed(1)} ${y0.toFixed(1)}L${ox.toFixed(1)} ${oy.toFixed(1)}"/>`;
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
