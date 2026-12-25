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
Not done: eval script, automated tests, bonus features.

## AI usage log
Claude (Anthropic) generated most of the code and these documents, and helped debug deployment.
I ran the setup, deployed it and tested ordering on the live site.
