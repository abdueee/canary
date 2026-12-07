# Sample datasets for Canary

Four datasets, four files each. Uploaded in order, they leave the dashboard with 2 healthy and 2 failing datasets, and each one has some history for the trend charts.

## Load all four automatically

```bash
npm run samples:load              # skips datasets that already exist
npm run samples:load -- --replace # deletes and reloads them
```

Needs Postgres running, Spaces credentials in `.env` and at least one admin account. It follows the same steps as below, uploads to Spaces and runs the real check engine on every file. The week 3 inventory alert is left open so you can resolve it.

## How to load one by hand

1. **New dataset:** use the name and description below.
2. **Upload the first file.** It passes with no checks; it lets the Required columns form fill in the columns.
3. **Add the checks** from the table. Always add **Required columns** too and keep what the form fills in.
4. **Upload the remaining files** in order (sorted by file name).

Relative row count is skipped for the first two uploads, because it needs 2 earlier versions to compare against.

## 1. Store Inventory (`inventory/`) — ends healthy (with an alert to resolve)

Description: Weekly stock levels from all 8 stores.

| Check | Column | Settings |
| --- | --- | --- |
| Row count | — | relative, ±20%, last 5 |
| Allowed values | category | Produce, Dairy, Bakery, Frozen, Pantry, Household |
| Numeric range | quantity | 0 to 1000 |
| Numeric range | unit_price | 0 to 500 |
| Unique | sku | — |

| File | Rows | Result |
| --- | --- | --- |
| inventory_week1.csv | 480 | Passed |
| inventory_week2.csv | 492 | Passed |
| inventory_week3_BAD.csv | 486 | Failed: 21 rows with the new category "Seasonal", 17 negative quantities, duplicate SKU-10001 |
| inventory_week4.csv | 495 | Passed (resolve the alert from week 3) |

## 2. Customer Signups (`signups/`) — ends failing

Description: New accounts created each day.

| Check | Column | Settings |
| --- | --- | --- |
| Row count | — | relative, ±20%, last 5 |
| Unique | user_id | — |
| Null rate | email | max 1% |
| Allowed values | plan | free, pro, team |
| Numeric range | age | 13 to 100 |

| File | Rows | Result |
| --- | --- | --- |
| signups_2026-11-20.csv | 820 | Passed |
| signups_2026-11-21.csv | 840 | Passed |
| signups_2026-11-22.csv | 830 | Passed |
| signups_2026-11-23_DROP.csv | 290 | Failed: only 290 rows, about 65% below the average |

## 3. Delivery Orders (`orders/`) — ends failing

Description: Completed delivery orders from the driver app.

| Check | Column | Settings |
| --- | --- | --- |
| Row count | — | relative, ±20%, last 5 |
| Null rate | driver_id | max 2% |
| Allowed values | status | delivered, late, cancelled |
| Numeric range | distance_km | 0 to 50 |
| Unique | order_id | — |

| File | Rows | Result |
| --- | --- | --- |
| orders_2026-11-21.csv | 610 | Passed |
| orders_2026-11-22.csv | 625 | Passed |
| orders_2026-11-23.csv | 640 | Passed |
| orders_2026-11-24_SCHEMA_CHANGE.csv | 632 | Failed: delivered_at was renamed to delivery_time, and about 27% of driver_id is empty |

## 4. Sensor Readings (`sensors/`) — always healthy

Description: Hourly temperature and humidity from the warehouse sensors.

| Check | Column | Settings |
| --- | --- | --- |
| Row count | — | absolute, min 900, max 1100 |
| Numeric range | temperature_c | -30 to 60 |
| Numeric range | humidity_pct | 0 to 100 |
| Null rate | temperature_c | max 2% |
| Unique | reading_id | — |

| File | Rows | Result |
| --- | --- | --- |
| sensors_2026-11-21.csv | 1,008 | Passed |
| sensors_2026-11-22.csv | 1,008 | Passed |
| sensors_2026-11-23.csv | 984 | Passed (one sensor offline) |
| sensors_2026-11-24.csv | 1,008 | Passed |

**Optional failing upload for a demo** (not loaded by `samples:load`): upload `sensors_2026-11-25_BAD.csv` after the four files above.

| File | Rows | Result |
| --- | --- | --- |
| sensors_2026-11-25_BAD.csv | 1,011 | Failed: 12 temperatures above 60 °C (SN-19 overheating), 9 humidity readings above 100% (SN-31), 5.04% of temperature_c empty (SN-07 offline from 14:00), 3 duplicate reading_ids |
