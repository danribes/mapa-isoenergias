"""Vista por meses: qué origen tapa el hueco de cada región, con el mínimo de cable.

Para los doce meses a la vez se busca la red con menos gigavatios por kilómetro. Hay un caso
por cada grupo de desiertos (256) y cada parte cubierta (7), con y sin viento.
"""

from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import block_array, csr_array, eye_array, kron

from comun import (
    DENSIDAD,
    DIAS_MES,
    INTERMEDIO,
    MAR,
    ND,
    NIVELES,
    NR,
    NZ,
    PERDIDA_1000_KM,
    RENDIMIENTO_PAR,
    SUPERFICIE,
    VIENTO_POR_ZONA,
    entero_si_puede,
    escribe_filas,
)
from sistema import HUECO, SOL_MES

TODOS = 2**ND - 1
NO = ND + NZ  # orígenes: primero los desiertos y luego las zonas de viento

_cables = np.load(INTERMEDIO / "cables.npz")
_origen = np.r_[np.arange(ND), np.arange(ND + NR, ND + NR + NZ)]
KM = _cables["km"][np.ix_(_origen, np.arange(ND, ND + NR))]
KM_MAR = _cables["mar"][np.ix_(_origen, np.arange(ND, ND + NR))]
PERDIDA = 1 - RENDIMIENTO_PAR * (1 - PERDIDA_1000_KM) ** (KM / 1000)

_viento_mes = np.load(INTERMEDIO / "viento.npz")["mes"]


def oferta(parte, desiertos, viento):
    """GW medios que puede dar cada origen en cada mes."""
    elegidos = np.array([(desiertos >> i) & 1 for i in range(ND)])
    placas = SUPERFICIE * parte / 100 * DENSIDAD / 1000 * elegidos  # GW
    return np.vstack([placas[:, None] * SOL_MES / 24, viento * _viento_mes])


def reparto(parte, desiertos=TODOS, viento=0):
    """Reparto óptimo con ese % de cada desierto y esos GW de molinos por zona.

    Devuelve los GW que llegan (mes, origen, región) y los que quedan sin cubrir (mes, región).
    """
    hay = oferta(parte, desiertos, viento)
    activos = np.where(hay.max(1) > 0)[0]
    llega = np.zeros((12, NO, NR))
    if len(activos) == 0:
        return llega, HUECO.T.copy()

    # Variables: lo que llega por ruta y mes, el cable de cada ruta y lo que queda sin cubrir.
    rutas = len(activos) * NR
    km = KM[activos] + (MAR - 1) * KM_MAR[activos] + 400  # 400 km equivalen a las estaciones
    dias = DIAS_MES / 365
    coste = np.r_[
        np.outer(dias, PERDIDA[activos].ravel() * 200).ravel(),  # a igual cable, menos pérdidas
        km.ravel(),
        np.repeat(dias * 4e5, NR),  # dejar algo sin cubrir es lo último
    ]
    meses, uno = eye_array(12), np.ones((12, 1))
    sale = 1 / (1 - PERDIDA[activos])  # GW que salen por cada GW que llega
    por_origen = csr_array(
        (sale.ravel(), (np.repeat(np.arange(len(activos)), NR), np.arange(rutas))),
        shape=(len(activos), rutas),
    )
    por_region = kron(np.ones((1, len(activos))), eye_array(NR))
    solucion = linprog(
        coste,
        A_ub=block_array(
            [
                [kron(meses, por_origen), None, None],
                [eye_array(12 * rutas), -kron(uno, eye_array(rutas)), None],
                [None, None, csr_array((0, 12 * NR))],
            ],
            format="csr",
        ),
        b_ub=np.r_[hay[activos].T.ravel(), np.zeros(12 * rutas)],
        A_eq=block_array(
            [[kron(meses, por_region), csr_array((12 * NR, rutas)), eye_array(12 * NR)]],
            format="csr",
        ),
        b_eq=HUECO.T.ravel(),
        method="highs",
    )
    llega[:, activos] = solucion.x[: 12 * rutas].reshape(12, len(activos), NR)
    falta = solucion.x[-12 * NR :].reshape(12, NR)

    assert ((llega / (1 - PERDIDA)).sum(2) <= hay.T + 1e-3).all(), (
        "un origen da más de lo que tiene"
    )
    assert np.abs(llega.sum(1) + falta - HUECO.T).max() < 1e-3, "no cuadra una región"
    return llega, falta


def filas(llega):
    """Origen, región y los doce meses, con los números de punto de la aplicación."""
    salida = []
    for i in range(NO):
        for j in range(NR):
            gw = np.round(llega[:, i, j], 1)
            if gw.max() >= 0.5:
                origen = i if i < ND else i + NR
                salida.append([origen, j, *map(entero_si_puede, gw)])
    return salida


def _caso(caso):
    return filas(reparto(*caso)[0])


def main():
    casos = [
        (parte, mascara, viento)
        for viento in (0, VIENTO_POR_ZONA)
        for parte in NIVELES
        for mascara in range(0 if viento else 1, TODOS + 1)  # sin nada que enviar no hay caso
    ]
    with ProcessPoolExecutor() as procesos:
        resultados = dict(zip(casos, procesos.map(_caso, casos, chunksize=16)))
    for viento, tipo in ((0, "sol"), (VIENTO_POR_ZONA, "viento")):
        for parte in NIVELES:
            escribe_filas(
                f"envios-{tipo}-{str(parte).replace('.', '_')}.json",
                [
                    dict(m=m, f=f)
                    for (p, m, v), f in resultados.items()
                    if p == parte and v == viento
                ],
            )


if __name__ == "__main__":
    main()
