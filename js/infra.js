// Qué instalación hay en cada punto del mapa, con su potencia, y qué línea une cada par de puntos.

import {
  DESIERTOS,
  NUDOS,
  PRIMERA_REGION,
  PRIMERA_ZONA,
  actual,
  base,
  nudo,
  trayecto,
} from './datos.js';
import { esSemana, estado, porHoras } from './estado.js';
import { instalado } from './red.js';
import { $, num, porcentaje, suma } from './util.js';

const DENSIDAD = 50; // MW de placas por km², como en modelo/comun.py
const MOLINOS_POR_ZONA = 300; // GW en la vista por meses
const LINEA_AEREA = 12; // GW a ±1.100 kV, como la de Changji a Guquan
const CABLE_MARINO = 2; // GW a ±525 kV, como los del mar del Norte
const MAR_MINIMO = 100; // km: menos que eso no se distingue en la malla del trazado

// ---------- Líneas ----------

function tipoLinea({ km, mar }) {
  if (mar < MAR_MINIMO) return 'Línea aérea de corriente continua';
  if (mar < km / 2) return 'Línea aérea y cable submarino, en corriente continua';
  return 'Sobre todo cable submarino, en corriente continua';
}

const cuantos = (n, uno, varios) => `${num(n)} ${n === 1 ? uno : varios}`;

function circuitos({ mar, capacidad }) {
  const aereas = cuantos(Math.ceil(capacidad / LINEA_AEREA), 'línea aérea', 'líneas aéreas');
  if (mar < MAR_MINIMO) return aereas;
  return `${aereas} y ${cuantos(Math.ceil(capacidad / CABLE_MARINO), 'cable', 'cables')} en el mar`;
}

// En la vista por meses cada ruta tiene su línea, que se mide por el mes en que más lleva.
function lineas() {
  const lista = porHoras()
    ? actual.red.lineas.map((l) => ({ ...l, union: '↔' }))
    : actual.envios.map((e) => ({
        desde: e.desde,
        hasta: e.hacia,
        ...trayecto(e.desde, e.hacia),
        capacidad: Math.max(...e.gw),
        union: '→',
      }));
  return lista
    .map((l) => ({ ...l, tipo: tipoLinea(l), circuitos: circuitos(l) }))
    .sort((a, b) => b.capacidad - a.capacidad);
}

// ---------- Puntos ----------

function desierto(i) {
  const cabe = (DESIERTOS[i].area * 1e6 * DENSIDAD) / 1000; // GW si se cubriera entero
  const elegido = (estado.desiertos >> i) & 1;
  const parte = porHoras() ? instalado().cubierto[i] : elegido * base.niveles[estado.nivel];
  // El mapa tampoco enseña placas por debajo del 0,05 %.
  if (parte < 0.05) return { potencia: 0, nota: 'Sin placas en este caso' };
  const potencia = porHoras() ? instalado().placas[i] : (cabe * parte) / 100;
  const km2 = (potencia * 1000) / DENSIDAD;
  return { potencia, nota: `${porcentaje(parte)} % del desierto, unos ${num(km2, 0)} km²` };
}

function zona(i) {
  const potencia = porHoras() ? instalado().molinos[i] : MOLINOS_POR_ZONA;
  return potencia >= 5
    ? { potencia, nota: 'Molinos' }
    : { potencia: 0, nota: 'Sin molinos en este caso' };
}

function punto(i) {
  if (i < PRIMERA_REGION) return { grupo: 'sol', tipo: 'Planta solar', ...desierto(i) };
  if (i < PRIMERA_ZONA) {
    return {
      grupo: 'region',
      tipo: 'Región de consumo',
      potencia: nudo(i).placas,
      nota: 'Placas propias repartidas y estación de llegada',
    };
  }
  const enMar = nudo(i).lugar === 'mar';
  return {
    grupo: 'viento',
    tipo: enMar ? 'Parque eólico marino' : 'Parque eólico terrestre',
    ...zona(i - PRIMERA_ZONA),
  };
}

function puntos(red) {
  const conViento = estado.viento && estado.vista !== 'hora';
  return Array.from({ length: conViento ? NUDOS : PRIMERA_ZONA }, (_, i) => {
    const suyas = red.filter((l) => l.desde === i || l.hasta === i);
    return {
      nombre: nudo(i).nombre,
      ...punto(i),
      lineas: suyas.length,
      conexion: suma(suyas.map((l) => l.capacidad)),
    };
  });
}

// ---------- Pintar ----------

const GRUPOS = [
  ['sol', 'Total de plantas solares'],
  ['viento', 'Total de parques eólicos'],
  ['region', 'Total de placas propias'],
];

const celdas = (valores) => valores.map((v) => `<td>${v}</td>`).join('');
const cabeza = (columnas) =>
  `<thead><tr>${columnas.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead>`;

// No se toca lo que ya está bien, para no perder el texto que se esté seleccionando.
const pintado = new Map();
function pon(id, html) {
  if (pintado.get(id) === html) return;
  pintado.set(id, html);
  $(id).innerHTML = html;
}

function pintaPuntos(lista) {
  const filas = GRUPOS.flatMap(([grupo, total]) => {
    const suyos = lista.filter((p) => p.grupo === grupo);
    if (!suyos.length) return [];
    return [
      ...suyos.map(
        (p) =>
          `<tr><th scope="row">${p.nombre}</th><td class="texto">${p.tipo}<small>${p.nota}</small></td>` +
          `${celdas([num(p.potencia), p.lineas, num(p.conexion)])}</tr>`,
      ),
      `<tr class="suma"><th scope="row">${total}</th><td></td>` +
        `${celdas([num(suma(suyos.map((p) => p.potencia))), '', ''])}</tr>`,
    ];
  });
  pon(
    'tablaPuntos',
    cabeza([
      'Punto',
      'Infraestructura',
      'Potencia total, GW',
      'Líneas',
      'Capacidad de sus líneas, GW',
    ]) + `<tbody>${filas.join('')}</tbody>`,
  );
}

function pintaLineas(lista) {
  const filas = lista.map(
    (l) =>
      `<tr><th scope="row">${nudo(l.desde).nombre} ${l.union} ${nudo(l.hasta).nombre}</th>` +
      `<td class="texto">${l.tipo}<small>${l.circuitos}</small></td>` +
      `${celdas([num(l.km), num(l.mar), num(l.capacidad)])}</tr>`,
  );
  const total = num(suma(lista.map((l) => l.capacidad)));
  pon(
    'tablaLineas',
    cabeza([
      'Línea',
      'Tipo de transporte',
      'Longitud, km',
      'Bajo el mar, km',
      'Capacidad máxima, GW',
    ]) +
      `<tbody>${filas.join('')}<tr class="suma"><th scope="row">Total</th><td></td>` +
      `${celdas(['', '', total])}</tr></tbody>`,
  );
}

export function pintaInfra() {
  const red = lineas();
  pintaPuntos(puntos(red));
  pintaLineas(red);
  $('puntosTexto').textContent =
    'Qué hay en cada punto del mapa y cuánta potencia suma. Es potencia pico: la que dan las placas a pleno sol o los molinos con buen viento, no la media. ' +
    (porHoras()
      ? 'En esta vista el cálculo elige cuánto instala en cada sitio.'
      : 'Cambia con el porcentaje de desierto, los desiertos y el viento que elijas arriba.');
  $('lineasTexto').textContent = porHoras()
    ? `La capacidad es lo máximo que entra por un extremo en cualquier ${esSemana() ? 'tramo de las doce semanas' : 'hora de los doce días medios'}. Cada línea sirve en los dos sentidos.`
    : 'La capacidad es lo que llega a la región en el mes de más envío, como media del mes, porque aquí las baterías cubren la noche. En el origen entra algo más, lo que se pierde por el camino.';
}

// ---------- Copiar y descargar ----------

const caso = () => {
  const viento = estado.viento ? 'con_viento' : 'sin_viento';
  if (esSemana()) return `semana_${viento}`;
  if (porHoras()) return `horas_bateria_${base.baterias[estado.bateria].id}`;
  return `meses_${String(base.niveles[estado.nivel]).replace('.', '_')}_por_ciento_${viento}`;
};

export const hojaPuntos = () => ({
  nombre: `isoenergias_puntos_${caso()}.csv`,
  filas: [
    [
      'Punto',
      'Infraestructura',
      'Detalle',
      'Potencia total en GW',
      'Líneas',
      'Capacidad de sus líneas en GW',
    ],
    ...puntos(lineas()).map((p) => [p.nombre, p.tipo, p.nota, p.potencia, p.lineas, p.conexion]),
  ],
});

export const hojaLineas = () => ({
  nombre: `isoenergias_lineas_${caso()}.csv`,
  filas: [
    [
      'Desde',
      'Hasta',
      'Tipo de transporte',
      'Equivale a',
      'km',
      'km bajo el mar',
      'Capacidad máxima en GW',
    ],
    ...lineas().map((l) => [
      nudo(l.desde).nombre,
      nudo(l.hasta).nombre,
      l.tipo,
      l.circuitos,
      l.km,
      l.mar,
      l.capacidad,
    ]),
  ],
});
