import {
  CopyObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  ATTACHMENT_DOWNLOAD_URL_TTL_SECONDS,
  ATTACHMENT_UPLOAD_URL_TTL_SECONDS,
  isImageMimeType,
  sanitizeFilename,
  STORAGE_DELETE_BATCH_SIZE,
} from "./attachmentsConstants";

let cachedClient: S3Client | null = null;
let cachedEndpoint = "";

function getConfig() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return {
    bucket,
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    accessKeyId,
    secretAccessKey,
  };
}

export function isStorageEnabled(): boolean {
  return getConfig() !== null;
}

function getClient() {
  const config = getConfig();
  if (!config) throw new Error("R2 storage is not configured");
  if (!cachedClient || cachedEndpoint !== config.endpoint) {
    cachedEndpoint = config.endpoint;
    cachedClient = new S3Client({
      region: "auto",
      endpoint: config.endpoint,
      // AWS SDK >=3.729 adds empty-body CRC32 query params to presigned PUT
      // URLs by default, which causes R2/S3 to reject non-empty uploads.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }
  return { client: cachedClient, bucket: config.bucket };
}

export async function createUploadUrl({
  key,
  mimeType,
  size,
}: {
  key: string;
  mimeType: string;
  size: number;
}): Promise<string> {
  const { client, bucket } = getClient();
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: mimeType,
    ContentLength: size,
  });
  return getSignedUrl(client, command, {
    expiresIn: ATTACHMENT_UPLOAD_URL_TTL_SECONDS,
  });
}

export async function createDownloadUrl({
  key,
  filename,
  mimeType,
}: {
  key: string;
  filename: string;
  mimeType: string;
}): Promise<string> {
  const { client, bucket } = getClient();
  const safeName = sanitizeFilename(filename);
  const encoded = encodeURIComponent(safeName);
  const disposition = isImageMimeType(mimeType) ? "inline" : "attachment";
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentType: mimeType,
    ResponseContentDisposition: `${disposition}; filename="${safeName.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encoded}`,
  });
  return getSignedUrl(client, command, {
    expiresIn: ATTACHMENT_DOWNLOAD_URL_TTL_SECONDS,
  });
}

function isNotFound(error: unknown): boolean {
  const status = (error as { $metadata?: { httpStatusCode?: number } })
    ?.$metadata?.httpStatusCode;
  const name = (error as { name?: string })?.name;
  return status === 404 || name === "NotFound" || name === "NoSuchKey";
}

export async function headObject(
  key: string
): Promise<{ contentLength: number } | null> {
  const { client, bucket } = getClient();
  try {
    const res = await client.send(
      new HeadObjectCommand({ Bucket: bucket, Key: key })
    );
    return { contentLength: res.ContentLength ?? 0 };
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** Copies an object inside the bucket. Returns false when the source is gone. */
export async function copyObject(from: string, to: string): Promise<boolean> {
  const { client, bucket } = getClient();
  try {
    await client.send(
      new CopyObjectCommand({
        Bucket: bucket,
        Key: to,
        CopySource: encodeURI(`${bucket}/${from}`),
      })
    );
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

export type DeleteObjectsResult = {
  deleted: string[];
  failed: string[];
};

/**
 * Deletes R2 objects in batches and reports which keys succeeded vs failed
 * (checking both thrown errors and partial `Errors` returned by S3/R2).
 */
export async function deleteObjects(
  keys: string[]
): Promise<DeleteObjectsResult> {
  const unique = Array.from(new Set(keys.filter(Boolean)));
  if (unique.length === 0) return { deleted: [], failed: [] };
  if (!isStorageEnabled()) return { deleted: [], failed: unique };

  const deleted: string[] = [];
  const failed: string[] = [];
  const { client, bucket } = getClient();

  for (let i = 0; i < unique.length; i += STORAGE_DELETE_BATCH_SIZE) {
    const batch = unique.slice(i, i + STORAGE_DELETE_BATCH_SIZE);
    try {
      const response = await client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        })
      );
      const batchFailed = new Set<string>();
      for (const err of response.Errors ?? []) {
        if (!err.Key || err.Code === "NoSuchKey") continue;
        batchFailed.add(err.Key);
        console.error("Failed to delete R2 object:", err.Key, err.Code, err.Message);
      }
      for (const key of batch) {
        if (batchFailed.has(key)) failed.push(key);
        else deleted.push(key);
      }
    } catch (error) {
      console.error("Failed to delete R2 objects:", error);
      failed.push(...batch);
    }
  }

  return { deleted, failed };
}
