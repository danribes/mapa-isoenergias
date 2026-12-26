"""Semana real: el sol, el viento y el consumo de una semana de cada mes de 2015.

Son 56 pasos de tres horas por semana. El sol sigue el perfil medio de cada mes, movido hora
a hora como en 2015. Guarda la red en intermedio/ y su versión para la aplicación en
datos/semana-*.json.
"""

import numpy as np
import pandas as pd

import red
from comun import INTERMEDIO, VIENTO_POR_ZONA, escribe_filas
from sistema import PLACAS_PROPIAS, SOL_HORA

PASO = 3  # horas
CASOS = {"sol": 0, "viento": VIENTO_POR_ZONA}


def sistema():
    consumo = np.load(INTERMEDIO / "consumo.npz")
    v = np.load(INTERMEDIO / "viento.npz")
    mes, hora = v["mes_de"], v["hora_de"]
    horas = np.concatenate([np.arange(i, i + 168) for i in v["semanas"]])

    def por_tramos(serie):
        """Media de cada tramo en las semanas elegidas."""
        return serie[..., horas].reshape(*serie.shape[:-1], -1, PASO).mean(-1)

    def como_en_2015(perfil, serie):
        """Mueve el perfil medio (mes, hora) según lo que se apartó 2015 de su propia media."""
        media = pd.Series(serie).groupby([mes, hora]).transform("mean").values
        razon = np.where(media > 0.02 * serie.max(), serie / np.maximum(media, 1e-9), 1.0)
        return por_tramos(perfil[mes, hora] * np.clip(razon, 0, 2.2))

    propio = [como_en_2015(p, s) for p, s in zip(consumo["sol_hora"], consumo["sol_anio"])]
    return red.Sistema(
        consumo=por_tramos(consumo["anio"]),
        propio=np.array(propio) * PLACAS_PROPIAS[:, None],
        sol=np.array([como_en_2015(p, s) for p, s in zip(SOL_HORA, v["sol_desiertos"])]),
        viento=por_tramos(v["hora"]),
        horas=PASO,
    )


def exporta():
    s = sistema()
    for nombre in CASOS:
        x = red.abre(f"semana_{nombre}")
        y = red.limpia(s, x)
        pct = red.agrupa(s, red.origen(s, y, minimo=0.2))
        escribe_filas(f"semana-{nombre}.json", red.filas(s, x, y, pct))


def main():
    s = sistema()
    for nombre, viento in CASOS.items():
        red.guarda(f"semana_{nombre}", red.optimiza(s, 1e-6, viento=viento))
    exporta()


if __name__ == "__main__":
    main()
