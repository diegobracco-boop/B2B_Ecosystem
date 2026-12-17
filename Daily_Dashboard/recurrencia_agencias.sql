-- =============================================================================
-- DETALLE POR AGENCIA de la recurrencia (pestania Recurrencia de HTML WORLD). Es la COLA de la query de
-- recurrencia_alta_frecuencia.sql: recurrencia_sync.py le antepone, tal cual, los CTE cal / sem / bo / ord / pais de
-- esa query (calendario, estado BO, agencia, pais) y le agrega esto. Asi la definicion no se duplica y el numero de
-- agencias frecuentes por pais cuadra con recurrencia_b2b.json (card 171400).
-- Cortes = las 3 ultimas semanas comerciales (rn 3 = anteultima cerrada, rn 2 = ultima cerrada, rn 1 = en curso). Para cada una
-- se arma su ROLL (4 semanas terminando en ella) a su foto: bit w = la agencia compro (orden VIVA a la foto) en la semana w de
-- la ventana. Frecuente = 3 o mas semanas de 4 (roll_frecuentes_vivas de la card).
-- GB por semana (USD, bi_pnlop_fact_current_model, ordenes vivas hoy, por fecha de reserva) de las 6 semanas que cubren los tres
-- cortes: sa = 0 (la mas vieja) .. 5 (la semana en curso).
-- Salida larga (tipo): 'M' = (a = rn, b = w, n = ordenes vivas), 'G' = (b = sa, n = ordenes, gb), 'A' = atributos de la agencia,
-- 'C' = un corte (agencia_id = lunes de su semana, a = rn, b = semana del mes, n = semanas del mes, pais = estado,
-- nombre = mes comercial, kam = domingo, director = foto).
-- =============================================================================
cuts AS (
    SELECT * FROM (SELECT s.*, ROW_NUMBER() OVER (ORDER BY s.s_desde DESC) AS rn FROM sem s) WHERE rn <= 3
),
cur AS (SELECT max(s_desde) AS cd FROM sem),
gbtx AS (
    SELECT CAST(transaction_code AS VARCHAR) AS tx, SUM(gb_without_distorted_taxes_usd) AS gb
    FROM data.analytics.bi_pnlop_fact_current_model
    WHERE line_of_business = 'B2B' AND date_reservation_year_month >= date_format(date_add('month', -3, current_date), '%Y-%m')
    GROUP BY 1
),
det AS (
    SELECT c.rn, o.agencia_id, date_diff('day', c.r_desde, o.rd) / 7 + 1 AS w, o.transaction_code
    FROM cuts c JOIN ord o ON o.rd BETWEEN c.r_desde AND c.s_hasta
    WHERE o.xd IS NULL OR o.xd > c.foto
),
mk AS (
    SELECT rn, agencia_id, w, COUNT(DISTINCT transaction_code) AS n FROM det GROUP BY 1, 2, 3
),
gbw AS (
    SELECT o.agencia_id, date_diff('day', date_add('day', -35, cur.cd), o.rd) / 7 AS sa,
           COUNT(DISTINCT o.transaction_code) AS n, SUM(COALESCE(g.gb, 0)) AS gb
    FROM ord o CROSS JOIN cur
    LEFT JOIN gbtx g ON g.tx = CAST(o.transaction_code AS VARCHAR)
    WHERE o.rd BETWEEN date_add('day', -35, cur.cd) AND current_date AND o.xd IS NULL
    GROUP BY 1, 2
),
ag AS (SELECT agencia_id FROM mk GROUP BY 1 UNION SELECT agencia_id FROM gbw GROUP BY 1),
cartera_ag AS (
    SELECT TRIM(agency_code) AS agency_code,
           MAX(NULLIF(TRIM(ag_name), '')) AS agency_name,
           MAX(CASE WHEN kam IS NULL OR TRIM(kam) = '' OR UPPER(TRIM(kam)) IN ('TBD', 'TEST', 'N/A')
                    THEN 'SIN KAM' ELSE TRIM(kam) END) AS kam,
           MAX(CASE WHEN director IS NULL OR TRIM(director) = '' OR UPPER(TRIM(director)) IN ('TBD', 'TEST')
                    THEN 'Sin director' ELSE TRIM(director) END) AS director
    FROM data.lake.cartera_b2b
    WHERE partition_date = (SELECT MAX(partition_date) FROM data.lake.cartera_b2b)
    GROUP BY 1
)
SELECT 'M' AS tipo, agencia_id, rn AS a, w AS b, n, CAST(0 AS DOUBLE) AS gb,
       CAST(NULL AS VARCHAR) AS pais, CAST(NULL AS VARCHAR) AS nombre, CAST(NULL AS VARCHAR) AS kam, CAST(NULL AS VARCHAR) AS director
FROM mk
UNION ALL
SELECT 'G', agencia_id, 0, sa, n, gb, NULL, NULL, NULL, NULL FROM gbw
UNION ALL
SELECT 'A', g.agencia_id, 0, 0, 0, 0,
       CASE p.country_code
            WHEN 'BR' THEN 'Brasil'    WHEN 'MX' THEN 'Mexico' WHEN 'CO' THEN 'Colombia'
            WHEN 'AR' THEN 'Argentina' WHEN 'CL' THEN 'Chile'  WHEN 'PE' THEN 'Peru'
            ELSE 'Other Countries' END,
       c.agency_name, COALESCE(c.kam, 'SIN KAM'), COALESCE(c.director, 'Sin director')
FROM ag g
LEFT JOIN pais p ON p.agencia_id = g.agencia_id
LEFT JOIN cartera_ag c ON c.agency_code = g.agencia_id
UNION ALL
SELECT 'C', CAST(s_desde AS VARCHAR), rn, semana, n_sem, 0, estado, periodo, CAST(s_hasta AS VARCHAR), CAST(foto AS VARCHAR) FROM cuts
