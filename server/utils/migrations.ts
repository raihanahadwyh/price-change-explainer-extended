// Database schema, as numbered migrations. Applied in order at start-up; each runs once (PR-3).
// Money is stored as TEXT holding an exact decimal ("12.8300") with its currency, never as a float.
// Dates are ISO dates (YYYY-MM-DD) in Malaysia time (UTC+08:00); timestamps are ISO UTC.
export const MIGRATIONS: { version: number, name: string, sql: string }[] = [
  {
    version: 1,
    name: 'initial schema',
    sql: `
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('supplier','item_manager','procurement','admin')),
  vendor_id TEXT,
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  created_by INTEGER,
  CHECK (role <> 'supplier' OR vendor_id IS NOT NULL)
);

CREATE TABLE vendors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  country TEXT,
  currency TEXT,
  in_sap INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE materials (
  id TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  material_type TEXT,
  uom TEXT
);

CREATE TABLE sap_prices (
  id INTEGER PRIMARY KEY,
  vendor_id TEXT NOT NULL,
  material_id TEXT NOT NULL,
  net_price TEXT NOT NULL,
  precise_price TEXT NOT NULL,
  currency TEXT NOT NULL,
  price_unit INTEGER NOT NULL,
  valid_from TEXT NOT NULL,
  valid_to TEXT,
  source TEXT NOT NULL
);
CREATE INDEX sap_prices_material ON sap_prices (material_id, valid_from);

CREATE TABLE fx_rates (
  currency TEXT NOT NULL,
  valid_from TEXT NOT NULL,
  rate TEXT NOT NULL,
  PRIMARY KEY (currency, valid_from)
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  sap_material_cost TEXT NOT NULL,
  sap_costing_date TEXT NOT NULL,
  old_material_cost TEXT,
  old_costing_date TEXT,
  old_source TEXT
);

CREATE TABLE bom_lines (
  product_id TEXT NOT NULL,
  component_id TEXT NOT NULL,
  item_no TEXT,
  qty TEXT NOT NULL,
  uom TEXT,
  sap_unit_cost TEXT NOT NULL,
  sap_value TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (product_id, component_id)
);

CREATE TABLE old_bom_lines (
  product_id TEXT NOT NULL,
  component_id TEXT NOT NULL,
  qty TEXT NOT NULL,
  unit_cost TEXT NOT NULL,
  ext_cost TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (product_id, component_id)
);

CREATE TABLE quotes (
  id INTEGER PRIMARY KEY,
  vendor_id TEXT,
  material_id TEXT NOT NULL,
  supplier_as_written TEXT NOT NULL,
  price TEXT,
  currency TEXT,
  price_unit INTEGER,
  effective_date TEXT,
  remark TEXT,
  status TEXT,
  source TEXT NOT NULL
);

CREATE TABLE import_runs (
  id INTEGER PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  summary TEXT,
  started_by INTEGER
);

CREATE TABLE import_issues (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL,
  source TEXT
);

CREATE TABLE submissions (
  id INTEGER PRIMARY KEY,
  vendor_id TEXT NOT NULL,
  material_id TEXT NOT NULL,
  price TEXT NOT NULL,
  currency TEXT NOT NULL,
  price_unit INTEGER NOT NULL CHECK (price_unit IN (1, 100, 1000)),
  effective_date TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(trim(reason)) >= 3),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  previous_price TEXT,
  previous_currency TEXT,
  previous_price_unit INTEGER,
  change_pct TEXT,
  flagged INTEGER NOT NULL DEFAULT 0,
  submitted_by INTEGER NOT NULL,
  submitted_at TEXT NOT NULL,
  decided_by INTEGER,
  decided_at TEXT,
  decision_reason TEXT,
  exported_at TEXT,
  export_batch TEXT
);
-- Double submissions: only one pending submission per supplier, item and effective date
CREATE UNIQUE INDEX submissions_one_pending ON submissions (vendor_id, material_id, effective_date) WHERE status = 'pending';
CREATE INDEX submissions_vendor ON submissions (vendor_id, submitted_at);

-- Audit trail (PR-4): the application can add rows but never change or delete them
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  user_id INTEGER,
  user_email TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  old_value TEXT,
  new_value TEXT,
  reason TEXT,
  request_id TEXT
);
CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;

CREATE TABLE ai_calls (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  user_id INTEGER,
  product_id TEXT,
  provider TEXT,
  model TEXT,
  prompt_version TEXT,
  status TEXT NOT NULL,
  input_tokens INTEGER DEFAULT 0,
  output_tokens INTEGER DEFAULT 0,
  cost_usd TEXT DEFAULT '0',
  seconds REAL,
  problems TEXT,
  error TEXT
);
`,
  },
]
