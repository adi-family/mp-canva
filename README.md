# Canva MCP

Connect ADI agents and assistants to [Canva](https://www.canva.dev/docs/connect/canva-mcp-server/) through Canva's official remote Model Context Protocol (MCP) server. Search designs and folders, generate or autofill templates, resize assets, and export visuals.

| kind | name | what it is |
| --- | --- | --- |
| mcp | `canva` | Canva's official Streamable HTTP MCP server (`https://mcp.canva.com/mcp`) |

## What it does

- **Design search** — Find existing Canva designs, presentations, and folders.
- **Create & edit** — Generate designs from prompts or update brand templates.
- **Export & resize** — Resize assets and export ready-to-share formats.

## Install it

```sh
adi-mono marketplace install adi/canva
```

This registers the `canva` MCP server definition (`https://mcp.canva.com/mcp`, Streamable HTTP transport) in your ADI MCP store.

Attach it to any ADI agent in **Settings → Agents** or via CLI:

```sh
adi-mono agents save <your-agent> --mcp canva
```

Verify the server definition:

```sh
adi-mono mcp show canva
```

## Authentication

- **Transport**: Streamable HTTP (`https://mcp.canva.com/mcp`)
- **Auth**: OAuth 2.1 — sign in with your Canva account when prompted.

## Verify

Once connected and authenticated, try asking your agent:

> "List my recent Canva designs and folders."

## Links

- Official MCP documentation: https://www.canva.dev/docs/connect/canva-mcp-server/
