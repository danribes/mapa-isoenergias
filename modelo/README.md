# El modelo

Calcula los datos que dibuja la aplicación: cuánta energía da el sol en cada sitio y mes, cuánto falta en cada región, y qué red de placas, molinos, cables y baterías lo cubre al menor coste.

## Hacer el cálculo

Hace falta Python 3.11 o posterior y unos 110 MB para los datos de origen, que se descargan solos.

```bash
cd modelo
python3 -m venv .venv
source .venv/bin/activate        # en Windows: .venv\Scripts\activate
pip install -r requirements.txt
python calcula.py
```

Tarda algo más de media hora con dos núcleos. Casi todo se va en la vista por horas y en la semana real. Al terminar, los archivos de `datos/` quedan al día y basta con recargar la aplicación.

También se puede repetir solo una parte. Por ejemplo, tras cambiar los desiertos o las pérdidas en `comun.py`:

```bash
python calcula.py meses exporta cifras
```

## Los pasos

| Paso | Qué hace | Tiempo |
|---|---|---|
| `fuentes.py` | Descarga los datos de origen, siempre en la misma versión | menos de 1 min |
| `sol.py` | Energía de un kW de placas en todo el mundo, por mes y por hora | segundos |
| `consumo.py` | Consumo de las catorce regiones y sol de sus propias placas | segundos |
| `viento.py` | Viento de 2015 en ocho zonas y elección de las semanas reales | segundos |
| `cables.py` | Trazado más barato entre cada dos puntos, con el mar al doble | segundos |
| `meses.py` | Reparto por meses: 3.577 casos | 2 min |
| `horas.py` | Red del día medio de cada mes, según las horas de batería | 8 min |
| `semanas.py` | Red con el tiempo real de una semana de cada mes de 2015 | 24 min |
| `exporta.py` | Escribe `base.json` y `campo.json` | segundos |
| `cifras.py` | Vuelve a calcular las cifras que citan los textos de la aplicación | segundos |

`comun.py` guarda los lugares y los supuestos: superficie y posición de los desiertos, países de cada región, zonas de viento, pérdidas y costes. `sistema.py` junta sol y consumo, y `red.py` es el modelo de red que comparten las horas y las semanas.

## Cómo decide

* **Lo que falta.** Cada región pone en casa las placas justas para cubrirse sola en su mejor mes. Lo que le falta en los demás es el hueco que hay que traer de fuera.
* **Por meses.** Un programa lineal busca, para los doce meses a la vez, el cable mínimo que tapa todos los huecos con lo que da cada desierto y cada zona de viento.
* **Por horas y semanas.** Otro programa lineal elige a la vez placas, molinos, cables y baterías, y cómo se usan en cada paso, para que nunca falte luz y la inversión sea la menor.
* **De dónde viene la luz.** Con la red resuelta, se sigue la energía punto por punto, suponiendo que en cada uno se mezcla todo lo que entra.

Los dos problemas se resuelven con [HiGHS](https://highs.dev).

Si se repite el cálculo, la red y su coste salen iguales, pero algunos flujos de las vistas por horas pueden cambiar entre rutas que cuestan lo mismo. Al repetirlo desde cero cambió entre un 1 y un 3 % de ellos, y las cifras de los textos salieron idénticas.

## Entradas que van en el repositorio

* `entradas/ciudades.csv`: horas de sol de cada mes en 171 ciudades, de la [lista de Wikipedia](https://en.wikipedia.org/wiki/List_of_cities_by_sunshine_duration), que se comparte con licencia [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). La posición es la de [GeoNames](https://www.geonames.org), con licencia CC BY 4.0.
* `entradas/tierra.npz`: qué es tierra y qué es mar, en celdas de medio grado, a partir de Natural Earth, de dominio público.

El consumo y el viento hora a hora de OSeMOSYS Global vienen a su vez de PLEXOS-World 2015: [Brinkerink y otros, 2021](https://cora.ucc.ie/handle/10468/10840).
