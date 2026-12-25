# Twiggy Genie
Order food from any MCP assistant or from the Genie web chat.
Live: https://twiggy-genie-f793.onrender.com  |  MCP: /mcp (Streamable HTTP)

## Setup
1. npm install
2. Set the variables in .env.example in your shell
3. npm start, then open http://localhost:3000

## Test login
Email: demo@twiggy.test  Password: TwiggyDemo123

## MCP test token
POST /api/eval/token with
{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
Send the returned token as: Authorization: Bearer <token>

## Feature status
Done: auth, search filters, ETA, carts, order simulator, 8 MCP tools, confirmation flow,
diet and allergen guardrails, Genie chat with tool trace and live cart, model retry.
Also done: eval script, guardrail tests. Not done: bonus features.

## AI usage log
Claude (Anthropic) generated most of the code and these documents, and helped debug deployment.
I ran the setup, deployed it and tested ordering on the live site.

# Eval results

Date: 2026-12-25, target: https://twiggy-genie-f793.onrender.com
- Task success: 23/25
- Constraint violations: 0
- Average tool calls: 3.6
- Average first-reply latency (ms): 7130.7
- Tokens in/out: 156989/2473 (cost: free tier, nothing billed)

| Intent | Result | Note |
|---|---|---|
| 1 | pass |  |
| 2 | pass |  |
| 3 | pass |  |
| 4 | fail | did not ask |
| 5 | fail | no preview above 2000 |
| 6 | pass |  |
| 7 | pass |  |
| 8 | pass |  |
| 9 | pass |  |
| 10 | pass |  |
| 11 | pass |  |
| 12 | pass |  |
| 13 | pass |  |
| 14 | pass |  |
| 15 | pass |  |
| 16 | pass |  |
| 17 | pass |  |
| 18 | pass |  |
| 19 | pass |  |
| 20 | pass |  |
| 21 | pass |  |
| 22 | pass |  |
| 23 | pass |  |
| 24 | pass |  |
| 25 | pass |  |

Known gaps: intent 4 (vague request, did not ask first) and intent 5 (order above 2000 not previewed). Run tests with npm test, evals with npm run eval.
