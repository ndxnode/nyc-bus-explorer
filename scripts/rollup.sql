-- Hourly fares are already in New York local clock time. Leave them unzoned.
CREATE MACRO public_id(code) AS
    replace(regexp_replace(upper(code), '^Q0([6-9])$', 'Q\1'), '+', '-SBS');

CREATE TEMP TABLE fares AS
SELECT public_id(bus_route) AS id, transit_timestamp AS ts,
       rides, xfers, "rows" AS raw_rows
FROM read_csv_auto('.cache/hours/*.csv');

-- Both Queens SBS routes show codes, but the MTA data dictionary explicitly
-- warns that their fares are reported together. Expose only a corridor total.
CREATE TEMP TABLE history AS
SELECT CASE WHEN id IN ('Q52-SBS', 'Q53-SBS') THEN 'Q52-Q53' ELSE id END AS id,
       ts, sum(rides)::INTEGER AS rides, sum(xfers)::INTEGER AS xfers
FROM fares
WHERE id IN (SELECT id FROM catalog) AND id <> 'Q70-SBS'
GROUP BY 1, 2;

CREATE TEMP VIEW by_hour AS
SELECT id, strftime(ts, '%Y-%m') AS ym,
       (isodow(ts) > 5)::INTEGER AS weekend, hour(ts) AS hr,
       sum(rides)::INTEGER AS riders, sum(xfers)::INTEGER AS transfers
FROM history GROUP BY ALL;

-- Preserve numerators and denominators. Averaging route-level percentages
-- would give a lightly served weekend as much influence as a busy weekday.
CREATE TEMP TABLE performance AS
WITH measures AS (
    SELECT route_id, month, day_type, period,
           total_mileage AS miles, total_operating_time AS hours,
           0 AS passing, 0 AS assessed, 0 AS actual, 0 AS planned
    FROM read_csv_auto('.cache/speed.csv')
    UNION ALL
    SELECT route_id, month, day_type, period,
           0, 0, number_of_trips_passing_wait, number_of_scheduled_trips, 0, 0
    FROM read_csv_auto('.cache/wait.csv')
    UNION ALL
    SELECT route_id, month, day_type, period,
           0, 0, 0, 0, actual_number_of_buses, scheduled_number_of_buses
    FROM read_csv_auto('.cache/service.csv')
)
SELECT public_id(route_id) AS id, strftime(month, '%Y-%m') AS ym,
       (day_type - 1)::INTEGER AS weekend, (period = 'Off-Peak')::INTEGER AS offpeak,
       round(sum(miles), 6) AS miles, round(sum(hours), 6) AS hours,
       sum(passing) AS passing, sum(assessed) AS assessed,
       sum(actual) AS actual, sum(planned) AS planned
FROM measures GROUP BY ALL;

CREATE TEMP TABLE journeys AS
SELECT public_id(route_id) AS id, strftime(month, '%Y-%m') AS ym,
       (period = 'Off-Peak')::INTEGER AS offpeak,
       round(sum(number_of_customers), 6) AS customers,
       round(sum(additional_bus_stop_time * number_of_customers), 6) AS extra_wait,
       round(sum(additional_travel_time * number_of_customers), 6) AS extra_travel,
       round(sum(customer_journey_time * number_of_customers), 6) AS within_five
FROM read_csv_auto('.cache/journey.csv')
GROUP BY ALL;

CREATE TEMP TABLE counters AS
SELECT public_id(route_id) AS id, strftime(month, '%Y-%m') AS ym,
       direction_id::INTEGER AS direction, stop_id::INTEGER AS stop,
       sum(boardings)::INTEGER AS boardings, sum(samples)::INTEGER AS samples,
       sum(total)::INTEGER AS possible
FROM read_csv_auto('.cache/estimates/*.csv')
GROUP BY ALL;
