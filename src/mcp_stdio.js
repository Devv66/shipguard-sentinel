/**
 * Line-delimited JSON-RPC transport for local MCP development clients.
 *
 * The Forge module uses Rovo actions in Atlassian. This runner is intentionally
 * local-only: it shares the protocol handler's labelled demo mode and never
 * exposes a network listener or claims live Forge evidence.
 */
import readline from 'node:readline';
import { handleMcpRequest } from './mcp_server.js';

const input = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity
});

for await (const line of input) {
  if (!line.trim()) continue;

  let request;
  try {
    request = JSON.parse(line);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: `Parse error: ${error.message}` }
    })}\n`);
    continue;
  }

  try {
    const response = await handleMcpRequest(request);
    // JSON-RPC notifications intentionally produce no protocol response.
    if (response !== null) process.stdout.write(`${JSON.stringify(response)}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: request?.id ?? null,
      error: { code: -32000, message: `Execution error: ${error.message}` }
    })}\n`);
  }
}
