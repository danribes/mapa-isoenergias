"""Red mundial que sirve el consumo en cada paso de tiempo al menor coste.

Es un programa lineal con el que se eligen a la vez las placas de los desiertos, los molinos,
los cables y las baterías, y cómo se usa todo en cada paso. Lo comparten la vista por horas
(un día medio de cada mes) y la semana real.
"""

from dataclasses import dataclass, field
from types import SimpleNamespace

import highspy
import numpy as np
from scipy.sparse import coo_array

from cables import corredores
from comun import (
    COSTE_BATERIA,
    COSTE_CABLE,
    COSTE_MOLINO_MAR,
    COSTE_MOLINO_TIERRA,
    COSTE_PLACA,
    DENSIDAD,
    DESIERTOS,
    DIAS_MES,
    IDS,
    INTERMEDIO,
    MAR,
    ND,
    NR,
    PERDIDA_1000_KM,
    RENDIMIENTO_BATERIA,
    RENDIMIENTO_ESTACION,
    SUPERFICIE,
    TOPE_DESIERTO,
    ZONAS,
    enteros,
)

COSTE_MOLINO = np.array(
    [COSTE_MOLINO_MAR if z[3] == "mar" else COSTE_MOLINO_TIERRA for z in ZONAS.values()]
)


@dataclass
class Sistema:
    """Consumo y recursos en cada paso. Todos los meses tienen los mismos pasos."""

    consumo: np.ndarray  # GW de cada región
    propio: np.ndarray  # GW que pueden dar las placas de casa
    sol: np.ndarray  # parte de su potencia que dan las placas de cada desierto
    viento: np.ndarray  # lo mismo con los molinos de cada zona, o ninguna fila
    horas: float  # lo que dura un paso
    km: np.ndarray = field(init=False)

    def __post_init__(self):
        self.pasos = self.consumo.shape[1]
        self.por_mes = self.pasos // 12
        self.puntos = ND + NR + len(self.viento)
        self.peso = np.repeat(DIAS_MES / 365, self.por_mes) / self.por_mes  # en el año
        self.medio = (self.consumo.sum(0) * self.peso).sum()  # GW de consumo mundial
        # Cada mes es un ciclo: al último paso le sigue el primero.
        pasos = np.arange(self.pasos).reshape(12, -1)
        self.siguiente = np.roll(pasos, -1, axis=1).ravel()

        cables = np.load(INTERMEDIO / "cables.npz")
        self.lineas = corredores(cables["km"], cables["mar"], self.puntos)
        i, j = np.array(self.lineas).T
        self.km, self.km_mar = cables["km"][i, j], cables["mar"][i, j]
        self.perdida = 1 - (1 - PERDIDA_1000_KM) ** (self.km / 1000)


class Problema:
    """Programa lineal que se escribe por bloques y resuelve HiGHS."""

    def __init__(self):
        self.costes, self.topes = [], []
        self.filas, self.columnas, self.valores = [], [], []
        self.minimos, self.maximos = [], []
        self.n = self.m = 0

    def variables(self, forma, coste=0.0, tope=np.inf):
        indices = self.n + np.arange(int(np.prod(forma))).reshape(forma)
        self.costes.append(np.broadcast_to(coste, forma).ravel())
        self.topes.append(np.broadcast_to(tope, forma).ravel())
        self.n += indices.size
        return indices

    def condicion(self, terminos, minimo, maximo):
        """minimo <= suma de coeficiente por variable <= maximo, una fila por paso."""
        filas = max(np.size(indices) for _, indices in terminos)
        for coeficiente, indices in terminos:
            self.filas.append(self.m + np.arange(filas))
            self.columnas.append(np.broadcast_to(indices, filas))
            self.valores.append(np.broadcast_to(coeficiente, filas))
        self.minimos.append(np.broadcast_to(minimo, filas))
        self.maximos.append(np.broadcast_to(maximo, filas))
        self.m += filas

    def resuelve(self, tolerancia):
        junta = lambda partes: np.concatenate(partes).astype(float)  # noqa: E731
        matriz = coo_array(
            (junta(self.valores), (np.concatenate(self.filas), np.concatenate(self.columnas))),
            shape=(self.m, self.n),
        ).tocsc()
        lp = highspy.HighsLp()
        lp.num_col_, lp.num_row_ = self.n, self.m
        lp.col_cost_, lp.col_lower_ = junta(self.costes), np.zeros(self.n)
        lp.col_upper_ = junta(self.topes)
        lp.row_lower_, lp.row_upper_ = junta(self.minimos), junta(self.maximos)
        lp.a_matrix_.format_ = highspy.MatrixFormat.kColwise
        lp.a_matrix_.start_ = matriz.indptr
        lp.a_matrix_.index_ = matriz.indices
        lp.a_matrix_.value_ = matriz.data
        highs = highspy.Highs()
        opciones = dict(
            output_flag=False,
            solver="ipm",
            run_crossover="off",
            ipm_optimality_tolerance=tolerancia,
            threads=2,
        )
        for nombre, valor in opciones.items():
            highs.setOptionValue(nombre, valor)
        highs.passModel(lp)
        highs.run()
        if highs.getModelStatus() != highspy.HighsModelStatus.kOptimal:
            raise RuntimeError(f"Sin solución óptima: {highs.getModelStatus()}")
        return np.array(highs.getSolution().col_value)


def plantea(s, baterias=None, viento=0, coste_cable=COSTE_CABLE, sin_desierto=()):
    """Escribe el problema. Devuelve también dónde está cada variable.

    baterias: horas de consumo medio que se pueden guardar, o None para que las elija por coste.
    viento: GW de molinos que caben en cada zona.
    """
    p = Problema()
    nl, nz, t = len(s.lineas), len(s.viento), s.pasos
    na = ND + NR  # los desiertos y las regiones pueden tener baterías
    cabe = SUPERFICIE * TOPE_DESIERTO * DENSIDAD / 1000
    cabe = np.where(np.isin(list(DESIERTOS), sin_desierto), 0, cabe)
    guarda = 0 if baterias == 0 else np.inf
    # Un coste mínimo por usar cada cosa evita que la energía dé vueltas sin motivo.
    uso, uso_linea = s.peso * 0.02, np.outer(s.km, s.peso) * 2e-5

    v = SimpleNamespace(
        ida=p.variables((nl, t), uso_linea),
        vuelta=p.variables((nl, t), uso_linea),
        cable=p.variables((nl,), (s.km + (MAR - 1) * s.km_mar) / 1000 * coste_cable),
        placas=p.variables((ND,), COSTE_PLACA, cabe),
        molinos=p.variables((nz,), COSTE_MOLINO[:nz], viento),
        da_desierto=p.variables((ND, t)),
        da_viento=p.variables((nz, t)),
        da_casa=p.variables((NR, t), tope=s.propio),
        recibe=p.variables((NR, t), uso),
        envia=p.variables((NR, t), uso),
        carga=p.variables((na, t), uso, guarda),
        descarga=p.variables((na, t), uso, guarda),
        guardado=p.variables((na, t), tope=guarda),
        bateria=p.variables((na,), COSTE_BATERIA if baterias is None else 0),
        falta=p.variables((NR, t), s.peso * 3e5),
    )

    estacion = RENDIMIENTO_ESTACION
    for i in range(s.puntos):  # lo que entra en cada punto de la red es lo que sale
        terminos = []
        for a, (desde, hasta) in enumerate(s.lineas):
            llega = 1 - s.perdida[a]
            if desde == i:
                terminos += [(-1, v.ida[a]), (llega, v.vuelta[a])]
            if hasta == i:
                terminos += [(llega, v.ida[a]), (-1, v.vuelta[a])]
        if i < ND:
            terminos += [(estacion, v.da_desierto[i]), (estacion, v.descarga[i])]
            terminos += [(-estacion, v.carga[i])]
        elif i < na:
            terminos += [(estacion, v.envia[i - ND]), (-1, v.recibe[i - ND])]
        else:
            terminos += [(estacion, v.da_viento[i - na])]
        p.condicion(terminos, 0, 0)
    for j in range(NR):  # el consumo de cada región se cubre siempre
        terminos = [(1, v.da_casa[j]), (estacion, v.recibe[j]), (-1, v.envia[j])]
        terminos += [(-1, v.carga[ND + j]), (1, v.descarga[ND + j]), (1, v.falta[j])]
        p.condicion(terminos, s.consumo[j], s.consumo[j])
    for i in range(ND):  # nada da más de lo instalado
        p.condicion([(1, v.da_desierto[i]), (-s.sol[i], v.placas[i])], -np.inf, 0)
    for i in range(nz):
        p.condicion([(1, v.da_viento[i]), (-s.viento[i], v.molinos[i])], -np.inf, 0)
    for a in range(nl):
        p.condicion([(1, v.ida[a]), (1, v.vuelta[a]), (-1, v.cable[a])], -np.inf, 0)
    if baterias != 0:
        entra, sale = RENDIMIENTO_BATERIA * s.horas, s.horas / RENDIMIENTO_BATERIA
        for i in range(na):
            terminos = [(1, v.guardado[i][s.siguiente]), (-1, v.guardado[i])]
            p.condicion([*terminos, (-entra, v.carga[i]), (sale, v.descarga[i])], 0, 0)
            p.condicion([(1, v.guardado[i]), (-1, v.bateria[i])], -np.inf, 0)
        if baterias is not None:
            p.condicion([(1, b) for b in v.bateria[:, None]], -np.inf, baterias * s.medio)
    return p, v


def optimiza(s, tolerancia, **opciones):
    problema, donde = plantea(s, **opciones)
    x = problema.resuelve(tolerancia)
    return SimpleNamespace(**{nombre: x[i] for nombre, i in vars(donde).items()})


# ---------- Lectura de la solución ----------


def limpia(s, x):
    """Deja un solo sentido en cada línea y en cada batería, y recalcula lo demás."""
    neto = x.ida - x.vuelta
    entra = np.zeros((s.puntos, s.pasos))  # GW que las líneas dejan en cada punto
    for a, (desde, hasta) in enumerate(s.lineas):
        llega = 1 - s.perdida[a]
        entra[desde] -= np.where(neto[a] > 0, neto[a], neto[a] * llega)
        entra[hasta] += np.where(neto[a] > 0, neto[a] * llega, neto[a])
    pone, saca = np.maximum(-entra, 0), np.maximum(entra, 0)

    cambio = (x.guardado[:, s.siguiente] - x.guardado) / s.horas
    carga = np.maximum(cambio, 0) / RENDIMIENTO_BATERIA
    descarga = np.maximum(-cambio, 0) * RENDIMIENTO_BATERIA

    regiones = slice(ND, ND + NR)
    envia = pone[regiones] / RENDIMIENTO_ESTACION
    recibe = saca[regiones] * RENDIMIENTO_ESTACION
    da_desierto = pone[:ND] / RENDIMIENTO_ESTACION - saca[:ND] * RENDIMIENTO_ESTACION
    da_desierto = np.maximum(da_desierto - descarga[:ND] + carga[:ND], 0)
    da_viento = pone[ND + NR :] / RENDIMIENTO_ESTACION
    casa = s.consumo + envia + carga[ND:] - descarga[ND:] - recibe - x.falta
    return SimpleNamespace(
        neto=neto,
        pone=pone,
        carga=carga,
        descarga=descarga,
        envia=envia,
        recibe=recibe,
        da_casa=casa,
        da_desierto=da_desierto,
        da_viento=np.minimum(da_viento, s.viento * x.molinos[:, None]),
        # GW que se salen de lo posible. Deben ser casi cero
        error=max(
            -casa.min(),
            (casa - s.propio).max(),
            (da_desierto - s.sol * x.placas[:, None]).max(),
        ),
    )


def origen(s, y, minimo):
    """De qué punto viene la luz que gasta cada región en cada paso, en partes de uno.

    La energía se mezcla en cada punto por el que pasa. La última columna son las baterías
    de la propia región. "minimo" son los GW por debajo de los que no se sigue una mezcla.
    """
    n = s.puntos
    region = np.arange(NR)
    salida = np.zeros((NR, n + 1, s.pasos))
    for t in range(s.pasos):
        flujo = np.zeros((n, n))  # de la columna a la fila
        for a, (desde, hasta) in enumerate(s.lineas):
            gw = y.neto[a, t]
            if abs(gw) > minimo / 5:
                de, a_ = (desde, hasta) if gw > 0 else (hasta, desde)
                flujo[a_, de] += abs(gw) * (1 - s.perdida[a])
        # Incógnitas: la mezcla en cada punto de la red y, después, en cada región.
        sistema, fuente = np.eye(n + NR), np.zeros((n + NR, n + 1))
        total = flujo.sum(1) + y.pone[:, t]
        for i in np.where(total > minimo)[0]:
            sistema[i, :n] -= flujo[i] / total[i]
            if ND <= i < ND + NR:
                sistema[i, n + i - ND] -= y.pone[i, t] / total[i]
            else:
                fuente[i, i] = y.pone[i, t] / total[i]
        casa, bateria = np.maximum(y.da_casa[:, t], 0), y.descarga[ND:, t]
        total = casa + bateria + y.recibe[:, t]
        for r in region[total > minimo]:
            sistema[n + r, ND + r] -= y.recibe[r, t] / total[r]
            fuente[n + r, ND + r] += casa[r] / total[r]
            fuente[n + r, n] = bateria[r] / total[r]
        salida[:, :, t] = np.linalg.solve(sistema, fuente)[n:]
    return salida


# Grupos del gráfico de la aplicación: 0 es el sol propio, 5 las baterías y 6 el viento.
GRUPOS = {
    1: "EUR SAH ARA KAL NAF SSA MEA",
    2: "AUS OCE",
    3: "GOB THA CHN SAS JKT SEA RUS",
    4: "SON ATA NAE NAW MCC SAM",
}
GRUPO_DE = {punto: g for g, puntos in GRUPOS.items() for punto in puntos.split()}


def agrupa(s, mezcla):
    """Porcentaje de cada grupo de orígenes, por región y paso."""
    pct = np.zeros((NR, 7 if len(s.viento) else 6, s.pasos))
    for r in range(NR):
        for i in range(s.puntos):
            grupo = 0 if i == ND + r else 6 if i >= ND + NR else GRUPO_DE[IDS[i]]
            pct[r, grupo] += mezcla[r, i] * 100
        pct[r, 5] += mezcla[r, -1] * 100
    return pct


def filas(s, x, y, pct):
    """La red en el formato de la aplicación: líneas, desiertos, viento y regiones."""
    salida = []
    for a, (i, j) in enumerate(s.lineas):
        if x.cable[a] >= 4:
            neto = np.where(np.abs(y.neto[a]) < 4, 0, y.neto[a])
            km, mar = (int(round(k[a], -1)) for k in (s.km, s.km_mar))
            cable = int(round(x.cable[a]))
            salida.append(dict(t="arco", i=i, j=j, km=km, mar=mar, cap=cable, v=enteros(neto)))
    bateria = y.descarga - y.carga
    for i in range(ND):
        salida.append(dict(t="desierto", i=i, v=enteros(y.da_desierto[i]), b=enteros(bateria[i])))
    for i in range(len(s.viento)):
        salida.append(dict(t="viento", i=i, v=enteros(y.da_viento[i])))
    for j in range(NR):
        salida.append(
            dict(
                t="region",
                i=j,
                v=enteros(y.recibe[j] - y.envia[j]),
                b=enteros(bateria[ND + j]),
                d=enteros(s.consumo[j]),
                o=np.rint(pct[j]).astype(int).T.ravel().tolist(),
            )
        )
    return salida


def resumen(s, x):
    """Tamaño y coste de la red. Los costes, en billones de euros."""
    coste_km = s.km + (MAR - 1) * s.km_mar
    return SimpleNamespace(
        cable=(x.cable * s.km).sum() / 1e6,  # millones de GW por km
        lineas=x.cable.sum() / 12,  # líneas de 12 GW, como la mayor del mundo
        horas=x.bateria.sum() / s.medio,  # horas de consumo mundial en baterías
        placas=x.placas.sum() / 1000,  # TW
        cubierto=100 * x.placas / (SUPERFICIE * DENSIDAD / 1000),  # % de cada desierto
        por_desierto=x.placas,  # GW
        molinos=x.molinos,  # GW
        coste_cable=(x.cable * coste_km).sum() / 1e6 * COSTE_CABLE,
        coste_placas=x.placas.sum() / 1000 * COSTE_PLACA,
        coste_molinos=(x.molinos * COSTE_MOLINO[: len(x.molinos)]).sum() / 1000,
        coste_baterias=x.bateria.sum() / 1000 * COSTE_BATERIA,
        sin_luz=100 * (x.falta.sum(0) * s.peso).sum() / s.medio,  # % del consumo
    )


def guarda(nombre, x):
    np.savez_compressed(INTERMEDIO / f"red_{nombre}.npz", **vars(x))


def abre(nombre):
    with np.load(INTERMEDIO / f"red_{nombre}.npz") as f:
        return SimpleNamespace(**f)
