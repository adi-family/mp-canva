# Canva

Connect ADI agents and assistants to [Canva](https://www.canva.dev/docs/connect/canva-mcp-server/) through Canva's official remote Model Context Protocol (MCP) server, and react automatically to Canva Connect webhook notifications. Search designs and folders, generate or autofill templates, resize assets, and export visuals.

| kind | name | what it is |
| --- | --- | --- |
| mcp | `canva` | Canva's official Streamable HTTP MCP server (`https://mcp.canva.com/mcp`) |
| trigger | `canva-webhook` | Webhook trigger (`POST /api/hooks/canva-webhook`) that verifies Canva Connect Ed25519 JWKS signatures, emits `canva.<type>` ADI events, and optionally launches an agent |

## What it does

- **Design search** — Find existing Canva designs, presentations, and folders.
- **Create & edit** — Generate designs from prompts or update brand templates.
- **Export & resize** — Resize assets and export ready-to-share formats.
- **Webhook automation** — Receive Canva Connect webhook notifications (`comment`, `design_access_requested`, `share_design`, `suggestion`), verify Ed25519 JWKS signatures against Canva's public keys, emit `canva.<type>` platform events, and optionally launch an agent.

## Install it

```sh
adi-mono marketplace install adi/canva
```

This registers:

1. The `canva` MCP server definition (`https://mcp.canva.com/mcp`, Streamable HTTP transport) in your ADI MCP store.
2. The `canva-webhook` webhook trigger (installed **disabled** by default).

Attach the MCP server to any ADI agent in **Settings → Agents** or via CLI:

```sh
adi-mono agents save <your-agent> --mcp canva
```

Verify both elements:

```sh
adi-mono mcp show canva
adi-mono triggers show canva-webhook
```

## Configure the webhook trigger

1. **Register on ADI Relay and enable the trigger**:

```sh
adi-mono triggers save canva-webhook --enabled true \
  --extra relay=public-eu \
  --extra agent=<your-agent>
```

2. **Configure webhooks in the Canva Developer Portal** — In your Canva Connect integration settings (**Webhooks**), paste your printed relay URL as the Webhook URL. Canva signs deliveries asymmetrically with rotating Ed25519 JWKs published at `https://api.canva.com/rest/v1/connect/keys`, which `canva-webhook` verifies automatically (no static signing secret required).

### Trigger settings (`[extra]`)

| key | default | description |
| --- | --- | --- |
| `verify_jwks` | `true` | Verify Canva Connect Ed25519 JWT signatures against `jwks_url`. |
| `jwks_url` | `https://api.canva.com/rest/v1/connect/keys` | Canva Connect public JWKS endpoint. |
| `webhook_secret_env` | `CANVA_WEBHOOK_SECRET` | Optional ADI secret for an additional `x-canva-webhook-secret` / `Authorization: Bearer` header check. |
| `agent` | `""` | Optional ADI agent id to launch when a matching notification arrives. |
| `events` | `comment,design_access_requested,share_design` | Comma-separated Canva notification types that launch `agent` (`*` matches all). |
| `emit_events` | `true` | Emit `canva.<type>` events onto the ADI event bus. |

## Authentication (MCP)

- **Transport**: Streamable HTTP (`https://mcp.canva.com/mcp`)
- **Auth**: OAuth 2.1 — sign in with your Canva account when prompted.

## Verify

Once connected and authenticated, try asking your agent:

> "List my recent Canva designs and folders."

## Links

- Official MCP documentation: https://www.canva.dev/docs/connect/canva-mcp-server/
- Canva Connect Webhooks documentation: https://www.canva.dev/docs/connect/webhooks/
