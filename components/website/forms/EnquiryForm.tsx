"use client";

import { useActionState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { submitForm, type FormState } from "@/lib/actions/enquiry";
import { cn } from "@/lib/utils/cn";
import type { FormFieldConfig, FormIntent } from "@/types/website";

interface EnquiryFormProps {
  fields: FormFieldConfig[];
  intent: FormIntent;
  /** Service slug, sent to the backend so it can route the enquiry. */
  service?: string;
  submitLabel?: string;
  /** Tailwind grid classes for the field layout. */
  gridClassName?: string;
}

const initial: FormState = { status: "idle" };

/**
 * The one form component behind every public form (quick-booking tabs, service
 * pages, contact, payment). Behaviour lives in lib/actions/enquiry.ts; what is
 * shown is driven entirely by the `fields` config.
 */
export function EnquiryForm({
  fields,
  intent,
  service,
  submitLabel = "Submit",
  gridClassName = "sm:grid-cols-2",
}: EnquiryFormProps) {
  const [state, action, pending] = useActionState(submitForm, initial);

  if (state.status === "success") {
    return (
      <p role="status" className="rounded-md bg-green-50 p-4 text-center font-semibold text-green-700">
        {state.message}
      </p>
    );
  }

  return (
    <form action={action} className="space-y-4" noValidate={false}>
      <input type="hidden" name="intent" value={intent} />
      {service && <input type="hidden" name="service" value={service} />}
      <div className={cn("grid gap-4", gridClassName)}>
        {fields.map((f) => (
          <Field
            key={f.name}
            field={f}
            error={state.fieldErrors?.[f.name]}
            className={f.type === "textarea" ? "sm:col-span-full" : undefined}
          />
        ))}
      </div>
      {state.status === "error" && (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      )}
      <Button type="submit" variant="accent" disabled={pending}>
        {pending ? "Sending..." : submitLabel}
        <ArrowRight className="size-4" />
      </Button>
    </form>
  );
}
