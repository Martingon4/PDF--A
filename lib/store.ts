import "server-only";
import { Redis } from "@upstash/redis";

/**
 * Interfaz mínima de clave-valor que usa la app. En producción usa Upstash Redis.
 * Si no hay credenciales de Redis (desarrollo local), usa un almacenamiento en
 * memoria para poder probar la interfaz.
 */
export interface Store {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSeconds?: number): Promise<void>;
  /** Guarda la clave solo si no existe. Regresa true si la guardó. */
  setNx(key: string, value: unknown, ttlSeconds?: number): Promise<boolean>;
  del(key: string): Promise<void>;
  incr(key: string): Promise<number>;
  /** Incrementa un contador que se borra solo después de `ttlSeconds` desde su creación. */
  incrWithTtl(key: string, ttlSeconds: number): Promise<number>;
  lpush(key: string, value: string): Promise<void>;
  lrange(key: string, start: number, stop: number): Promise<string[]>;
  ltrim(key: string, start: number, stop: number): Promise<void>;
  mget<T>(keys: string[]): Promise<(T | null)[]>;
}

function createRedisStore(url: string, token: string): Store {
  const redis = new Redis({ url, token });
  return {
    get: (key) => redis.get(key),
    async set(key, value, ttlSeconds) {
      if (ttlSeconds) await redis.set(key, value, { ex: ttlSeconds });
      else await redis.set(key, value);
    },
    async setNx(key, value, ttlSeconds) {
      const res = ttlSeconds
        ? await redis.set(key, value, { nx: true, ex: ttlSeconds })
        : await redis.set(key, value, { nx: true });
      return res === "OK";
    },
    async del(key) {
      await redis.del(key);
    },
    incr: (key) => redis.incr(key),
    async incrWithTtl(key, ttlSeconds) {
      const n = await redis.incr(key);
      if (n === 1) await redis.expire(key, ttlSeconds);
      return n;
    },
    async lpush(key, value) {
      await redis.lpush(key, value);
    },
    lrange: (key, start, stop) => redis.lrange<string>(key, start, stop),
    async ltrim(key, start, stop) {
      await redis.ltrim(key, start, stop);
    },
    async mget<T>(keys: string[]) {
      if (keys.length === 0) return [];
      return redis.mget<(T | null)[]>(...keys);
    },
  };
}

interface MemoryEntry {
  value: unknown;
  expiresAt: number | null;
}

function createMemoryStore(): Store {
  const g = globalThis as unknown as { __printpassMem?: Map<string, MemoryEntry> };
  const map = (g.__printpassMem ??= new Map<string, MemoryEntry>());

  const read = (key: string): unknown => {
    const entry = map.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt < Date.now()) {
      map.delete(key);
      return null;
    }
    return entry.value;
  };
  const write = (key: string, value: unknown, ttl?: number) => {
    // Se clona para que nadie modifique por referencia los objetos guardados.
    map.set(key, {
      value: structuredClone(value),
      expiresAt: ttl ? Date.now() + ttl * 1000 : null,
    });
  };

  return {
    async get<T>(key: string) {
      const v = read(key);
      return v === null ? null : (structuredClone(v) as T);
    },
    async set(key, value, ttl) {
      write(key, value, ttl);
    },
    async setNx(key, value, ttl) {
      if (read(key) !== null) return false;
      write(key, value, ttl);
      return true;
    },
    async del(key) {
      map.delete(key);
    },
    async incr(key) {
      const next = Number(read(key) ?? 0) + 1;
      write(key, next);
      return next;
    },
    async incrWithTtl(key, ttlSeconds) {
      const entry = map.get(key);
      const alive = entry && (entry.expiresAt === null || entry.expiresAt >= Date.now());
      const next = alive ? Number(entry.value) + 1 : 1;
      map.set(key, {
        value: next,
        expiresAt: alive ? entry.expiresAt : Date.now() + ttlSeconds * 1000,
      });
      return next;
    },
    async lpush(key, value) {
      const list = (read(key) as string[] | null) ?? [];
      write(key, [value, ...list]);
    },
    async lrange(key, start, stop) {
      const list = (read(key) as string[] | null) ?? [];
      return list.slice(start, stop === -1 ? undefined : stop + 1);
    },
    async ltrim(key, start, stop) {
      const list = (read(key) as string[] | null) ?? [];
      write(key, list.slice(start, stop === -1 ? undefined : stop + 1));
    },
    async mget<T>(keys: string[]) {
      return keys.map((k) => {
        const v = read(k);
        return v === null ? null : (structuredClone(v) as T);
      });
    },
  };
}

let cached: Store | null = null;

/**
 * Busca las credenciales REST de Redis. Acepta los nombres estándar de Upstash,
 * los de Vercel KV y los que crea la integración de Vercel con un prefijo
 * personalizado (por ejemplo `MI_PREFIJO_KV_REST_API_URL`).
 */
function redisCredentials(): { url?: string; token?: string } {
  const env = process.env;
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    return { url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN };
  }
  if (env.KV_REST_API_URL && env.KV_REST_API_TOKEN) {
    return { url: env.KV_REST_API_URL, token: env.KV_REST_API_TOKEN };
  }
  for (const suffix of ["_KV_REST_API_URL", "_UPSTASH_REDIS_REST_URL"]) {
    const key = Object.keys(env).find((k) => k.endsWith(suffix));
    if (!key) continue;
    const tokenKey = key.slice(0, -"URL".length) + "TOKEN";
    if (env[key] && env[tokenKey]) return { url: env[key], token: env[tokenKey] };
  }
  return {};
}

export function getStore(): Store {
  if (cached) return cached;
  const { url, token } = redisCredentials();
  if (url && token) {
    cached = createRedisStore(url, token);
  } else {
    if (process.env.VERCEL) {
      // En producción serverless la memoria no se comparte entre invocaciones.
      throw new Error(
        "Faltan UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN en el entorno.",
      );
    }
    console.warn(
      "[printpass] Sin credenciales de Upstash Redis: usando almacenamiento en memoria (solo desarrollo).",
    );
    cached = createMemoryStore();
  }
  return cached;
}
