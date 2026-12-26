"""Consumo eléctrico de cada región y sol que tienen las placas puestas en casa.

El total de cada país es el último publicado desde 2021. El reparto por meses y horas es el
de 2015. Una región es la suma de sus puntos, y su sol la media de ellos según lo que gastan.

Deja en intermedio/consumo.npz, para las catorce regiones:
  lugar               latitud y longitud del centro del consumo
  mes, hora, anio     GW medios por mes, por mes y hora universal, y en cada hora de 2015
  sol_mes, sol_hora   energía de un kW de placas, como en sol.npz
  sol_anio            sol de cada hora de 2015, en unidades relativas
"""

import numpy as np
import pandas as pd

from comun import DIAS_MES, FUENTES, INTERMEDIO, NR, REGIONES, interpola

PAIS_REGION = {pais: r for r, (_, paises) in REGIONES.items() for pais in paises.split()}


def consumo_anual():
    """TWh de cada país en el último año con datos."""
    columnas = ["iso_code", "year", "electricity_demand"]
    t = pd.read_csv(FUENTES / "consumo_paises.csv", usecols=columnas)
    t = t[t.iso_code.notna() & ~t.iso_code.astype(str).str.startswith("OWID_WRL")]
    t["iso"] = t.iso_code.replace({"OWID_KOS": "KOS", "XKX": "KOS"})
    t = t[(t.year >= 2021) & t.electricity_demand.notna()]
    return t.sort_values("year").groupby("iso").tail(1).set_index("iso").electricity_demand


def consumo_2015():
    """MW de cada punto en cada hora de 2015."""
    t = pd.read_csv(FUENTES / "consumo_2015.csv", encoding="latin-1")
    hora = pd.to_datetime(t.Datetime, dayfirst=True, format="mixed")
    t = t.drop(columns="Datetime")
    t.index = hora
    return t


def puntos(mw, anual):
    """Lista de puntos: columna, región, posición y GW de hoy por cada MW de 2015."""
    lugar = pd.read_csv(FUENTES / "puntos.csv").set_index("region")
    por_partes = {c.rsplit("-", 1)[0] for c in mw if c.count("-") == 2}
    lista = []
    for columna in mw:
        trozos = columna.split("-")
        iso = trozos[1]
        if len(trozos) == 2 and columna in por_partes:
            continue  # el país entero ya está en sus partes
        codigo = iso + (trozos[2] if len(trozos) > 2 else "XX")
        iso = {"USAPR": "PRI", "USAGU": "GUM"}.get(codigo, iso)
        if codigo in lugar.index:
            lat, lon = lugar.loc[codigo, ["lat", "long"]]
            lista.append((columna, iso, lat, lon))

    mensual = mw.groupby(mw.index.month).mean()
    total_2015 = {}
    for columna, iso, _, _ in lista:
        dias = (mensual[columna].values * DIAS_MES).sum()
        total_2015[iso] = total_2015.get(iso, 0) + dias

    salida = []
    for columna, iso, lat, lon in lista:
        region = PAIS_REGION.get(iso)
        if iso in ("USA", "CAN"):
            region = "NAW" if lon < -100 else "NAE"
        if region is not None and iso in anual:
            escala = anual[iso] * 1e3 / (total_2015[iso] * 24)
            salida.append((columna, list(REGIONES).index(region), lat, lon, escala))
    return salida


def main():
    sol = np.load(INTERMEDIO / "sol.npz")
    sol_mes = interpola(sol["mes"], sol["lat"], sol["lon"])
    sol_hora = interpola(sol["hora"], sol["lat"], sol["lon"])
    pv = pd.read_csv(FUENTES / "sol_2015.csv").drop(columns="Datetime")

    mw = consumo_2015()
    mensual = mw.groupby(mw.index.month).mean()
    horario = mw.groupby([mw.index.month, mw.index.hour]).mean()

    r = dict(
        mes=np.zeros((NR, 12)),
        hora=np.zeros((NR, 12, 24)),
        anio=np.zeros((NR, 8760)),
        sol_mes=np.zeros((NR, 12)),
        sol_hora=np.zeros((NR, 12, 24)),
        sol_anio=np.zeros((NR, 8760)),
    )
    peso, centro = np.zeros(NR), np.zeros((NR, 3))
    for columna, i, a, o, escala in puntos(mw, consumo_anual()):
        gw = mensual[columna].values * escala
        medio = (gw * DIAS_MES).sum() / 365
        r["mes"][i] += gw
        r["hora"][i] += horario[columna].values.reshape(12, 24) * escala
        r["anio"][i] += np.nan_to_num(mw[columna].values.astype(float)) * escala
        r["sol_mes"][i] += medio * sol_mes((a, o)).reshape(12)
        r["sol_hora"][i] += medio * sol_hora((a, o)).reshape(12, 24)
        if columna in pv:
            r["sol_anio"][i] += pv[columna].values * gw.mean()
        phi, lam = np.radians([a, o])
        centro[i] += medio * np.array(
            [np.cos(phi) * np.cos(lam), np.cos(phi) * np.sin(lam), np.sin(phi)]
        )
        peso[i] += medio
    r["sol_mes"] /= peso[:, None]
    r["sol_hora"] /= peso[:, None, None]
    lat_centro = np.degrees(np.arctan2(centro[:, 2], np.hypot(centro[:, 0], centro[:, 1])))
    lon_centro = np.degrees(np.arctan2(centro[:, 1], centro[:, 0]))
    r["lugar"] = np.round(np.c_[lat_centro, lon_centro], 1)
    np.savez_compressed(INTERMEDIO / "consumo.npz", **r)


if __name__ == "__main__":
    main()
