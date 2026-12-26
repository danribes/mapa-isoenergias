// Lo que la persona ha elegido, su traducción a tiempo y su enlace para compartir.

import { DESIERTOS, REGIONES, TODOS, base, clave, nudo, nudoPorId } from './datos.js';
import { DIAS_MES } from './util.js';

const INICIAL = {
  vista: 'mes', // 'mes', 'hora' o 'semana'
  mes: 11, // de 0 a 11
  viento: true,
  nivel: 3, // posición en base.niveles: qué parte de cada desierto se cubre
  desiertos: TODOS, // un bit por desierto
  hora: 1, // hora de España, de 0 a 23
  bateria: 0, // posición en base.baterias
  region: 0, // región del gráfico de origen de la luz
  tramo: 0, // tramo de tres horas dentro de la semana, de 0 a 55
  ruta: null, // ruta marcada, 'desde.hacia'
};
export const estado = { ...INICIAL };

export const porHoras = () => estado.vista !== 'mes';
export const esSemana = () => estado.vista === 'semana';

// ---------- Tiempo ----------

export const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// Horas que España va por delante de la hora universal.
const adelanto = () => (estado.mes > 2 && estado.mes < 10 ? 2 : 1);
const universal = (hora) => (hora - adelanto() + 24) % 24;

export const pasos = () => (esSemana() ? 56 : 24);
export const paso = () => (esSemana() ? estado.tramo : estado.hora);

// Posición de un paso dentro de las series de los archivos.
export const indice = (p = paso()) =>
  esSemana() ? estado.mes * 56 + p : estado.mes * 24 + universal(p);

// Hora universal con la que se dibujan el sol y la noche.
export const horaSolar = () => (esSemana() ? (estado.tramo % 8) * 3 + 1.5 : universal(estado.hora));

export function fecha(p = estado.tramo) {
  const [anio, mes, dia] = base.semanas.fechas[estado.mes].split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia, p * 3 + adelanto()));
}

export function momento(p = paso()) {
  if (!esSemana()) return `${p}:00 en España`;
  const f = fecha(p);
  return `${DIAS[f.getUTCDay()]} ${f.getUTCDate()}, ${f.getUTCHours()}:00 en España`;
}
export const cuando = () => (esSemana() ? 'el ' : 'a las ') + momento();

// TWh que suman al año los GW medios de los doce meses.
export const alAnio = (gw) => gw.reduce((total, x, mes) => total + DIAS_MES[mes] * x, 0) * 0.024;

// ---------- Enlace que abre la misma vista ----------

const VISTAS = { mes: 'meses', hora: 'horas', semana: 'semana' };

export function enlace() {
  const q = new URLSearchParams();
  const pon = (nombre, valor, inicial) => {
    if (valor !== inicial) q.set(nombre, valor);
  };
  pon('vista', VISTAS[estado.vista], VISTAS.mes);
  pon('mes', estado.mes + 1, INICIAL.mes + 1);
  if (estado.vista !== 'hora') pon('viento', estado.viento ? 'si' : 'no', 'si');
  if (estado.vista === 'mes') {
    pon('pct', base.niveles[estado.nivel], base.niveles[INICIAL.nivel]);
    const elegidos = DESIERTOS.filter((_, i) => (estado.desiertos >> i) & 1);
    pon(
      'desiertos',
      elegidos.map((d) => d.id).join('.') || 'ninguno',
      DESIERTOS.map((d) => d.id).join('.'),
    );
  } else {
    if (esSemana()) pon('tramo', estado.tramo, INICIAL.tramo);
    else {
      pon('hora', estado.hora, INICIAL.hora);
      pon('bateria', base.baterias[estado.bateria].id, base.baterias[INICIAL.bateria].id);
    }
    pon('region', REGIONES[estado.region].id, REGIONES[INICIAL.region].id);
  }
  if (estado.ruta) {
    const [desde, hacia] = estado.ruta.split('.').map(Number);
    q.set('ruta', `${nudo(desde).id}-${nudo(hacia).id}`);
  }
  const texto = q.toString();
  return texto ? `?${texto}` : '';
}

// Lo que falte o no se entienda se queda en su valor inicial.
export function leeEnlace(consulta) {
  Object.assign(estado, INICIAL);
  const q = new URLSearchParams(consulta);
  const entero = (nombre, min, max, pon) => {
    const n = q.get(nombre) ? Number(q.get(nombre)) : NaN;
    if (Number.isInteger(n) && n >= min && n <= max) pon(n);
  };
  const deLista = (nombre, lista, pon) => {
    const i = lista.map(String).indexOf(q.get(nombre));
    if (i >= 0) pon(i);
  };
  deLista('vista', Object.values(VISTAS), (i) => (estado.vista = Object.keys(VISTAS)[i]));
  deLista('viento', ['no', 'si'], (i) => (estado.viento = i === 1));
  deLista('pct', base.niveles, (i) => (estado.nivel = i));
  deLista(
    'bateria',
    base.baterias.map((b) => b.id),
    (i) => (estado.bateria = i),
  );
  deLista(
    'region',
    REGIONES.map((r) => r.id),
    (i) => (estado.region = i),
  );
  entero('mes', 1, 12, (n) => (estado.mes = n - 1));
  entero('hora', 0, 23, (n) => (estado.hora = n));
  entero('tramo', 0, 55, (n) => (estado.tramo = n));
  if (q.has('desiertos')) {
    const ids = q.get('desiertos').split('.');
    const mascara = DESIERTOS.reduce((m, d, i) => m | (ids.includes(d.id) ? 1 << i : 0), 0);
    if (mascara || q.get('desiertos') === 'ninguno') estado.desiertos = mascara;
  }
  if (q.has('ruta')) {
    const [desde, hacia] = q.get('ruta').split('-').map(nudoPorId);
    if (desde >= 0 && hacia >= 0) estado.ruta = clave(desde, hacia);
  }
}
