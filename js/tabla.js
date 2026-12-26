// La tabla de rutas, y su copia para una hoja de cálculo.

import { REGIONES, actual, base, clave, nudo, trayecto } from './datos.js';
import {
  DIAS,
  alAnio,
  esSemana,
  estado,
  fecha,
  indice,
  momento,
  pasos,
  porHoras,
} from './estado.js';
import { $, num, suma } from './util.js';

const nombreRuta = (desde, hacia) => `${nudo(desde).nombre} → ${nudo(hacia).nombre}`;

// Azul más lleno cuanto más cerca del máximo, con el texto siempre legible.
function celda(gw, maximo) {
  const visible = gw >= 0.5;
  const f = maximo && visible ? Math.sqrt(Math.min(1, gw / maximo)) : 0;
  if (!f) return `<td>${visible ? num(gw) : ''}</td>`;
  const lleno = f > 0.7;
  const cantidad = lleno
    ? `calc((var(--alto) + ${((f - 0.7) / 0.3).toFixed(2)}*(100 - var(--alto)))*1%)`
    : `calc(var(--bajo)*${(f / 0.7).toFixed(2)}*1%)`;
  return (
    `<td style="background:color-mix(in oklab,var(--azul) ${cantidad},var(--fondo))` +
    `${lleno ? ';color:var(--sobre-azul)' : ''}">${num(gw)}</td>`
  );
}

function fila({ nombre, nota, ruta, valores, total, decimales = 0, maximo, clase = '' }) {
  const cabecera = ruta
    ? `<button type="button" data-ruta="${ruta}" aria-pressed="${estado.ruta === ruta}">${nombre}<small>${nota}</small></button>`
    : nombre;
  return (
    `<tr class="${clase}"${ruta ? ` data-ruta="${ruta}"` : ''}><th scope="row">${cabecera}</th>` +
    `${valores.map((v) => celda(v, maximo)).join('')}<td class="total">${num(total, decimales)}</td></tr>`
  );
}

function tabla(primera, columnas, ultima, filas) {
  const cabecera = columnas
    .map(({ texto, activa }) => `<th scope="col"${activa ? ' class="activa"' : ''}>${texto}</th>`)
    .join('');
  $('tabla').innerHTML =
    `<thead><tr><th scope="col">${primera}</th>${cabecera}<th scope="col">${ultima}</th></tr></thead>` +
    `<tbody>${filas.map(fila).join('')}</tbody>`;
}

// ---------- Por meses ----------

function tablaMes() {
  $('tablaTitulo').textContent = 'Calendario de envíos';
  $('tablaTexto').textContent =
    'Gigavatios medios que viajan por cada ruta en cada mes. Cambia con el viento, los desiertos y el porcentaje que elijas arriba. Toca una ruta para verla en el mapa.';

  const rutas = actual.envios
    .map((e) => ({ ...e, twh: alAnio(e.gw) }))
    .sort((a, b) => b.twh - a.twh);
  const primeras = rutas.slice(0, 16);
  const otras = rutas.slice(16);
  const maximo = Math.max(1, ...primeras.flatMap((e) => e.gw));
  const porMes = (lista) => base.meses.map((_, mes) => suma(lista.map((e) => e.gw[mes])));
  const twh = (lista) => suma(lista.map((e) => e.twh));

  const pide = base.meses.map((_, mes) => suma(REGIONES.map((r) => r.hueco[mes])));
  const llega = porMes(rutas).map((gw, mes) => (Math.abs(gw - pide[mes]) < 2 ? pide[mes] : gw));
  const queda = pide.map((gw, mes) => (gw - llega[mes] > 2 ? gw - llega[mes] : 0));

  const filas = primeras.map((e) => {
    const { km, perdida } = trayecto(e.desde, e.hacia);
    return {
      nombre: nombreRuta(e.desde, e.hacia),
      nota: `${num(km)} km, pierde el ${perdida} %`,
      ruta: clave(e.desde, e.hacia),
      valores: e.gw,
      total: e.twh,
      maximo,
    };
  });
  if (otras.length) {
    filas.push({
      nombre: `Otras ${otras.length} rutas menores`,
      valores: porMes(otras),
      total: twh(otras),
      maximo,
    });
  }
  filas.push({ nombre: 'Total enviado', valores: llega, total: twh(rutas), clase: 'suma' });
  if (suma(queda)) filas.push({ nombre: 'Queda sin cubrir', valores: queda, total: alAnio(queda) });

  $('tabla').className = 'meses';
  tabla(
    'Ruta',
    base.meses.map((n, mes) => ({ texto: n.slice(0, 3), activa: mes === estado.mes })),
    'TWh al año',
    filas,
  );
  return Math.min(100, (100 * twh(rutas)) / alAnio(pide));
}

// ---------- Por horas y semana real ----------

// Cada línea puede llevar energía en los dos sentidos: se cuentan por separado.
function sentidos() {
  const horas = esSemana() ? 3 : 1; // que dura cada paso
  return actual.red.lineas
    .flatMap((l) => [
      { linea: l, desde: l.desde, hacia: l.hasta, signo: 1 },
      { linea: l, desde: l.hasta, hacia: l.desde, signo: -1 },
    ])
    .map((x) => {
      const gw = Array.from({ length: pasos() }, (_, p) =>
        Math.max(0, x.signo * x.linea.gw[indice(p)]),
      );
      return { ...x, gw, twh: (suma(gw) * horas) / 1000 };
    })
    .filter((x) => x.twh > 0.05)
    .sort((a, b) => b.twh - a.twh);
}

const enCadaPaso = (valor) => Array.from({ length: pasos() }, (_, p) => valor(indice(p)));
const entraPorCable = (s) => suma(actual.red.regiones.map((r) => Math.max(0, r.neto[s])));
const daElViento = (s) => suma(actual.red.viento.map((v) => v.da[s]));

function filasLineas(lineas, valores) {
  const maximo = Math.max(1, ...lineas.flatMap(valores));
  return lineas.map((x) => ({
    nombre: nombreRuta(x.desde, x.hacia),
    nota: `${num(x.linea.km)} km`,
    ruta: clave(x.desde, x.hacia),
    valores: valores(x),
    total: x.twh,
    decimales: 1,
    maximo,
  }));
}

function tablaHoras() {
  $('tablaTitulo').textContent = `Las 24 horas de ${base.meses[estado.mes]}`;
  $('tablaTexto').textContent =
    'Gigavatios que lleva cada línea en cada hora de un día medio de ese mes, en hora de España. Toca una línea para verla en el mapa.';
  const entra = enCadaPaso(entraPorCable);
  $('tabla').className = 'horas';
  tabla(
    'Línea',
    entra.map((_, h) => ({ texto: h, activa: h === estado.hora })),
    'TWh al día',
    [
      ...filasLineas(sentidos().slice(0, 16), (x) => x.gw),
      {
        nombre: 'Entra por cable en las regiones',
        valores: entra,
        total: suma(entra) / 1000,
        decimales: 1,
        clase: 'suma',
      },
    ],
  );
}

function tablaSemana() {
  const mes = base.meses[estado.mes];
  $('tablaTitulo').textContent =
    `Del ${fecha(0).getUTCDate()} al ${fecha(55).getUTCDate()} de ${mes} de 2015`;
  $('tablaTexto').textContent =
    'Gigavatios medios de cada día en cada línea. Así se ve cómo unas suplen a otras cuando cambia el viento. Toca una línea para verla en el mapa.';
  const porDia = (gw) => Array.from({ length: 7 }, (_, d) => suma(gw.slice(d * 8, d * 8 + 8)) / 8);
  const primero = +base.semanas.fechas[estado.mes].slice(8);
  const entra = porDia(enCadaPaso(entraPorCable));
  const sopla = porDia(enCadaPaso(daElViento));
  const alaSemana = (gw) => suma(gw) * 0.024;
  $('tabla').className = 'semana';
  tabla(
    'Línea',
    Array.from({ length: 7 }, (_, d) => ({
      texto: `${DIAS[(d + 1) % 7].slice(0, 3)} ${primero + d}`,
      activa: d === estado.tramo >> 3,
    })),
    'TWh en la semana',
    [
      ...filasLineas(sentidos().slice(0, 16), (x) => porDia(x.gw)),
      {
        nombre: 'Entra por cable en las regiones',
        valores: entra,
        total: alaSemana(entra),
        decimales: 1,
        clase: 'suma',
      },
      ...(estado.viento
        ? [
            {
              nombre: 'Da el viento en las ocho zonas',
              valores: sopla,
              total: alaSemana(sopla),
              decimales: 1,
            },
          ]
        : []),
    ],
  );
}

// Pinta la tabla y devuelve qué parte del hueco del año queda cubierta.
export function pintaTabla() {
  if (!porHoras() || !actual.red) return tablaMes();
  if (esSemana()) tablaSemana();
  else tablaHoras();
  return 100;
}

// ---------- Copiar y descargar ----------

// Todas las rutas de la vista, no solo las dieciséis que se enseñan.
export function filasParaHoja() {
  const ruta = (desde, hacia) => `${nudo(desde).nombre} a ${nudo(hacia).nombre}`;
  if (porHoras() && actual.red) {
    const columnas = Array.from({ length: pasos() }, (_, p) =>
      esSemana() ? momento(p).replace(' en España', '') : `${p} h`,
    );
    return [
      ['Línea', 'km', ...columnas, 'TWh'],
      ...sentidos().map((x) => [ruta(x.desde, x.hacia), x.linea.km, ...x.gw, x.twh]),
    ];
  }
  return [
    ['Ruta', 'km', 'Pérdida en %', ...base.meses, 'TWh al año'],
    ...actual.envios
      .map((e) => ({ ...e, ...trayecto(e.desde, e.hacia), twh: alAnio(e.gw) }))
      .sort((a, b) => b.twh - a.twh)
      .map((e) => [ruta(e.desde, e.hacia), e.km, e.perdida, ...e.gw, e.twh]),
  ];
}

export function nombreArchivo() {
  const viento = estado.viento ? 'con_viento' : 'sin_viento';
  const mes = base.meses[estado.mes];
  if (esSemana()) return `isoenergias_semana_${base.semanas.fechas[estado.mes]}_${viento}.csv`;
  if (porHoras()) return `isoenergias_horas_${mes}_bateria_${base.baterias[estado.bateria].id}.csv`;
  const parte = String(base.niveles[estado.nivel]).replace('.', '_');
  return `isoenergias_meses_${parte}_por_ciento_${viento}.csv`;
}
