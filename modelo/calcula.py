"""Hace el cálculo entero, o solo los pasos que se pidan.

python calcula.py                  todo, unos 45 minutos con dos núcleos
python calcula.py meses exporta    solo esos pasos, con lo que ya haya en intermedio/
"""

import importlib
import sys
import time

PASOS = {
    "fuentes": "descarga los datos de origen",
    "sol": "energía de las placas en todo el mundo",
    "consumo": "consumo y sol de cada región",
    "viento": "viento y semanas reales de 2015",
    "cables": "trazado y kilómetros de cable",
    "meses": "vista por meses",
    "horas": "vista por horas",
    "semanas": "semana real",
    "exporta": "datos generales de la aplicación",
    "cifras": "cifras que citan los textos",
}


def main(pedidos):
    desconocidos = set(pedidos) - set(PASOS)
    if desconocidos:
        sys.exit(f"No conozco: {', '.join(sorted(desconocidos))}. Pasos: {', '.join(PASOS)}")
    for paso, que_hace in PASOS.items():
        if pedidos and paso not in pedidos:
            continue
        print(f"{paso}: {que_hace}", flush=True)
        inicio = time.time()
        importlib.import_module(paso).main()
        print(f"  hecho en {time.time() - inicio:.0f} s", flush=True)


if __name__ == "__main__":
    main(sys.argv[1:])
