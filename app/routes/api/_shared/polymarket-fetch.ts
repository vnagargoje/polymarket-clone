import { Agent, fetch as undiciFetch } from "undici";
import { Resolver } from "node:dns";

/**
 * Some default DNS resolvers (system DNS in certain regions, Google 8.8.8.8)
 * return REFUSED for `data-api.polymarket.com` even though Cloudflare/Quad9
 * resolve it normally. To keep the dev experience consistent we force a custom
 * lookup for *.polymarket.com server-side calls, using Cloudflare → Quad9 as
 * resolvers. This only affects Node's fetch inside our API proxies; the OS
 * resolver is untouched.
 */
const DNS_SERVERS = ["1.1.1.1", "1.0.0.1", "9.9.9.9"];

const resolver = new Resolver();
resolver.setServers(DNS_SERVERS);

function resolve4(hostname: string): Promise<string[]> {
    return new Promise((resolve) => {
        resolver.resolve4(hostname, (err, addrs) => {
            if (err) return resolve([]);
            resolve(addrs ?? []);
        });
    });
}

function resolve6(hostname: string): Promise<string[]> {
    return new Promise((resolve) => {
        resolver.resolve6(hostname, (err, addrs) => {
            if (err) return resolve([]);
            resolve(addrs ?? []);
        });
    });
}

type LookupOptions = {
    family?: number;
    hints?: number;
    all?: boolean;
    verbatim?: boolean;
};

// dns.lookup-compatible signature; supports both `all=false` and `all=true`
// modes as used by Node's net.connect / undici's Agent.
function customLookup(
    hostname: string,
    options: LookupOptions | ((err: Error | null, ...rest: unknown[]) => void),
    callback?: (err: Error | null, ...rest: unknown[]) => void,
) {
    const opts: LookupOptions =
        typeof options === "function" ? {} : options ?? {};
    const cb = (typeof options === "function" ? options : callback)!;

    (async () => {
        try {
            const wantV4 = opts.family !== 6;
            const wantV6 = opts.family !== 4;

            const [v4, v6] = await Promise.all([
                wantV4 ? resolve4(hostname) : Promise.resolve<string[]>([]),
                wantV6 ? resolve6(hostname) : Promise.resolve<string[]>([]),
            ]);

            const entries = [
                ...v4.map((address) => ({ address, family: 4 as const })),
                ...v6.map((address) => ({ address, family: 6 as const })),
            ];

            if (entries.length === 0) {
                const err = new Error(
                    `ENOTFOUND ${hostname}`,
                ) as NodeJS.ErrnoException;
                err.code = "ENOTFOUND";
                return cb(err);
            }

            if (opts.all) {
                return cb(null, entries);
            }
            const first = entries[0];
            return cb(null, first.address, first.family);
        } catch (e) {
            cb(e as Error);
        }
    })();
}

const polymarketAgent = new Agent({
    connect: { lookup: customLookup as never },
});

/**
 * Fetches a URL using a custom DNS resolver when the hostname ends with
 * `polymarket.com`. Falls through to the default global fetch otherwise.
 */
export async function polymarketFetch(
    url: string,
    init: RequestInit = {},
): Promise<Response> {
    let hostname = "";
    try {
        hostname = new URL(url).hostname;
    } catch {
        /* noop */
    }

    if (!hostname.endsWith("polymarket.com")) {
        return fetch(url, init);
    }

    const res = await undiciFetch(url, {
        ...(init as Parameters<typeof undiciFetch>[1]),
        dispatcher: polymarketAgent,
    });
    return res as unknown as Response;
}
