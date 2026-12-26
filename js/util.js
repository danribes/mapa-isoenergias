// Utilidades pequeñas que usa toda la aplicación.

export const $ = (id) => document.getElementById(id);

export const suma = (lista) => lista.reduce((total, x) => total + x, 0);

export const limita = (x, min, max) => Math.max(min, Math.min(max, x));

export const mayuscula = (texto) => texto[0].toUpperCase() + texto.slice(1);

export const DIAS_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// Quien pide menos movimiento en su sistema ve los cambios de golpe.
export const quieto = matchMedia('(prefers-reduced-motion: reduce)');

// Números en formato español: 1.190 o 0,36.
const formatos = new Map();
export function num(x, decimales = 0) {
  if (!formatos.has(decimales)) {
    formatos.set(
      decimales,
      new Intl.NumberFormat('es-ES', {
        minimumFractionDigits: decimales,
        maximumFractionDigits: decimales,
        useGrouping: 'always',
      }),
    );
  }
  return formatos.get(decimales).format(x);
}

// Porcentajes con los decimales justos: 0,25, 0,5 o 1.
export const porcentaje = (p) => num(p, p % 1 ? ((p * 10) % 1 ? 2 : 1) : 0);
