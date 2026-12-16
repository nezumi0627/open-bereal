/**
 * Minimal gRPC client over HTTP/2 (node:http2 + gzip framing).
 *
 * Wire format (verified against the official app's traffic, Reqable HAR
 * 2026-12-16 — ogma-l7.bereal.com is NOT SSL-pinned):
 *   POST https://<authority>/<package>.<Service>/<Method>
 *   headers: content-type: application/grpc, te: trailers,
 *            grpc-encoding: gzip, grpc-accept-encoding: gzip,
 *            grpc-timeout: <µs>u, plus the BeReal iOS headers and
 *            Authorization: Bearer <access_token>.
 *   body: 1-byte compression flag (1 = gzip) + 4-byte BE length +
 *         gzip(protobuf payload).
 *   response: same framing; grpc-status / grpc-message arrive in the
 *   HTTP/2 trailers (or headers on error).
 *
 * No @grpc/grpc-js dependency — raw http2 keeps this working under Bun.
 */
import * as http2 from "node:http2";
import { gunzipSync, gzipSync } from "node:zlib";
import { BeRealError } from "../errors.js";

export class GrpcError extends BeRealError {
  constructor(
    public readonly grpcStatus: number,
    message: string,
    public readonly grpcMessage?: string,
  ) {
    super(message, { status: grpcStatus, code: grpcMessage });
  }
}

export class GrpcClient {
  constructor(
    private readonly authority: string,
    private readonly getHeaders: () => Promise<Record<string, string>>,
  ) {}

  /** Bidirectional streaming call. See `streamCall` below. */
  async stream(
    path: string,
    initialFrames: Uint8Array[],
    listenMs: number,
    onMessage: (msg: Uint8Array) => void,
    timeoutMs = 60_000,
  ): Promise<{ received: number; grpcStatus: number | null }> {
    return streamCall(this.authority, this.getHeaders, path, initialFrames, listenMs, onMessage, timeoutMs);
  }

  /** One unary call. Returns the raw (decompressed) protobuf bytes.
   * Default timeout is 60s: some ogma methods (GetMyState, feeds) can
   * take well over 10s server-side on a cold call. */
  async call(path: string, payload: Uint8Array, timeoutMs = 60_000): Promise<Uint8Array> {
    const compressed = gzipSync(payload);
    const frame = Buffer.alloc(5 + compressed.length);
    frame[0] = 1; // compressed
    frame.writeUInt32BE(compressed.length, 1);
    compressed.copy(frame, 5);

    const session = http2.connect(`https://${this.authority}`);
    try {
      // Headers first, outside the Promise executor: an async executor
      // can swallow a throw and leave the promise pending forever.
      let extraHeaders: Record<string, string>;
      try {
        extraHeaders = await this.getHeaders();
      } catch (err) {
        throw err instanceof Error ? err : new BeRealError(`gRPC header error: ${path}`);
      }
      return await new Promise<Uint8Array>((resolve, reject) => {
        let settled = false;
        const fail = (err: Error) => {
          if (settled) return;
          settled = true;
          reject(err);
        };
        const timer = setTimeout(() => {
          fail(new GrpcError(-1, `gRPC call timed out: ${path}`));
          session.destroy();
        }, timeoutMs);
        session.on("error", (err) => fail(new BeRealError(`gRPC session error: ${path}`, { cause: err })));

        const headers: http2.OutgoingHttpHeaders = {
          ":method": "POST",
          ":path": `/${path.replace(/^\//, "")}`,
          "content-type": "application/grpc",
          te: "trailers",
          "grpc-encoding": "gzip",
          "grpc-accept-encoding": "gzip",
          "grpc-timeout": `${timeoutMs * 1000}u`,
          ...extraHeaders,
        };
        const req = session.request(headers);
        req.on("error", (err) => fail(new BeRealError(`gRPC request error: ${path}`, { cause: err })));
        const chunks: Buffer[] = [];
        let grpcStatus: string | undefined;
        let grpcMessage: string | undefined;
        req.on("response", (respHeaders) => {
          grpcStatus = headerValue(respHeaders["grpc-status"]);
          grpcMessage = headerValue(respHeaders["grpc-message"]);
        });
        req.on("trailers", (trailers) => {
          grpcStatus ??= headerValue(trailers["grpc-status"]);
          grpcMessage ??= headerValue(trailers["grpc-message"]);
        });
        req.on("data", (chunk: Buffer) => chunks.push(chunk));
        req.on("end", () => {
          clearTimeout(timer);
          if (settled) return;
          settled = true;
          try {
            const status = grpcStatus === undefined ? 0 : Number(grpcStatus);
            if (status !== 0) {
              throw new GrpcError(
                status,
                `gRPC ${path} failed with status ${status}${grpcMessage ? `: ${decodeURIComponent(grpcMessage)}` : ""}`,
                grpcMessage ? decodeURIComponent(grpcMessage) : undefined,
              );
            }
            resolve(parseFrames(Buffer.concat(chunks)));
          } catch (err) {
            reject(err);
          }
        });
        req.end(frame);
      });
    } finally {
      session.close();
    }
  }
}

/**
 * Bidirectional streaming call (e.g. RealTimeStreamService/Stream).
 * Sends `initialFrames` (raw protobuf payloads, gzip-framed), then
 * listens for `listenMs`, invoking `onMessage` with each decoded
 * (decompressed) response frame. Returns the count of received
 * messages and the final grpc-status (if the server closed the
 * stream). The stream is closed by the client after `listenMs`.
 */
async function streamCall(
  authority: string,
  getHeaders: () => Promise<Record<string, string>>,
  path: string,
  initialFrames: Uint8Array[],
  listenMs: number,
  onMessage: (msg: Uint8Array) => void,
  timeoutMs = 60_000,
): Promise<{ received: number; grpcStatus: number | null }> {
  const session = http2.connect(`https://${authority}`);
  try {
    // Headers first, outside the Promise executor (see call() above).
    let extraHeaders: Record<string, string>;
    try {
      extraHeaders = await getHeaders();
    } catch (err) {
      throw err instanceof Error ? err : new BeRealError(`gRPC header error: ${path}`);
    }
    return await new Promise<{ received: number; grpcStatus: number | null }>((resolve, reject) => {
      let settled = false;
      let received = 0;
      let grpcStatus: number | null = null;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        reject(err);
      };
      const done = () => {
        if (settled) return;
        settled = true;
        resolve({ received, grpcStatus });
      };
      let req: http2.ClientHttp2Stream | undefined;
      const timer = setTimeout(() => {
        try {
          req?.close();
        } catch {
          /* already closed */
        }
        session.destroy();
        done();
      }, listenMs);
      const hardTimer = setTimeout(() => {
        fail(new GrpcError(-1, `gRPC stream timed out: ${path}`));
        session.destroy();
      }, timeoutMs);
      session.on("error", (err) => fail(new BeRealError(`gRPC session error: ${path}`, { cause: err })));

      const headers: http2.OutgoingHttpHeaders = {
        ":method": "POST",
        ":path": `/${path.replace(/^\//, "")}`,
        "content-type": "application/grpc",
        te: "trailers",
        "grpc-encoding": "gzip",
        "grpc-accept-encoding": "gzip",
        "grpc-timeout": `${timeoutMs * 1000}u`,
        ...extraHeaders,
      };
      req = session.request(headers);
      req.on("error", (err) => fail(new BeRealError(`gRPC stream error: ${path}`, { cause: err })));
      req.on("response", (respHeaders) => {
        const s = headerValue(respHeaders["grpc-status"]);
        if (s !== undefined) grpcStatus = Number(s);
      });
      req.on("trailers", (trailers) => {
        const s = headerValue(trailers["grpc-status"]);
        if (s !== undefined) grpcStatus = Number(s);
        clearTimeout(timer);
        clearTimeout(hardTimer);
        done();
      });
      // Incremental frame parser: data can split mid-frame.
      let buf = Buffer.alloc(0);
      req.on("data", (chunk: Buffer) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 5) {
          const compressed = buf[0] === 1;
          const len = buf.readUInt32BE(1);
          if (buf.length < 5 + len) break;
          const payload = buf.subarray(5, 5 + len);
          try {
            onMessage(compressed ? gunzipSync(payload) : Buffer.from(payload));
            received++;
          } catch {
            /* ignore undecodable frame */
          }
          buf = buf.subarray(5 + len);
        }
      });
      req.on("end", () => {
        clearTimeout(timer);
        clearTimeout(hardTimer);
        done();
      });
      // Send the initial frames. The write side stays open for
      // server pushes until listenMs elapses.
      for (const payload of initialFrames) {
        const compressed = gzipSync(payload);
        const frame = Buffer.alloc(5 + compressed.length);
        frame[0] = 1;
        frame.writeUInt32BE(compressed.length, 1);
        compressed.copy(frame, 5);
        req.write(frame);
      }
    });
  } finally {
    session.close();
  }
}

function headerValue(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Parse gRPC length-prefixed frames; concatenate + gunzip as needed. */
function parseFrames(buf: Buffer): Uint8Array {
  const out: Buffer[] = [];
  let off = 0;
  while (off + 5 <= buf.length) {
    const compressed = buf[off] === 1;
    const len = buf.readUInt32BE(off + 1);
    const payload = buf.subarray(off + 5, off + 5 + len);
    if (payload.length < len) break; // truncated tail — ignore
    out.push(compressed ? gunzipSync(payload) : Buffer.from(payload));
    off += 5 + len;
  }
  return Buffer.concat(out);
}
