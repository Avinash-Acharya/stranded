import { DurableObjectOAuthClientProvider } from "agents/mcp/do-oauth-client-provider";
import type { StoredOAuthTokens } from "@modelcontextprotocol/client";
import { isEndUserScopeName } from "./agent-instance";
import { errorText } from "./agent-tool-failure";
import type { TeamDO } from "./team";

// KB §7: "doing an OAuth flow as a client" is fine now - zero paperwork for
// an OAuth App with read scopes. GitHub's MCP server doesn't support Dynamic
// Client Registration (RFC 7591), so the SDK's default provider (which relies
// on DCR when no client is pre-registered) can't complete the flow on its
// own. This subclass serves static, pre-registered credentials for servers we
// know about, keyed by `serverId` (set on the instance by the SDK before use)
// - and falls through to the default DCR behavior for anything not in the
// map, so a future DCR-supporting vendor needs no change here.
interface StaticOAuthClient {
  clientId: string;
  clientSecret: string;
  // Bucket B custom servers (KB §8.2, Aug 2026): the team's own OAuth app
  // may need non-default scopes - blank means "let the vendor pick its
  // default" (§8.2's spec: "blank = server default"), so this stays
  // optional/omittable rather than defaulting to an empty array that would
  // print as an empty `scope=` param.
  scopes?: string[];
}

// Never dereferenced for a refresh-only provider instance (see team.ts's
// refreshVendorOAuthConnections()) - refreshAuthorization() is called
// directly, never the SDK's auth() orchestrator, so nothing ever reads
// provider.redirectUrl. The base class constructor still requires a
// non-empty string, so this exists to name that fact rather than pass a
// bare "". `.invalid` is the IANA-reserved TLD for exactly this ("definitely
// not a real domain").
export const UNUSED_CALLBACK_URL = "https://unused.invalid/proactive-refresh";

// Live-caught (Aug 2026): "Existing OAuth client information is required
// when exchanging an authorization code". The OAuth callback is a genuinely
// separate request from the one that started the flow - it can land on a
// freshly-woken DO instance whose `pendingOAuthClients` (server.ts) is empty,
// since that's a plain in-memory Map that doesn't survive eviction/
// hibernation. Before this fix, `staticClients` was the *only* source
// `clientInformation()`/`serverId`'s setter ever consulted, so a fresh
// instance had no way to recover the client id/secret at all - not even via
// the base class's own durable storage, since that lookup is keyed by
// `clientId`, and this class never durably records *which* clientId a given
// serverId (vendor) resolved to in the first place. This key does that:
// serverId -> {clientId, clientSecret, scopes}, written once at connect time
// (saveStaticOAuthClient, called from server.ts's connectOAuthRegisteredVendor,
// which has an `await` available there unlike the synchronous addMcpServer
// path `pendingOAuthClients` exists for) and read back by any later instance.
function staticClientKey(serverId: string): string {
  return `/static-client/${serverId}`;
}

export async function saveStaticOAuthClient(
  storage: DurableObjectStorage,
  serverId: string,
  client: StaticOAuthClient,
): Promise<void> {
  await storage.put(staticClientKey(serverId), client);
}

// What to assume a token's lifetime is when the vendor did not say.
//
// This used to be a hard `if (!tokens.expires_in) return false`, which meant
// a grant that omitted expires_in was never proactively refreshed at all -
// its death could only ever be discovered reactively, mid-turn, by a 401
// that (before Sep 2026) nothing recorded. That is the worst of both: no
// refresh and no report.
//
// Assuming a lifetime is safe specifically because needsProactiveRefresh
// already requires a refresh_token before it gets here. A token that genuinely never expires is
// issued without one (a classic GitHub OAuth App token, for instance), so it
// returns false at that check and never reaches this. If a vendor
// bothered to issue a refresh_token, its access token expires; the only
// question is when.
//
// Eight hours is GitHub's user-to-server lifetime, and at the 75% default it
// means at most one refresh every six hours per vendor - real churn, but
// bounded and nothing like the every-wake treadmill a flat time-before-expiry
// window would cause.
export const ASSUMED_TOKEN_LIFETIME_SECONDS = 8 * 60 * 60;

// Which vendors a set of storage keys says are broken.
//
// The base provider's keyPrefix is `/${clientName}/${serverId}/${clientId}`
// (node_modules/agents/dist/mcp/do-oauth-client-provider.js), so a broken mark
// lands at `/${clientName}/${serverId}/${clientId}/broken`. Reading the vendor
// back out of that shape is the one assumption TeamDO's
// listBrokenVendorConnections rests on, so it lives here - next to brokenKey(),
// which is what writes it - and is tested rather than assumed.
//
// Ignores anything that does not match exactly. A key layout change upstream
// should make this report nothing, never guess a wrong vendor: a spurious
// "needs reconnecting" on a working connection would send someone to redo an
// OAuth flow for no reason.
export function brokenVendorIdsFromKeys(keys: Iterable<string>): string[] {
  const ids = new Set<string>();
  for (const key of keys) {
    const parts = key.split("/");
    // ["", clientName, serverId, clientId, "broken"]
    if (parts.length !== 5) continue;
    if (parts[0] !== "" || parts[4] !== "broken") continue;
    if (!parts[1] || !parts[2] || !parts[3]) continue;
    ids.add(parts[2]);
  }
  return [...ids];
}

/**
 * Does a failed connect mean the *stored* grant is dead - as opposed to the
 * vendor being down, the URL being wrong, or consent simply never having
 * happened?
 *
 * LIVE-CAUGHT 2026-09-10, and a permanent dead end until now: clicking
 * Connect on a GitHub connection whose refresh token had expired answered
 * `Failed to connect to "github": Failed to connect to MCP server at
 * https://api.githubcopilot.com/mcp/: The refresh token passed is incorrect
 * or expired.` - and would have answered that forever, because nothing in the
 * product ever deletes a stored token. Reconnect ran the same doomed refresh,
 * and so did Disconnect-then-Connect: `removeMcpServer` only drops the agent
 * DO's `cf_agents_mcp_servers` row, while the grant lives in the Team DO under
 * the provider's own key prefix.
 *
 * The MCP SDK already recovers from this on its own - `auth()` catches
 * `invalid_grant`, calls `invalidateCredentials("tokens")` and re-runs the
 * flow, which lands on a fresh consent redirect. It never fired for GitHub
 * because GitHub answers a dead refresh token with HTTP 200 and
 * `{"error":"bad_refresh_token"}`, and `OAuthError.fromResponse` copies that
 * string into `code` verbatim - so the SDK's `code === InvalidGrant` branch
 * misses, and `authInternal`'s catch rethrows instead of falling through to
 * `startAuthorization`. Everything downstream is the SDK behaving correctly on
 * a non-standard error code.
 *
 * Matched on text because that is all that survives: the failure arrives here
 * as `new Error("Failed to connect to MCP server at ...: <message>")` built by
 * the Agents SDK, and the message is the vendor's own `error_description`, the
 * error code having been dropped on the way. Deliberately narrow, and
 * deliberately separate from `isAuthFailure` (agent-tool-failure.ts): that one
 * classifies a *tool call* mid-turn, where the only allowed consequence is
 * marking the connection broken. Deleting a team's stored credential is a
 * bigger act and only ever happens on a human's Connect click.
 */
export function isDeadGrantError(error: unknown): boolean {
  const text = (typeof error === "string" ? error : errorText(error)).toLowerCase();
  if (!text) return false;
  // The RFC 6749 code every compliant vendor sends, and GitHub's own - which
  // only ever reaches us as a bare code when a vendor omits the description
  // the message is otherwise built from.
  if (text.includes("invalid_grant") || text.includes("bad_refresh_token")) return true;
  // GitHub's description, and the shape of every other one observed: the
  // words "refresh token" plus a verdict on it. Requiring both is what keeps
  // "no refresh token was requested" or a repo name containing "expired" from
  // wiping a working grant.
  return (
    text.includes("refresh token") &&
    (text.includes("expired") ||
      text.includes("incorrect") ||
      text.includes("invalid") ||
      text.includes("revoked"))
  );
}

export class VendorMcpOAuthProvider extends DurableObjectOAuthClientProvider {
  constructor(
    storage: DurableObjectStorage,
    clientName: string,
    baseRedirectUrl: string,
    private staticClients: Record<string, StaticOAuthClient>,
  ) {
    super(storage, clientName, baseRedirectUrl);
  }

  // The SDK sets `serverId` immediately after construction, before any other
  // flow step - including PKCE code-verifier handling, which reads
  // `this.clientId` earlier than `clientInformation()` normally runs for a
  // DCR client. For a static client there's no DCR round-trip to populate
  // `clientId` as a side effect, so set it here, as early as possible,
  // instead of lazily inside `clientInformation()`. JS accessor pairs must be
  // redefined together - overriding only the setter would shadow the
  // inherited getter.
  get serverId() {
    return super.serverId;
  }

  set serverId(id: string) {
    super.serverId = id;
    const client = this.staticClients[id];
    if (client) this.clientId = client.clientId;
  }

  // A static client's scopes (bucket B, Aug 2026) have to reach the
  // authorization request somehow, and there's no field for that on
  // clientInformation() - confirmed against @modelcontextprotocol/sdk's
  // client/auth.js: `resolvedScope` falls back to
  // `provider.clientMetadata.scope` (a space-separated string, the RFC 6749
  // convention) whenever the vendor's own WWW-Authenticate header and
  // protected-resource metadata don't already name one, and that fallback is
  // read even when clientInformation is pre-registered (not just for DCR).
  // The base class's own getter never sets `scope` at all - undefined is a
  // real, correct answer for github's platform-secretSource client, which
  // has no per-team scopes to offer.
  get clientMetadata() {
    const base = super.clientMetadata;
    const client = this.serverId ? this.staticClients[this.serverId] : undefined;
    return client?.scopes?.length ? { ...base, scope: client.scopes.join(" ") } : base;
  }

  // The base class's getters throw rather than return undefined when their
  // backing field is unset, so every "is it set yet?" read goes through here.
  private peek(read: () => string): string | undefined {
    try {
      return read();
    } catch {
      return undefined;
    }
  }

  /**
   * Make sure `clientId` is set before anything keyed by it is read or written.
   *
   * LIVE-CAUGHT 2026-09-05, and the cause of "connect it, reload the page,
   * it says authenticating again, every time". Everything the base class
   * stores is keyed by clientId - `tokens()` is literally
   * `if (!this._clientId_) return undefined` - and the only thing that ever
   * set it on this subclass was the synchronous `set serverId` hook reading
   * `staticClients`, which comes from server.ts's `pendingOAuthClients`: an
   * in-memory Map that does not survive DO eviction. So the instance that
   * completed the consent flow could read its own token, and the very next
   * instance could not. The token was never lost; it was being looked for
   * under a key built from an unset clientId. The SDK saw no token, decided
   * the server needed authorizing, and the badge went back to
   * "authenticating" - which is exactly what reconnecting appeared to fix,
   * because reconnecting repopulates the in-memory map.
   *
   * `saveStaticOAuthClient` has been durably recording serverId -> clientId
   * at connect time all along; it was simply only ever consulted by
   * `clientInformation()`. Every clientId-keyed path now recovers through
   * this instead of that one method.
   */
  private async ensureClientId(): Promise<string | undefined> {
    const known = this.peek(() => this.clientId);
    if (known) return known;
    const serverId = this.peek(() => this.serverId);
    if (!serverId) return undefined;
    const client =
      this.staticClients[serverId] ??
      ((await this.storage.get(staticClientKey(serverId))) as StaticOAuthClient | undefined);
    if (!client) return undefined;
    this.clientId = client.clientId;
    return client.clientId;
  }

  // Overridden purely so the lookup key can be built at all on a fresh
  // instance - see ensureClientId(). Without this the base implementation
  // short-circuits to undefined and the caller concludes it must start a new
  // consent flow.
  async tokens(context?: Parameters<DurableObjectOAuthClientProvider["tokens"]>[0]) {
    await this.ensureClientId();
    if (!this.peek(() => this.clientId)) return undefined;
    return super.tokens(context);
  }

  async clientInformation() {
    const serverId = this.peek(() => this.serverId);
    let client = serverId ? this.staticClients[serverId] : undefined;
    // Fallback for exactly the "fresh instance, empty pendingOAuthClients"
    // case this class's own top comment documents - the in-memory map above
    // only ever has this vendor's entry on the same DO instance that
    // initiated the connect.
    if (!client && serverId) {
      client = (await this.storage.get(staticClientKey(serverId))) as StaticOAuthClient | undefined;
    }
    if (client) {
      // The base class's own storage-backed lookup (super.clientInformation())
      // is keyed by clientId, which nothing sets it to on a fresh instance
      // unless this runs first - matches what the synchronous `set serverId`
      // setter below already does for the in-memory-hit case.
      this.clientId = client.clientId;
      return {
        client_id: client.clientId,
        client_secret: client.clientSecret,
        redirect_uris: [this.redirectUrl],
      };
    }
    return super.clientInformation();
  }

  // Keyed by clientId too, and the SDK calls it on a fresh instance: `auth()`
  // invokes it as its own recovery from an `invalid_grant` (see
  // isDeadGrantError above), at which point nothing has necessarily set the
  // clientId this class recovers from durable storage. Without this the
  // recovery deletes nothing at all and silently re-runs the identical dead
  // refresh.
  async invalidateCredentials(
    scope: Parameters<DurableObjectOAuthClientProvider["invalidateCredentials"]>[0],
  ) {
    await this.ensureClientId();
    return super.invalidateCredentials(scope);
  }

  // Where this provider's token is stored, for the one caller that has to
  // reason about the key rather than its contents: team.ts's
  // clearVendorOAuthGrant, which needs to know whether an agent holds a grant
  // of its own or is reading the legacy team-wide one through
  // TeamMcpOAuthStorage's fallback - a difference tokens() cannot report by
  // design. Null when the client id cannot be resolved, in which case there is
  // no stored grant to find either.
  async tokenStorageKey(): Promise<string | null> {
    const clientId = await this.ensureClientId();
    return clientId ? this.tokenKey(clientId) : null;
  }

  async saveClientInformation(
    ...args: Parameters<DurableObjectOAuthClientProvider["saveClientInformation"]>
  ) {
    if (this.serverId && this.staticClients[this.serverId]) return;
    return super.saveClientInformation(...args);
  }

  // KB §9 rule 1 ("refresh before the run, not during it"): the base
  // class's saveTokens() persists the wire OAuthTokens object verbatim -
  // access_token, refresh_token, expires_in (a relative offset from
  // issuance, not an absolute deadline) - with no record of *when* it was
  // issued. Stamping obtained_at here is what makes "is this expiring soon"
  // answerable at all. Confirmed against @modelcontextprotocol/client's
  // actual saveTokens()/tokens() implementations (not the docs, which don't
  // cover refresh timing at all) that nothing else in the OAuth flow reads
  // or rejects an unrecognized extra field on the stored object.
  //
  // Also clears any prior "broken" mark (see markBroken()) - any tokens
  // landing here, whether from a real refresh or a fresh human consent via
  // /debug/mcp/connect, mean the connection currently works.
  async saveTokens(
    tokens: StoredOAuthTokens,
    context?: Parameters<DurableObjectOAuthClientProvider["saveTokens"]>[1],
  ) {
    // Same reason as tokens(): the write key is built from clientId, and on a
    // fresh instance nothing has set it yet.
    await this.ensureClientId();
    await super.saveTokens(
      { ...tokens, obtained_at: Date.now() } as StoredOAuthTokens,
      context,
    );
    await this.storage.delete(this.brokenKey());
  }

  // True once most of a refreshable token's life is gone, not at a flat
  // time-before-expiry. A flat window (e.g. "always refresh in the last
  // hour") turns into a refresh-every-wake treadmill for any vendor that
  // issues short-lived tokens (plenty do), which is real, unnecessary churn
  // against someone else's rate limit on a rotating refresh_token. 75%
  // elapsed scales with the token's own lifetime instead. Also true when
  // obtained_at is missing entirely (a token stored before this stamping
  // shipped, or one whose provider omitted expires_in) - falls out of the
  // same math for free: elapsed-since-epoch is enormous relative to any
  // real token lifetime, so it reads as "long overdue," which is the
  // correct call (attempting a refresh is harmless when a valid
  // refresh_token exists; not attempting one risks an un-timed mid-turn
  // 401 later).
  async needsProactiveRefresh(elapsedFraction = 0.75): Promise<boolean> {
    if (await this.isBroken()) return false;
    const tokens = (await this.tokens()) as
      | (StoredOAuthTokens & { obtained_at?: number })
      | undefined;
    if (!tokens?.refresh_token) return false;
    const lifetimeMs = (tokens.expires_in ?? ASSUMED_TOKEN_LIFETIME_SECONDS) * 1000;
    const elapsedMs = Date.now() - (tokens.obtained_at ?? 0);
    return elapsedMs >= elapsedFraction * lifetimeMs;
  }

  // KB §9 rule 4 ("on genuine failure, stop cleanly... never retry in a
  // loop"): a dead refresh_token (revoked grant, vendor-side reset) fails
  // the exact same way on every subsequent wake forever unless something
  // remembers it failed. Colocated with the token itself (same key prefix)
  // rather than as separate TeamDO state, so it can never point at the
  // wrong server/client pairing and is automatically stale-proofed by
  // saveTokens() clearing it the moment a real reconnect succeeds.
  private brokenKey() {
    return `${this.keyPrefix(this.clientId)}/broken`;
  }

  // Both of these are keyed by clientId too, and both are reachable from a
  // fresh instance (afterToolCall's recordToolFailure, the Connections read),
  // so both resolve it first and no-op rather than throw when they cannot.
  async isBroken(): Promise<boolean> {
    if (!(await this.ensureClientId())) return false;
    return !!(await this.storage.get(this.brokenKey()));
  }

  async markBroken(): Promise<void> {
    if (!(await this.ensureClientId())) return;
    await this.storage.put(this.brokenKey(), true);
  }
}

// KB §14 item 7(b) update: DurableObjectOAuthClientProvider's real storage
// surface (verified against its source) is exactly these four methods -
// get/put/delete/list, all namespaced internally via `clientName`/
// `serverId`/`clientId`, which the base class builds itself. This proxy
// satisfies that surface by forwarding to the Team DO's own storage over
// RPC instead of the calling agent's `ctx.storage`, so a vendor's OAuth
// tokens live once per team, not once per agent. `list()`'s Map return
// crosses the RPC boundary fine - Workers RPC's structured-clone superset
// includes Map, same as every other DO-stub call in this codebase.
// The per-agent half (Sep 2026). Until now every key written through this
// proxy landed in one flat Team DO namespace, so a team that connected GitHub
// once had connected it for *every* agent, and a second agent could not use a
// second GitHub account even if the person wanted one - reported as "the other
// agent in the same team can't use a different GitHub account and ends up
// using the same one because of the design".
//
// The fix is a key prefix, and it is deliberately here rather than in the
// clientName passed to the base provider. clientName only namespaces the keys
// the SDK builds itself (`/${clientName}/${serverId}/${clientId}/...`); our own
// `/static-client/${serverId}` key is not one of them, and splitting the agent
// axis across two mechanisms is how one of them gets forgotten. Prefixing at
// the proxy covers every key either side writes, by construction.
//
// This does NOT reopen KB §9b.3 ("credentials are per-team, never per-agent").
// The bytes still live in the Team DO's vault and are still never copied into
// an agent's own storage - what changed is that the vault now has a shelf per
// agent instead of one shared shelf.
//
// One grant per (agent, vendor) is enforced by the key shape rather than by a
// check: the prefix and the SDK's own key are both deterministic, so a second
// connect for the same agent and vendor overwrites the first. There is nowhere
// for a second account to go.
//
// The per-END-USER half (15 Sep 2026) reuses this same function unchanged, by
// passing it a longer name: `agent-instance.ts`'s `instanceScopeName` returns
// `<definitionName>` for the builder's own instance and
// `<definitionName>/u/<endUserId>` for one end user's, so an end user's Gmail
// grant lands on its own shelf rather than on the builder's. Adding a third
// axis by a second mechanism is exactly what this function's own comment
// argues against, so there isn't one.
export function agentOAuthScope(scopeName: string): string {
  return `/a/${scopeName}`;
}

// The four calls this provider actually makes, and the only thing either
// backing store has to satisfy. Two of them exist: the RPC stub onto the Team
// DO (from an agent DO, which cannot touch that storage directly) and the Team
// DO's own `ctx.storage` (from inside the Team DO, where an RPC call to itself
// would be absurd). Both scope identically, which is the point of naming the
// shape rather than writing the wrapper twice.
interface McpOAuthBackend {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  delete(keys: string | string[]): Promise<unknown>;
  list(options: { prefix: string }): Promise<Map<string, unknown>>;
}

class TeamMcpOAuthStorage {
  /**
   * @param scope `/a/<scopeName>`, or null for the legacy team-wide namespace.
   *   A null scope reads and writes exactly what this proxy always did, which
   *   is what makes the fallback below a pure read path rather than a fork.
   * @param legacyFallback whether a scope with no grant of its own may read
   *   the pre-scoping team-wide key. See `get()`.
   */
  constructor(
    private team: McpOAuthBackend,
    private scope: string | null,
    private legacyFallback: boolean,
  ) {}

  private scoped(key: string): string {
    return this.scope ? `${this.scope}${key}` : key;
  }

  // Reads fall back to the pre-scoping key, writes never do.
  //
  // Every team that connected a vendor before this shipped has its grant at
  // the unprefixed key, and a hard cut would have logged all of them out of
  // every connection at once. So an agent with no grant of its own borrows the
  // team-wide one and keeps working. The moment that agent connects its own
  // account the scoped key exists, wins here, and the fallback stops firing
  // for it - the legacy grant decays as agents claim their own rather than
  // needing a migration. Delete this path once no team is on it.
  //
  // AN END-USER SCOPE NEVER FALLS BACK, and that is not a tidiness rule.
  // The migration this fallback exists for is "this team connected a vendor
  // before agent scoping shipped" - a statement about the *builder's* history.
  // An end user has no such history: a missing grant means they have not
  // connected that account, full stop. Letting the read fall through would
  // hand a visitor the builder's own mailbox and call it theirs - the single
  // worst thing this product could get wrong - and it would do it silently,
  // because a borrowed grant works.
  async get(key: string) {
    const own = await this.team.get(this.scoped(key));
    if (own !== undefined || !this.scope || !this.legacyFallback) return own;
    return this.team.get(key);
  }

  put(key: string, value: unknown) {
    return this.team.put(this.scoped(key), value);
  }

  // Scoped keys only. Disconnecting one agent must not delete the grant another
  // agent is still falling back to - the legacy key is only ever cleared by
  // disconnecting with no scope at all.
  delete(keys: string | string[]) {
    return this.team.delete(
      Array.isArray(keys) ? keys.map((k) => this.scoped(k)) : this.scoped(keys),
    );
  }

  // Merged, scoped-wins, and re-keyed back to what the caller asked for: the
  // base provider builds its own keys and would not recognise the prefix it
  // never wrote. Legacy first so a scoped entry overwrites it in the Map.
  async list(options: { prefix: string }) {
    if (!this.scope) return this.team.list({ prefix: options.prefix });
    const own = await this.team.list({ prefix: this.scoped(options.prefix) });
    if (!this.legacyFallback) {
      const only = new Map<string, unknown>();
      for (const [key, value] of own) only.set(key.slice(this.scope.length), value);
      return only;
    }
    const legacy = await this.team.list({ prefix: options.prefix });
    const merged = new Map<string, unknown>(legacy);
    for (const [key, value] of own) merged.set(key.slice(this.scope.length), value);
    return merged;
  }
}

/** Reads and writes under one scope only - never the pre-scoping team-wide
 *  key. See TeamMcpOAuthStorage.get for why an end-user scope must set this.
 *  Left unset it is DERIVED from the scope name, which is the safe default
 *  and the one every caller should use; pass it only to force the legacy
 *  behaviour for a builder scope. */
export interface McpOAuthScopeOptions {
  legacyFallback?: boolean;
}

/** The rule, in one place: an end-user scope never borrows the team-wide
 *  grant, a builder scope always may. */
function fallbackFor(scopeName: string | undefined, override: boolean | undefined): boolean {
  if (override !== undefined) return override;
  return scopeName ? !isEndUserScopeName(scopeName) : true;
}

// Cast at the boundary, not the class: DurableObjectStorage has dozens of
// members (sql, transaction, alarms, ...) this provider never calls - only
// get/put/delete/list, confirmed above. A structural implementation of the
// full interface would be dead code.
export function createTeamMcpOAuthStorage(
  team: DurableObjectStub<TeamDO>,
  scopeName?: string,
  options: McpOAuthScopeOptions = {},
): DurableObjectStorage {
  const backend: McpOAuthBackend = {
    get: (key) => team.mcpOAuthGet(key),
    put: (key, value) => team.mcpOAuthPut(key, value),
    delete: (keys) => team.mcpOAuthDelete(keys),
    list: ({ prefix }) => team.mcpOAuthList(prefix),
  };
  const scope = scopeName ? agentOAuthScope(scopeName) : null;
  return new TeamMcpOAuthStorage(
    backend,
    scope,
    fallbackFor(scopeName, options.legacyFallback),
  ) as unknown as DurableObjectStorage;
}

// The same scoping, for code already running inside the Team DO (its own
// refresh and broken-mark paths). Same wrapper, same fallback, no RPC hop -
// scoping in only one of the two would leave the Team DO refreshing the legacy
// grant forever while agents wrote to scoped keys nothing ever refreshed.
export function createLocalMcpOAuthStorage(
  storage: DurableObjectStorage,
  scopeName?: string,
  options: McpOAuthScopeOptions = {},
): DurableObjectStorage {
  const backend: McpOAuthBackend = {
    get: (key) => storage.get(key),
    put: (key, value) => storage.put(key, value),
    delete: (keys) => storage.delete(keys as string),
    list: ({ prefix }) => storage.list({ prefix }) as Promise<Map<string, unknown>>,
  };
  const scope = scopeName ? agentOAuthScope(scopeName) : null;
  return new TeamMcpOAuthStorage(
    backend,
    scope,
    fallbackFor(scopeName, options.legacyFallback),
  ) as unknown as DurableObjectStorage;
}
