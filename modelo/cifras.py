"""Vuelve a calcular las cifras que citan los textos de la aplicación.

Sirve para saber qué textos hay que cambiar si se tocan los supuestos o los datos.
"""

import numpy as np
import pandas as pd

import horas
import meses
import red
import semanas
from comun import (
    DENSIDAD,
    DESIERTOS,
    DIAS_MES,
    ENTRADAS,
    FUENTES,
    IDS,
    INTERMEDIO,
    ND,
    REGIONES,
    SUPERFICIE,
    VIENTO_POR_ZONA,
    ZONAS,
    interpola,
)
from sistema import CONSUMO, HUECO, LUGARES, PLACAS_PROPIAS, SOL_MES

ENE, ABR, JUL, DIC = 0, 3, 6, 11
EUR, SAS, CHN, JKT, SEA, OCE = (list(REGIONES).index(r) for r in "EUR SAS CHN JKT SEA OCE".split())
SAH, ARA, THA, AUS, SON = (list(DESIERTOS).index(d) for d in "SAH ARA THA AUS SON".split())
NSE, CUE, KAZ = (ND + list(ZONAS).index(z) for z in "NSE CUE KAZ".split())


def titulo(texto):
    print(f"\n{texto}")


def dato(nombre, *valores):
    print(f"  {nombre:<66}", "  ".join(str(v) for v in valores))


def twh(gw):
    """TWh al año a partir de los GW medios de los doce meses."""
    return round((gw * DIAS_MES).sum() * 0.024)


def minimo_de_desierto(viento):
    """Parte de cada desierto, en %, que basta para tapar todos los huecos."""
    menos, mas = 0.01, 1.0
    for _ in range(10):
        medio = (menos + mas) / 2
        _, falta = meses.reparto(medio, viento=viento)
        menos, mas = (menos, medio) if falta.sum() < 1 else (medio, mas)
    return round(mas, 2)


def solo_con_sol():
    llega, _ = meses.reparto(1)
    sur = [i for i in range(ND) if LUGARES[i][0] < 0]
    sol_eur = np.load(INTERMEDIO / "consumo.npz")["sol_mes"][EUR]
    titulo("Solo con sol, al 1 % y con todos los desiertos")
    dato("Del Sáhara a Europa en enero, GW", round(llega[ENE, SAH, EUR]))
    dato(
        "Diciembre en el Sáhara y en Europa, kWh al día",
        SOL_MES[SAH, DIC].round(1),
        sol_eur[DIC].round(1),
    )
    dato("El mundo necesita en abril y en diciembre, GW", *HUECO.sum(0)[[ABR, DIC]].round())
    dato(
        "Hueco de Asia del Sur en julio, y lo que pone Arabia, GW",
        round(HUECO[SAS, JUL]),
        round(llega[JUL, ARA, SAS]),
    )
    dato(
        "Australia al año: total, Japón, Sudeste, China, Oceanía, TWh",
        twh(llega[:, AUS].sum(1)),
        *(twh(llega[:, AUS, r]) for r in (JKT, SEA, CHN, OCE)),
    )
    dato(
        "De Australia a Europa: km y % perdido",
        round(meses.KM[AUS, EUR], -2),
        round(100 * meses.PERDIDA[AUS, EUR]),
    )
    dato(
        "Parte de diciembre que viene del sur, %",
        round(100 * llega[DIC, sur].sum() / llega[DIC].sum()),
    )
    dato(
        "Caída del mejor al peor mes, Sáhara y Europa, %",
        *(round(100 * (1 - x.min() / x.max())) for x in (SOL_MES[SAH], sol_eur)),
    )
    dato("Mínimo de desierto que tapa todo, %", minimo_de_desierto(0))
    cable = llega.max(0)
    dato("Cable: GW y líneas de 12 GW", round(cable.sum(), -1), round(cable.sum() / 12))
    dato(
        "Superficie, km², y placas, TW",
        round(SUPERFICIE.sum() / 100),
        (SUPERFICIE.sum() / 100 * DENSIDAD / 1e6).round(1),
    )
    propio = 1 - (HUECO * DIAS_MES).sum() / (CONSUMO * DIAS_MES).sum()
    dato(
        "Placas propias, TW, y parte del año que cubren, %",
        (PLACAS_PROPIAS.sum() / 1000).round(1),
        round(100 * propio),
    )
    dato("Lo que viaja al año, TWh", twh(HUECO.sum(0)))
    return cable


def con_viento(cable_sol):
    llega, _ = meses.reparto(1, viento=VIENTO_POR_ZONA)
    v = np.load(INTERMEDIO / "viento.npz")
    dia = v["hora"].reshape(len(ZONAS), 365, 24).mean(2)
    titulo("Con viento, por meses")
    parte = 100 * llega[ENE, NSE, EUR] / HUECO[EUR, ENE]
    dato(
        "Mar del Norte a Europa en enero, GW y % del hueco",
        round(llega[ENE, NSE, EUR]),
        round(parte),
    )
    dato(
        "Del Sáhara a Europa al año, sin y con viento, TWh",
        *(twh(meses.reparto(1, viento=g)[0][:, SAH, EUR]) for g in (0, VIENTO_POR_ZONA)),
    )
    dato("Mínimo de desierto que tapa todo, %", minimo_de_desierto(VIENTO_POR_ZONA))
    km = lambda cable: (cable * meses.KM).sum()  # noqa: E731
    dato("Lo que baja el cable, %", round(100 * (1 - km(llega.max(0)) / km(cable_sol))))
    dato("Cuerno de África en julio, % de su potencia", round(100 * v["mes"][CUE - ND, JUL]))
    dato(
        "Ese viento y el kazajo en Asia del Sur en julio, GW",
        round(llega[JUL, [CUE, KAZ], SAS].sum()),
    )
    juntas = dia.mean(0)
    dato(
        "Las ocho zonas juntas: peor día y media, %",
        round(100 * juntas.min()),
        round(100 * juntas.mean()),
    )
    dato("Peor día del mar del Norte, %", round(100 * dia[0].min()))


def reparto_en_region(s, x, minimo, region=EUR):
    y = red.limpia(s, x)
    return red.agrupa(s, red.origen(s, y, minimo))[region]


def norte_sur(s, x):
    """Parte del cable, en GW por km, que va de norte a sur."""
    vertical = horizontal = 0
    for (i, j), gw, km in zip(s.lineas, x.cable, s.km):
        (a1, o1), (a2, o2) = LUGARES[i], LUGARES[j]
        dy = abs(a1 - a2)
        dx = abs((o1 - o2 + 180) % 360 - 180) * np.cos(np.radians((a1 + a2) / 2))
        vertical += gw * km * dy**2 / (dx**2 + dy**2)
        horizontal += gw * km * dx**2 / (dx**2 + dy**2)
    return round(100 * vertical / (vertical + horizontal))


def coste(r):
    return r.coste_cable + r.coste_placas + r.coste_molinos + r.coste_baterias


def segun_las_baterias():
    s = horas.sistema()
    nada, justo, barato, sin_aus = (
        red.abre(n) for n in ("0", "opt", "cable_barato", "sin_australia")
    )
    r0, r1 = red.resumen(s, nada), red.resumen(s, justo)
    titulo("Por horas, según las baterías")
    dato("Veces más cable sin baterías", round(r0.cable / r1.cable))
    dato(
        "Inversión sin baterías y con las justas, billones de €", round(coste(r0)), round(coste(r1))
    )
    dato(
        "Horas de batería: normal y con cable barato",
        r1.horas.round(1),
        red.resumen(s, barato).horas.round(1),
    )
    dato(
        "Cable de norte a sur: con baterías y sin ellas, %", norte_sur(s, justo), norte_sur(s, nada)
    )
    pct = reparto_en_region(s, nada, 0.05)
    diciembre = pct.reshape(6, 12, 24)[:, DIC]
    en_espania = [diciembre[:, (h - 1) % 24] for h in range(24)]
    dato("Europa a la 1:00 de diciembre, % de Australia", round(en_espania[1][2]))
    dato(
        "Europa de 17:00 a 23:00 de diciembre, % de América",
        *(round(en_espania[h][4]) for h in range(17, 24)),
    )
    dato(
        "Europa de 2:00 a 6:00 de diciembre, % de Asia",
        *(round(en_espania[h][3]) for h in range(2, 7)),
    )
    gasto = s.consumo[EUR] * s.peso
    dato("Europa en todo el año, % de Australia", round((pct[2] * gasto).sum() / gasto.sum()))
    dato(
        "Sin baterías: Sonora y Australia, % cubierto",
        round(r0.cubierto[SON]),
        round(r0.cubierto[AUS]),
    )
    dato(
        "Sin Australia ni baterías: consumo a oscuras, %", red.resumen(s, sin_aus).sin_luz.round(1)
    )


def semana_real():
    s = semanas.sistema()
    sol, viento = (red.abre(f"semana_{n}") for n in ("sol", "viento"))
    a, b = red.resumen(s, sol), red.resumen(s, viento)
    titulo("Con el tiempo real de 2015")
    dato("Molinos, GW", round(b.molinos.sum()))
    pct = reparto_en_region(s, viento, 0.2)[6]
    gasto = s.consumo[EUR] * s.peso
    enero = slice(0, s.por_mes)
    dato(
        "Viento en Europa: año y semana de enero, %",
        *(round((pct[t] * gasto[t]).sum() / gasto[t].sum()) for t in (slice(None), enero)),
    )
    linea = s.lineas.index((IDS.index("SAH"), IDS.index("EUR")))
    dato(
        "Cable del Sáhara a Europa, sin y con viento, GW",
        round(sol.cable[linea]),
        round(viento.cable[linea]),
    )
    dato("Lo que bajan las placas del desierto, %", round(100 * (1 - b.placas / a.placas)))
    dato("Horas de batería, sin y con viento", a.horas.round(1), b.horas.round(1))
    dato("Lo que baja la inversión, %", round(100 * (1 - coste(b) / coste(a))))


def precision_del_sol():
    """Perfil de los meses frente a los puntos de OSeMOSYS Global, calculados con MERRA-2."""
    sol = np.load(INTERMEDIO / "sol.npz")
    campo = interpola(sol["mes"], sol["lat"], sol["lon"])
    serie = pd.read_csv(FUENTES / "sol_2015.csv")
    mes = pd.to_datetime(serie.Datetime, dayfirst=True).dt.month
    medido = serie.drop(columns="Datetime").groupby(mes).mean() * 24 / 100
    lugar = pd.read_csv(FUENTES / "puntos.csv").set_index("region")
    filas = []
    for columna in medido:
        codigo = "".join((*columna.split("-")[1:], "XX")[:2])
        if codigo not in lugar.index or medido[columna].mean() < 0.5:
            continue
        lat, lon = lugar.loc[codigo, ["lat", "long"]]
        if abs(lat) <= 64:
            filas.append((lat, campo((lat, lon)).reshape(12), medido[columna].values))
    lat = np.array([f[0] for f in filas])
    mio, suyo = (np.array([f[k] / f[k].mean() for f in filas]) for k in (1, 2))
    titulo("Precisión del sol")
    dato("Ciudades con horas de sol medidas", len(pd.read_csv(ENTRADAS / "ciudades.csv")))
    dato("Puntos con los que se compara el perfil de los meses", len(filas))
    for sur, norte in (
        (-45, -25),
        (-25, -10),
        (-10, 10),
        (10, 25),
        (25, 35),
        (35, 45),
        (45, 55),
        (55, 64),
    ):
        banda = (lat >= sur) & (lat < norte)
        error = np.abs(np.median(mio[banda], axis=0) - np.median(suyo[banda], axis=0))
        dato(
            f"  de {sur}° a {norte}°: error medio y máximo del perfil, %",
            round(100 * error.mean()),
            round(100 * error.max()),
        )


def main():
    cable = solo_con_sol()
    con_viento(cable)
    segun_las_baterias()
    semana_real()
    precision_del_sol()


if __name__ == "__main__":
    main()
