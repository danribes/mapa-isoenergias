// Lo que va encima del mapa: desiertos, regiones, zonas de viento y las flechas entre ellos.

import {
  DESIERTOS,
  PRIMERA_REGION,
  PRIMERA_ZONA,
  REGIONES,
  ZONAS,
  actual,
  base,
  clave,
  nudo,
  trayecto,
} from './datos.js';
import { cuando, esSemana, estado, indice, porHoras } from './estado.js';
import { lienzo } from './campo.js';
import { letra, pintaNumeros, reservaPunto, rotulo, vaciaRotulos } from './rotulos.js';
import { $, num, porcentaje, suma } from './util.js';

const { d3 } = window;

// Lo que se puede señalar con el ratón o el dedo, con su texto.
export let puntos = [];
export let trazos = [];

const distancia = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const esZona = (i) => i >= PRIMERA_ZONA;
const participa = (i) => (estado.desiertos >> i) & 1;

// Resultado general de la vista por horas o de la semana: placas y molinos que instala.
export const instalado = () =>
  esSemana() ? base.semanas[estado.viento ? 'viento' : 'sol'] : base.baterias[estado.bateria];

// ---------- Dibujos ----------

function flecha({ desde, hacia, A, B, radioA, radioB, grosor, mar, deViento, texto }) {
  const cual = clave(desde, hacia);
  const color = deViento ? 'var(--viento)' : 'var(--azul)';
  const a = nudo(desde);
  const b = nudo(hacia);
  const arco = d3.geoInterpolate([a.lon, a.lat], [b.lon, b.lat]);
  const curva = d3
    .range(0, 1.0001, 1 / 60)
    .map((u) => lienzo.proyeccion(arco(u)))
    .filter((p) => distancia(p, A) > radioA && distancia(p, B) > radioB + 2);
  if (curva.length < 3) return '';
  trazos.push({ ruta: cual, curva, texto });

  const largo = 5 * lienzo.escala + grosor * 1.25; // de la punta
  const fin = curva[curva.length - 1];
  const atras = curva.findLast((p) => distancia(p, fin) >= largo) || curva[0];
  const giro = Math.atan2(fin[1] - atras[1], fin[0] - atras[0]);
  const enPunta = (l, s) =>
    `${(fin[0] + Math.cos(giro) * l - Math.sin(giro) * s).toFixed(1)} ` +
    `${(fin[1] + Math.sin(giro) * l + Math.cos(giro) * s).toFixed(1)}`;
  const punta = `M${enPunta(0, 0)}L${enPunta(-largo, largo * 0.62)}L${enPunta(-largo, -largo * 0.62)}Z`;

  // El trazo se corta donde el arco sale por un lado del mapa y entra por el otro.
  const cuerpo = curva.filter((p) => distancia(p, fin) >= largo * 0.8);
  const d = cuerpo
    .map((p, n) => {
      const sigue = n && Math.abs(p[0] - cuerpo[n - 1][0]) < lienzo.ancho / 3;
      return `${sigue ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    })
    .join('');
  const guiones =
    mar > 1500
      ? ` stroke-dasharray="${(grosor * 1.5 + 5).toFixed(1)} ${(grosor * 0.45 + 3).toFixed(1)}"`
      : '';
  return (
    `<g opacity="${estado.ruta && estado.ruta !== cual ? 0.13 : 1}">` +
    `<path class="ruta" d="${d}" stroke="var(--casco)" stroke-width="${(grosor + 2.6).toFixed(1)}"/>` +
    `<path d="${punta}" fill="${color}" stroke="var(--casco)" stroke-width="2.4" paint-order="stroke"/>` +
    `<path class="ruta" d="${d}" stroke="${color}" stroke-width="${grosor.toFixed(1)}"${guiones}/></g>`
  );
}

const vacio = ([x, y], color) =>
  `<circle cx="${x}" cy="${y}" r="4" fill="var(--mar)" stroke="${color}" stroke-width="1.6"/>`;

const dibujaDesierto = ([x, y], r, activo) =>
  activo
    ? `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--azul)" stroke="var(--casco)" stroke-width="2"/>` +
      `<circle cx="${x}" cy="${y}" r="${r * 0.42}" fill="var(--sol)"/>`
    : vacio([x, y], 'var(--tinta2)');

const dibujaMolino = ([x, y], r, activo) =>
  activo
    ? `<g transform="translate(${x} ${y})"><circle r="${r}" fill="var(--o6)" stroke="var(--casco)" stroke-width="2"/>` +
      `<g stroke="#fff" stroke-width="${(r * 0.2).toFixed(1)}" stroke-linecap="round">` +
      `<path d="M0 0V${-r * 0.7}M0 0L${r * 0.61} ${r * 0.35}M0 0L${-r * 0.61} ${r * 0.35}"/></g></g>`
    : vacio([x, y], 'var(--o6)');

const dibujaRegion = ([x, y], r, faltaEnergia) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--casco)" ` +
  `stroke="${faltaEnergia ? 'var(--falta)' : 'var(--tinta)'}" stroke-width="${faltaEnergia ? 3.5 : 2}"/>`;

// Se colocan primero los textos con más peso, que así eligen sitio.
const porPeso = (textos) =>
  textos
    .sort((a, b) => b.peso - a.peso)
    .map((t) => rotulo(t.p, t.r, t.nombre, t.detalle, t.obligatorio))
    .join('');

const submarino = (km) => (km > 200 ? `\n${num(km)} km bajo el mar` : '');

// ---------- Vista por meses ----------

function pintaMes() {
  const { proyeccion, escala } = lienzo;
  const { mes, viento } = estado;
  const nombreMes = base.meses[mes];
  const { envios } = actual;
  const sale = (i) => suma(envios.filter((e) => e.desde === i).map((e) => e.gw[mes]));
  const llega = (i) => suma(envios.filter((e) => e.hacia === i).map((e) => e.gw[mes]));
  const enMapa = (d) => proyeccion([d.lon, d.lat]);

  const envia = DESIERTOS.map((_, i) => sale(i));
  const sopla = ZONAS.map((_, i) => (viento ? sale(i + PRIMERA_ZONA) : 0));
  const falta = REGIONES.map((r, i) => r.hueco[mes] - llega(i + PRIMERA_REGION));

  const pd = DESIERTOS.map(enMapa);
  const pr = REGIONES.map(enMapa);
  const pz = ZONAS.map(enMapa);
  const rd = envia.map((gw) => (6 + Math.sqrt(gw) / 5) * escala);
  const rr = REGIONES.map((r) => (3.6 + Math.sqrt(r.hueco[mes]) / 4) * escala);
  const rz = sopla.map((gw) => (8 + Math.sqrt(gw) / 6) * escala);

  DESIERTOS.forEach((d, i) => {
    reservaPunto(pd[i], rd[i]);
    const texto = participa(i)
      ? `${d.nombre}\nEnvía ${num(envia[i])} GW en ${nombreMes}\n${num(d.energia[mes], 1)} kWh al día por kW de placas`
      : `${d.nombre}\nFuera del reparto`;
    puntos.push({ p: pd[i], r: rd[i], texto });
  });
  if (viento) {
    ZONAS.forEach((z, i) => {
      reservaPunto(pz[i], rz[i]);
      const texto =
        `${z.nombre}\nSopla al ${z.rendimiento[mes]} % de media en ${nombreMes}\n` +
        `Envía ${num(sopla[i])} de los ${num(3 * z.rendimiento[mes])} GW que da`;
      puntos.push({ p: pz[i], r: rz[i], texto });
    });
  }
  REGIONES.forEach((r, i) => {
    reservaPunto(pr[i], rr[i]);
    const queda = Math.max(0, falta[i]);
    const texto =
      `${r.nombre}\nConsume ${num(r.consumo[mes])} GW, le faltan ${num(r.hueco[mes])}\n` +
      (queda > 3 ? `Quedan ${num(queda)} GW sin cubrir` : 'Queda cubierta');
    puntos.push({ p: pr[i], r: rr[i], texto });
  });

  $('capaRutas').innerHTML = envios
    .filter((e) => e.gw[mes] >= 2)
    .sort((a, b) => b.gw[mes] - a.gw[mes])
    .map((e) => {
      const gw = e.gw[mes];
      const { km, mar, perdida } = trayecto(e.desde, e.hacia);
      const deViento = esZona(e.desde);
      const i = deViento ? e.desde - PRIMERA_ZONA : e.desde;
      const j = e.hacia - PRIMERA_REGION;
      return flecha({
        desde: e.desde,
        hacia: e.hacia,
        A: deViento ? pz[i] : pd[i],
        B: pr[j],
        radioA: deViento ? rz[i] : rd[i],
        radioB: rr[j],
        grosor: (1.3 + Math.sqrt(gw) * 0.4) * escala,
        mar,
        deViento,
        texto:
          `${nudo(e.desde).nombre} → ${nudo(e.hacia).nombre}\n${num(gw)} GW en ${nombreMes}\n` +
          `${num(km)} km, se pierde el ${perdida} %${submarino(mar)}`,
      });
    })
    .join('');

  $('capaPuntos').innerHTML =
    pr.map((p, i) => dibujaRegion(p, rr[i], falta[i] > 3)).join('') +
    pd.map((p, i) => dibujaDesierto(p, rd[i], participa(i))).join('') +
    (viento ? pz.map((p, i) => dibujaMolino(p, rz[i], true)).join('') : '');

  const letras = base.altasBajas[mes]
    .map(([cual, lon, lat, valor]) => letra(proyeccion([lon, lat]), cual, num(valor, 1)))
    .join('');
  const textos = [
    ...DESIERTOS.map((d, i) => ({
      peso: envia[i] + 60,
      p: pd[i],
      r: rd[i],
      nombre: d.nombre,
      detalle: participa(i) && envia[i] >= 10 ? `envía ${num(envia[i])} GW` : '',
      obligatorio: true,
    })),
    ...(viento ? ZONAS : []).map((z, i) => ({
      peso: sopla[i] + 50,
      p: pz[i],
      r: rz[i],
      nombre: z.nombre,
      detalle: sopla[i] >= 10 ? `envía ${num(sopla[i])} GW` : '',
    })),
    ...REGIONES.map((r, i) => ({
      peso: r.hueco[mes],
      p: pr[i],
      r: rr[i],
      nombre: r.nombre,
      detalle:
        falta[i] > 3
          ? `sin cubrir ${num(falta[i])} GW`
          : r.hueco[mes] >= 60
            ? `faltan ${num(r.hueco[mes])} GW`
            : '',
    })),
  ];
  $('capaTextos').innerHTML = letras + porPeso(textos);
}

// ---------- Vista por horas y semana real ----------

function pintaHoras() {
  const { proyeccion, escala } = lienzo;
  const { red } = actual;
  const s = indice();
  const semana = esSemana();
  const { cubierto, molinos = [] } = instalado();

  const da = red.desiertos.map((d) => d.da[s]);
  const neto = red.regiones.map((r) => r.neto[s]);
  const sopla = semana ? red.viento.map((v) => v.da[s]) : [];
  const conPlacas = cubierto.map((pct) => pct >= 0.05);
  const conMolinos = molinos.map((gw) => gw >= 5);

  const pos = [...DESIERTOS, ...REGIONES, ...(semana ? ZONAS : [])].map((d) =>
    proyeccion([d.lon, d.lat]),
  );
  const radio = [
    ...da.map((gw, i) => (conPlacas[i] ? 6 + Math.sqrt(gw) / 9 : 6) * escala),
    ...neto.map((gw) => (3.6 + Math.sqrt(Math.abs(gw)) / 8) * escala),
    ...sopla.map((gw, i) => (conMolinos[i] ? 8 + Math.sqrt(gw) / 5 : 4) * escala),
  ];

  const bateria = (gw) => {
    if (Math.abs(gw) < 5) return '';
    return gw > 0 ? `\n${num(gw)} GW salen de baterías` : `\n${num(-gw)} GW se guardan en baterías`;
  };
  const textoDe = (i) => {
    const { nombre } = nudo(i);
    if (esZona(i)) {
      const z = i - PRIMERA_ZONA;
      return conMolinos[z]
        ? `${nombre}\nDa ${num(sopla[z])} de ${num(molinos[z])} GW instalados`
        : `${nombre}\nSin molinos en este caso`;
    }
    if (i < PRIMERA_REGION) {
      return conPlacas[i]
        ? `${nombre}\nSus placas dan ${num(da[i])} GW${bateria(red.desiertos[i].bateria[s])}\n` +
            `Placas en el ${porcentaje(cubierto[i])} % del desierto`
        : `${nombre}\nSin placas en este caso`;
    }
    const r = red.regiones[i - PRIMERA_REGION];
    const gw = r.neto[s];
    return (
      `${nombre}\nConsume ${num(r.consumo[s])} GW\n` +
      `${gw >= 0 ? 'Recibe' : 'Envía'} ${num(Math.abs(gw))} GW${bateria(r.bateria[s])}`
    );
  };
  pos.forEach((p, i) => {
    reservaPunto(p, radio[i]);
    puntos.push({ p, r: radio[i], texto: textoDe(i) });
  });

  $('capaRutas').innerHTML = red.lineas
    .map((l) => {
      const gw = l.gw[s];
      return gw > 0
        ? { l, gw, desde: l.desde, hacia: l.hasta }
        : { l, gw: -gw, desde: l.hasta, hacia: l.desde };
    })
    .filter((x) => x.gw >= 8)
    .sort((a, b) => b.gw - a.gw)
    .map(({ l, gw, desde, hacia }) =>
      flecha({
        desde,
        hacia,
        A: pos[desde],
        B: pos[hacia],
        radioA: radio[desde],
        radioB: radio[hacia],
        grosor: (1.2 + Math.sqrt(gw) * 0.2) * escala,
        mar: l.mar,
        deViento: esZona(desde) && sopla[desde - PRIMERA_ZONA] > gw * 0.3,
        texto:
          `${nudo(desde).nombre} → ${nudo(hacia).nombre}\n${num(gw)} GW ${cuando()}\n` +
          `${num(l.km)} km de cable para ${num(l.capacidad)} GW${submarino(l.mar)}`,
      }),
    )
    .join('');

  $('capaPuntos').innerHTML = pos
    .map((p, i) => {
      if (esZona(i)) return dibujaMolino(p, radio[i], conMolinos[i - PRIMERA_ZONA]);
      return i < PRIMERA_REGION
        ? dibujaDesierto(p, radio[i], conPlacas[i])
        : dibujaRegion(p, radio[i]);
    })
    .join('');

  const textos = pos.map((p, i) => {
    const comun = { p, r: radio[i], nombre: nudo(i).nombre };
    if (esZona(i)) {
      const gw = sopla[i - PRIMERA_ZONA];
      return {
        ...comun,
        peso: conMolinos[i - PRIMERA_ZONA] ? gw * 2 + 40 : -2,
        detalle: gw >= 5 ? `da ${num(gw)} GW` : '',
      };
    }
    if (i < PRIMERA_REGION) {
      return {
        ...comun,
        peso: da[i] + (conPlacas[i] ? 90 : -1),
        detalle: da[i] >= 20 ? `da ${num(da[i])} GW` : '',
        obligatorio: conPlacas[i],
      };
    }
    const gw = neto[i - PRIMERA_REGION];
    return {
      ...comun,
      peso: Math.abs(gw),
      detalle: Math.abs(gw) >= 60 ? `${gw > 0 ? 'recibe' : 'envía'} ${num(Math.abs(gw))} GW` : '',
    };
  });
  $('capaTextos').innerHTML = porPeso(textos);
}

export function pintaRed() {
  vaciaRotulos();
  puntos = [];
  trazos = [];
  if (porHoras() && actual.red) pintaHoras();
  else pintaMes();
  pintaNumeros();
}
