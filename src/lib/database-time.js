export async function databaseTime(tx) {
  const [row] = await tx.$queryRaw`SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint AS instant`;
  return new Date(Number(row.instant));
}
