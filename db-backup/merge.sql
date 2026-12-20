SET session_replication_role = replica;

CREATE TEMP TABLE merge_map (tbl text NOT NULL, old_id text PRIMARY KEY, new_id text NOT NULL);
CREATE TEMP TABLE merge_tables (
  schema_name text, table_name text, neon_schema text, local_oid oid, neon_oid oid, pk_cols text[],
  PRIMARY KEY (schema_name, table_name)
);

INSERT INTO merge_tables
SELECT ln.nspname, lc.relname, nn.nspname, lc.oid, nc.oid,
  (SELECT array_agg(a.attname ORDER BY k.ord)
     FROM pg_index i
     CROSS JOIN unnest(i.indkey) WITH ORDINALITY k(attnum, ord)
     JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
    WHERE i.indrelid = lc.oid AND i.indisprimary)
FROM pg_class nc
JOIN pg_namespace nn ON nn.oid = nc.relnamespace
JOIN pg_namespace ln ON ln.nspname = left(nn.nspname, length(nn.nspname) - 6)
JOIN pg_class lc ON lc.relnamespace = ln.oid AND lc.relname = nc.relname AND lc.relkind IN ('r', 'p')
WHERE nn.nspname LIKE '%\_\_neon' AND nc.relkind IN ('r', 'p');

DO $$
DECLARE
  t record;
  u record;
  c record;
  r record;
  cond text;
  cols text;
  exprs text;
  updates text;
  ins text;
  conflict text;
  con_name text;
  con_cols text[];
  cnt bigint;
  total bigint;
  replaced bigint;
  skipped bigint;
  dropped bigint := 0;
BEGIN
  FOR r IN
    SELECT nn.nspname, nc.relname FROM pg_class nc JOIN pg_namespace nn ON nn.oid = nc.relnamespace
    WHERE nn.nspname LIKE '%\_\_neon' AND nc.relkind IN ('r', 'p')
      AND NOT EXISTS (SELECT 1 FROM merge_tables m WHERE m.neon_schema = nn.nspname AND m.table_name = nc.relname)
  LOOP
    RAISE NOTICE 'only in Neon, not merged: %.%', left(r.nspname, length(r.nspname) - 6), r.relname;
  END LOOP;

  SET LOCAL lock_timeout = '60s';
  FOR t IN SELECT * FROM merge_tables ORDER BY schema_name, table_name LOOP
    EXECUTE format('LOCK TABLE %I.%I IN SHARE ROW EXCLUSIVE MODE', t.schema_name, t.table_name);
  END LOOP;

  FOR t IN SELECT * FROM merge_tables WHERE array_length(pk_cols, 1) = 1 LOOP
    FOR u IN
      SELECT (SELECT array_agg(a.attname ORDER BY k.ord)
                FROM unnest(i.indkey) WITH ORDINALITY k(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum) AS cols
      FROM pg_index i
      WHERE i.indrelid = t.local_oid AND i.indisunique AND NOT i.indisprimary AND i.indexprs IS NULL
    LOOP
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM unnest(u.cols) col
        WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = t.neon_oid AND a.attname = col AND NOT a.attisdropped)
      );
      SELECT string_agg(format('l.%1$I::text = n.%1$I::text', col), ' AND ') INTO cond FROM unnest(u.cols) col;
      EXECUTE format(
        'INSERT INTO merge_map SELECT %1$L, l.%3$I::text, n.%3$I::text FROM %2$I.%4$I l JOIN %5$I.%6$I n ON %7$s WHERE l.%3$I::text <> n.%3$I::text ON CONFLICT DO NOTHING',
        t.schema_name || '.' || t.table_name, t.schema_name, t.pk_cols[1], t.table_name, t.neon_schema, t.table_name, cond
      );
    END LOOP;
  END LOOP;

  FOR t IN SELECT * FROM merge_tables WHERE array_length(pk_cols, 1) = 1 LOOP
    EXECUTE format('DELETE FROM %I.%I l USING merge_map m WHERE m.tbl = %L AND l.%I::text = m.old_id',
      t.schema_name, t.table_name, t.schema_name || '.' || t.table_name, t.pk_cols[1]);
    GET DIAGNOSTICS cnt = ROW_COUNT;
    IF cnt > 0 THEN
      RAISE NOTICE '%.%: % local rows replaced by Neon rows with the same unique key', t.schema_name, t.table_name, cnt;
    END IF;
  END LOOP;

  FOR r IN SELECT m.old_id, m.new_id FROM merge_map m WHERE m.tbl = 'users.users' LOOP
    RAISE NOTICE 'user % signed up again during the outage, local account merged into the Neon one', r.new_id;
  END LOOP;

  IF EXISTS (SELECT 1 FROM merge_map) THEN
    FOR c IN
      SELECT n.nspname, cl.relname, a.attname, format_type(a.atttypid, a.atttypmod) AS typ
      FROM pg_attribute a
      JOIN pg_class cl ON cl.oid = a.attrelid AND cl.relkind IN ('r', 'p')
      JOIN pg_namespace n ON n.oid = cl.relnamespace
      WHERE a.attnum > 0 AND NOT a.attisdropped
        AND a.atttypid IN ('uuid'::regtype, 'varchar'::regtype, 'text'::regtype, 'bpchar'::regtype)
        AND n.nspname NOT LIKE '%\_\_neon' AND n.nspname NOT LIKE 'pg\_%' AND n.nspname <> 'information_schema'
    LOOP
      BEGIN
        EXECUTE format('UPDATE %I.%I t SET %I = m.new_id::%s FROM merge_map m WHERE t.%3$I::text = m.old_id',
          c.nspname, c.relname, c.attname, c.typ);
      EXCEPTION WHEN unique_violation THEN
        FOR r IN EXECUTE format('SELECT t.ctid AS rid, m.new_id FROM %I.%I t JOIN merge_map m ON t.%I::text = m.old_id',
          c.nspname, c.relname, c.attname)
        LOOP
          BEGIN
            EXECUTE format('UPDATE %I.%I SET %I = $1::%s WHERE ctid = $2', c.nspname, c.relname, c.attname, c.typ)
              USING r.new_id, r.rid;
          EXCEPTION WHEN unique_violation THEN
            EXECUTE format('DELETE FROM %I.%I WHERE ctid = $1', c.nspname, c.relname) USING r.rid;
            dropped := dropped + 1;
          END;
        END LOOP;
      END;
    END LOOP;
    IF dropped > 0 THEN
      RAISE NOTICE '% local rows dropped as duplicates of Neon rows after id replacement', dropped;
    END IF;
  END IF;

  FOR t IN SELECT * FROM merge_tables ORDER BY schema_name, table_name LOOP
    SELECT
      string_agg(format('%I', la.attname), ', ' ORDER BY la.attnum),
      string_agg(
        CASE WHEN format_type(la.atttypid, la.atttypmod) = format_type(na.atttypid, na.atttypmod)
             THEN format('n.%I', la.attname)
             ELSE format('n.%I::text::%s', la.attname, format_type(la.atttypid, la.atttypmod)) END,
        ', ' ORDER BY la.attnum),
      string_agg(format('%1$I = EXCLUDED.%1$I', la.attname), ', ' ORDER BY la.attnum)
        FILTER (WHERE NOT la.attname = ANY (coalesce(t.pk_cols, '{}')))
    INTO cols, exprs, updates
    FROM pg_attribute la
    JOIN pg_attribute na ON na.attrelid = t.neon_oid AND na.attname = la.attname AND NOT na.attisdropped
    WHERE la.attrelid = t.local_oid AND la.attnum > 0 AND NOT la.attisdropped AND la.attgenerated = '';

    CONTINUE WHEN cols IS NULL;

    IF t.schema_name = 'wallet' AND t.table_name = 'wallets' THEN
      SELECT string_agg(
        CASE WHEN x IN ('balance', 'bonus', 'affiliate')
             THEN format('%1$I = wallets.%1$I + EXCLUDED.%1$I', x)
             ELSE format('%1$I = EXCLUDED.%1$I', x) END, ', ')
      INTO updates
      FROM (SELECT a.attname AS x FROM pg_attribute a JOIN pg_attribute b ON b.attrelid = t.neon_oid AND b.attname = a.attname
            WHERE a.attrelid = t.local_oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attname <> 'userId') w;
    END IF;

    ins := format('INSERT INTO %I.%I (%s) SELECT %s FROM %I.%I n', t.schema_name, t.table_name, cols, exprs, t.neon_schema, t.table_name);
    conflict := CASE
      WHEN t.pk_cols IS NULL THEN ' ON CONFLICT DO NOTHING'
      WHEN updates IS NULL THEN format(' ON CONFLICT (%s) DO NOTHING', (SELECT string_agg(format('%I', x), ', ') FROM unnest(t.pk_cols) x))
      ELSE format(' ON CONFLICT (%s) DO UPDATE SET %s', (SELECT string_agg(format('%I', x), ', ') FROM unnest(t.pk_cols) x), updates)
    END;

    EXECUTE format('SELECT count(*) FROM %I.%I', t.neon_schema, t.table_name) INTO total;
    replaced := 0;
    skipped := 0;

    BEGIN
      EXECUTE ins || conflict;
    EXCEPTION WHEN unique_violation THEN
      FOR r IN EXECUTE format('SELECT ctid AS rid FROM %I.%I', t.neon_schema, t.table_name) LOOP
        BEGIN
          EXECUTE ins || ' WHERE n.ctid = $1' || conflict USING r.rid;
        EXCEPTION WHEN unique_violation THEN
          GET STACKED DIAGNOSTICS con_name = CONSTRAINT_NAME;
          SELECT array_agg(a.attname) INTO con_cols
          FROM pg_class ic
          JOIN pg_index i ON i.indexrelid = ic.oid
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
          WHERE ic.relname = con_name AND i.indrelid = t.local_oid;
          IF con_cols IS NULL THEN
            skipped := skipped + 1;
            CONTINUE;
          END IF;
          SELECT string_agg(format('l.%1$I::text = n.%1$I::text', col), ' AND ') INTO cond FROM unnest(con_cols) col;
          BEGIN
            EXECUTE format('DELETE FROM %I.%I l USING %I.%I n WHERE n.ctid = $1 AND %s',
              t.schema_name, t.table_name, t.neon_schema, t.table_name, cond) USING r.rid;
            EXECUTE ins || ' WHERE n.ctid = $1' || conflict USING r.rid;
            replaced := replaced + 1;
          EXCEPTION WHEN unique_violation THEN
            skipped := skipped + 1;
          END;
        END;
      END LOOP;
    END;

    IF total > 0 OR replaced > 0 OR skipped > 0 THEN
      RAISE NOTICE '%.%: % rows from Neon%', t.schema_name, t.table_name, total,
        CASE WHEN replaced > 0 THEN format(', %s local duplicates replaced', replaced) ELSE '' END
        || CASE WHEN skipped > 0 THEN format(', %s skipped', skipped) ELSE '' END;
    END IF;
  END LOOP;

  FOR r IN
    SELECT n.nspname, s.relname AS seq, tb.relname AS tbl, a.attname
    FROM pg_class s
    JOIN pg_depend d ON d.objid = s.oid AND d.deptype IN ('a', 'i')
    JOIN pg_class tb ON tb.oid = d.refobjid
    JOIN pg_namespace n ON n.oid = tb.relnamespace
    JOIN pg_attribute a ON a.attrelid = tb.oid AND a.attnum = d.refobjsubid
    WHERE s.relkind = 'S' AND n.nspname NOT LIKE '%\_\_neon'
  LOOP
    EXECUTE format('SELECT setval(%L, greatest(coalesce((SELECT max(%I) FROM %I.%I), 0), 1))',
      quote_ident(r.nspname) || '.' || quote_ident(r.seq), r.attname, r.nspname, r.tbl);
  END LOOP;

  FOR r IN
    SELECT con.conname, n.nspname, cl.relname, a.attname AS col, fn.nspname AS fschema, fc.relname AS ftable, fa.attname AS fcol
    FROM pg_constraint con
    JOIN pg_class cl ON cl.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
    JOIN pg_class fc ON fc.oid = con.confrelid
    JOIN pg_namespace fn ON fn.oid = fc.relnamespace
    JOIN pg_attribute fa ON fa.attrelid = con.confrelid AND fa.attnum = con.confkey[1]
    WHERE con.contype = 'f' AND array_length(con.conkey, 1) = 1 AND n.nspname NOT LIKE '%\_\_neon'
  LOOP
    EXECUTE format('SELECT count(*) FROM %I.%I c WHERE c.%I IS NOT NULL AND NOT EXISTS (SELECT 1 FROM %I.%I p WHERE p.%I = c.%I)',
      r.nspname, r.relname, r.col, r.fschema, r.ftable, r.fcol, r.col) INTO cnt;
    IF cnt > 0 THEN
      RAISE NOTICE 'warning: %.%.% has % rows pointing to missing %.%', r.nspname, r.relname, r.col, cnt, r.fschema, r.ftable;
    END IF;
  END LOOP;
END $$;

SET session_replication_role = origin;
