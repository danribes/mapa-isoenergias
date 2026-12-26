# Mapa de isoenergías

**[Abrir la aplicación](https://danribes.github.io/mapa-isoenergias/)**

![Mapa mundial con líneas de igual energía solar y flechas de los desiertos y zonas de viento a las regiones que se quedan cortas](iconos/compartir.png)

Un mapa del tiempo, pero de energía. Cada línea une los lugares donde un kilovatio de placas solares da la misma energía al día, como las isobaras unen la misma presión. Las flechas llevan la energía desde ocho desiertos y ocho zonas de viento hasta las catorce regiones que cada mes se quedan cortas.

*In English: an interactive world map of solar and wind energy. Isolines join places with equal solar output, and arrows show which deserts and wind zones would cover each region's seasonal and hourly gaps, with the cables and batteries that would take. The interface is in Spanish.*

## Qué se puede hacer

* **Por meses.** Ver qué región se queda corta cada mes y quién la cubre. Se eligen los desiertos, la parte que se llena de placas y si hay viento.
* **Por horas.** Mover la hora del día, con la noche avanzando, y comparar cuánto cable hace falta con más o menos baterías.
* **Una semana real.** Ver el sol, el viento y el consumo de una semana de cada mes de 2015, en tramos de tres horas.
* **Infraestructura.** Debajo del mapa, una tabla dice qué hay en cada punto (planta solar, parque eólico o región de consumo) y su potencia, y otra el tipo de cada línea y su capacidad máxima.
* **Compartir.** La dirección de la página lleva siempre a lo que se está viendo. Por ejemplo, [enero solo con sol](https://danribes.github.io/mapa-isoenergias/?mes=1&viento=no) o [la 1:00 de diciembre sin baterías](https://danribes.github.io/mapa-isoenergias/?vista=horas).
* **Descargar.** Cada tabla se copia o se baja en CSV, lista para una hoja de cálculo en español.
* **Instalar.** Se puede instalar en el ordenador o en el móvil, y funciona sin conexión después de la primera visita.

## Abrirla en el ordenador

No hay nada que compilar. Hace falta un servidor local porque el navegador no deja leer los datos desde un archivo suelto:

```bash
git clone https://github.com/danribes/mapa-isoenergias
cd mapa-isoenergias
python3 -m http.server 8000
```

Y después, abrir <http://localhost:8000>.

## Qué hay en cada carpeta

| Carpeta o archivo | Contenido |
|---|---|
| `index.html` | La página, con los textos de las cuatro secciones |
| `css/app.css` | Colores, letra y disposición, en claro y en oscuro |
| `js/` | La aplicación, en módulos pequeños. Empieza en `app.js` |
| `js/vendor/` | Tres piezas de [D3](https://d3js.org): `d3-geo`, `d3-contour` y `d3-array` |
| `datos/` | Los resultados del modelo que dibuja el mapa, en JSON |
| `sw.js` | La copia que permite abrirla sin conexión |
| `modelo/` | El cálculo en Python que produce los datos, con su [explicación](modelo/README.md) |

### Los datos

Salen de `modelo/` y se pueden rehacer con `python calcula.py`.

* `base.json`: supuestos, desiertos, regiones, zonas de viento, distancias y resultados generales.
* `campo.json`: energía solar de cada mes en una rejilla de 2 grados.
* `envios-sol-*.json` y `envios-viento-*.json`: reparto por meses para cada grupo de desiertos (`m`, un bit por desierto) y cada porcentaje cubierto. Cada fila de `f` es origen, región y los doce meses en GW.
* `horas-*.json`: red de un día medio de cada mes según las horas de batería.
* `semana-sol.json` y `semana-viento.json`: red con el tiempo real de 2015.
* `tierra.json`: contornos de los continentes, de Natural Earth.

## Fuentes

| Dato | Fuente |
|---|---|
| Horas de insolación y temperatura | [BIOME4](https://github.com/jedokaplan/biome4) |
| Horas de sol de 171 ciudades | [Wikipedia](https://en.wikipedia.org/wiki/List_of_cities_by_sunshine_duration) |
| Cielo despejado | [pvlib](https://github.com/pvlib/pvlib-python) |
| Nubes en el mar | [ISCCP, en assessed-cloud-fbks](https://github.com/mzelinka/assessed-cloud-fbks) |
| Consumo eléctrico por país | [Our World in Data y Ember](https://github.com/owid/energy-data) |
| Consumo, sol y viento hora a hora de 2015 | [OSeMOSYS Global](https://github.com/OSeMOSYS/osemosys_global), a partir de [PLEXOS-World](https://cora.ucc.ie/handle/10468/10840) |
| Continentes | [Natural Earth](https://www.naturalearthdata.com), en [world-atlas](https://github.com/topojson/world-atlas) |
| Letra | [Archivo](https://github.com/Omnibus-Type/Archivo), con licencia SIL OFL 1.1 |

Los costes, las pérdidas y los estudios sobre el suelo están enlazados en la sección [Método](https://danribes.github.io/mapa-isoenergias/#metodo) y en [El suelo](https://danribes.github.io/mapa-isoenergias/#suelo).

## Límites

Es un modelo para comparar, no un proyecto. El nivel de sol puede desviarse alrededor de un 10 %, y más en zonas como Sichuan o el Tíbet. No cuenta la hidráulica ni la nuclear, que reducirían los huecos. La semana real usa una semana de cada mes, así que puede no incluir la peor calma del año. El dato de Patagonia es el de toda Argentina y seguramente se queda corto. Los costes sirven para comparar unas redes con otras, no para presupuestar.
