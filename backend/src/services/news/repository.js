// Data access for news articles. The only file with SQL for the news table.
function newsRepository(db) {
  const columns = `seq, id, title, summary, body, category, source_name, source_url, published_at, updated_at`;
  const q = {
    latest: db.prepare(`SELECT ${columns} FROM news WHERE (@afterSeq IS NULL OR seq < @afterSeq)
      ORDER BY seq DESC LIMIT @limit`),
    findById: db.prepare(`SELECT ${columns} FROM news WHERE id = ?`),
    insert: db.prepare(`INSERT INTO news (id, title, summary, body, category, source_name, source_url, published_at, created_by, updated_at)
      VALUES (@id, @title, @summary, @body, @category, @source_name, @source_url, @published_at, @created_by, @updated_at)`),
    update: db.prepare(`UPDATE news SET title = @title, summary = @summary, body = @body, category = @category,
      source_name = @source_name, source_url = @source_url, updated_at = @updated_at WHERE id = @id`),
    remove: db.prepare('DELETE FROM news WHERE id = ?'),
    count: db.prepare('SELECT COUNT(*) AS n FROM news'),
  };
  return {
    // Newest first, keyset pagination like the incident list.
    latest: (afterSeq, limit) => q.latest.all({ afterSeq, limit }),
    findById: (id) => q.findById.get(id),
    insert: (article) => q.insert.run(article),
    update: (article) => q.update.run(article).changes === 1,
    remove: (id) => q.remove.run(id).changes === 1,
    count: () => q.count.get().n,
  };
}

module.exports = { newsRepository };
