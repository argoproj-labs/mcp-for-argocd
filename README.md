# Argo CD MCP Server

An implementation of [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server for [Argo CD](https://argo-cd.readthedocs.io/en/stable/), enabling AI assistants to interact with your Argo CD applications through natural language. This server allows for seamless integration with Visual Studio Code and other MCP clients through stdio and HTTP stream transport protocols.

<a href="https://glama.ai/mcp/servers/@akuity/argocd-mcp">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/@akuity/argocd-mcp/badge" alt="argocd-mcp MCP server" />
</a>

<!--
// Generate using?:
const config = JSON.stringify({
  "name": "argocd-mcp",
  "command": "npx",
  "args": ["argocd-mcp@latest", "stdio"],
  "env": {
    "ARGOCD_BASE_URL": "<argocd_url>",
    "ARGOCD_API_TOKEN": "<argocd_token>"
  }
});
const urlForWebsites = `vscode:mcp/install?${encodeURIComponent(config)}`;
// Github markdown does not allow linking to `vscode:` directly, so you can use our redirect:
const urlForGithub = `https://insiders.vscode.dev/redirect?url=${encodeURIComponent(urlForWebsites)}`;
-->

[<img src="https://img.shields.io/badge/VS_Code-VS_Code?style=flat-square&label=Install%20Server&color=0098FF" alt="Install in VS Code">](https://insiders.vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522argocd-mcp%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522argocd-mcp%2540latest%2522%252C%2522stdio%2522%255D%252C%2522env%2522%253A%257B%2522ARGOCD_BASE_URL%2522%253A%2522%253Cargocd_url%253E%2522%252C%2522ARGOCD_API_TOKEN%2522%253A%2522%253Cargocd_token%253E%2522%257D%257D)  [<img alt="Install in VS Code Insiders" src="https://img.shields.io/badge/VS_Code_Insiders-VS_Code_Insiders?style=flat-square&label=Install%20Server&color=24bfa5">](https://insiders.vscode.dev/redirect?url=vscode-insiders%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522argocd-mcp%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522argocd-mcp%2540latest%2522%252C%2522stdio%2522%255D%252C%2522env%2522%253A%257B%2522ARGOCD_BASE_URL%2522%253A%2522%253Cargocd_url%253E%2522%252C%2522ARGOCD_API_TOKEN%2522%253A%2522%253Cargocd_token%253E%2522%257D%257D)

---
![argocd-mcp-demo](https://github.com/user-attachments/assets/091548d0-9927-4d4b-a2fe-4f99c7cea108)

## Features

- **Transport Protocols**: Supports both stdio and HTTP stream transport modes for flexible integration with different clients
- **Complete Argo CD API Integration**: Provides comprehensive access to Argo CD resources and operations
- **AI Assistant Ready**: Pre-configured tools for AI assistants to interact with Argo CD in natural language

## Available Tools

The server provides the following ArgoCD management tools:

### Cluster Management
- `list_clusters`: List all clusters registered with ArgoCD

### Project Management
- `get_appproject`: Get detailed information about a specific AppProject (project)

### Application Management
- `list_applications`: List and filter all applications
- `get_application`: Get detailed information about a specific application
- `get_application_events`: Get events for a specific application
- `create_application`: Create a new application
- `update_application`: Update an existing application
- `delete_application`: Delete an application
- `sync_application`: Trigger a sync operation on an application

### Resource Management
- `get_application_resource_tree`: Get the resource tree for a specific application
- `get_application_managed_resources`: Get managed resources for a specific application
- `get_resources`: Get manifests for resources managed by an application
- `get_application_workload_logs`: Get logs for application workloads (Pods, Deployments, etc.)
- `get_resource_events`: Get events for resources managed by an application
- `get_resource_actions`: Get available actions for resources
- `run_resource_action`: Run an action on a resource

## Installation

### Prerequisites

- Node.js (v18 or higher recommended)
- pnpm package manager (for development)
- Argo CD instance with API access
- Argo CD API token (see the [docs for instructions](https://argo-cd.readthedocs.io/en/stable/developer-guide/api-docs/#authorization)) 

### Usage with Cursor
1. Follow the [Cursor documentation for MCP support](https://docs.cursor.com/context/model-context-protocol), and create a `.cursor/mcp.json` file in your project:
```json
{
  "mcpServers": {
    "argocd-mcp": {
      "command": "npx",
      "args": [
        "argocd-mcp@latest",
        "stdio"
      ],
      "env": {
        "ARGOCD_BASE_URL": "<argocd_url>",
        "ARGOCD_API_TOKEN": "<argocd_token>"
      }
    }
  }
}
```

2. Start a conversation with Agent mode to use the MCP.

### Usage with VSCode

1. Follow the [Use MCP servers in VS Code documentation](https://code.visualstudio.com/docs/copilot/chat/mcp-servers), and create a `.vscode/mcp.json` file in your project:
```json
{
  "servers": {
    "argocd-mcp-stdio": {
      "type": "stdio",
      "command": "npx",
      "args": [
        "argocd-mcp@latest",
        "stdio"
      ],
      "env": {
        "ARGOCD_BASE_URL": "<argocd_url>",
        "ARGOCD_API_TOKEN": "<argocd_token>"
      }
    }
  }
}
```

2. Start a conversation with an AI assistant in VS Code that supports MCP.

### Usage with Claude Desktop

1. Follow the [MCP in Claude Desktop documentation](https://modelcontextprotocol.io/quickstart/user), and create a `claude_desktop_config.json` configuration file:
```json
{
  "mcpServers": {
    "argocd-mcp": {
      "command": "npx",
      "args": [
        "argocd-mcp@latest",
        "stdio"
      ],
      "env": {
        "ARGOCD_BASE_URL": "<argocd_url>",
        "ARGOCD_API_TOKEN": "<argocd_token>"
      }
    }
  }
}
```

2. Configure Claude Desktop to use this configuration file in settings.

### Self-signed Certificates

If your Argo CD instance uses self-signed certificates or certificates from a private Certificate Authority (CA), you may need to add the following environment variable to your configuration:

```
"NODE_TLS_REJECT_UNAUTHORIZED": "0"
```

This disables TLS certificate validation for Node.js when connecting to Argo CD instances using self-signed certificates or certificates from private CAs that aren't trusted by your system's certificate store.

> **Warning**: Disabling SSL verification reduces security. Use this setting only in development environments or when you understand the security implications.


### Providing ArgoCD Credentials

The server connects to ArgoCD using a **base URL** and an **API token**.

#### API token — header / env var only (mandatory)

The ArgoCD **API token is a secret and is only ever read from the transport layer**, never from a tool-call argument:

- **HTTP headers** (HTTP transport only): `x-argocd-api-token`.
- **Environment variables**: `ARGOCD_API_TOKEN` (all transports).

This token is **outbound only**: it authenticates this server to ArgoCD and never authorizes an inbound caller. See [Network Exposure](#network-exposure) for who may reach the listener.

This is the **default token**. It is **mandatory unless a [token registry](#token-registry--per-base-url-tokens-multi-instance) is configured**: on the HTTP transport, a connection that supplies no token (neither header nor env var) is rejected with `400 Bad Request`, but when a registry is configured a tokenless connection is allowed because each call resolves its own [registry token](#two-kinds-of-token). Keeping the token out of tool arguments ensures it never enters prompts, model context, or tool-call logs.

#### Base URL — header / env var, or per-call argument

The base URL may be supplied at the session level (resolved once when the server starts or when an HTTP client connects):

- **HTTP headers** (HTTP transport only): `x-argocd-base-url`.
- **Environment variables**: `ARGOCD_BASE_URL` (all transports).

In addition, **every tool accepts an optional `argocdBaseUrl` argument**:

- If a session default base URL exists, `argocdBaseUrl` is **optional** and overrides the default for that single call.
- If no session default base URL is configured (header and env var both absent), `argocdBaseUrl` is **required**; a call without it returns an error.

#### Token registry — per-base-URL tokens (multi-instance)

To target **multiple ArgoCD instances, each with its own token**, configure a token registry. Because the tokens are secrets, the registry is **read from a JSON file**, not an environment variable — point `ARGOCD_TOKEN_REGISTRY_PATH` at the file (e.g. a mounted Kubernetes secret). This keeps the tokens out of the process environment, crash dumps, and child-process inheritance.

```bash
ARGOCD_TOKEN_REGISTRY_PATH=/app/argocd-mcp/token-registry.json
```

The file contains a JSON array mapping a base URL to the token that should be used for it:

```json
[
  { "baseUrl": "https://argo-a.example.com", "token": "<token-a>" },
  { "baseUrl": "https://argo-b.example.com", "token": "<token-b>" }
]
```

> **Secure the file.** Restrict it to the server's user (e.g. `chmod 400`) and prefer a secret-management mechanism (Kubernetes secret volume, Vault agent, etc.) over a plaintext file on disk.

> **Local development.** The `make run` / `make dev` targets run without a registry by default; pass `ARGOCD_TOKEN_REGISTRY_PATH=/path/to/tokens.json` to use one. Do **not** place the file under `dist/` — `tsup` runs with `clean: true` and wipes that directory on every build. See [Running locally](#running-locally).

With a registry configured, a caller targets an instance by passing only the (non-secret) `argocdBaseUrl` argument; the server pairs it with the registered token. The token never appears in the tool-call payload.

##### Two kinds of token

The server resolves calls using one of two distinct tokens. Keeping them straight is what makes the security model work:

| | **Default token** | **Registry token** |
|---|---|---|
| **Source** | `x-argocd-api-token` header / `ARGOCD_API_TOKEN` env var (the session credential) | A `token` entry in the `ARGOCD_TOKEN_REGISTRY_PATH` JSON file, keyed by `baseUrl` |
| **Scope** | The **default base URL only** (`x-argocd-base-url` / `ARGOCD_BASE_URL`) | The **specific base URL** its entry is keyed to |
| **Used for** | A call that targets the default base URL | A call that targets any base URL present in the registry (including the default, as a fallback) |
| **Never used for** | Any base URL other than the default — it is **never** sent to a different host | Any base URL not registered |

The cardinal rule: **the default token is bound to the default base URL; every other host's token must come from the registry.** A registry token is bound to exactly the host it is registered under.

##### Resolution order

For a given call, the resolved base URL is the `argocdBaseUrl` argument if supplied, otherwise the session default. The token is then chosen by:

1. **Call targets the default base URL** → use the **default token**. If no default token was supplied (a tokenless session), fall back to the **registry token** for that base URL, if one exists.
2. **Call targets any other base URL** → use the **registry token** for that base URL only. The **default token is never used here** — it is not sent to a host other than the default one.
3. If neither applies (no token can be resolved for the requested base URL), the call returns a "Missing required ArgoCD API token" error and **no request is made** to that host.

> **Why the default token is bound to the default base URL.** The `argocdBaseUrl` argument comes from the tool call, so a caller (or a prompt-injected model) could point it at an arbitrary host. If the default token were paired with any supplied base URL, that token would be sent — as an `Authorization: Bearer` header — to the attacker's host. Restricting the default token to the default base URL, and requiring an explicit registry entry for every other host, prevents this token exfiltration. To target additional instances you must register their tokens (and thus their hostnames) up front.

Base URLs are normalized for lookup (lowercased host, trailing slashes ignored), so minor formatting differences still match. When a registry is configured, the HTTP transport no longer requires `x-argocd-api-token` at connection time — a tokenless connection is allowed because the per-call base URL resolves its own token. If `ARGOCD_TOKEN_REGISTRY_PATH` is set but the file is missing, unreadable, or malformed, the server **fails closed**: it throws at startup rather than silently falling back to its default credential, so a misconfigured registry can never cause calls to be routed with the wrong token.

For example, a `tools/call` request overriding only the base URL:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "list_applications",
    "arguments": {
      "argocdBaseUrl": "https://argocd.other-cluster.example.com"
    }
  }
}
```

> **Overriding the base URL to a different instance requires a registry token.** The default token (`x-argocd-api-token` / `ARGOCD_API_TOKEN`) is bound to the default base URL only and is never sent to a different host. Overriding `argocdBaseUrl` to point at the **default** instance (same host, formatting aside) reuses the default token; pointing it at any **other** instance requires a [registry token](#two-kinds-of-token) for that instance, otherwise the call fails with "Missing required ArgoCD API token" and no request is sent. This is intentional — see [why the default token is bound to the default base URL](#token-registry--per-base-url-tokens-multi-instance) above.

### Network Exposure

The `http` and `sse` transports open a network listener that reaches every ArgoCD tool, including `create_application`, `delete_application`, `sync_application`, and `run_resource_action`. By default it binds loopback only.

**`ARGOCD_API_TOKEN` does not protect it.** That token authenticates this server *to ArgoCD*. It says nothing about who the caller is. Inbound access is controlled by the settings below.

| Setting | Flag | Env var | Default | What it does |
|---|---|---|---|---|
| Bind address | `--bind-address` | `MCP_BIND_ADDRESS` | `127.0.0.1` | Which address the listener accepts connections on. |
| Inbound token | — | `MCP_AUTH_TOKEN` | unset | When set, every request must carry `Authorization: Bearer <token>`. |
| OAuth (per-user SSO) | — | `MCP_OAUTH_ISSUER` and others | unset | `http` transport only. Every request must carry the user's own access token, and ArgoCD is called as that user. See [OAuth](#oauth-single-sign-on). |
| Allowed `Host` | `--allowed-host-header` | — | loopback names | Extra hostname accepted in a request's `Host` header. Repeat per name. |
| Allowed `Origin` | `--allowed-origin` | — | loopback origins | Extra browser origin accepted in a request's `Origin` header. Repeat per origin. |
| External auth | `--allow-unauthenticated` | — | `false` | Allows a non-loopback bind with no token, when something in front already authenticates callers. |
| Port | `--port` | — | `3000` | Which port to listen on. |

> `--bind-address` decides who may connect. `--allowed-host-header` only checks what an already-connected client claims. They are not a pair, and the second is not a firewall.

Flags with no env var are passed as arguments, in a container too: `docker run <image> http --allow-unauthenticated`.

Behaviour:

- Widening the bind requires `MCP_AUTH_TOKEN`, [OAuth](#oauth-single-sign-on) or `--allow-unauthenticated`. Otherwise the server logs why and exits non-zero instead of starting exposed.
- `Origin` is always checked, on scheme, host, and port. This is what stops a malicious web page, including one using DNS rebinding.
- `Host` is checked on a loopback bind, or on any bind with at least one `--allowed-host-header`. Otherwise the hostname clients legitimately use is unknown, so the check is skipped and a warning is logged.
- `GET /healthz` is exempt, so a kubelet probe still succeeds. It returns liveness only.
- Unusable configuration fails at startup with the reason, rather than being ignored.
- [Read-only mode](#read-only-mode) is independent of all of this and caps what any caller can do.

Exposing the listener deliberately:

```bash
export MCP_AUTH_TOKEN=<inbound_token>
node dist/index.js http --bind-address 0.0.0.0 --allowed-host-header mcp.internal.example.com
```

The container image keeps the same loopback default, so it needs no extra configuration when the caller shares its network namespace, such as a sidecar in the same Kubernetes pod:

```bash
docker run -e ARGOCD_BASE_URL=<argocd_url> -e ARGOCD_API_TOKEN=<argocd_token> \
  argoprojlabs/mcp-for-argocd
```

To publish a port, widen the bind and set an inbound credential:

```bash
docker run -p 3000:3000 \
  -e ARGOCD_BASE_URL=<argocd_url> -e ARGOCD_API_TOKEN=<argocd_token> \
  -e MCP_BIND_ADDRESS=0.0.0.0 -e MCP_AUTH_TOKEN=<inbound_token> \
  argoprojlabs/mcp-for-argocd
```

When the bind is widened and a proxy or mesh already authenticates callers, use `--allow-unauthenticated` instead of `MCP_AUTH_TOKEN`.

See [Operator notes](SECURITY.md#operator-notes-network-exposure) for the deployment caveats.

### OAuth (single sign-on)

With OAuth, each person signs in to your identity provider from their MCP client (Claude Code's `/mcp`, for example) and the server calls ArgoCD *as that person*: ArgoCD's own RBAC applies and its audit log names them. No ArgoCD token is configured on the server. It is available on the `http` transport.

ArgoCD only trusts tokens from the one issuer in its `oidc.config`, and the MCP authorization spec forbids forwarding a client's token to another service. So the server does not pass the user's token on. It validates it, then exchanges it ([RFC 8693](https://datatracker.ietf.org/doc/html/rfc8693)) at the identity provider for a token issued to ArgoCD's OIDC client for the same user, and calls ArgoCD with that.

```
MCP client ──sign in──► identity provider ──token (aud: MCP server)──► MCP client
MCP client ──Bearer──► argocd-mcp ──token exchange (audience: ArgoCD's client)──► identity provider
argocd-mcp ──Bearer (exchanged token)──► ArgoCD
```

| Env var | Required | Example | What it does |
|---|---|---|---|
| `MCP_OAUTH_ISSUER` | yes | `https://id.example.com/application/o/argocd-mcp/` | The issuer of the tokens clients present, exactly as in its discovery document, trailing slash included. Setting it enables OAuth. |
| `MCP_OAUTH_AUDIENCE` | yes | `argocd-mcp` | The `aud` those tokens must carry. |
| `MCP_PUBLIC_URL` | yes | `https://argocd-mcp.example.com/mcp` | The URL clients connect to. It is the resource the metadata names, so it must match exactly. A path prefix behind a proxy is not supported. |
| `ARGOCD_TOKEN_EXCHANGE_AUDIENCE` | yes | `argocd` | Which client the exchanged token is for: ArgoCD's `clientID`. |
| `ARGOCD_BASE_URL` | yes | `https://argocd.example.com` | The one ArgoCD instance user tokens are sent to. A path prefix (`https://example.com/argocd`) is kept on every request. |
| `MCP_OAUTH_SCOPES` | no | `openid profile email offline_access` | The scopes clients are told to ask for. `offline_access` gives them a refresh token. |
| `ARGOCD_TOKEN_EXCHANGE_SCOPE` | no | `openid profile email` | The scopes asked for in the exchange. It must include whatever puts the `groups` claim ArgoCD's RBAC reads into the token. |
| `ARGOCD_TOKEN_EXCHANGE_CLIENT_ID` | no | defaults to `MCP_OAUTH_AUDIENCE` | The client ID the exchange is requested under. It must be a public client: no client secret is sent, so a confidential client (Keycloak's standard token exchange, for one) refuses the exchange. |
| `ARGOCD_TOKEN_EXCHANGE_REQUESTED_TOKEN_TYPE` | no | `access_token` | The token type the exchange asks for: `access_token` (the default) or `jwt`, or the full `urn:ietf:params:oauth:token-type:...` identifier. ArgoCD can only read a JWT, so use `jwt` for a provider that answers `access_token` with an opaque token, such as ZITADEL. Keycloak refuses `jwt`. The provider must issue the type that was asked for. |
| `MCP_OAUTH_TOKEN_TYPE_CHECK` | no | `at+jwt` | How access tokens are told apart from ID tokens. `at+jwt` (the default) requires the RFC 9068 header `typ: at+jwt`. `scope` requires a `scope` claim instead, and refuses Keycloak's ID tokens (payload `typ: "ID"`): use it only for a provider that sets no `at+jwt` header, such as authentik (2026.8), and only if that provider keeps `scope` out of its ID tokens. |

```bash
export MCP_OAUTH_ISSUER=https://id.example.com/application/o/argocd-mcp/
export MCP_OAUTH_AUDIENCE=argocd-mcp
export MCP_PUBLIC_URL=https://argocd-mcp.example.com/mcp
export ARGOCD_TOKEN_EXCHANGE_AUDIENCE=argocd
export ARGOCD_BASE_URL=https://argocd.example.com
# authentik sets no at+jwt header on access tokens; see MCP_OAUTH_TOKEN_TYPE_CHECK.
export MCP_OAUTH_TOKEN_TYPE_CHECK=scope
node dist/index.js http --bind-address 0.0.0.0 --allowed-host-header argocd-mcp.example.com
```

Then, in Claude Code:

```bash
claude mcp add --transport http --client-id argocd-mcp argocd https://argocd-mcp.example.com/mcp
```

What the server does:

- Serves [RFC 9728](https://datatracker.ietf.org/doc/html/rfc9728) metadata at `/.well-known/oauth-protected-resource/mcp`, naming the issuer. A request without a valid token gets `401` with a `WWW-Authenticate` header pointing there, which is how the client knows where to sign in.
- Validates each token against the issuer's key set: signature (asymmetric algorithms only), issuer, audience, expiry, `sub`, and the `at+jwt` header (or, with `MCP_OAUTH_TOKEN_TYPE_CHECK=scope`, a `scope` claim), so ID tokens are refused. An expired token gets `401`, which is what makes clients refresh. A key set it cannot load gets `500`, not `401`, so an identity-provider outage does not send every client back to sign in.
- Exchanges the token on the first tool call and keeps the result until 30 seconds before it expires. If ArgoCD answers `401` anyway, it exchanges once more and retries.
- Ties each session to the user who opened it. Another user's session ID is treated as unknown. Each user holds at most 20 sessions.

What it refuses, at startup:

- A partial configuration, an issuer or public URL that is not `https` (plain `http` is accepted on loopback, for development), or a non-`https` `ARGOCD_BASE_URL`.
- `MCP_AUTH_TOKEN`, `ARGOCD_API_TOKEN` or `ARGOCD_TOKEN_REGISTRY_PATH` alongside it, including from a `.env` file. Every call runs as a user, so there is no static token to fall back to.
- The `stdio` and `sse` transports.

And per call: the `x-argocd-base-url` and `x-argocd-api-token` headers are ignored, and an `argocdBaseUrl` tool argument other than `ARGOCD_BASE_URL` is an error, so a user's identity is only ever presented to the configured instance.

The identity provider has to support the exchange, and register the MCP clients' redirect URIs on the client in `MCP_OAUTH_AUDIENCE`. For authentik (2026.8), that means:

- A public OAuth2 provider for the MCP server, with the grant type `urn:ietf:params:oauth:grant-type:token-exchange` and the redirect URIs of the clients (for Claude Code, `http://localhost:<port>/callback`).
- ArgoCD's provider listing it in `jwt_federation_providers`.
- The exchange asking for `profile`, which carries `groups`. authentik does not carry the scope over from the token being exchanged.
- `MCP_OAUTH_TOKEN_TYPE_CHECK=scope`, since authentik sets no `at+jwt` header on access tokens. Its ID tokens carry no `scope` unless a custom scope mapping emits one with "Include claims in id_token" on, so leave that combination out.

For ZITADEL (v4.23.2):

- A public application for the MCP server (authentication method "None"), in the same project as ArgoCD's application, with JWT access tokens, the grant types authorization code, refresh token and token exchange, and the redirect URIs of the clients. `MCP_OAUTH_AUDIENCE` is its client ID, and `ARGOCD_TOKEN_EXCHANGE_AUDIENCE` is the client ID of ArgoCD's application.
- `ARGOCD_TOKEN_EXCHANGE_REQUESTED_TOKEN_TYPE=jwt`. With `access_token`, ZITADEL issues an opaque token and ArgoCD answers `token is malformed`.
- `MCP_OAUTH_TOKEN_TYPE_CHECK=scope`, and an Action that adds the `scope` claim, since ZITADEL's access tokens carry neither an `at+jwt` header nor a `scope` claim. Attach it to the flow "Complement Token", trigger "Pre access token creation" only. On "Pre Userinfo creation" it would put `scope` into ID tokens as well, and they would no longer be refused.
- An Action on the same trigger that adds a `groups` claim, since ZITADEL sends roles as an object and ArgoCD's RBAC reads a list. Without it users can sign in but have no groups. "Assert Roles on Authentication" must be on for the project, or the Action sees no roles.

```js
function addScope(ctx, api) {
  api.v1.claims.setClaim('scope', 'openid profile email');
}

function addGroups(ctx, api) {
  if (!ctx.v1.user.grants || !ctx.v1.user.grants.grants) return;
  var groups = [];
  ctx.v1.user.grants.grants.forEach(function (grant) {
    // Only this project's roles: another project may have a role of the same name.
    if (grant.projectId !== '<ID of the project ArgoCD is in>') return;
    grant.roles.forEach(function (role) { groups.push(role); });
  });
  api.v1.claims.setClaim('groups', groups);
}
```

### Read Only Mode

If you want to run the MCP Server in a ReadOnly mode to avoid resource or application modification, you should set the environment variable:
```
"MCP_READ_ONLY": "true"
```
This will disable the following tools:
- `create_application`
- `update_application`
- `delete_application`
- `sync_application`
- `run_resource_action`

By default, all the tools will be available.

### Stateless Mode

By default, the HTTP transport assigns a session ID to each client connection and keeps an in-memory map of active sessions. This works well for single-instance deployments but causes `400` errors when multiple replicas are running without sticky sessions, because a request routed to a different pod will not find the session that was created on the original pod.

To run without session affinity requirements, start the server with the `--stateless` flag:

```bash
node dist/index.js http --stateless
```

Or with Docker:

```bash
docker run -p 3000:3000 \
  -e ARGOCD_BASE_URL=<argocd_url> -e ARGOCD_API_TOKEN=<argocd_token> \
  -e MCP_BIND_ADDRESS=0.0.0.0 -e MCP_AUTH_TOKEN=<inbound_token> \
  argoprojlabs/mcp-for-argocd http --stateless
```

The image has an `ENTRYPOINT`, so overriding the command replaces only the arguments. Publishing a port is what makes the wider bind and the inbound token necessary here; see [Network Exposure](#network-exposure).

In stateless mode:
- No `Mcp-Session-Id` is returned or required — any replica can handle any request
- ArgoCD credentials must be supplied on every request via environment variables or `x-argocd-base-url` / `x-argocd-api-token` headers (the base URL may also be overridden per call via the `argocdBaseUrl` tool argument; the API token is always header/env only)
- `GET /mcp` and `DELETE /mcp` return `405 Method Not Allowed` (session-level SSE and termination are not supported)

This mode is recommended for Kubernetes deployments with Horizontal Pod Autoscaling (HPA) where network-level sticky sessions are not available.

### JSON Response Mode

By default, the HTTP transport answers each tool call with a Server-Sent Events (SSE) stream: the response arrives as an event on a stream that the server closes once it is sent. To reply with a single JSON body (`Content-Type: application/json`) instead, start the server with the `--json-response` flag:

```bash
node dist/index.js http --stateless --json-response
```

This matters for tools with large responses such as `list_applications`, which can return several megabytes on a big ArgoCD instance. The Python `mcp` SDK v2 client rejects any single SSE event larger than 1 MiB by default (`max_sse_event_size`) and fails the call with `SSE stream failed: Server-sent event exceeded the 1048576 byte limit`. JSON responses are not subject to that limit.

`--json-response` requires `--stateless`, and the server refuses to start without it. In session mode the SDK keeps every finished response in memory until the session ends, and closing a session while a tool call is running leaves that call's request unanswered.

## For Development

1. Clone the repository:
```bash
git clone https://github.com/argoproj-labs/mcp-for-argocd.git
cd mcp-for-argocd
```

2. Install project dependencies:
```bash
pnpm install
```

3. Start the development server with hot reloading enabled:
```bash
pnpm run dev
```
Once the server is running, you can utilize the MCP server within Visual Studio Code or other MCP client.

### Running locally

The `Makefile` provides targets for running the server over the HTTP transport:

```bash
make run    # build, then run the HTTP server (production-style)
make dev    # run from source with hot reloading (tsx watch)
```

By default neither target sets any credentials — the server starts with no default base URL or token, so callers must supply them per request (`x-argocd-base-url` / `x-argocd-api-token` headers, or the `argocdBaseUrl` tool argument once a registry is configured). Override the port the same way:

```bash
make run PORT=4000
```

To configure credentials, export the relevant environment variable on the command line. There are three (all optional):

| Variable | Purpose |
|---|---|
| `ARGOCD_BASE_URL` | Default ArgoCD instance URL used when a call doesn't override it. |
| `ARGOCD_API_TOKEN` | Static API token for the default base URL. |
| `ARGOCD_TOKEN_REGISTRY_PATH` | Path to a JSON [token registry](#token-registry--per-base-url-tokens-multi-instance) mapping base URLs to tokens (for targeting multiple instances). |

These are all outbound credentials. For who may reach the listener, see [Network Exposure](#network-exposure).

```bash
# Single instance with a static base URL + token:
make run ARGOCD_BASE_URL=https://argo.example.com ARGOCD_API_TOKEN=<token>

# Multiple instances via a token registry:
make run ARGOCD_TOKEN_REGISTRY_PATH=/path/to/tokens.json

# Both — a default instance plus extra instances resolved from the registry:
make dev ARGOCD_BASE_URL=https://argo.example.com ARGOCD_API_TOKEN=<token> \
  ARGOCD_TOKEN_REGISTRY_PATH=/path/to/tokens.json
```

See [Token resolution](#token-registry--per-base-url-tokens-multi-instance) for how the default token and registry interact. If `ARGOCD_TOKEN_REGISTRY_PATH` is set but the file is missing, unreadable, or malformed, the server fails closed at startup.

> **Keep tokens out of your shell history.** Passing `ARGOCD_API_TOKEN=<token>` directly on the `make` command line records the secret in your shell history and exposes it in the process list. Prefer exporting it in the shell first so it never appears in the `make` invocation:
> ```bash
> export ARGOCD_API_TOKEN=<token>
> make run ARGOCD_BASE_URL=https://argo.example.com
> ```
> A registry path (`ARGOCD_TOKEN_REGISTRY_PATH`) and base URL are not secrets, so they're fine to pass inline.

> Do not place the registry file under `dist/` — `tsup` builds with `clean: true` and wipes that directory on every build.

The HTTP server listens on `POST /mcp` (`127.0.0.1:3000` by default, see [Network Exposure](#network-exposure) to widen it) with a `GET /healthz` liveness endpoint. To send a request, first `initialize` a session (capture the `mcp-session-id` response header), then call a tool, passing one of the registered base URLs as the `argocdBaseUrl` argument:

```bash
# 1. Initialize a session — note the mcp-session-id response header
curl -sD - http://localhost:3000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}'

# 2. Call a tool, reusing that session id
curl -s http://localhost:3000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H 'mcp-session-id: <session-id-from-step-1>' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_applications","arguments":{"argocdBaseUrl":"https://argo-a.example.com"}}}'
```

To avoid managing a session id, run in [stateless mode](#stateless-mode) (`node dist/index.js http --stateless`) so every `POST /mcp` is self-contained.

### Upgrading ArgoCD Types

To update the TypeScript type definitions based on the latest Argo CD API specification:

1. Download the `swagger.json` file from the [ArgoCD release page](https://github.com/argoproj/argo-cd/releases), for example here is the [swagger.json link](https://github.com/argoproj/argo-cd/blob/v2.14.11/assets/swagger.json) for ArgoCD v2.14.11.

2. Place the downloaded `swagger.json` file in the root directory of the `argocd-mcp` project.

3. Generate the TypeScript types from the Swagger definition by running the following command. This will create or overwrite the `src/types/argocd.d.ts` file:
    ```bash
    pnpm run generate-types
    ```

4. Update the `src/types/argocd-types.ts` file to export the required types from the newly generated `src/types/argocd.d.ts`. This step often requires manual review to ensure only necessary types are exposed.

## Credits

The project was initially created and donated by [@jiachengxu](https://github.com/jiachengxu), [@imwithye](https://github.com/imwithye), [@hwwn](https://github.com/hwwn), and [@alexmt](https://github.com/alexmt) from [Akuity](https://akuity.io/).
