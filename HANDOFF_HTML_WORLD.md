# HANDOFF — cambios HTML WORLD (pedido de tomas.rombola, 2026-12-16)

Código: `Ownia_B2B_Ecosystem/html-world/src/App.tsx` (UI). Flujo: CLAUDE.md, fila "HTML WORLD".

## Cambios
1. **One Pager (Pestaña 7, `OnePagerPais`, ~l.10081)**
   - Moneda: USD a **TC Budget FY27** (hoy el toggle lo llama "Organic (TC Budget FY27)", ~l.10599). Pedido del usuario: "nominal con tipo de cambio del budget" = esa misma serie. Dejarla **por defecto** en el One Pager y rotularla "USD a TC Budget FY27" (no "organic").
   - Base de fecha: toggle **Fecha de gestión (reserva)** / **Fecha de reconocimiento**, igual que la Pestaña 1 y el Daily (P&L operativo). Reusar `gestion_real` (Daily b2b_gd) y `gestion` (P&L contable ≈ reconocimiento) + `DATA_ORG_BY_BASIS` (~l.500-550). En gestión no hay OC: mostrar FVM y decirlo (mismo texto que Pestaña 1, ~l.10595).
2. **Sacar todo lo de "¿Qué falta?"** en la UI de HTML World: botón/listado `faltantes` (~l.10637) y cualquier otro texto "qué falta" en App.tsx. No tocar el campo `faltantes` del server (`server/html-world-data.js`, tests lo usan) salvo que quede sin uso; en ese caso dejarlo.

3. **Pestaña Evolución**: mismo toggle Fecha de gestión / Fecha de reconocimiento (y TC Budget) que el One Pager.
4. **Tooltips/hover en modo oscuro**: hoy muchos quedan negro sobre negro. Revisar TODOS los `<Tooltip>` de Recharts (`contentStyle`, `labelStyle`, `itemStyle`, `cursor`) y los tooltips custom: usar un estilo único dark-aware (fondo slate-800/900, texto claro, borde sutil; extender `opTooltipStyle(darkMode)` ~l.10020 y aplicarlo en todos, incl. ~l.6011-6197, 8305-9447). Chequear también `cursor` de barras (no un bloque negro opaco) y `activeDot`. Verificar en el navegador en modo oscuro pasando el mouse por cada gráfico.
5. **Medios de pago**: no mostrar tarjeta crédito/débito/pago diferido/reservá y pagá después. Tiene que ser la **forma de pago de la agencia**: promesa de pago, cuenta corriente, prepago, etc. Hoy el medio sale de `payment_methods` de `data.lake.channels_bo_product` (`Daily_Dashboard/html_world_sync.py` ~l.38 y ~l.253). Buscar en el Datalake el campo de forma de pago / condición comercial de la agencia (ej. tipo de cuenta/crédito de la agencia o de la reserva B2B), cambiar la query y la sección de la UI (`py Daily_Dashboard/html_world_sync.py --dry-run` para validar). Si no se encuentra un campo confiable, NO inventar: dejar anotado en este HANDOFF qué se buscó y frenar este punto.
6. **Renombrar "Demanda · Agencias" → "Venta de agencias"** (~l.10221 y cualquier otro "Demanda" referido a venta; demanda = searches).
7. **¿En qué vendemos?**: armar 3 tablas lado a lado — País · Destino · Producto (Hotel / Vuelo / Actividad…) — con filtrado cruzado: click en una fila de cualquiera filtra las otras dos (con chips para limpiar). Usar los datos de top productos/rutas de html_world.json; si falta el cruce país×destino×producto, sumarlo al pipeline.
8. **Filtro embebido del tablero**: asegurar que TODAS las secciones (incl. Ejecutivos KAM y Comisiones, que en lo demás quedan como están) respeten el filtro global del tablero. Recorrer cada pestaña y listar/corregir las que lo ignoran.

## Decisiones del usuario (2026-12-16, no volver a preguntar)
- **Moneda**: se ve **siempre organic (TC Budget FY27)**. One Pager y Evolución: solo organic, sin toggle nominal, rotulado "USD organic (TC Budget FY27)". En el resto del tablero, organic por defecto. Esto reemplaza lo dicho en el punto 1 sobre el rótulo.
- **Medios de pago (punto 5)**: si no hay campo confiable de forma de pago de la agencia, **dejar la sección como está** (no ocultarla) y anotar qué se buscó.
- **¿En qué vendemos? (punto 7)**: selector de métrica **GB / NR / FVM**, columna de **share**; selector de destino **ciudad** (default) o **país destino**. La base es **gestional (fecha de gestión, P&L operativo)**, no reconocimiento: si html_world.json no trae ese cruce por fecha de gestión, sumarlo al pipeline `Daily_Dashboard/html_world_sync.py` (dry-run y después corrida real para que suba la data; mirror `py Ownia_B2B_Ecosystem/mirror/ownia_mirror.py` si corresponde). Si NR no existe a ese nivel, mostrar GB y FVM y dejar NR deshabilitado con tooltip del motivo.
- **Publicar**: al final, pull, auditoría, push y deploy en Ownia (ver Verificación).
- **No frenar**: el usuario no está. Ante una duda, elegir lo razonable, anotarlo en "Supuestos" abajo y seguir.

## Verificación
- `npm test` + `npm run build:html-world` en `Ownia_B2B_Ecosystem/` (commitear el build en `public/html-world/`).
- Revisar en local (`npm run dev`): One Pager con toggle de base y TC Budget; ningún "Qué falta" visible.
- Commit en `main` por punto (git pull antes, revisar git diff).
- **Publicación final** (autorizada por el usuario): `git pull` → agente `auditor-de-codigo` sobre HTML WORLD (App.tsx + html_world_sync.py + server/html-world-data.js); corregir hallazgos bloqueantes (si uno no se puede corregir, NO publicar y anotarlo) → `npm test` + build → `git push` de main → sync a `main` de `despegar/B2B_Ecosystem_APP` (`node scripts/sync-to-ownia-repo.js`, ver `Ownia_B2B_Ecosystem/CONTEXT.md`, "Flujo para publicar") → redeploy con la skill `ownia-deploy` → chequear estado/logs de la app.
- Python: `C:\Users\tomas.rombola\AppData\Local\Python\pythoncore-3.14-64\python.exe` (no está en PATH; ver memoria del pipeline para credenciales/DATALAKE_HOST).

## Supuestos tomados durante la corrida
- Punto 2: se dejó `faltantes` en DATA_STATE (server/tests lo usan); solo se sacó la UI y el "(ver faltantes)" de los textos.
- Punto 6: renombrado en título de sección, pestaña y narrativas del copiloto; "Demanda" sigue solo donde es searches.
- Punto 4: `tipProps(darkMode)` único (contentStyle+labelStyle+itemStyle+cursor) aplicado a los 19 Tooltip de Recharts; los tooltips custom ya eran dark-aware. Verificado en navegador (dark, data live local): barrido de todos los charts de las 7 pestañas, fondo slate-900 y texto claro (lum>=231); solo los scatter (tooltip custom, puntos chicos) no se pudieron hover por script. Los sparklines de One Pager no tienen tooltip.
- Puntos 1 y 3: la Pestaña 1 ya tenía el toggle de base; se extrajo a `DateBasisToggle` y se usa también en la 7 (estado `dateBasis` compartido entre ambas). Se eliminó el toggle Nominal/Organic (`FxModeToggle`) y se reemplazó por el rótulo fijo `FxBadge` "USD organic (TC Budget FY27)". Si una base no tiene organic cae a nominal y el rótulo lo dice. `computeDataset` pasa a organic por defecto (resto del tablero, copiloto y pestañas 2-6 usan la serie de mercado organic); los bloques que vienen del Datalake (agencias, productos, medios de pago, comisiones) no tienen versión organic y quedan en USD nominal.
- Punto 8 (auditoría por pestaña, probado en navegador con data live): País se aplica en las 7 pestañas (incl. KAM y Comisiones); Búsqueda en tablas filtra Pestañas 2, 4, 5, 6 y la 3 la resalta (diseño existente); la 7 la ignoraba -> ahora filtra los rankings de agencias, KAM y comisiones y lo avisa; Vertical solo tiene sentido en la 4; Base de fecha aplica a 1 y 7 (las 2-6 salen de html_world.json por reconocimiento: se agregó un aviso cuando la base elegida es gestión). Filtro Métrica solo en la 1. Decisión: no se filtran KPIs/charts de 2-6 por búsqueda (es "búsqueda en tablas").
- Test `pnl_conso.py (unittest)` falla por entorno (python no está en PATH), preexistente; el resto 363 OK.

## Estado
- [x] 1  - [x] 2  - [x] 3  - [x] 4  - [ ] 5  - [x] 6  - [ ] 7  - [x] 8  - [ ] tests/build  - [ ] commit
- Orden sugerido (de barato a caro): 2, 6, 4, 1, 3, 8, 7, 5. Commit por punto o por grupo, así un corte por límite de uso no pierde trabajo.
