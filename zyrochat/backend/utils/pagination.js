/**
 * Standardized Server-Side Pagination Helpers
 * Enforces safe bounds, max page size (100), and consistent metadata.
 */

function parsePaginationParams(query = {}, { defaultLimit = 10, maxLimit = 100 } = {}) {
  const rawPage = Number.parseInt(query.page, 10);
  const rawLimit = Number.parseInt(query.limit, 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

function buildPaginationMeta(page, limit, totalRecords) {
  const total = Math.max(0, Number(totalRecords) || 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  return {
    currentPage,
    perPage: limit,
    totalRecords: total,
    totalPages,
    hasNextPage: currentPage < totalPages,
    hasPreviousPage: currentPage > 1,
  };
}

function resolveSort(sortBy, allowedMap, defaultColumn, sortOrder = "DESC") {
  const col = allowedMap[sortBy] || defaultColumn;
  const dir = String(sortOrder || "").toUpperCase() === "ASC" ? "ASC" : "DESC";
  return { col, dir };
}

module.exports = {
  parsePaginationParams,
  buildPaginationMeta,
  resolveSort,
};
