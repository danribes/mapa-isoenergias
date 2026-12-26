"""Lugares, supuestos y carpetas que comparten todos los pasos del modelo."""

import json
from pathlib import Path

import numpy as np

AQUI = Path(__file__).resolve().parent
ENTRADAS = AQUI / "entradas"  # tablas pequeñas que van en el repositorio
FUENTES = AQUI / "fuentes"  # archivos que se descargan
INTERMEDIO = AQUI / "intermedio"  # lo que un paso deja para el siguiente
DATOS = AQUI.parent / "datos"  # lo que lee la aplicación

# ---------- Calendario ----------

MESES = (
    "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre"
).split()
DIAS_MES = np.array([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
DIA_TIPICO = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344]

# ---------- Supuestos ----------

DENSIDAD = 50  # MW de placas por km²
PERDIDA_1000_KM = 0.03
RENDIMIENTO_PAR = 0.985  # de las dos estaciones de una línea
RENDIMIENTO_ESTACION = 0.9925  # de una sola
RENDIMIENTO_BATERIA = 0.95  # al cargar, y otra vez al descargar
RODEO = 1.1  # kilómetros reales por cada kilómetro de trazado
MAR = 2  # lo que cuesta un kilómetro bajo el mar frente a uno en tierra
VIENTO_POR_ZONA = 300  # GW
TOPE_DESIERTO = 0.2  # parte máxima de cada desierto en las vistas por horas

# Miles de millones de euros por GW, y en el cable por GW y cada 1.000 km.
# En la batería, por GWh.
COSTE_CABLE = 0.612
COSTE_PLACA = 0.570
COSTE_MOLINO_TIERRA = 0.834
COSTE_MOLINO_MAR = 2.505
COSTE_BATERIA = 0.093

NIVELES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3]  # % de cada desierto en la vista por meses

# ---------- Lugares ----------

# nombre, latitudes, longitudes, superficie en km² y punto del que salen los cables
DESIERTOS = {
    "SAH": ("Sáhara", (18, 30), (-10, 32), 9.2e6, (25, 8)),
    "ARA": ("Arabia", (17, 29), (40, 56), 2.33e6, (22, 48)),
    "GOB": ("Gobi", (39, 45), (95, 112), 1.295e6, (42, 105)),
    "THA": ("Thar", (24, 29), (69, 75), 0.264e6, (27, 72)),
    "AUS": ("Australia", (-31, -19), (120, 142), 1.32825e6, (-24, 131)),
    "KAL": ("Kalahari y Namib", (-29, -20), (14, 24), 0.981e6, (-25, 20)),
    "SON": ("Sonora y Chihuahua", (26, 36), (-116, -102), 0.884e6, (31, -109)),
    "ATA": ("Atacama", (-27, -18), (-70.5, -67), 0.14e6, (-23, -69)),
}

# Norteamérica se parte en el meridiano 100 O.
REGIONES = {
    "EUR": (
        "Europa",
        "ALB AUT BEL BGR BIH BLR CHE CYP CZE DEU DNK ESP EST FIN FRA GBR GRC HRV HUN IRL ISL "
        "ITA KOS LTU LUX LVA MDA MKD MLT MNE NLD NOR POL PRT ROU SRB SVK SVN SWE UKR",
    ),
    "RUS": ("Rusia y Asia Central", "RUS KAZ UZB TKM KGZ TJK GEO ARM AZE MNG"),
    "NAF": ("Norte de África", "MAR DZA TUN LBY EGY ESH SDN MRT"),
    "SSA": (
        "África subsahariana",
        "AGO BDI BEN BFA BWA CAF CIV CMR COD COG CPV DJI ERI ETH GAB GHA GIN GMB GNB GNQ KEN "
        "LBR LSO MDG MLI MOZ MUS MWI NAM NER NGA RWA SEN SLE SWZ TGO TZA UGA ZAF ZMB ZWE SOM "
        "TCD SSD",
    ),
    "MEA": ("Oriente Medio", "TUR SYR LBN ISR JOR IRQ IRN KWT SAU BHR QAT ARE OMN YEM PSE"),
    "SAS": ("Asia del Sur", "IND PAK BGD NPL LKA BTN AFG MDV"),
    "CHN": ("China", "CHN HKG MAC"),
    "JKT": ("Japón, Corea y Taiwán", "JPN KOR PRK TWN"),
    "SEA": ("Sudeste Asiático", "IDN MYS SGP THA VNM PHL KHM LAO MMR BRN TLS"),
    "OCE": ("Oceanía", "AUS NZL PNG FJI"),
    "NAE": ("Norteamérica este", ""),
    "NAW": ("Norteamérica oeste", ""),
    "MCC": ("México y Caribe", "MEX GTM HND SLV NIC CRI PAN CUB DOM HTI JAM TTO BLZ PRI"),
    "SAM": ("Sudamérica", "BRA ARG CHL PER COL VEN ECU BOL PRY URY GUY SUR GUF"),
}

# nombre, posición, dónde van los molinos y series de OSeMOSYS Global que se promedian
ZONAS = {
    "NSE": ("Mar del Norte", 55.5, 4, "mar", "EU-GBR EU-DEU EU-DNK EU-NLD EU-BEL EU-NOR"),
    "GRL": ("Grandes Llanuras", 41, -100, "tierra", "NA-USA-SN NA-USA-SS NA-USA-MW NA-USA-ER"),
    "PAT": ("Patagonia", -45, -69, "tierra", "SA-ARG"),
    "MON": ("Mongolia", 47, 110, "tierra", "AS-MNG"),
    "CUE": ("Cuerno de África", 8, 49, "tierra", "AF-SOM"),
    "ATL": ("Costa atlántica del Sáhara", 26, -13, "tierra", "AF-ESH AF-MAR AF-MRT"),
    "SUA": ("Sur de Australia", -39, 144, "tierra", "OC-AUS-SA OC-AUS-VI OC-AUS-TA"),
    "KAZ": ("Estepa kazaja", 50, 68, "tierra", "AS-KAZ"),
}

# Series de sol de OSeMOSYS Global con las que cada desierto sigue el tiempo real de 2015
SOL_2015 = {
    "SAH": "AF-DZA AF-LBY AF-EGY AF-NER",
    "ARA": "AS-SAU AS-OMN AS-ARE",
    "GOB": "AS-MNG AS-CHN-WM",
    "THA": "AS-PAK AS-IND-NO",
    "AUS": "OC-AUS-NT OC-AUS-SA OC-AUS-WA OC-AUS-QL",
    "KAL": "AF-NAM AF-BWA",
    "SON": "NA-USA-AZ NA-MEX",
    "ATA": "SA-CHL SA-BOL",
}

# Los puntos de la red se numeran seguidos, igual que en la aplicación.
ND, NR, NZ = len(DESIERTOS), len(REGIONES), len(ZONAS)
IDS = [*DESIERTOS, *REGIONES, *ZONAS]
SUPERFICIE = np.array([d[3] for d in DESIERTOS.values()])

# ---------- Utilidades ----------


def interpola(campo, lat, lon):
    """Función que da en cualquier punto el valor de una rejilla mundial (..., lat, lon)."""
    from scipy.interpolate import RegularGridInterpolator

    vuelta = np.r_[lon[-1] - 360, lon, lon[0] + 360]
    campo = np.concatenate([campo[..., -1:], campo, campo[..., :1]], axis=-1).astype(float)
    return RegularGridInterpolator((lat, vuelta), np.moveaxis(campo, (-2, -1), (0, 1)))


def entero_si_puede(x):
    """1.0 se escribe 1, para que los JSON ocupen menos."""
    return int(x) if x == int(x) else float(x)


def enteros(valores):
    return np.rint(valores).astype(int).tolist()


def escribe(nombre, texto):
    (DATOS / nombre).write_text(texto, encoding="utf-8", newline="\n")


def escribe_filas(nombre, filas):
    """Lista JSON con una entrada por línea, que en git se compara mejor."""
    lineas = (json.dumps(f, ensure_ascii=False, separators=(",", ":")) for f in filas)
    escribe(nombre, "[\n" + ",\n".join(lineas) + "\n]")
