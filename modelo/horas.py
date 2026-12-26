"""Vista por horas: el día medio de cada mes, según las horas de batería que haya.

Son 24 pasos por mes, solo con sol. Guarda cada red en intermedio/ y su versión para la
aplicación en datos/horas-*.json.
"""

import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import red
from comun import INTERMEDIO, NR, escribe_filas
from sistema import PLACAS_PROPIAS, SOL_HORA

NIVELES = {"0": 0, "1": 1, "2": 2, "4": 4, "8": 8, "12": 12, "opt": None}
CASOS = {nombre: dict(baterias=horas) for nombre, horas in NIVELES.items()}
# Dos preguntas aparte que se contestan en los textos de la aplicación.
CASOS["cable_barato"] = dict(baterias=None, coste_cable=0.13)  # como Changji a Guquan
CASOS["sin_australia"] = dict(baterias=0, sin_desierto=("AUS",))


def sistema():
    consumo = np.load(INTERMEDIO / "consumo.npz")
    propio = consumo["sol_hora"].reshape(NR, -1) * PLACAS_PROPIAS[:, None]
    return red.Sistema(
        consumo=consumo["hora"].reshape(NR, -1),
        propio=propio,
        sol=SOL_HORA.reshape(len(SOL_HORA), -1),
        viento=np.zeros((0, propio.shape[1])),
        horas=1,
    )


def calcula(nombre):
    red.guarda(nombre, red.optimiza(sistema(), 1e-7, **CASOS[nombre]))


def exporta():
    s = sistema()
    for nombre in NIVELES:
        x = red.abre(nombre)
        y = red.limpia(s, x)
        pct = red.agrupa(s, red.origen(s, y, minimo=0.05))
        escribe_filas(f"horas-{nombre}.json", red.filas(s, x, y, pct))


def main(casos=CASOS):
    with ProcessPoolExecutor(2) as procesos:
        list(procesos.map(calcula, casos))
    exporta()


if __name__ == "__main__":
    main(sys.argv[1:] or CASOS)
