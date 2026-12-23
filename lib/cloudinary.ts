import { v2 as cloudinary } from "cloudinary";

type CloudinaryConfig = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
};

let configuredKey = "";

function isPlaceholder(value: string): boolean {
  const v = value.trim().toLowerCase();
  return !v || (v.startsWith("<") && v.endsWith(">")) || v.includes("your_api_key") || v.includes("your_api_secret");
}

function parseCloudinaryUrl(rawUrl?: string): Partial<CloudinaryConfig> {
  if (!rawUrl) return {};
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "cloudinary:") return {};
    const apiKey = decodeURIComponent(parsed.username || "");
    const apiSecret = decodeURIComponent(parsed.password || "");
    const cloudName = parsed.hostname || "";
    return {
      cloudName: isPlaceholder(cloudName) ? undefined : cloudName,
      apiKey: isPlaceholder(apiKey) ? undefined : apiKey,
      apiSecret: isPlaceholder(apiSecret) ? undefined : apiSecret,
    };
  } catch {
    return {};
  }
}

export function getCloudinaryConfig(): CloudinaryConfig | null {
  const fromUrl = parseCloudinaryUrl(process.env.CLOUDINARY_URL);
  const cloudName =
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim() ||
    process.env.CLOUDINARY_CLOUD_NAME?.trim() ||
    fromUrl.cloudName;
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() || fromUrl.apiKey;
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || fromUrl.apiSecret;

  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }
  if (isPlaceholder(cloudName) || isPlaceholder(apiKey) || isPlaceholder(apiSecret)) {
    return null;
  }

  return { cloudName, apiKey, apiSecret };
}

export function getCloudinary() {
  const config = getCloudinaryConfig();
  if (!config) return null;

  const key = `${config.cloudName}:${config.apiKey}`;
  if (configuredKey !== key) {
    cloudinary.config({
      cloud_name: config.cloudName,
      api_key: config.apiKey,
      api_secret: config.apiSecret,
      secure: true,
    });
    configuredKey = key;
  }

  return cloudinary;
}
