const textEncoder = new TextEncoder();

export function timingSafeTextEqual(left: string, right: string): boolean {
  const maxBytes = 256;
  const leftBytes = textEncoder.encode(left);
  const rightBytes = textEncoder.encode(right);
  if (leftBytes.length > maxBytes || rightBytes.length > maxBytes) return false;

  let difference = leftBytes.length ^ rightBytes.length;
  for (let index = 0; index < maxBytes; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }
  return difference === 0;
}

export function randomToken(byteLength = 16): string {
  return [...crypto.getRandomValues(new Uint8Array(byteLength))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    textEncoder.encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function allowedOrigins(value?: string): Set<string> {
  const configured = (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (configured.length === 0) {
    configured.push('http://localhost:5173', 'http://127.0.0.1:5173');
  }
  return new Set(configured);
}

export function isAllowedOrigin(
  origin: string | null,
  configured?: string,
): boolean {
  return origin !== null && allowedOrigins(configured).has(origin);
}

export function getRateLimitKey(request: Request): string {
  return request.headers.get('CF-Connecting-IP') ?? 'unknown';
}

export async function genericMissingRoomResponse(): Promise<Response> {
  const randomByte = crypto.getRandomValues(new Uint8Array(1))[0] ?? 0;
  const waitMs = 200 + (randomByte % 201);
  await new Promise((resolve) => setTimeout(resolve, waitMs));
  return Response.json({ error: 'bad_code' }, { status: 404 });
}
