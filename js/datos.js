// Lee los archivos de la carpeta datos/ y los deja con nombres legibles.
//
// Los puntos del mapa llevan una numeración seguida:
//   0 a 7    desiertos
//   8 a 21   regiones de consumo
//   22 a 29  zonas de viento

const CARPETA = new URL('../datos/', import.meta.url);

export const PRIMERA_REGION = 8;
export const PRIMERA_ZONA = 22;
export const TODOS = 255; // los ocho desiertos, un bit para cada uno

export let base; // supuestos y resultados generales
export let DESIERTOS;
export let REGIONES;
export let ZONAS;
export let campo; // energía solar de cada mes en una rejilla de 2 grados
export let tierra; // contornos de los continentes

// Lo que se está viendo: envíos del mes, o la red hora a hora.
export const actual = { envios: [], red: null };

async function lee(archivo) {
  const respuesta = await fetch(new URL(archivo, CARPETA));
  if (!respuesta.ok) throw new Error(`${archivo}: error ${respuesta.status}`);
  return respuesta.json();
}

// Cada archivo se pide una sola vez. Si falla, se podrá volver a pedir.
const pedidos = new Map();
function unaVez(archivo, prepara = (x) => x) {
  if (!pedidos.has(archivo)) {
    const pedido = lee(archivo).then(prepara);
    pedidos.set(archivo, pedido);
    pedido.catch(() => pedidos.delete(archivo));
  }
  return pedidos.get(archivo);
}

const envio = ([desde, region, ...gw]) => ({ desde, hacia: region + PRIMERA_REGION, gw });

export async function cargaBase() {
  base = await lee('base.json');
  DESIERTOS = base.desiertos;
  REGIONES = base.regiones;
  ZONAS = base.zonas;
  base.envios.sol = base.envios.sol.map(envio);
  base.envios.viento = base.envios.viento.map(envio);
}

export async function cargaMapa() {
  const [meses, contornos] = await Promise.all([lee('campo.json'), lee('tierra.json')]);
  campo = meses.map((mes) => Uint8Array.from(atob(mes.y), (c) => c.charCodeAt(0)));
  tierra = { type: 'FeatureCollection', features: contornos };
}

export const nudo = (i) =>
  i < PRIMERA_REGION
    ? DESIERTOS[i]
    : i < PRIMERA_ZONA
      ? REGIONES[i - PRIMERA_REGION]
      : ZONAS[i - PRIMERA_ZONA];

export const NUDOS = 30;
export const nudoPorId = (id) => {
  for (let i = 0; i < NUDOS; i++) if (nudo(i).id === id) return i;
  return -1;
};

export const clave = (desde, hacia) => `${desde}.${hacia}`;

// Kilómetros de cable, kilómetros de mar y porcentaje que se pierde entre un origen y una región.
export function trayecto(desde, hacia) {
  const fila = desde < PRIMERA_REGION ? desde : desde - PRIMERA_ZONA + PRIMERA_REGION;
  const region = hacia - PRIMERA_REGION;
  return {
    km: base.km[fila][region],
    mar: base.mar[fila][region],
    perdida: base.perdidas[fila][region],
  };
}

// Reparto por meses para un porcentaje de desierto cubierto y un grupo de desiertos.
export async function cargaEnvios({ nivel, desiertos, viento }) {
  if (!desiertos && !viento) return [];
  const tipo = viento ? 'viento' : 'sol';
  const parte = base.niveles[nivel];
  if (parte === 1 && desiertos === TODOS) return base.envios[tipo];
  const casos = await unaVez(`envios-${tipo}-${String(parte).replace('.', '_')}.json`);
  return casos.find((caso) => caso.m === desiertos).f.map(envio);
}

// Red en malla con su flujo en cada paso de tiempo.
function preparaRed(filas) {
  const de = (tipo) => filas.filter((f) => f.t === tipo);
  return {
    lineas: de('arco').map((f) => ({
      desde: f.i,
      hasta: f.j,
      km: f.km,
      mar: f.mar,
      capacidad: f.cap,
      gw: f.v, // positivo de "desde" a "hasta", negativo al revés
    })),
    desiertos: de('desierto').map((f) => ({ da: f.v, bateria: f.b })),
    regiones: de('region').map((f) => ({ neto: f.v, bateria: f.b, consumo: f.d, origen: f.o })),
    viento: de('viento').map((f) => ({ da: f.v })),
  };
}
export const cargaHoras = (bateria) =>
  unaVez(`horas-${base.baterias[bateria].id}.json`, preparaRed);
export const cargaSemana = (viento) =>
  unaVez(`semana-${viento ? 'viento' : 'sol'}.json`, preparaRed);
