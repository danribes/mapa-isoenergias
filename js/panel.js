// Todo lo que acompaña al mapa: cifras, rutas, origen de la luz, controles y leyenda.

import {
  DESIERTOS,
  PRIMERA_ZONA,
  REGIONES,
  ZONAS,
  actual,
  base,
  clave,
  nudo,
  trayecto,
} from './datos.js';
import {
  DIAS,
  alAnio,
  cuando,
  esSemana,
  estado,
  indice,
  momento,
  paso,
  pasos,
  porHoras,
} from './estado.js';
import { NIVELES_HORA, NIVELES_MES } from './campo.js';
import { $, mayuscula, num, porcentaje, suma } from './util.js';

// Color --o0, --o1... de cada origen, y el orden en que se apilan.
const ORIGENES = [
  'Sol propio',
  'Sol de Europa, África y Arabia',
  'Sol de Australia',
  'Sol de Asia',
  'Sol de América',
  'Baterías propias',
  'Viento',
];
const APILADO = [0, 1, 2, 3, 4, 6, 5];

const cifras = (lista) =>
  lista.map(([valor, texto]) => `<div><b>${valor}</b>${texto}</div>`).join('');

const listaRutas = (rutas) => {
  const maximo = rutas[0]?.gw || 1;
  return rutas
    .map(
      (r) =>
        `<li><button type="button" data-ruta="${r.ruta}" aria-pressed="${estado.ruta === r.ruta}">` +
        `<span>${r.nombre}</span><b>${num(r.gw)} GW</b><i style="width:${(100 * r.gw) / maximo}%"></i></button></li>`,
    )
    .join('');
};

const nombreRuta = (desde, hacia) => `${nudo(desde).nombre} → ${nudo(hacia).nombre}`;

// ---------- Cifras y rutas principales ----------

function panelMes() {
  const { mes } = estado;
  const pide = suma(REGIONES.map((r) => r.hueco[mes]));
  const envios = actual.envios
    .map((e) => ({ desde: e.desde, hacia: e.hacia, gw: e.gw[mes] }))
    .filter((e) => e.gw > 0)
    .sort((a, b) => b.gw - a.gw);
  const total = (lista) => suma(lista.map((e) => e.gw));
  const llega = total(envios);
  const sale = suma(envios.map((e) => e.gw / (1 - trayecto(e.desde, e.hacia).perdida / 100)));
  const delViento = total(envios.filter((e) => e.desde >= PRIMERA_ZONA));
  const delSur = total(envios.filter((e) => nudo(e.desde).lat < 0));
  const cubre = Math.min(100, (100 * llega) / pide);

  const origenes = [
    ...DESIERTOS.map((d, i) => [i, d.nombre]),
    ...ZONAS.map((z, i) => [i + PRIMERA_ZONA, z.nombre]),
  ].map(([i, nombre]) => ({ nombre, gw: total(envios.filter((e) => e.desde === i)) }));
  const primero = origenes.sort((a, b) => b.gw - a.gw)[0];

  $('titulo').textContent =
    mayuscula(base.meses[mes]) +
    (llega ? `. Quien más envía: ${primero.nombre}` : '. Sin desiertos, nada que enviar');
  $('cifras').innerHTML = cifras([
    [`${num(pide)} GW`, 'les faltan a las regiones este mes'],
    [`${cubre > 99.4 ? '100' : num(Math.floor(cubre))} %`, 'de ese hueco queda cubierto'],
    estado.viento
      ? [`${num(llega ? (100 * delViento) / pide : 0)} %`, 'lo pone el viento']
      : [`${num(llega ? (100 * delSur) / llega : 0)} %`, 'llega de los desiertos del sur'],
    [`${num(llega ? 100 * (1 - llega / sale) : 0)} %`, 'se pierde por el camino'],
  ]);
  $('rutas').innerHTML = listaRutas(
    envios.slice(0, 8).map((e) => ({
      ruta: clave(e.desde, e.hacia),
      nombre: nombreRuta(e.desde, e.hacia),
      gw: e.gw,
    })),
  );
}

function panelHoras() {
  const { red } = actual;
  const s = indice();
  const semana = esSemana();
  const nombreMes = base.meses[estado.mes];
  const entra = suma(red.regiones.map((r) => Math.max(0, r.neto[s])));
  const consumo = suma(red.regiones.map((r) => r.consumo[s]));
  const bateria = suma([...red.regiones, ...red.desiertos].map((x) => x.bateria[s]));
  const sopla = semana ? suma(red.viento.map((v) => v.da[s])) : 0;
  const [masGW, masNombre] = red.desiertos
    .map((d, i) => [d.da[s], DESIERTOS[i].nombre])
    .sort((a, b) => b[0] - a[0])[0];

  $('titulo').textContent = semana
    ? mayuscula(momento()).replace(',', ` de ${nombreMes} de 2015,`)
    : `${mayuscula(nombreMes)}, ${momento()}`;

  const tercera =
    semana && estado.viento
      ? [`${num(sopla)} GW`, 'da el viento en las ocho zonas']
      : semana || base.baterias[estado.bateria].horas
        ? [
            `${num(Math.abs(bateria))} GW`,
            bateria < 0 ? 'se guardan en baterías' : 'salen de las baterías',
          ]
        : [`${num(masGW)} GW`, `dan las placas de ${masNombre}, el desierto que más produce ahora`];
  $('cifras').innerHTML = cifras([
    [`${num(entra)} GW`, 'entran por cable en las regiones'],
    [`${num((100 * entra) / consumo)} %`, 'del consumo mundial de esa hora'],
    tercera,
  ]);

  const flujos = red.lineas
    .map((l) => {
      const gw = l.gw[s];
      const [desde, hacia] = gw > 0 ? [l.desde, l.hasta] : [l.hasta, l.desde];
      return { ruta: clave(desde, hacia), nombre: nombreRuta(desde, hacia), gw: Math.abs(gw) };
    })
    .filter((f) => f.gw >= 8)
    .sort((a, b) => b.gw - a.gw);
  $('rutas').innerHTML = listaRutas(flujos.slice(0, 6));
  pintaOrigen();
}

// Barras apiladas: de dónde sale en cada hora la electricidad de una región.
export function pintaOrigen() {
  const semana = esSemana();
  const { origen } = actual.red.regiones[estado.region];
  const clases = semana ? 7 : 6;
  const apilado = APILADO.filter((o) => o < clases);
  const mezcla = (p) => apilado.map((o) => [origen[indice(p) * clases + o], o]);
  const lee = (partes) =>
    partes
      .filter(([pct]) => pct >= 3)
      .sort((a, b) => b[0] - a[0])
      .map(([pct, o]) => `${ORIGENES[o].replace(/^./, (x) => x.toLowerCase())} ${pct}\u00a0%`)
      .join(', ');
  const etiqueta = (p) => {
    if (semana) return p % 8 === 4 ? DIAS[((p >> 3) + 1) % 7].slice(0, 3) : '';
    return p % 3 ? '' : p;
  };

  const grafico = $('origen');
  grafico.style.setProperty('--n', pasos());
  grafico.style.setProperty('--separa', semana ? '0px' : '2px');
  grafico.innerHTML = Array.from({ length: pasos() }, (_, p) => {
    const partes = mezcla(p);
    const texto = lee(partes);
    const barras = partes
      .filter(([pct]) => pct >= 2)
      .map(([pct, o]) => `<i style="height:${pct}%;background:var(--o${o})"></i>`)
      .join('');
    return (
      `<button type="button" data-paso="${p}"${p === paso() ? ' aria-current="true"' : ''} ` +
      `aria-label="${momento(p)}: ${texto}" title="${momento(p)}. ${texto}">${barras}<span>${etiqueta(p)}</span></button>`
    );
  }).join('');
  $('origenTexto').textContent = `${mayuscula(cuando())}: ${lee(mezcla(paso()))}.`;
  $('origenClave').innerHTML = apilado
    .filter((o) => o < 6 || estado.viento)
    .map((o) => `<li><i style="background:var(--o${o})"></i>${ORIGENES[o]}</li>`)
    .join('');
}

export const pintaPanel = () => (porHoras() && actual.red ? panelHoras() : panelMes());

// ---------- Controles y leyenda ----------

// Nombre, valor y barra que mide "ancho" por ciento.
const medida = (nombre, valor, ancho) =>
  `<li><span>${nombre}</span><b>${valor}</b>${ancho ? `<i style="width:${ancho}%"></i>` : ''}</li>`;

function controlesSemana() {
  const { sol, viento } = base.semanas;
  const filas = [
    ['Cable, millones de GW por km', 'cable', 1],
    ['Baterías, horas de consumo', 'horasBateria', 1],
    ['Placas en los desiertos, TW', 'placasTW', 1],
    ['Molinos, GW', 'molinosGW', 0],
    ['Inversión, billones de €', 'inversion', 1],
  ];
  $('compara').innerHTML =
    '<thead><tr><td></td><th scope="col">Solo sol</th><th scope="col">Con viento</th></tr></thead><tbody>' +
    filas
      .map(
        ([nombre, dato, decimales]) =>
          `<tr><th scope="row">${nombre}</th>` +
          `<td class="${estado.viento ? '' : 'activa'}">${num(sol[dato], decimales)}</td>` +
          `<td class="${estado.viento ? 'activa' : ''}">${num(viento[dato], decimales)}</td></tr>`,
      )
      .join('') +
    '</tbody>';
  $('molinos').innerHTML = ZONAS.map((z, i) => [viento.molinos[i], z.nombre])
    .sort((a, b) => b[0] - a[0])
    .map(([gw, n]) => medida(n, `${num(gw)} GW`, gw / 3))
    .join('');
}

function controlesHora() {
  const { horas, cable, lineas, inversion, cubierto } = base.baterias[estado.bateria];
  $('bateria').value = estado.bateria;
  $('bateria').setAttribute('aria-valuetext', `${horas} horas de batería`);
  const titulo = horas
    ? `${num(horas)}${horas === 1 ? ' hora' : ' horas'} de batería`
    : 'Sin baterías';
  $('bateriaTexto').innerHTML =
    `<b>${titulo}.</b> Hacen falta ${num(cable, cable < 10 ? 1 : 0)} millones de GW por km de cable, ` +
    `como ${num(lineas)} líneas de 12 GW. Inversión aproximada: ${num(suma(inversion))} billones de euros, ` +
    `${num(inversion[0], 1)} en cable, ${num(inversion[1], 1)} en placas del desierto y ${num(inversion[2], 1)} en baterías.`;
  $('cubierto').innerHTML = DESIERTOS.map((d, i) => [cubierto[i], d.nombre])
    .filter(([pct]) => pct >= 0.05)
    .sort((a, b) => b[0] - a[0])
    .map(([pct, n]) => medida(n, `${num(pct, 1)} %`, pct * 5))
    .join('');
}

function controlesMes(cubre) {
  const parte = base.niveles[estado.nivel];
  const participa = (i) => (estado.desiertos >> i) & 1;
  const superficie = (d) => d.area * 1e4 * parte; // el área va en millones de km²
  const km2 = suma(DESIERTOS.map((d, i) => (participa(i) ? superficie(d) : 0)));
  $('desiertos').innerHTML = DESIERTOS.map((d, i) => {
    const envia = suma(actual.envios.filter((e) => e.desde === i).map((e) => alAnio(e.gw)));
    return (
      `<label><input type="checkbox" id="desierto${d.id}" data-i="${i}" ${participa(i) ? 'checked' : ''}>` +
      `<span>${d.nombre}<small>${num(superficie(d))} km², ` +
      `${participa(i) ? `${num(envia)} TWh al año` : 'fuera'}</small></span></label>`
    );
  }).join('');
  $('parte').value = estado.nivel;
  $('parte').setAttribute('aria-valuetext', `${porcentaje(parte)} por ciento`);
  $('parteTexto').textContent =
    `El ${porcentaje(parte)} % de cada desierto elegido: ${num(km2)} km² y ${num((km2 * 50) / 1e6, 1)} TW de placas. ` +
    `Se tapa ${cubre > 99.95 ? 'todo lo que falta' : `el ${num(Math.min(99.9, cubre), 1)} % de lo que falta`} en el año.`;
  $('vientoTexto').textContent = estado.viento
    ? 'Con viento: 300 GW en cada una de ocho zonas, lo que los países del mar del Norte quieren tener allí en 2050. Se cuenta la media de cada mes.'
    : 'Sin viento: solo cuentan las placas.';
  $('esteMapa').style.width = `${2 * parte}%`;
  $('esteMapaTexto').innerHTML = `<b>${porcentaje(parte)} %</b>este mapa`;
}

function leyenda() {
  const horas = porHoras();
  $('leyendaTitulo').textContent = horas
    ? '% de su potencia que dan las placas a esa hora'
    : 'kWh al día por cada kW de placas';
  $('leyendaEscala').innerHTML = ['', ...(horas ? NIVELES_HORA : NIVELES_MES)]
    .map((n, k) => `<li style="background:var(--c${k})"><span>${n}</span></li>`)
    .join('');
  const colores =
    estado.viento && estado.vista !== 'hora'
      ? '<i style="background:var(--azul)"></i>Energía del sol. <i style="background:var(--viento)"></i>Energía del viento. '
      : '';
  $('leyendaNotas').innerHTML =
    colores +
    (horas
      ? 'Sombra: noche. Círculo amarillo: el sol está justo encima. Grosor de la flecha: potencia. Trazos: más de 1.500 km bajo el mar.'
      : '<b>A</b> y <b>B</b>: altas y bajas de energía. Grosor de la flecha: potencia enviada. Trazos: más de 1.500 km bajo el mar.');
}

// "cubre" es la parte del hueco del año que queda tapada en la vista por meses.
export function pintaControles(cubre) {
  const { vista } = estado;
  for (const b of $('vistas').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', b.dataset.vista === vista);
  }
  for (const b of $('meses').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', +b.dataset.mes === estado.mes);
  }
  $('tiempo').dataset.vista = vista;
  $('controlesMes').hidden = vista !== 'mes';
  $('controlesHora').hidden = vista !== 'hora';
  $('controlesSemana').hidden = vista !== 'semana';
  $('horas').hidden = $('origenBloque').hidden = !porHoras();
  $('vientoBloque').hidden = vista === 'hora';
  $('viento').checked = estado.viento;
  $('hora').max = pasos() - 1;
  $('hora').value = paso();
  $('hora').setAttribute('aria-valuetext', momento());
  $('horaNombre').textContent = esSemana() ? 'Semana' : 'Hora';
  $('horaTexto').textContent = momento();
  $('region').value = estado.region;
  for (const b of $('barras').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', vista === 'hora' && +b.dataset.bateria === estado.bateria);
  }
  leyenda();
  if (vista === 'semana') controlesSemana();
  else if (vista === 'hora') controlesHora();
  else controlesMes(cubre);
}

// Partes que no cambian y salen de los datos.
export function preparaControles() {
  $('meses').innerHTML = base.meses
    .map(
      (n, i) => `<button type="button" data-mes="${i}" aria-label="${n}">${n.slice(0, 3)}</button>`,
    )
    .join('');
  $('region').innerHTML = REGIONES.map((r, i) => `<option value="${i}">${r.nombre}</option>`).join(
    '',
  );
  const mas = base.baterias[0].cable;
  $('barras').innerHTML = base.baterias
    .map(
      (b, i) =>
        `<li><button type="button" data-bateria="${i}"><span>${b.horas ? `${num(b.horas)} h` : 'Sin baterías'}</span>` +
        `<span class="pista"><i style="width:${(100 * b.cable) / mas}%"></i><b>${num(b.cable, b.cable < 10 ? 1 : 0)}</b></span>` +
        `<span class="euros">${num(suma(b.inversion))} billones €</span></button></li>`,
    )
    .join('');
}
