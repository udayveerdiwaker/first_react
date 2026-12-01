# ZyroChat Data Migration Guide

## 1. Pre-Migration Inspection

1. Ensure MySQL is running in XAMPP and `backend/.env` is configured.
2. Inspect your existing XAMPP database schema without modifying anything:
   ```bash
   node backend/db/migrations/verifySchema.js
   ```
3. Apply the safe incremental migration (never drops or truncates existing tables):
   ```bash
   node backend/db/migrations/002_app_data_schema.js
   ```

## 2. Dry-Run & Transactional Migration

1. Preview record counts from `backend/data/zyrochat.db.json`:
   ```bash
   node backend/scripts/migrateJsonToMysql.js --dry-run
   ```
2. Run the repeat-safe, transactional migration:
   ```bash
   node backend/scripts/migrateJsonToMysql.js
   ```
   - Automatically creates a timestamped backup in `backend/data/backups/`.
   - Never deletes `backend/data/zyrochat.db.json`.
   - Uses `INSERT IGNORE` inside a MySQL transaction so existing/newer MySQL rows are never overwritten.

## 3. Post-Migration Verification Queries

```sql
SELECT COUNT(*) AS users FROM users;
SELECT COUNT(*) AS conversations FROM conversations WHERE deleted_at IS NULL;
SELECT COUNT(*) AS messages FROM messages WHERE deleted_at IS NULL;
SELECT COUNT(*) AS workspaces FROM workspaces WHERE deleted_at IS NULL;
SELECT COUNT(*) AS images FROM image_generations WHERE deleted_at IS NULL;
SELECT collection_name, COUNT(*) AS rows_count FROM app_records WHERE deleted_at IS NULL GROUP BY collection_name;
```
