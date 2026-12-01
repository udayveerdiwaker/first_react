import { ChevronLeft, ChevronRight } from "lucide-react";

export interface PaginationMeta {
  currentPage: number;
  perPage: number;
  totalRecords: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

interface DataPaginationProps {
  currentPage: number;
  totalPages: number;
  totalRecords: number;
  perPage: number;
  onPageChange: (page: number) => void;
  onPerPageChange: (perPage: number) => void;
  loading?: boolean;
  pageSizeOptions?: number[];
  itemLabel?: string;
}

function buildPageNumbers(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

export default function DataPagination({
  currentPage,
  totalPages,
  totalRecords,
  perPage,
  onPageChange,
  onPerPageChange,
  loading = false,
  pageSizeOptions = [10, 20, 50, 100],
  itemLabel = "records",
}: DataPaginationProps) {
  const safeTotalPages = Math.max(1, totalPages || 1);
  const safeCurrentPage = Math.min(Math.max(1, currentPage || 1), safeTotalPages);
  const startRecord = totalRecords === 0 ? 0 : (safeCurrentPage - 1) * perPage + 1;
  const endRecord = Math.min(safeCurrentPage * perPage, totalRecords);
  const pageNumbers = buildPageNumbers(safeCurrentPage, safeTotalPages);

  return (
    <div
      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-slate-800/80 text-xs text-slate-400"
      aria-label="Table pagination"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span>
          Showing{" "}
          <span className="font-mono font-semibold text-slate-200">
            {totalRecords === 0 ? "0" : `${startRecord}–${endRecord}`}
          </span>{" "}
          of <span className="font-mono font-semibold text-slate-200">{totalRecords}</span> {itemLabel}
        </span>

        <label className="inline-flex items-center gap-1.5">
          <span>Rows per page:</span>
          <select
            aria-label="Rows per page"
            value={perPage}
            disabled={loading}
            onChange={(e) => onPerPageChange(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-mono text-slate-200 focus:border-amber-500 focus:outline-none disabled:opacity-50"
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          aria-label="Previous page"
          disabled={loading || safeCurrentPage <= 1}
          onClick={() => onPageChange(safeCurrentPage - 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <ChevronLeft size={13} />
          <span>Previous</span>
        </button>

        {pageNumbers.map((item, idx) =>
          item === "ellipsis" ? (
            <span key={`e-${idx}`} className="px-1.5 text-slate-500 select-none">
              ...
            </span>
          ) : (
            <button
              key={item}
              type="button"
              aria-label={`Page ${item}`}
              aria-current={item === safeCurrentPage ? "page" : undefined}
              disabled={loading}
              onClick={() => onPageChange(item)}
              className={`min-w-[28px] rounded-lg px-2 py-1 text-xs font-mono transition cursor-pointer disabled:opacity-50 ${
                item === safeCurrentPage
                  ? "bg-amber-600 font-semibold text-white border border-amber-500"
                  : "border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {item}
            </button>
          )
        )}

        <button
          type="button"
          aria-label="Next page"
          disabled={loading || safeCurrentPage >= safeTotalPages}
          onClick={() => onPageChange(safeCurrentPage + 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight size={13} />
        </button>
      </div>
    </div>
  );
}
