"""Cuánta energía da un kilovatio de placas en cada lugar, por mes y por hora.

1. Horas de insolación por medio grado, corregidas con las medidas de 171 ciudades.
   En el mar, donde no hay medidas, mandan las nubes de satélite.
2. Cielo despejado de pvlib, rebajado con esa insolación.
3. Placas fijas mirando al ecuador, con la inclinación habitual para cada latitud,
   pérdidas por temperatura y un 14 % de pérdidas del sistema.

Deja en intermedio/sol.npz la energía de cada mes (kWh al día por kW) y la de cada hora
universal del día medio de cada mes (parte de la potencia).
"""

import csv
import warnings
from pathlib import Path

import h5py
import netCDF4
import numpy as np
import pvlib
from scipy.ndimage import distance_transform_edt, gaussian_filter

from comun import DIA_TIPICO, ENTRADAS, FUENTES, INTERMEDIO

LAT = np.arange(-89, 90, 2.0)
LON = np.arange(-179, 180, 2.0)
NY, NX = len(LAT), len(LON)

_lat = np.radians(LAT)[:, None]
_lon = np.radians(LON)[None, :]
_hemisferio = np.where(_lat >= 0, 1, -1)
INCLINACION = np.radians(np.clip(np.abs(LAT) * 0.87 + 3, 0, 45))[:, None]
DECLINACION = [np.radians(23.45 * np.sin(np.radians(360 * (284 + n) / 365))) for n in DIA_TIPICO]


# ---------- Insolación ----------


def insolacion_en_tierra():
    """Parte de las horas de luz con sol y temperatura, de medio grado a 2 grados."""
    with netCDF4.Dataset(FUENTES / "insolacion.nc") as b:
        b.set_auto_mask(False)
        lat = b["lat"][:]
        sol, temp = b["sun"][:].astype(float), b["temp"][:].astype(float)
    sol[(sol < -999) | (temp < -999)] = np.nan  # en el mar la insolación vale cero, no vacío
    temp[temp < -999] = np.nan
    if lat[0] > lat[-1]:
        sol, temp = sol[:, ::-1], temp[:, ::-1]
    if np.nanmax(temp) > 70:  # viene en décimas de grado
        temp /= 10
    agrupa = lambda x: np.nanmean(x.reshape(12, NY, 4, NX, 4), axis=(2, 4))  # noqa: E731
    return agrupa(sol) / 1000, agrupa(temp)  # la insolación viene en décimas de por ciento


def insolacion_en_el_mar(sol, tierra):
    """Insolación a partir de las nubes, con la relación que se ve en tierra firme."""
    with netCDF4.Dataset(FUENTES / "nubes.nc") as f:
        nubes = np.nan_to_num(np.ma.filled(f["AC_clisccp"][:], np.nan)) / 100
        lon = f["lon"][:].filled()
    nubes = nubes.sum(axis=2)
    nubes /= np.maximum(nubes.sum(1), 1)[:, None]
    vuelta = np.r_[lon - 360, lon, lon + 360]
    espesor = np.zeros((12, 6, NY, NX))
    for m in range(12):
        for k in range(6):
            for j in range(NY):
                espesor[m, k, j] = np.interp(LON % 360, vuelta, np.tile(nubes[m, k, j], 3))
    tapa = np.array([0.45, 0.8, 0.95, 1, 1, 1])  # las nubes finas dejan pasar parte del sol
    nublado = np.einsum("k,mkij->mij", tapa, espesor)
    ajuste = np.broadcast_to(tierra & (np.abs(LAT) < 55)[:, None], (12, NY, NX))
    pendiente, base = np.polyfit(nublado[ajuste], sol[ajuste], 1)
    return np.clip(base + pendiente * nublado, 0.08, 0.92)


def distancia(lat0, lon0, lat, lon):
    a, o, b, p = map(np.radians, (lat0, lon0, lat, lon))
    cos = np.sin(a) * np.sin(b) + np.cos(a) * np.cos(b) * np.cos(o - p)
    return 6371 * np.arccos(np.clip(cos, -1, 1))


def ciudades():
    """Posición e insolación de cada mes en las ciudades de entradas/ciudades.csv."""
    with open(ENTRADAS / "ciudades.csv", encoding="utf-8") as f:
        filas = list(csv.reader(f))[1:]
    lat, lon = (np.array([float(f[k]) for f in filas]) for k in (2, 3))
    horas = np.array([[float(x) for x in f[4:]] for f in filas])
    dias = np.array([31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
    ocaso = np.arccos(np.clip(-np.tan(np.radians(lat))[:, None] * np.tan(DECLINACION), -1, 1))
    return lat, lon, horas / (24 / np.pi * ocaso * dias)


def insolacion():
    """Insolación de todo el mundo, temperatura y máscara de tierra."""
    sol, temp = insolacion_en_tierra()
    tierra = ~np.isnan(sol[0])
    mar = insolacion_en_el_mar(sol, tierra)

    # Valor de la tierra más cercana para cada celda, y a cuántas celdas está.
    lejos, (iy, ix) = distance_transform_edt(
        ~np.pad(tierra, ((0, 0), (20, 20)), "wrap"), return_indices=True
    )
    lejos, iy, ix = lejos[:, 20:-20], iy[:, 20:-20], (ix[:, 20:-20] - 20) % NX
    cerca = np.array([sol[m][iy, ix] for m in range(12)])

    # Corrección con las ciudades: el error se reparte alrededor, con un alcance de 500 km.
    lat, lon, medida = ciudades()
    celda = [(int((a + 90) // 2), int((o + 180) // 2)) for a, o in zip(lat, lon)]
    error = medida - np.array([[cerca[m][c] for m in range(12)] for c in celda])
    malla_lon, malla_lat = np.meshgrid(LON, LAT)
    km = np.array([distancia(a, o, malla_lat, malla_lon) for a, o in zip(lat, lon)])
    peso = np.exp(-((km / 500) ** 2))
    cerca = np.clip(cerca + np.einsum("kij,km->mij", peso, error) / (peso.sum(0) + 0.5), 0.03, 0.95)

    # Mar adentro, a partir de unos 1.000 km, solo cuenta el satélite.
    w = np.clip((lejos - 1.5) / 6, 0, 1)
    sol = cerca * (1 - w) + mar * w
    temp = np.where(tierra, temp, 27 - LAT[:, None] ** 2 / 95)
    for m in range(12):
        suave = gaussian_filter(np.pad(sol[m], ((0, 0), (6, 6)), "wrap"), 1.3)[:, 6:-6]
        sol[m] = np.where(tierra, sol[m], suave)
    return sol, temp, tierra


# ---------- Placas ----------


def turbiedad_y_altitud(tierra):
    carpeta = Path(pvlib.__file__).parent / "data"
    with h5py.File(carpeta / "LinkeTurbidities.h5") as h:
        turbiedad = h["LinkeTurbidity"][:] / 20.0
    turbiedad = turbiedad.reshape(NY, 24, NX, 24, 12).mean(axis=(1, 3))[::-1]
    with h5py.File(carpeta / "Altitude.h5") as h:
        codigo = h["Altitude"][:].astype(float)
    codigo = np.where(codigo >= 255, 0, codigo)
    altitud = np.maximum(-450 + 28 * codigo, 0) if codigo.max() <= 255 else codigo
    altitud = altitud.reshape(NY, 24, NX, 24).mean(axis=(1, 3))[::-1]
    return turbiedad, np.where(tierra, altitud, 0)


def potencia(m, hora, sol, turbiedad, altitud):
    """W/m² sobre la placa en el mes m, con el sol a "hora" radianes del mediodía."""
    d = DECLINACION[m]
    extra = float(pvlib.irradiance.get_extra_radiation(DIA_TIPICO[m]))
    alto = np.sin(_lat) * np.sin(d) + np.cos(_lat) * np.cos(d) * np.cos(hora)
    alto = np.broadcast_to(alto, (NY, NX))  # seno de la altura del sol
    luce = alto > 0.017
    if not luce.any():
        return np.zeros((NY, NX))

    cenit = np.degrees(np.arccos(np.clip(alto, 0.017, 1)))
    masa = pvlib.atmosphere.get_absolute_airmass(
        pvlib.atmosphere.get_relative_airmass(cenit), pvlib.atmosphere.alt2pres(altitud)
    )
    claro = pvlib.clearsky.ineichen(
        cenit, masa, turbiedad[:, :, m], altitude=altitud, dni_extra=extra
    )
    s = np.minimum(sol[m] / 0.95, 1)
    total = np.nan_to_num(claro["ghi"]) * (0.35 + 0.65 * s) * luce
    directa = np.nan_to_num(claro["dni"]) * s * luce
    difusa = total - directa * alto
    # al menos un 8 % de la luz es difusa
    directa = np.where(difusa < 0.08 * total, 0.92 * total / np.maximum(alto, 0.02), directa)
    difusa = np.maximum(total - directa * alto, 0)

    # Paso al plano de la placa con el modelo de Hay y Davies y un suelo que refleja el 20 %.
    lat_placa = _lat - _hemisferio * INCLINACION
    frente = np.sin(d) * np.sin(lat_placa) + np.cos(d) * np.cos(lat_placa) * np.cos(hora)
    frente = np.maximum(frente, 0)
    transparencia = np.clip(directa / extra, 0, 1)
    razon = np.minimum(frente / np.maximum(alto, 0.087), 6)
    cielo = transparencia * razon + (1 - transparencia) * (1 + np.cos(INCLINACION)) / 2
    suelo = total * 0.2 * (1 - np.cos(INCLINACION)) / 2
    return (directa * frente + difusa * cielo + suelo) * luce


def rinde(temp):
    """Lo que queda tras las pérdidas del sistema y del calor."""
    return 0.86 * (1 - 0.0035 * (temp + 1))


def por_meses(sol, temp, cielo):
    energia = np.zeros((12, NY, NX))
    for m in range(12):
        for hora in np.radians(np.arange(-180 + 3.75, 180, 7.5)):  # medias horas
            energia[m] += potencia(m, hora, sol, *cielo) * 0.5 / 1000
    return energia * rinde(temp)


def por_horas(sol, temp, cielo):
    parte = np.zeros((12, 24, NY, NX), "f4")
    for m in range(12):
        b = 2 * np.pi * (DIA_TIPICO[m] - 81) / 364
        minutos = 9.87 * np.sin(2 * b) - 7.53 * np.cos(b) - 1.5 * np.sin(b)
        for k in range(96):  # cuartos de hora universal
            hora = np.radians(15 * ((k + 0.5) / 4 - 12) + minutos / 4) + _lon
            parte[m, k // 4] += potencia(m, hora, sol, *cielo) / 4000 * rinde(temp[m])
    return parte


def main():
    warnings.filterwarnings("ignore")  # medias de celdas vacías y sol bajo el horizonte
    INTERMEDIO.mkdir(exist_ok=True)
    sol, temp, tierra = insolacion()
    cielo = turbiedad_y_altitud(tierra)
    np.savez_compressed(
        INTERMEDIO / "sol.npz",
        lat=LAT,
        lon=LON,
        tierra=tierra,
        mes=por_meses(sol, temp, cielo),
        hora=por_horas(sol, temp, cielo),
    )


if __name__ == "__main__":
    main()
