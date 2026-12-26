"""Viento de 2015 en las ocho zonas, y las semanas reales que se calculan.

Deja en intermedio/viento.npz el rendimiento de cada hora (parte de su potencia), la media
de cada mes, la hora del año en que empieza cada semana y el sol de 2015 en los desiertos.
"""

import numpy as np
import pandas as pd

from comun import FUENTES, INTERMEDIO, SOL_2015, ZONAS


def lee(nombre):
    t = pd.read_csv(FUENTES / nombre)
    t.index = pd.to_datetime(t.Datetime, dayfirst=True)
    return t.drop(columns="Datetime")


def main():
    series = {"tierra": lee("viento_tierra_2015.csv"), "mar": lee("viento_mar_2015.csv")}
    sol = lee("sol_2015.csv")
    hora = np.array(
        [series[sitio][s.split()].mean(axis=1).values for _, _, _, sitio, s in ZONAS.values()]
    )
    hora = hora / 100
    mes = sol.index.month.values - 1

    # La segunda semana completa de cada mes, de lunes a domingo.
    semanas = []
    for m in range(1, 13):
        dias = pd.date_range(f"2015-{m:02d}-01", periods=28)
        lunes = [d for d in dias if d.dayofweek == 0][1]
        semanas.append((lunes - pd.Timestamp("2015-01-01")).days * 24)

    np.savez_compressed(
        INTERMEDIO / "viento.npz",
        hora=hora,
        mes=np.array([[zona[mes == m].mean() for m in range(12)] for zona in hora]),
        semanas=np.array(semanas),
        mes_de=mes,
        hora_de=sol.index.hour.values,
        sol_desiertos=np.array([sol[s.split()].mean(axis=1).values for s in SOL_2015.values()]),
    )


if __name__ == "__main__":
    main()
