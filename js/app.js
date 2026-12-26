// Arranque de la aplicación, eventos y movimiento del mapa.

import {
  actual,
  base,
  cargaBase,
  cargaEnvios,
  cargaHoras,
  cargaMapa,
  cargaSemana,
  clave,
} from './datos.js';
import {
  enlace,
  esSemana,
  estado,
  horaSolar,
  leeEnlace,
  momento,
  paso,
  pasos,
  porHoras,
} from './estado.js';
import {
  cursor,
  dentro,
  lienzo,
  pintaCampo,
  ponCursor,
  preparaLienzo,
  vaciaCapas,
  valorEn,
} from './campo.js';
import { pintaRed, puntos, trazos } from './red.js';
import { pintaNumeros } from './rotulos.js';
import { pintaControles, pintaOrigen, pintaPanel, preparaControles } from './panel.js';
import { hojaLineas, hojaPuntos, pintaInfra } from './infra.js';
import { filasParaHoja, nombreArchivo, pintaTabla } from './tabla.js';
import { $, num, quieto } from './util.js';
import { ajustaMarco, ampliando, escuchaZoom } from './zoom.js';

const svg = $('mapa');

// ---------- Pintar ----------

function pintaTodo() {
  // Las listas se rehacen enteras: hay que devolver el foco a donde estaba.
  const foco = document.activeElement;
  const id = foco?.id;
  const enOrigen = foco?.closest?.('#origen');
  const ruta = foco?.dataset?.ruta;
  const lista = foco?.closest?.('#rutas, #tabla')?.id;

  pintaPanel();
  pintaControles(pintaTabla());
  pintaInfra();
  if (lienzo) {
    pintaRed();
    const cuando = `${base.meses[estado.mes]}${porHoras() ? `, ${momento()}` : ''}`;
    svg.setAttribute(
      'aria-label',
      `Mapa mundial de energía solar en ${cuando}, con los envíos entre regiones. Los valores están en la tabla de más abajo.`,
    );
  }

  if (id?.startsWith('desierto')) $(id)?.focus({ preventScroll: true });
  if (enOrigen) $('origen').querySelector('[aria-current]')?.focus({ preventScroll: true });
  if (ruta && lista) {
    $(lista).querySelector(`button[data-ruta="${ruta}"]`)?.focus({ preventScroll: true });
  }
  apuntaEnlace();
}

// En pantallas estrechas los meses se desplazan de lado: deja a la vista el elegido.
function centraMes() {
  const tira = $('meses');
  const boton = tira.children[estado.mes];
  tira.scrollLeft = boton.offsetLeft - (tira.clientWidth - boton.offsetWidth) / 2;
}

function dibuja() {
  if (!svg.clientWidth) return; // el mapa no está a la vista
  preparaLienzo();
  ajustaMarco();
  pintaCampo();
  pintaTodo();
  centraMes();
}

// ---------- Cargar lo que pide el estado ----------

let turno = 0; // solo cuenta la última petición

const existe = (ruta) =>
  porHoras()
    ? actual.red.lineas.some((l) =>
        [clave(l.desde, l.hasta), clave(l.hasta, l.desde)].includes(ruta),
      )
    : actual.envios.some((e) => clave(e.desde, e.hacia) === ruta);

async function carga() {
  const mio = ++turno;
  const espera = setTimeout(() => svg.classList.add('cargando'), 120);
  try {
    if (porHoras()) {
      const red = await (esSemana() ? cargaSemana(estado.viento) : cargaHoras(estado.bateria));
      if (mio !== turno) return;
      actual.red = red;
    } else {
      const envios = await cargaEnvios(estado);
      if (mio !== turno) return;
      actual.envios = envios;
      actual.red = null;
    }
  } catch {
    if (mio === turno) {
      $('titulo').textContent =
        'No se han podido cargar los datos. Comprueba la conexión y prueba otra vez.';
    }
    return;
  } finally {
    clearTimeout(espera);
    if (mio === turno) svg.classList.remove('cargando');
  }
  if (estado.ruta && !existe(estado.ruta)) estado.ruta = null;
  pintaTodo();
}

async function ponVista(vista) {
  reproduce(false);
  if (vista === estado.vista) return;
  estado.vista = vista;
  estado.ruta = null;
  await empiezaDeNuevo();
}

// Tras un cambio de vista o un enlace: fuera lo anterior y a cargar.
async function empiezaDeNuevo() {
  actual.red = null;
  ponCursor();
  if (lienzo) {
    vaciaCapas();
    pintaCampo();
  }
  await carga();
}

// ---------- Movimiento ----------

let cuadro = 0;

// Lleva el mapa con suavidad del mes o la hora que se ve a la elegida, por el lado corto.
function desliza(eje, hasta, ciclo, duracion) {
  cancelAnimationFrame(cuadro);
  const desde = cursor[eje];
  let fin = hasta;
  if (fin - desde > ciclo / 2) fin -= ciclo;
  if (desde - fin > ciclo / 2) fin += ciclo;
  if (!lienzo || quieto.matches || fin === desde) {
    cursor[eje] = hasta;
    if (lienzo) pintaCampo();
    pintaTodo();
    return;
  }
  pintaTodo();
  $('capaNumeros').innerHTML = '';
  const inicio = performance.now();
  const avanza = (ahora) => {
    const u = Math.min(1, Math.max(0, (ahora - inicio) / duracion));
    cursor[eje] = u === 1 ? hasta : desde + (fin - desde) * (u * u * (3 - 2 * u));
    pintaCampo();
    if (u < 1) cuadro = requestAnimationFrame(avanza);
    else pintaNumeros();
  };
  cuadro = requestAnimationFrame(avanza);
}

function ponMes(mes) {
  estado.mes = (mes + 12) % 12;
  centraMes();
  if (!porHoras()) {
    desliza('mes', estado.mes, 12, 600);
    return;
  }
  ponCursor();
  if (lienzo) pintaCampo();
  pintaTodo();
}

function ponPaso(p) {
  const n = pasos();
  estado[esSemana() ? 'tramo' : 'hora'] = (p + n) % n;
  desliza('hora', horaSolar(), 24, 420);
}

let reloj = 0;
const ICONO = {
  seguir: '<path d="M3 1l12 7-12 7z"/>',
  parar: '<path d="M2 1h4v14H2zM10 1h4v14h-4z"/>',
};
function reproduce(si) {
  clearInterval(reloj);
  reloj = 0;
  if (si) {
    const avanza = () => (porHoras() ? ponPaso(paso() + 1) : ponMes(estado.mes + 1));
    reloj = setInterval(avanza, porHoras() ? 1000 : 1900);
  }
  const que = { mes: 'el año', hora: 'el día', semana: 'la semana' }[estado.vista];
  $('reproduce').setAttribute('aria-label', si ? 'Parar' : `Ver pasar ${que}`);
  $('reproduce').title = si ? 'Parar' : `Ver pasar ${que}`;
  $('reproduce').innerHTML =
    `<svg width="16" height="16" aria-hidden="true">${si ? ICONO.parar : ICONO.seguir}</svg>`;
}

function marcaRuta(ruta) {
  estado.ruta = estado.ruta === ruta ? null : ruta;
  pintaTodo();
}

// ---------- Secciones y enlaces ----------

const SECCIONES = {
  mapa: 'Mapa de isoenergías',
  conclusiones: 'Conclusiones. Mapa de isoenergías',
  suelo: 'El suelo. Mapa de isoenergías',
  metodo: 'Método. Mapa de isoenergías',
};

const seccionActual = () => {
  const pedida = location.hash.slice(1);
  return SECCIONES[pedida] ? pedida : 'mapa';
};

function muestraSeccion() {
  const seccion = seccionActual();
  for (const nombre of Object.keys(SECCIONES)) $(`seccion-${nombre}`).hidden = nombre !== seccion;
  for (const a of $('secciones').querySelectorAll('a')) {
    if (a.hash === `#${seccion}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.title = SECCIONES[seccion];
  if (seccion !== 'mapa') reproduce(false);
}

const direccion = () => {
  const seccion = seccionActual();
  return location.pathname + enlace() + (seccion === 'mapa' ? '' : `#${seccion}`);
};

// La dirección siempre lleva a lo que se está viendo. Se espera un poco para no escribirla
// en cada paso de un deslizador.
let pendiente = 0;
let consulta = location.search; // la última que se ha leído o escrito
function apuntaEnlace() {
  clearTimeout(pendiente);
  pendiente = setTimeout(() => {
    history.replaceState(null, '', direccion());
    consulta = location.search;
  }, 250);
}

// Tras pulsar un enlace o volver atrás: enseña la sección y, si toca, otra vista del mapa.
function sigueDireccion() {
  muestraSeccion();
  if (!base || location.search === consulta) return;
  clearTimeout(pendiente);
  cancelAnimationFrame(cuadro);
  reproduce(false);
  consulta = location.search;
  leeEnlace(consulta);
  centraMes();
  empiezaDeNuevo();
}

function alMapa() {
  if (location.hash && location.hash !== '#mapa') location.hash = 'mapa';
  scrollTo({ top: 0, behavior: quieto.matches ? 'auto' : 'smooth' });
}

// ---------- Compartir, copiar, descargar e instalar ----------

let apagaAviso = 0;
function avisa(texto) {
  clearTimeout(apagaAviso);
  $('aviso').textContent = texto;
  $('aviso').classList.add('visible');
  apagaAviso = setTimeout(() => $('aviso').classList.remove('visible'), 4000);
}

async function comparte() {
  const url = location.origin + direccion();
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: document.title, url });
    } catch {
      // Se ha cerrado el menú de compartir: no hay nada que hacer.
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    avisa('Enlace copiado. Abre esta misma vista.');
  } catch {
    history.replaceState(null, '', url);
    avisa('El navegador no deja copiar. El enlace está en la barra de direcciones.');
  }
}

// Números con coma decimal, como los espera una hoja de cálculo en español.
const comoTexto = (x) => (typeof x === 'number' ? String(+x.toFixed(2)).replace('.', ',') : x);

const HOJAS = {
  envios: () => ({ nombre: nombreArchivo(), filas: filasParaHoja() }),
  puntos: hojaPuntos,
  lineas: hojaLineas,
};

async function copiaTabla(cual) {
  const texto = HOJAS[cual]()
    .filas.map((fila) => fila.map(comoTexto).join('\t'))
    .join('\n');
  try {
    await navigator.clipboard.writeText(texto);
    avisa('Tabla copiada. Pégala en una hoja de cálculo.');
  } catch {
    avisa('El navegador no deja copiar. Prueba con Descargar CSV.');
  }
}

function descargaTabla(cual) {
  const { nombre, filas } = HOJAS[cual]();
  const texto = filas.map((fila) => fila.map(comoTexto).join(';')).join('\r\n');
  // La marca inicial hace que Excel lea bien los acentos.
  const url = URL.createObjectURL(
    new Blob([`\ufeff${texto}\r\n`], { type: 'text/csv;charset=utf-8' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// El navegador avisa cuando la aplicación se puede instalar.
let instalador = null;
addEventListener('beforeinstallprompt', (e) => {
  // En pantallas pequeñas no hay sitio para el botón y se deja el aviso del navegador.
  if (matchMedia('(max-width: 560px)').matches) return;
  e.preventDefault();
  instalador = e;
  $('instala').hidden = false;
});
addEventListener('appinstalled', () => ($('instala').hidden = true));

// ---------- Nota al señalar el mapa ----------

function bajoElPuntero(e) {
  const marco = svg.getBoundingClientRect();
  const p = [e.clientX - marco.left, e.clientY - marco.top];
  const punto = puntos.find((n) => Math.hypot(n.p[0] - p[0], n.p[1] - p[1]) < n.r + 5);
  if (punto) return { texto: punto.texto };

  let cerca = null;
  let minimo = 9;
  for (const trazo of trazos) {
    for (const q of trazo.curva) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < minimo) {
        minimo = d;
        cerca = trazo;
      }
    }
  }
  if (cerca) return cerca;
  if (!dentro(p)) return null;

  const valor = valorEn(p);
  if (!porHoras()) return { texto: `${num(valor, 1)} kWh al día por kW de placas` };
  return {
    texto: valor < 0.01 ? 'De noche' : `Las placas dan el ${num(100 * valor)} % de su potencia`,
  };
}

const escondeNota = () => ($('nota').style.display = 'none');

function muestraNota(e) {
  const algo = lienzo && bajoElPuntero(e);
  if (!algo) {
    escondeNota();
    return null;
  }
  const nota = $('nota');
  nota.textContent = algo.texto;
  nota.style.display = 'block';
  const { offsetWidth: ancho, offsetHeight: alto } = nota;
  const abajo = e.clientY + alto + 24 <= innerHeight;
  nota.style.left = `${Math.max(6, Math.min(innerWidth - ancho - 6, e.clientX + 14))}px`;
  nota.style.top = `${abajo ? e.clientY + 16 : e.clientY - alto - 12}px`;
  svg.style.cursor = algo.ruta ? 'pointer' : 'default';
  return algo;
}

// ---------- Eventos ----------

const alPulsar = (id, selector, hace) =>
  $(id).addEventListener('click', (e) => {
    const elemento = e.target.closest(selector);
    if (elemento) hace(elemento);
  });

function escucha() {
  alPulsar('vistas', 'button', (b) => ponVista(b.dataset.vista));
  $('viento').addEventListener('change', (e) => {
    estado.viento = e.target.checked;
    carga();
  });
  $('reproduce').addEventListener('click', () => reproduce(!reloj));
  alPulsar('meses', 'button', (b) => {
    if (!porHoras()) reproduce(false);
    ponMes(+b.dataset.mes);
  });
  $('hora').addEventListener('input', (e) => {
    reproduce(false);
    ponPaso(+e.target.value);
  });
  alPulsar('origen', 'button', (b) => {
    reproduce(false);
    ponPaso(+b.dataset.paso);
  });
  $('region').addEventListener('change', (e) => {
    estado.region = +e.target.value;
    pintaOrigen();
    apuntaEnlace();
  });

  $('bateria').addEventListener('input', (e) => {
    estado.bateria = +e.target.value;
    carga();
  });
  $('parte').addEventListener('input', (e) => {
    estado.nivel = +e.target.value;
    carga();
  });
  $('desiertos').addEventListener('change', (e) => {
    estado.desiertos ^= 1 << +e.target.dataset.i;
    carga();
  });
  alPulsar('grupos', 'button', (b) => {
    estado.desiertos = +b.dataset.desiertos;
    carga();
  });
  alPulsar('barras', 'button', async (b) => {
    estado.bateria = +b.dataset.bateria;
    alMapa();
    if (estado.vista === 'hora') await carga();
    else await ponVista('hora');
  });

  alPulsar('rutas', 'button', (b) => marcaRuta(b.dataset.ruta));
  alPulsar('tabla', '[data-ruta]', (f) => {
    marcaRuta(f.dataset.ruta);
    if (estado.ruta) alMapa();
  });
  alPulsar('seccion-mapa', '[data-copia]', (b) => copiaTabla(b.dataset.copia));
  alPulsar('seccion-mapa', '[data-descarga]', (b) => descargaTabla(b.dataset.descarga));
  $('comparte').addEventListener('click', comparte);
  $('instala').addEventListener('click', async () => {
    instalador.prompt();
    await instalador.userChoice;
    instalador = null;
    $('instala').hidden = true;
  });

  // Enlaces de las conclusiones: abren el mapa en la vista de la que hablan.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-ver]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    history.pushState(null, '', a.href);
    sigueDireccion();
    scrollTo(0, 0);
  });

  svg.addEventListener('pointermove', muestraNota);
  svg.addEventListener('pointerleave', escondeNota);
  addEventListener('scroll', escondeNota, { passive: true });
  svg.addEventListener('click', (e) => {
    const algo = muestraNota(e);
    if (algo?.ruta) marcaRuta(algo.ruta);
    else if (algo && estado.ruta) marcaRuta(estado.ruta);
  });

  escuchaZoom({
    empieza() {
      reproduce(false);
      escondeNota();
    },
    redibuja: dibuja,
  });

  const marco = $('marco');
  marco.addEventListener('scroll', escondeNota, { passive: true });
  new ResizeObserver(() => {
    if (!svg.clientWidth || ampliando()) return;
    if (!lienzo) {
      dibuja();
      // En pantallas estrechas el mapa se desplaza de lado: empieza en Europa y África.
      marco.scrollLeft = (marco.scrollWidth - marco.clientWidth) * 0.52;
    } else if (Math.abs(svg.clientWidth - lienzo.ancho) > 1) dibuja();
  }).observe(marco);
}

// ---------- Arranque ----------

async function arranca() {
  muestraSeccion();
  addEventListener('popstate', sigueDireccion);
  addEventListener('hashchange', () => {
    sigueDireccion();
    scrollTo(0, 0);
  });
  try {
    await Promise.all([cargaBase(), cargaMapa()]);
  } catch {
    svg.innerHTML =
      '<text x="24" y="60">No se ha podido cargar el mapa. Comprueba la conexión y recarga la página.</text>';
    return;
  }
  preparaControles();
  leeEnlace(location.search);
  ponCursor();
  reproduce(false);
  await carga();
  escucha();
}

arranca();

// Guarda una copia para poder abrir la aplicación sin conexión.
if ('serviceWorker' in navigator && isSecureContext) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
