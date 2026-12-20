// One audit row per change. The database itself blocks edits and deletes on
// this table, so the log is evidence and not a guess.
export async function audit(db, { schoolId, actorId, action, table, rowId, before, after, ip }) {
  await db.query(
    `insert into audit_log (school_id, actor_id, action, table_name, row_id, before, after, ip)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      schoolId,
      actorId || null,
      action,
      table,
      rowId == null ? null : String(rowId),
      before == null ? null : JSON.stringify(before),
      after == null ? null : JSON.stringify(after),
      ip || null,
    ]
  );
}
