# Guía para diseñar el One Pager de B2B HTML (HTML WORLD)

Esta guía es para quien diseña el one pager **sin acceso a datos oficiales**. Explica el negocio, las métricas, cómo se leen y qué órdenes de magnitud esperar. Todos los números de la guía son **ilustrativos y amplios**: sirven para dimensionar tipografía, escalas y formatos, no para citar.

## 1. Qué es B2B HTML

- Despegar vende viajes (hoteles, vuelos, paquetes, actividades, autos, seguros, alquileres) a través de varios canales. **B2B HTML** es el canal donde **agencias de viaje afiliadas** entran a una plataforma web de Despegar (HTML, con usuario y clave), buscan, cotizan y reservan para sus clientes finales.
- Es distinto de **API** (conexión sistema a sistema con mayoristas) y de **B2B2C / White Labels** (bancos, aerolíneas, retailers que venden con la tecnología de Despegar). El one pager es solo HTML.
- Nombres equivalentes del mismo canal: `MIN` (en el P&L), `Agencias afiliadas` (en el Daily), `b2b_min` (en el Managerial).
- La agencia **cobra una comisión** por cada reserva. Para Despegar es un costo de ventas ("affiliates").
- Cada agencia pertenece a un **grupo** (cadena o consolidador) y la atiende un **KAM** (ejecutivo de cuenta), que reporta a un **director**.

## 2. Países

Argentina, Brasil, México, Chile, Colombia, Perú, y "Otros" (Ecuador, Uruguay, Paraguay y otros países juntos). Brasil, México y Argentina concentran la mayor parte del volumen. **RG** es una línea especial de ajuste/regional: no es un país de venta, mostrarla aparte o dejarla fuera.

## 3. Métricas: qué significa cada una

| Métrica | Qué es | Tipo | Cómo se muestra |
|---|---|---|---|
| **GB** (Gross Bookings) | Valor total de lo vendido, antes de descontar nada | USD | `USD 12,4 M`; en tablas chicas `12,4 M` |
| **Orders** (Órdenes) | Cantidad de reservas | entero | `38.500` |
| **NR** (Net Revenue) | Ingreso neto de Despegar por la venta: margen + fees − comisiones de agencia | USD | igual que GB |
| **OC** (Operating Contribution) | Lo que queda del NR después de costos variables (cancelaciones, procesamiento de tarjetas, cuotas, incentivos). Es la métrica de rentabilidad | USD | igual que GB; puede ser negativa |
| **Comisión** | Lo que se le paga a las agencias | USD, viene negativa | mostrar en positivo, o como % del GB |
| **FVM** | Métrica gestional de margen por reserva, disponible por día. Puede ser negativa | USD | como NR |
| **Ticket** | GB ÷ órdenes | USD | `USD 320` |
| **Take rate** | NR ÷ GB | % | `5,8%` |
| **Comisión % GB** | Comisión ÷ GB | % | `4,2%` |
| **Agencias activas** | Agencias distintas con al menos 1 orden en el período | entero | `1.250` |
| **Agencias frecuentes** | Compraron en 3 o más de las últimas 4 semanas | entero / % de la cartera | `410` |
| **Cumplimiento** | Real ÷ Budget | % | ver semáforo (sección 6) |
| **YoY / vs LY** | Variación contra el mismo período del año anterior | % | `+12%` o `-4%` con flecha |

### Dos formas de contar la venta (importante)

- **GD** (por fecha de reserva): lo que se vendió ese día/mes. Es la lectura comercial del Daily.
- **RI** (por reconocimiento): lo que se reconoce contablemente cuando se concreta el servicio. Es la lectura del P&L.
- Los dos totales **no coinciden en un mes**. El one pager debe decir cuál muestra en un rótulo visible. Por defecto, el P&L contable (RI) para GB / NR / OC.
- El NR del detalle por agencia puede quedar 10–20% por debajo del contable. Para totales y NR manda el contable; el detalle por agencia sirve para rankings y participaciones.
- **OC por agencia es estimado** (el contable no abre por agencia). Rotularlo "estimado".

## 4. Escenarios y comparaciones

- **Real**: lo ocurrido. **Budget**: el plan del año. **Forecast**: la proyección actualizada. **Run Rate**: proyección que extrapola el ritmo reciente. **LY**: el mismo período del año anterior.
- Año fiscal: abril a marzo (FY27 = abr-26 a mar-27). Mostrar **YTD** (acumulado del año fiscal) y **último mes cerrado**. Los meses abiertos son parciales: no comparar un mes abierto contra uno cerrado sin avisarlo ("MTD").

## 5. Qué puede mostrar el one pager

### Por país (entrada principal)
- KPIs: GB, NR, OC, órdenes, ticket, take rate, comisión % GB, agencias activas. Cada uno con YTD, vs Budget y vs LY.
- Mini evolutivo mensual (12 meses) de GB y NR.
- Mezcla por producto (Hoteles, Vuelos, Paquetes, Actividades, Otros).
- Top agencias del país (Top 5–10) con participación y variación.
- Medios de pago y cuotas: participación del GB (tarjeta de crédito, débito, efectivo, diferido, cuenta de la agencia, billetera; cuotas 1, 3, 6, 10, 12).
- Top destinos y top productos (hoteles, aerolíneas, rutas).
- Recurrencia: agencias frecuentes vs cartera.

### Por agencia
- Identidad: código, nombre, grupo, KAM, director, país.
- GB, órdenes, NR, comisión, ticket, take rate; evolución mensual; YoY.
- Mezcla por producto y medios de pago; top destinos.
- Estado de recurrencia: frecuente / en riesgo / inactiva.
- Su ranking y participación dentro del país (Pareto).

### Por producto
Por ahora no se sabe si va. Si entra: GB, NR, órdenes y participación por producto y país; top hoteles, aerolíneas y rutas.

## 6. Reglas de lectura visual

- **Semáforo por cumplimiento**: ≥100% verde, 80–99,99% amarillo, <80% rojo. Solo esos tres colores; no usar rojo/verde para otra cosa.
- Formato numérico en español rioplatense: miles con punto, decimales con coma (`1.250`, `5,8%`). Montos grandes en M (millones) o K (miles).
- Cada número lleva su métrica al lado (GB, NR, OC u Orders); nunca una cifra suelta.
- Variaciones con signo y flecha. Una cifra negativa de OC o FVM no es un error: mostrarla tal cual.
- Rotular siempre: período, base (reconocimiento o reserva), moneda (USD nominal) y fecha de actualización.
- Si falta un dato, mostrar "s/d", no cero.

## 7. Rangos ilustrativos (inventados, deliberadamente amplios)

Usarlos solo para probar el diseño con valores realistas en forma, no en precisión.

**Por país, un mes cerrado**

| Métrica | Países grandes (BR, MX, AR) | Países chicos (CL, CO, PE, Otros) |
|---|---|---|
| GB | USD 5 M – 60 M | USD 0,5 M – 15 M |
| Órdenes | 10 mil – 150 mil | 1 mil – 40 mil |
| NR | USD 0,3 M – 4 M | USD 0,03 M – 1 M |
| OC | USD 0,1 M – 2 M (puede ser negativo) | USD −0,05 M – 0,5 M |
| Comisión | USD 0,2 M – 3 M | USD 0,02 M – 0,8 M |
| Agencias activas | 400 – 3.000 | 50 – 800 |

**Acumulado YTD (hasta 9 meses)**: multiplicar por ~6–9 los rangos mensuales.

**Ratios**: ticket USD 150 – 900. Take rate 3% – 9%. Comisión % GB 2% – 7%. Cumplimiento vs Budget 70% – 130%. YoY −20% a +40%. Órdenes por agencia activa al mes: 1 – 200 (muy desparejo).

**Por agencia (un mes)**: la distribución es de cola larga. La agencia #1 de un país puede mover USD 0,3 M – 5 M de GB; la #10, USD 50 mil – 600 mil; la mediana, USD 1 mil – 20 mil. Las 10 primeras suelen concentrar 20%–45% del GB del país. Medianas de ticket: USD 200 – 600.

**Medios de pago (participación del GB)**: tarjeta de crédito 55–85%, débito 3–12%, cuenta de la agencia 5–25%, efectivo/diferido/billetera 1–10% cada uno. Cuotas: 1 cuota 30–60%, 3 / 6 / 10 / 12 el resto.

**Mezcla por producto (GB)**: Hoteles 30–55%, Vuelos 25–50%, Paquetes 5–20%, Actividades, autos y seguros 2–8% cada uno.

**Recurrencia**: agencias frecuentes 15%–40% de las activas.

## 8. Qué NO inventar ni afirmar

- No mostrar datos de una agencia como reales. Todo es de maqueta.
- No mezclar HTML con API ni con B2B2C en el mismo número.
- No presentar el OC por agencia como contable.
- Autos, seguros y cruceros no aparecen en los rankings de productos top.
