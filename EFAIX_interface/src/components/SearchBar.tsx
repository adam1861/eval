import { Search, X } from "lucide-react";

type SearchBarProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
};

export function SearchBar({ value, onChange, placeholder = "Search...", className = "" }: SearchBarProps) {
  return (
    <div className={`glass rounded-xl px-3 py-2 flex items-center gap-2 ${className}`}>
      <Search size={16} className="text-[#9CA3AF]" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent outline-none text-sm"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          className="p-1 rounded-lg hover:bg-black/5"
          aria-label="Clear search"
          title="Clear"
        >
          <X size={14} className="text-[#9CA3AF]" />
        </button>
      ) : null}
    </div>
  );
}

