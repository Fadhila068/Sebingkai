import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function getFramesBucket(): string {
  return process.env.SUPABASE_STORAGE_BUCKET_FRAMES || "photobooth-frames";
}

export function getPhotosBucket(): string {
  return process.env.SUPABASE_STORAGE_BUCKET_PHOTOS || "photobooth-photos";
}

export function getSupabaseAdminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Supabase Storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }
  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export interface SignedUrlResult {
  signedUrl: string;
  expiresAt: string;
}

export async function createSignedStorageUrl(params: {
  bucket: string;
  path: string;
  expiresInSec: number;
  client?: SupabaseClient;
}): Promise<SignedUrlResult> {
  const client = params.client ?? getSupabaseAdminClient();
  const { data, error } = await client.storage
    .from(params.bucket)
    .createSignedUrl(params.path, params.expiresInSec);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || "Failed to generate signed storage URL.");
  }

  return {
    signedUrl: data.signedUrl,
    expiresAt: new Date(Date.now() + params.expiresInSec * 1000).toISOString(),
  };
}

export async function uploadStorageObject(params: {
  bucket: string;
  path: string;
  body: Uint8Array | Buffer;
  contentType: string;
  upsert?: boolean;
  client?: SupabaseClient;
}): Promise<string> {
  const client = params.client ?? getSupabaseAdminClient();
  const { error } = await client.storage.from(params.bucket).upload(params.path, params.body, {
    contentType: params.contentType,
    upsert: params.upsert ?? false,
  });

  if (error) {
    throw new Error(error?.message || "Failed to upload file to storage.");
  }

  return params.path;
}

export interface SignedUploadUrlResult {
  signedUrl: string;
  token: string;
  path: string;
}

export async function createSignedUploadStorageUrl(params: {
  bucket: string;
  path: string;
  client?: SupabaseClient;
}): Promise<SignedUploadUrlResult> {
  const client = params.client ?? getSupabaseAdminClient();
  const { data, error } = await client.storage
    .from(params.bucket)
    .createSignedUploadUrl(params.path);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || "Failed to generate signed upload URL.");
  }

  return {
    signedUrl: data.signedUrl,
    token: data.token,
    path: data.path,
  };
}

export async function removeStorageObjects(params: {
  bucket: string;
  paths: string[];
  client?: SupabaseClient;
}): Promise<void> {
  if (params.paths.length === 0) return;
  const client = params.client ?? getSupabaseAdminClient();
  const { error } = await client.storage.from(params.bucket).remove(params.paths);
  if (error) {
    throw new Error(error.message || "Failed to remove storage objects.");
  }
}

