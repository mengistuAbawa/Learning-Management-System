export function parseDashboardNumber(value) {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    (typeof value !== "number" && typeof value !== "string")
  ) {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatDashboardCount(value) {
  const parsed = parseDashboardNumber(value);
  return parsed === null ? "—" : new Intl.NumberFormat().format(parsed);
}

export function formatDashboardPercent(value) {
  const parsed = parseDashboardNumber(value);
  return parsed === null || parsed < 0 || parsed > 100
    ? "—"
    : `${parsed.toFixed(1)}%`;
}
