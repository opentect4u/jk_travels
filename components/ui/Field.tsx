import type { FormFieldConfig } from "@/types/website";
import { cn } from "@/lib/utils/cn";

const control =
  "w-full rounded-md border border-line bg-white px-4 text-sm text-ink placeholder:text-muted outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20";

interface FieldProps {
  field: FormFieldConfig;
  error?: string;
  className?: string;
}

/** Renders any {@link FormFieldConfig}; works in server and client components. */
export function Field({ field, error, className }: FieldProps) {
  const { name, placeholder, type, required, options } = field;
  const invalid = error ? "border-red-500" : "";

  return (
    <div className={className}>
      {type === "textarea" ? (
        <textarea
          name={name}
          placeholder={placeholder}
          required={required}
          rows={4}
          className={cn(control, "py-3", invalid)}
        />
      ) : type === "select" ? (
        <select name={name} required={required} defaultValue="" className={cn(control, "h-11", invalid)}>
          <option value="" disabled>
            {placeholder}
          </option>
          {options?.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input
          name={name}
          type={type}
          placeholder={placeholder}
          required={required}
          aria-label={placeholder}
          className={cn(control, "h-11", invalid)}
        />
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
