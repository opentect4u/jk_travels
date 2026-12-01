"use server";

import { apiFeatures } from "@/config/api";
import { apiRequest } from "@/lib/api/client";

export interface FormState {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
}

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Shared server action for every public form (service enquiries, contact,
 * payment request). The form's `intent` and `service` hidden fields tell the
 * backend which one it is.
 */
export async function submitForm(_prev: FormState, formData: FormData): Promise<FormState> {
  const data = Object.fromEntries(
    [...formData.entries()].filter(([, v]) => typeof v === "string"),
  ) as Record<string, string>;

  const fieldErrors: Record<string, string> = {};
  if (!data.name?.trim()) fieldErrors.name = "Name is required";
  if (data.email && !emailRe.test(data.email)) fieldErrors.email = "Enter a valid email";
  if (data.mobile && !/^[0-9+\-\s]{7,15}$/.test(data.mobile))
    fieldErrors.mobile = "Enter a valid mobile number";
  if (Object.keys(fieldErrors).length) {
    return { status: "error", message: "Please fix the highlighted fields.", fieldErrors };
  }

  // TODO(backend): the Node API has no enquiry endpoint yet (apiFeatures.enquiries in config/api.ts).
  // Until it exists the submission is only logged, so nothing is persisted or emailed.
  if (!apiFeatures.enquiries) {
    console.info("[submitForm] enquiry endpoint not available, payload not persisted:", data);
    return { status: "success", message: "Thank you! We will get back to you shortly." };
  }

  try {
    await apiRequest("/enquiries", { method: "POST", body: JSON.stringify(data) });
    return { status: "success", message: "Thank you! We will get back to you shortly." };
  } catch {
    return { status: "error", message: "Could not send your request. Please try again." };
  }
}
