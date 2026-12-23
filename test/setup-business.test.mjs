// bookla-setup-business drives the Bookla merchant connector by tool name. A misspelt or retired
// tool name fails only in front of a merchant, so these tests pin every tool the skill and its eval
// cases name to the tools the hosted MCP server publishes, with whether each one writes.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { splitFrontmatter } from "../scripts/lint-skills.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILL = "skills/bookla-setup-business";
const CASES = "evals/cases/bookla-setup-business";

// From @bookla-app/mcp 1.4.0 (the platform repo's mcp/src/tools), with its readOnlyHint: "read" or
// "write". The hosted server leaves every "write" tool out of a read-only connection. Add a tool here
// only after checking it exists there under this name.
const MCP_TOOLS = {
  list_companies: "read",
  get_company: "read",
  create_company: "write",
  list_services: "read",
  get_service: "read",
  create_service: "write",
  update_service: "write",
  update_service_settings: "write",
  delete_service: "write",
  link_service_to_resource: "write",
  unlink_service_from_resource: "write",
  list_service_resource_links: "read",
  create_ticket: "write",
  list_tickets: "read",
  create_capacity_rule: "write",
  list_ticket_availability_rules: "read",
  create_resource_capacity_rule: "write",
  list_capacity_rules: "read",
  create_slot: "write",
  list_slots: "read",
  list_scheduled_slots: "read",
  list_resources: "read",
  create_resource: "write",
  update_resource: "write",
  delete_resource: "write",
  list_working_hours: "read",
  create_working_hours: "write",
  update_working_hours: "write",
  list_closing_periods: "read",
  create_closing_period: "write",
  get_available_times: "read",
  get_available_dates: "read",
  create_booking: "write",
  list_price_rules: "read",
  create_price_rule: "write",
  update_price_rule: "write",
  list_plugins: "read",
  list_enabled_plugins: "read",
  toggle_plugin: "write",
  list_client_api_keys: "read",
  create_client_api_key: "write",
  delete_client_api_key: "write",
  validate_code: "read",
  move_booking: "write",
  resend_booking_email: "write",
  add_contract_visit_transaction: "write",
};

// A tool-like name: a verb the connector's tools start with, then words joined by "_".
const TOOL_LIKE = /`((?:list|get|create|update|delete|toggle|link|unlink|search|validate|move|archive|resend|add)_[a-z_]+)`/g;
// Families named with an ellipsis or a wildcard ("`create_…`"), which are not single tools.
const FAMILY = /_(?:…|\*)$/;

/** Every .md file under a folder of the repository. */
function markdownFiles(rel) {
  const out = [];
  for (const name of readdirSync(path.join(repo, rel))) {
    const file = path.join(rel, name);
    if (statSync(path.join(repo, file)).isDirectory()) out.push(...markdownFiles(file));
    else if (name.endsWith(".md")) out.push(file);
  }
  return out;
}

/** The tool-like names a text uses. */
function toolNamesIn(text) {
  return [...text.matchAll(TOOL_LIKE)].map((m) => m[1]).filter((name) => !FAMILY.test(name));
}

test("toolNamesIn finds backticked tool names and skips families", () => {
  assert.deepEqual(toolNamesIn("Call `list_services`, then `create_…` and `get_available_times`; `bookingPolicy` is not one."), [
    "list_services",
    "get_available_times",
  ]);
});

test("every tool the skill and its eval cases name is a tool the MCP server publishes", () => {
  const unknown = [];
  for (const file of [...markdownFiles(SKILL), ...markdownFiles(CASES)]) {
    for (const name of toolNamesIn(readFileSync(path.join(repo, file), "utf8"))) {
      if (!(name in MCP_TOOLS)) unknown.push(`${file}: ${name}`);
    }
  }
  assert.deepEqual(unknown, [], "names that are not MCP 1.4.0 tools (or are missing from MCP_TOOLS)");
});

test("the skill uses the tools the workflow needs", () => {
  const text = markdownFiles(SKILL)
    .map((file) => readFileSync(path.join(repo, file), "utf8"))
    .join("\n");
  const used = new Set(toolNamesIn(text));
  // The task's list of tools, plus the reads the reuse check needs.
  for (const name of [
    "list_companies", "get_company", "create_company", "list_services", "create_service",
    "update_service_settings", "list_resources", "create_resource", "link_service_to_resource",
    "create_working_hours", "create_closing_period", "create_price_rule", "create_ticket",
    "create_capacity_rule", "create_slot", "list_plugins", "list_enabled_plugins", "toggle_plugin",
    "get_available_dates", "get_available_times", "list_client_api_keys", "create_client_api_key",
    "list_service_resource_links", "list_price_rules", "list_capacity_rules", "list_tickets",
    "list_slots", "list_working_hours",
  ]) {
    assert.ok(used.has(name), `the skill never names ${name}`);
  }
});

test("SKILL.md stays under 250 lines (the task's cap)", () => {
  const text = readFileSync(path.join(repo, SKILL, "SKILL.md"), "utf8");
  assert.ok(splitFrontmatter(text).body.trim().length > 0, "SKILL.md has a body");
  const lines = text.split("\n").length;
  assert.ok(lines < 250, `SKILL.md is ${lines} lines`);
});
