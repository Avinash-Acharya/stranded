import { DurableObjectOAuthClientProvider } from "agents/mcp/do-oauth-client-provider";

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

  async clientInformation() {
    const client = this.serverId ? this.staticClients[this.serverId] : undefined;
    if (client) {
      return {
        client_id: client.clientId,
        client_secret: client.clientSecret,
        redirect_uris: [this.redirectUrl],
      };
    }
    return super.clientInformation();
  }

  async saveClientInformation(
    ...args: Parameters<DurableObjectOAuthClientProvider["saveClientInformation"]>
  ) {
    if (this.serverId && this.staticClients[this.serverId]) return;
    return super.saveClientInformation(...args);
  }
}
