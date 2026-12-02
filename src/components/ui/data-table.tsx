import type { ReactNode } from "react";

import { RecordPagination, type RecordPaginationState } from "@/components/ui/record-pagination";

export type DataTableColumn<T> = {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
};

export function DataTable<T>({
  id,
  label,
  caption,
  columns,
  rows,
  rowKey,
  emptyMessage,
  toolbar,
  pagination,
  previousHref,
  nextHref,
  tableClassName = "",
  recordLabel = "record",
}: {
  id?: string;
  label: string;
  caption?: string;
  columns: Array<DataTableColumn<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  emptyMessage: string;
  toolbar?: ReactNode;
  pagination?: RecordPaginationState;
  previousHref?: string;
  nextHref?: string;
  tableClassName?: string;
  recordLabel?: string;
}) {
  return (
    <section aria-label={label} id={id}>
      {toolbar}
      {rows.length ? (
        <div aria-label={`${label} table`} className="data-table-scroll" role="region" tabIndex={0}>
          <table className={`data-table ${tableClassName}`.trim()}>
            <caption className="sr-only">{caption ?? label}</caption>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.key} scope="col">
                    {column.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={rowKey(row)}>
                  {columns.map((column) => (
                    <td className={column.className} key={column.key}>
                      {column.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">{emptyMessage}</div>
      )}
      {pagination ? (
        <RecordPagination
          label={`${label} pages`}
          nextHref={nextHref}
          recordLabel={recordLabel}
          pagination={pagination}
          previousHref={previousHref}
        />
      ) : null}
    </section>
  );
}
