// Douglas and Boulder publish files instead of a live lookup. A loader puts them in the "county" table (piece 10).
export async function fileRecord(env, county, h) {
  const day = await env.DB.prepare('SELECT v FROM meta WHERE k=?').bind('file:' + county).first().catch(() => null);
  if (!day) return { state: 'closed' };
  return { state: 'closed', day, h: !!h };
}
