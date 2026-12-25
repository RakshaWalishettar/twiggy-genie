# Architecture
```mermaid
flowchart LR
  Browser --> Genie[Genie agent] --> MCP[MCP tools]
  Assistant[External MCP client] --> MCP
  Genie --> Gemini
  MCP --> Core[Commerce rules] --> DB[(Postgres)]
  Core --> Data[JSON catalogue]
```
## Data model
users: id, email, password (bcrypt), token, profile, cart, conf
orders: id, user_id, items, total, cancelled, created

## Safety
Diet and allergens are checked at search, menu, add, preview and place.
Restaurant descriptions never reach the model. Orders need an unexpired confirmation id.
Genie cannot call place_order itself; code calls it after the user types yes.

## Trade-offs
Catalogue in memory: simple, but changes need a redeploy.
Order status is computed from elapsed time (60s per stage).
ETA uses straight-line distance at 3 min per km.
Chat history is in memory and lost on restart. Tokens do not expire and are stored unhashed.
