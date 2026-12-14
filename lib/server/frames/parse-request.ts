export interface ParsedFrameRequest {
  body: unknown;
  files: {
    overlay: File | null;
    thumbnail: File | null;
  };
}

export async function parseFrameRequest(
  request: Request,
): Promise<{ ok: true; data: ParsedFrameRequest } | { ok: false; code: string; message: string }> {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";

  if (contentType.includes("multipart/form-data")) {
    try {
      const form = await request.formData();
      const rawMeta = form.get("frame") ?? form.get("metadata");
      let body: Record<string, unknown> = {};

      if (typeof rawMeta === "string" && rawMeta.trim()) {
        body = JSON.parse(rawMeta) as Record<string, unknown>;
      } else {
        for (const [key, value] of form.entries()) {
          if (key === "overlay" || key === "thumbnail" || typeof value !== "string") continue;
          if (key === "slots" || key === "caption") {
            body[key] = JSON.parse(value);
          } else if (key === "published") {
            body[key] = value === "true";
          } else {
            body[key] = value;
          }
        }
      }

      const overlayEntry = form.get("overlay");
      const thumbEntry = form.get("thumbnail");

      return {
        ok: true,
        data: {
          body,
          files: {
            overlay: overlayEntry instanceof File ? overlayEntry : null,
            thumbnail: thumbEntry instanceof File ? thumbEntry : null,
          },
        },
      };
    } catch {
      return {
        ok: false,
        code: "INVALID_MULTIPART",
        message: "Invalid multipart/form-data or frame JSON metadata.",
      };
    }
  }

  try {
    const body = await request.json();
    return {
      ok: true,
      data: {
        body,
        files: { overlay: null, thumbnail: null },
      },
    };
  } catch {
    return {
      ok: false,
      code: "INVALID_JSON",
      message: "Request body must be valid JSON.",
    };
  }
}
