"""Descarga los datos de origen, siempre en la misma versión.

Son unos 110 MB y se quedan en modelo/fuentes, fuera del repositorio.
"""

import shutil
import urllib.request

from comun import FUENTES

GITHUB = "https://raw.githubusercontent.com"
OSEMOSYS = f"{GITHUB}/OSeMOSYS/osemosys_global"
ACTUAL = "5983d6b9c14160537c5c36cb5c1346a8cd882d3c/resources/data/default"

ARCHIVOS = {
    # horas de insolación y temperatura, medio grado
    "insolacion.nc": f"{GITHUB}/jedokaplan/biome4/"
    "4ad9dff37eed339fce88c0fa5802757f86a3ef44/BIOME4_inputdata.nc",
    # nubes de satélite por espesor
    "nubes.nc": f"{GITHUB}/mzelinka/assessed-cloud-fbks/"
    "601aa15e55c54b623c34aa10bb11ae79656ac17b/data/AC_clisccp_ISCCP_HGG_198301-200812.nc",
    # consumo eléctrico por país y año
    "consumo_paises.csv": f"{GITHUB}/owid/energy-data/"
    "9fb7950cb2a07a07ae5576f19ff075e48471dd69/owid-energy-data.csv",
    # consumo hora a hora de 2015. Se quitó del repositorio en 2024: se toma de su historial
    "consumo_2015.csv": f"{OSEMOSYS}/6f02ad051d720ee86b3415fd858e93656b9a1e81"
    "/resources/data/All_Demand_UTC_2015.csv",
    # sol y viento hora a hora de 2015, y posición de cada punto
    "sol_2015.csv": f"{OSEMOSYS}/{ACTUAL}/SolarPV%202015.csv",
    "viento_tierra_2015.csv": f"{OSEMOSYS}/{ACTUAL}/Won%202015.csv",
    "viento_mar_2015.csv": f"{OSEMOSYS}/{ACTUAL}/Woff%202015.csv",
    "puntos.csv": f"{OSEMOSYS}/{ACTUAL}/centerpoints.csv",
}


def descarga(direccion, destino):
    """Baja un archivo y comprueba que ha llegado entero. Lo intenta tres veces."""
    parcial = destino.with_suffix(".parcial")
    for _ in range(3):
        with urllib.request.urlopen(direccion) as origen, open(parcial, "wb") as salida:
            shutil.copyfileobj(origen, salida)
            tamanio = origen.headers.get("Content-Length")
        if tamanio is None or parcial.stat().st_size == int(tamanio):
            parcial.rename(destino)
            return
    raise OSError(f"{destino.name} no llega entero. Prueba otra vez.")


def main():
    FUENTES.mkdir(exist_ok=True)
    for nombre, direccion in ARCHIVOS.items():
        if not (FUENTES / nombre).exists():
            print("descarga", nombre)
            descarga(direccion, FUENTES / nombre)


if __name__ == "__main__":
    main()
