"""Por dónde irían los cables: el trazado más barato entre cada dos puntos.

Se busca en una malla mundial de un grado, donde un kilómetro bajo el mar cuesta como dos en
tierra. Deja en intermedio/cables.npz los kilómetros totales y los que van por el mar.
"""

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra

from comun import ENTRADAS, INTERMEDIO, MAR, RODEO

NY, NX = 180, 360
# Vecinos a los que se puede ir desde cada celda. Los contrarios salen solos.
VECINOS = [(0, 1), (1, 0), (1, 1), (1, -1), (1, 2), (1, -2), (2, 1), (2, -1)]
VECINOS += [(1, 3), (1, -3), (3, 1), (3, -1), (2, 3), (2, -3), (3, 2), (3, -2)]


def malla():
    """Kilómetros en tierra y en el mar de cada salto posible entre celdas."""
    tierra = np.load(ENTRADAS / "tierra.npz")["tierra"]
    tierra = tierra.reshape(NY, 2, NX, 2).mean(axis=(1, 3))
    lat, lon = np.meshgrid(np.arange(-89.5, 90), np.arange(-179.5, 180), indexing="ij")
    lat, lon = lat.ravel(), lon.ravel()
    util = (lat > -56) & (lat < 74)
    celda = np.arange(NY * NX).reshape(NY, NX)

    de, a, km_tierra, km_mar = [], [], [], []
    for dy, dx in VECINOS:
        p = celda[: NY - dy].ravel()
        q = np.roll(celda, -dx, axis=1)[dy:].ravel()
        vale = util[p] & util[q]
        p, q = p[vale], q[vale]
        f1, l1, f2, l2 = (np.radians(x) for x in (lat[p], lon[p], lat[q], lon[q]))
        cos = np.sin(f1) * np.sin(f2) + np.cos(f1) * np.cos(f2) * np.cos(l1 - l2)
        km = 6371 * np.arccos(np.clip(cos, -1, 1))
        # Parte de tierra del salto, mirada en siete puntos para no pasar por encima del mar.
        y, x = np.divmod(p, NX)
        parte = np.mean(
            [
                tierra[np.rint(y + t * dy).astype(int), np.rint(x + t * dx).astype(int) % NX]
                for t in np.linspace(0, 1, 7)
            ],
            axis=0,
        )
        for desde, hasta in ((p, q), (q, p)):
            de.append(desde)
            a.append(hasta)
            km_tierra.append(km * parte)
            km_mar.append(km * (1 - parte))
    de, a, km_tierra, km_mar = map(np.concatenate, (de, a, km_tierra, km_mar))
    # Los sumandos minúsculos evitan que un salto de cero kilómetros desaparezca de la matriz.
    forma = (NY * NX, NY * NX)
    return (
        csr_matrix((km_tierra + MAR * km_mar + 1e-6, (de, a)), shape=forma),
        csr_matrix((km_tierra + 1e-9, (de, a)), shape=forma),
        csr_matrix((km_mar + 1e-9, (de, a)), shape=forma),
    )


def corredores(km, mar, puntos):
    """Pares de puntos con línea propia.

    Sobra la línea directa si pasar por un tercero alarga menos de un 12 %.
    """
    coste = km + (MAR - 1) * mar
    lineas = []
    for i in range(puntos):
        for j in range(i + 1, puntos):
            otros = [k for k in range(puntos) if k not in (i, j)]
            if not any(coste[i, k] + coste[k, j] <= 1.12 * coste[i, j] for k in otros):
                lineas.append((i, j))
    return lineas


def main():
    from sistema import LUGARES

    coste, en_tierra, en_mar = malla()
    celdas = [int(lat + 90) * NX + int(lon + 180) for lat, lon in LUGARES]
    n = len(celdas)
    km, mar = np.zeros((n, n)), np.zeros((n, n))
    for i, salida in enumerate(celdas):
        _, previo = dijkstra(coste, indices=salida, return_predecessors=True)
        for j, k in enumerate(celdas):
            while previo[k] >= 0:
                p = previo[k]
                km[i, j] += en_tierra[p, k] + en_mar[p, k]
                mar[i, j] += en_mar[p, k]
                k = p
    km, mar = (RODEO * (x + x.T) / 2 for x in (km, mar))
    np.savez_compressed(INTERMEDIO / "cables.npz", km=km, mar=mar)


if __name__ == "__main__":
    main()
