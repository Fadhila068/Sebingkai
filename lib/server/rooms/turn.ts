export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const TURN_TTL_SECONDS = 3600; // 1 hour (docs/API_CONTRACT.md §6)

export function isTurnConfigured(): boolean {
  return Boolean(
    process.env.CLOUDFLARE_TURN_TOKEN_ID?.trim() &&
      process.env.CLOUDFLARE_TURN_API_TOKEN?.trim(),
  );
}

export async function generateCloudflareTurnCredentials(): Promise<IceServerConfig[]> {
  const tokenId = process.env.CLOUDFLARE_TURN_TOKEN_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_TURN_API_TOKEN?.trim();

  if (!tokenId || !apiToken) {
    throw new Error("TURN_NOT_CONFIGURED");
  }

  const response = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(tokenId)}/credentials/generate-ice-servers`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ttl: TURN_TTL_SECONDS }),
    },
  );

  if (!response.ok) {
    throw new Error(`Cloudflare TURN API error (${response.status})`);
  }

  const data = (await response.json()) as { iceServers?: IceServerConfig[] };
  if (!Array.isArray(data.iceServers)) {
    throw new Error("Invalid Cloudflare TURN response.");
  }

  return data.iceServers;
}
