import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/feedback/StateViews';

export interface DataColumn<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  width?: string;
  hideOnMobile?: boolean;
  sortable?: boolean;
  sortAccessor?: (row: T) => string | number;
}

interface DataTableProps<T> {
  columns: DataColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  pageSize?: number;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  onRowClick?: (row: T) => void;
  renderMobileCard?: (row: T) => React.ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  pageSize = 6,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = 'No matching records',
  emptyDescription = 'Adjust your search query or filters to inspect additional records.',
  emptyAction,
  onRowClick,
  renderMobileCard,
}: DataTableProps<T>) {
  const [page, setPage] = useState(1);
  const [sortState, setSortState] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);

  const rowSignature = useMemo(() => rows.map(rowKey).join('|'), [rows, rowKey]);

  useEffect(() => {
    setPage(1);
  }, [rowSignature]);

  const sortedRows = useMemo(() => {
    if (!sortState) return rows;
    const col = columns.find((c) => c.key === sortState.key);
    if (!col?.sortAccessor) return rows;
    const accessor = col.sortAccessor;
    return [...rows].sort((a, b) => {
      const av = accessor(a);
      const bv = accessor(b);
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv), undefined, { sensitivity: 'base' });
      }
      return sortState.dir === 'asc' ? cmp : -cmp;
    });
  }, [rows, columns, sortState]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, safePage, pageSize]);

  const handleToggleSort = (col: DataColumn<T>) => {
    if (!col.sortable || !col.sortAccessor) return;
    setPage(1);
    setSortState((prev) => {
      if (!prev || prev.key !== col.key) return { key: col.key, dir: 'asc' };
      if (prev.dir === 'asc') return { key: col.key, dir: 'desc' };
      return null;
    });
  };

  if (loading) return <TableSkeleton rows={Math.min(pageSize, 5)} />;
  if (error) return <ErrorState title="Unable to load table data" description={error} onRetry={onRetry} />;
  if (rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />;
  }

  return (
    <div>
      {/* Desktop / Tablet Table */}
      <div className="table-container desktop-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((col) => {
                const isSorted = sortState?.key === col.key;
                return (
                  <th key={col.key} style={col.width ? { width: col.width } : undefined}>
                    {col.sortable && col.sortAccessor ? (
                      <button
                        type="button"
                        onClick={() => handleToggleSort(col)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          border: 0,
                          background: 'transparent',
                          padding: 0,
                          font: 'inherit',
                          textTransform: 'inherit',
                          letterSpacing: 'inherit',
                          color: isSorted ? 'var(--accent-primary)' : 'inherit',
                        }}
                      >
                        {col.header}
                        {isSorted ? (
                          sortState?.dir === 'asc' ? (
                            <ArrowUp size={12} />
                          ) : (
                            <ArrowDown size={12} />
                          )
                        ) : (
                          <ArrowUpDown size={12} style={{ opacity: 0.45 }} />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                style={onRowClick ? { cursor: 'pointer' } : undefined}
              >
                {columns.map((col) => (
                  <td key={col.key}>{col.render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked Cards (<= 767px) */}
      <div className="mobile-card-list">
        {pageRows.map((row) => (
          <div
            key={rowKey(row)}
            className="mobile-row-card"
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            style={onRowClick ? { cursor: 'pointer' } : undefined}
          >
            {renderMobileCard ? (
              renderMobileCard(row)
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {columns
                  .filter((col) => !col.hideOnMobile)
                  .map((col) => (
                    <div
                      key={col.key}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <span
                        style={{
                          fontSize: '0.72rem',
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          flexShrink: 0,
                        }}
                      >
                        {col.header}
                      </span>
                      <div style={{ textAlign: 'right', minWidth: 0 }}>{col.render(row)}</div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {sortedRows.length > pageSize && (
        <div className="table-pagination">
          <span>
            Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sortedRows.length)}{' '}
            of {sortedRows.length}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="mono" style={{ fontSize: '0.76rem' }}>
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
