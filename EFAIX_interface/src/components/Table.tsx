interface Column<T> {
  key: keyof T | string;
  label: React.ReactNode;
  render?: (item: T) => React.ReactNode;
}

interface TableProps<T> {
  data: T[];
  columns: Column<T>[];
  onRowClick?: (item: T) => void;
  loading?: boolean;
}

export function Table<T extends Record<string, any>>({ data, columns, onRowClick, loading }: TableProps<T>) {
  const showSkeleton = !!loading && data.length === 0;
  const showEmpty = !loading && data.length === 0;

  return (
    <div className="glass rounded-2xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-[#1E293B]/10">
              {columns.map((column) => (
                <th
                  key={column.key as string}
                  className="px-3 md:px-6 py-3 md:py-4 text-left text-xs md:text-sm text-[#9CA3AF] uppercase tracking-wider"
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {showSkeleton ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={`skeleton-${idx}`} className="border-b border-[#1E293B]/5">
                  {columns.map((column) => (
                    <td key={`${column.key as string}-${idx}`} className="px-3 md:px-6 py-3 md:py-4">
                      <div className="h-4 w-full max-w-[220px] rounded bg-[#1865c1]/10 animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            ) : showEmpty ? (
              <tr>
                <td colSpan={columns.length} className="px-3 md:px-6 py-8 md:py-12 text-center text-sm md:text-base text-[#9CA3AF]">
                  No data available
                </td>
              </tr>
            ) : (
              data.map((item, index) => (
                <tr
                  key={index}
                  className={`border-b border-[#1E293B]/5 ${
                    onRowClick ? "cursor-pointer hover:bg-[#1865c1]/10" : ""
                  } transition-colors`}
                  onClick={() => onRowClick?.(item)}
                >
                  {columns.map((column) => (
                    <td key={column.key as string} className="px-3 md:px-6 py-3 md:py-4 text-xs md:text-sm text-[#0F172A]">
                      {column.render ? column.render(item) : item[column.key as keyof T]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
