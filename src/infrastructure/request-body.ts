export async function readLimited(request: Request, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.byteLength;
      if (length > limit) return null;
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

// Public identity endpoints accept only small JSON payloads, including on chunked requests.
export async function loginJson(request: Request) {
  try {
    const data = await readLimited(request, 8192);
    return data ? JSON.parse(data.toString("utf8")) as unknown : null;
  } catch {
    return null;
  }
}
