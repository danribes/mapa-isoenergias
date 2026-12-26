// Ampliar el mapa con dos dedos, o con el gesto de pellizco del panel táctil, sin ampliar la página.
//
// El marco no cambia de tamaño y el mapa crece dentro. Durante el gesto solo se estira el dibujo;
// al soltar se vuelve a dibujar, con las letras a su tamaño y sitio para más nombres.

import { lienzo } from './campo.js';
import { $, limita } from './util.js';

const MAXIMO = 5;
const ANCHO_MAXIMO = 3600; // píxeles: más grande tarda demasiado en dibujarse

const svg = $('mapa');
const marco = $('marco');

let zoom = 1;
let dibujado = 1; // el zoom con el que se hizo el último dibujo
let gesto = null; // el pellizco en marcha: distancia y centro de los dedos en la última medida

export const ampliando = () => gesto !== null;

// Después de cada dibujo: con el mapa ampliado, el marco se queda con la altura del mapa entero.
export function ajustaMarco() {
  dibujado = zoom;
  marco.style.height = zoom > 1 ? `${Math.round(lienzo.alto / zoom)}px` : '';
}

// Amplía dejando quieto en pantalla lo que había en el punto `antes`, que pasa a `ahora`.
function amplia(factor, antes, ahora) {
  const caja = marco.getBoundingClientRect();
  const entero = lienzo.ancho / dibujado;
  const u = (marco.scrollLeft + antes[0] - caja.left) / svg.clientWidth;
  const v = (marco.scrollTop + antes[1] - caja.top) / svg.clientHeight;
  marco.style.height = `${Math.round(lienzo.alto / dibujado)}px`;
  zoom = limita(zoom * factor, 1, Math.max(1, Math.min(MAXIMO, ANCHO_MAXIMO / entero)));
  svg.style.setProperty('--zoom', zoom);
  svg.style.height = `${(lienzo.alto * zoom) / dibujado}px`;
  marco.scrollLeft = u * svg.clientWidth - (ahora[0] - caja.left);
  marco.scrollTop = v * svg.clientHeight - (ahora[1] - caja.top);
}

const mideDedos = ([a, b]) => ({
  distancia: Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
  centro: [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2],
});

export function escuchaZoom({ empieza, redibuja }) {
  const acaba = () => {
    gesto = null;
    if (zoom === dibujado) ajustaMarco();
    else redibuja();
  };

  marco.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 2 || !lienzo) return;
      e.preventDefault();
      if (!gesto) empieza();
      gesto = mideDedos(e.touches);
    },
    { passive: false },
  );
  marco.addEventListener(
    'touchmove',
    (e) => {
      if (!gesto || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const ahora = mideDedos(e.touches);
      amplia(ahora.distancia / gesto.distancia, gesto.centro, ahora.centro);
      gesto = ahora;
    },
    { passive: false },
  );
  for (const fin of ['touchend', 'touchcancel']) {
    marco.addEventListener(fin, (e) => {
      if (gesto && e.touches.length < 2) acaba();
    });
  }

  // El pellizco del panel táctil llega como una rueda con Ctrl.
  let espera = 0;
  marco.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey || !lienzo) return;
      e.preventDefault();
      if (!gesto) empieza();
      gesto = {};
      const punto = [e.clientX, e.clientY];
      amplia(Math.exp(-limita(e.deltaY, -25, 25) / 100), punto, punto);
      clearTimeout(espera);
      espera = setTimeout(acaba, 180);
    },
    { passive: false },
  );
}
