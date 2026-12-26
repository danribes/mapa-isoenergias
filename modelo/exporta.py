"""Escribe datos/base.json y datos/campo.json, lo que la aplicación lee al abrirse."""

import base64
import json

import numpy as np
import pandas as pd
from scipy.ndimage import gaussian_filter

import horas
import meses
import red
import semanas
from comun import (
    DESIERTOS,
    ENTRADAS,
    INTERMEDIO,
    MESES,
    ND,
    NIVELES,
    NR,
    REGIONES,
    SUPERFICIE,
    VIENTO_POR_ZONA,
    ZONAS,
    enteros,
    escribe,
    escribe_filas,
)
from sistema import CONSUMO, HUECO, LUGARES, PLACAS_PROPIAS, SOL_MES
from sol import LAT, LON, distancia

UNIDAD = 0.03  # kWh al día: lo que vale cada escalón de campo.json


def suaviza(campo):
    """Quita el grano de la rejilla para que las líneas salgan limpias."""
    ancho = np.pad(campo, ((0, 0), (8, 8)), "wrap")
    return gaussian_filter(ancho, 1.0)[:, 8:-8]


def altas_y_bajas(campo):
    """Las zonas de tierra con más y con menos sol del mes, separadas al menos 3.300 km."""
    tierra = np.load(ENTRADAS / "tierra.npz")["tierra"]
    tierra = tierra.reshape(90, 4, 180, 4).mean(axis=(1, 3)) > 0.6
    malla_lon, malla_lat = np.meshgrid(LON, LAT)
    altas = tierra & (np.abs(malla_lat) < 50)
    bajas = tierra & (malla_lat < 58) & (malla_lat > -50)
    lista = []
    for cual, signo, limite, cuantas, zona in (
        ("A", 1, 4.7, 6, altas),
        ("B", -1, 3.3, 5, bajas),
    ):
        queda = np.where(zona, signo * campo, -99.0)
        for _ in range(cuantas):
            i, j = np.unravel_index(queda.argmax(), queda.shape)
            valor = signo * queda[i, j]
            if queda[i, j] < -90 or signo * (valor - limite) < 0:
                break
            lista.append([cual, int(LON[j]), int(LAT[i]), round(float(valor), 1)])
            cerca = distancia(LAT[i], LON[j], malla_lat, malla_lon) < 3300
            queda = np.where(cerca, -99.0, queda)
    return lista


def decenas(km):
    return (np.rint(km / 10).astype(int) * 10).tolist()


def redondea(x, decimales=1):
    return round(float(x), decimales)


def baterias():
    s = horas.sistema()
    for nombre in horas.NIVELES:
        r = red.resumen(s, red.abre(nombre))
        costes = (r.coste_cable, r.coste_placas, r.coste_baterias)
        yield dict(
            id=nombre,
            horas=redondea(r.horas),
            cable=redondea(r.cable),
            lineas=round(r.lineas),
            inversion=[redondea(c) for c in costes],
            cubierto=[redondea(c) for c in r.cubierto],
            placas=enteros(r.por_desierto),
        )


def semana(s, nombre):
    r = red.resumen(s, red.abre(f"semana_{nombre}"))
    return dict(
        cable=redondea(r.cable),
        horasBateria=redondea(r.horas),
        placasTW=redondea(r.placas),
        molinosGW=round(r.molinos.sum()),
        inversion=redondea(r.coste_cable + r.coste_placas + r.coste_molinos + r.coste_baterias),
        cubierto=[redondea(c) for c in r.cubierto],
        molinos=enteros(r.molinos),
        placas=enteros(r.por_desierto),
    )


def base(campos):
    viento = np.load(INTERMEDIO / "viento.npz")
    enero = pd.Timestamp("2015-01-01")
    s = semanas.sistema()
    lugares_regiones = LUGARES[ND : ND + NR]
    return dict(
        niveles=NIVELES,
        meses=MESES,
        desiertos=[
            dict(
                id=clave,
                nombre=nombre,
                area=round(SUPERFICIE[i] / 1e6, 3),  # millones de km²
                lat=lat,
                lon=lon,
                energia=np.round(SOL_MES[i], 2).tolist(),  # kWh al día por kW
            )
            for i, (clave, (nombre, _, _, _, (lat, lon))) in enumerate(DESIERTOS.items())
        ],
        regiones=[
            dict(
                id=clave,
                nombre=nombre,
                lat=lat,
                lon=lon,
                consumo=enteros(CONSUMO[i]),  # GW medios
                hueco=np.round(HUECO[i], 2).tolist(),
                placas=round(PLACAS_PROPIAS[i]),  # GW en casa
            )
            for i, ((clave, (nombre, _)), (lat, lon)) in enumerate(
                zip(REGIONES.items(), lugares_regiones)
            )
        ],
        zonas=[
            dict(
                id=clave,
                nombre=nombre,
                lat=lat,
                lon=lon,
                rendimiento=enteros(100 * viento["mes"][i]),  # %
                lugar=lugar,
            )
            for i, (clave, (nombre, lat, lon, lugar, _)) in enumerate(ZONAS.items())
        ],
        altasBajas=[altas_y_bajas(c) for c in campos],
        # de cada desierto y zona de viento a cada región
        km=decenas(meses.KM),
        mar=decenas(meses.KM_MAR),
        perdidas=enteros(meses.PERDIDA * 100),
        # reparto al 1 % con todos los desiertos, el que se ve al abrir
        envios=dict(
            sol=meses.filas(meses.reparto(1)[0]),
            viento=meses.filas(meses.reparto(1, viento=VIENTO_POR_ZONA)[0]),
        ),
        baterias=list(baterias()),
        semanas=dict(
            fechas=[str((enero + pd.Timedelta(hours=int(h))).date()) for h in viento["semanas"]],
            sol=semana(s, "sol"),
            viento=semana(s, "viento"),
        ),
    )


def texto_json(x, margen=""):
    """JSON compacto, con cada elemento de las listas largas en su línea."""
    corto = json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    dentro = margen + " "
    if isinstance(x, dict) and len(corto) > 400:
        partes = [f"{dentro}{json.dumps(k)}:{texto_json(v, dentro)}" for k, v in x.items()]
        return "{\n" + ",\n".join(partes) + f"\n{margen}}}"
    if isinstance(x, list) and x and isinstance(x[0], (dict, list)):
        partes = [dentro + json.dumps(v, ensure_ascii=False, separators=(",", ":")) for v in x]
        return "[\n" + ",\n".join(partes) + f"\n{margen}]"
    return corto


def main():
    campos = [suaviza(c) for c in np.load(INTERMEDIO / "sol.npz")["mes"]]
    util = slice(17, 83)  # de 55° S a 75° N
    escribe_filas(
        "campo.json",
        [
            dict(
                mes=mes,
                y=base64.b64encode(
                    np.clip(np.rint(campo[util] / UNIDAD), 0, 255).astype(np.uint8).tobytes()
                ).decode(),
            )
            for mes, campo in zip(MESES, campos)
        ],
    )
    escribe("base.json", texto_json(base(campos)) + "\n")


if __name__ == "__main__":
    main()
