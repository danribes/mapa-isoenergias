"""Junta sol, consumo y viento: lo que da cada desierto y lo que falta en cada región.

Cada región pone en casa las placas justas para cubrirse sola en su mejor mes. Lo que le
falta en los demás meses es el hueco que tapan los desiertos y el viento.
"""

import numpy as np

from comun import DESIERTOS, INTERMEDIO, ZONAS

_sol = np.load(INTERMEDIO / "sol.npz")
_consumo = np.load(INTERMEDIO / "consumo.npz")

_malla_lon, _malla_lat = np.meshgrid(_sol["lon"], _sol["lat"])


def _dentro(desierto):
    _, (sur, norte), (oeste, este), _, _ = desierto
    return (
        (_malla_lat >= sur)
        & (_malla_lat <= norte)
        & (_malla_lon >= oeste)
        & (_malla_lon <= este)
        & _sol["tierra"]
    )


_celdas = [_dentro(d) for d in DESIERTOS.values()]
_hora = _sol["hora"]

# Energía de un kW de placas en cada desierto: kWh al día por mes, y parte de su potencia.
SOL_MES = np.array([_sol["mes"][:, c].mean(1) for c in _celdas])
SOL_HORA = np.array([_hora[:, :, c].mean(-1) for c in _celdas]).astype(float)

# GW de cada región.
CONSUMO = _consumo["mes"]
PLACAS_PROPIAS = (CONSUMO / (_consumo["sol_mes"] / 24)).min(1)
HUECO = np.maximum(CONSUMO - PLACAS_PROPIAS[:, None] * _consumo["sol_mes"] / 24, 0)

# Latitud y longitud de los treinta puntos: desiertos, regiones y zonas de viento.
LUGARES = [
    *[d[4] for d in DESIERTOS.values()],
    *[(float(a), float(o)) for a, o in _consumo["lugar"]],
    *[z[1:3] for z in ZONAS.values()],
]
