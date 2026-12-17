/**
 * JARVIS runtime agent.
 *
 * This module adapts the user's Python JarvisAgent concept to the existing
 * TypeScript application. Planning and execution are separate. Tools are
 * allowlisted at registration, approval is per tool, and every result is
 * reported from the adapter outcome rather than assumed.
 */

export type JsonArguments = Record<string, unknown>;

export interface JarvisPlanStep {
  tool: string;
  arguments: JsonArguments;
  description?: string;
}

export interface JarvisPlan {
  steps: JarvisPlanStep[];
  [key: string]: unknown;
}

export interface JarvisBrain {
  create_plan(input: {
    user_input: string;
    memory: unknown;
    available_tools: string[];
  }): Promise<JarvisPlan>;
  review_code(
    source_code: string,
    options: { propose_changes_only: true },
  ): Promise<unknown>;
}

export interface JarvisMemory {
  retrieve(query: string): Promise<unknown>;
}

export interface JarvisTool {
  name: string;
  description: string;
  execute: (args: JsonArguments) => Promise<unknown> | unknown;
  requires_approval?: boolean;
}

export type JarvisStepResult =
  | { status: "completed"; tool: string; result: unknown }
  | { status: "approval_required"; tool: string; description?: string }
  | { status: "unavailable"; tool: string }
  | { status: "failed"; tool: string; error: string };

export interface JarvisExecutionOptions {
  /** Exact tool names approved for this execution only. */
  approvedTools?: ReadonlySet<string>;
  /** Hard upper bound prevents a model-generated runaway plan. */
  maxSteps?: number;
}

export class JarvisAgent {
  private readonly tools = new Map<string, JarvisTool>();

  constructor(
    private readonly brain: JarvisBrain,
    private readonly memory: JarvisMemory,
  ) {}

  register_tool(tool: JarvisTool): void {
    if (!/^[a-z][a-z0-9_.-]{1,63}$/i.test(tool.name)) {
      throw new Error("Invalid JARVIS tool name.");
    }
    if (this.tools.has(tool.name)) {
      throw new Error(`JARVIS tool already registered: ${tool.name}`);
    }
    if (typeof tool.execute !== "function") {
      throw new Error("JARVIS tool must provide an execute function.");
    }
    this.tools.set(tool.name, { ...tool });
  }

  async think(user_input: string): Promise<JarvisPlan> {
    const request = user_input.trim();
    if (!request) throw new Error("A non-empty user request is required.");

    const context = await this.memory.retrieve(request);
    const plan = await this.brain.create_plan({
      user_input: request,
      memory: context,
      available_tools: [...this.tools.keys()],
    });

    if (!plan || !Array.isArray(plan.steps)) {
      throw new Error("The JARVIS brain returned an invalid plan.");
    }
    if (plan.steps.length > 20) {
      throw new Error("The plan exceeds the 20-step safety limit.");
    }
    return plan;
  }

  async execute(
    plan: JarvisPlan,
    options: JarvisExecutionOptions = {},
  ): Promise<JarvisStepResult[]> {
    if (!plan || !Array.isArray(plan.steps)) {
      throw new Error("Cannot execute an invalid JARVIS plan.");
    }

    const approvedTools = options.approvedTools ?? new Set<string>();
    const maxSteps = Math.max(1, Math.min(options.maxSteps ?? 20, 20));
    const results: JarvisStepResult[] = [];

    for (const step of plan.steps.slice(0, maxSteps)) {
      if (!step || typeof step.tool !== "string" || !step.tool.trim()) {
        results.push({ status: "failed", tool: "unknown", error: "Invalid plan step." });
        break;
      }

      const tool = this.tools.get(step.tool);
      if (!tool) {
        results.push({ status: "unavailable", tool: step.tool });
        continue;
      }

      if (tool.requires_approval && !approvedTools.has(tool.name)) {
        results.push({
          status: "approval_required",
          tool: tool.name,
          description: step.description,
        });
        // Do not run later steps after a blocked approval gate.
        break;
      }

      if (
        !step.arguments ||
        typeof step.arguments !== "object" ||
        Array.isArray(step.arguments)
      ) {
        results.push({
          status: "failed",
          tool: tool.name,
          error: "Tool arguments must be a JSON object.",
        });
        break;
      }

      try {
        const result = await tool.execute(step.arguments);
        results.push({ status: "completed", tool: tool.name, result });
      } catch (error) {
        results.push({
          status: "failed",
          tool: tool.name,
          error: error instanceof Error ? error.message : "Tool execution failed.",
        });
        // Stop the chain: later steps may depend on this result.
        break;
      }
    }

    return results;
  }

  async improve(source_code: string): Promise<unknown> {
    if (!source_code.trim()) throw new Error("Source code is required for review.");
    if (source_code.length > 100_000) {
      throw new Error("Source review input exceeds the 100 KB safety limit.");
    }
    return this.brain.review_code(source_code, {
      propose_changes_only: true,
    });
  }

  list_tools(): Array<Pick<JarvisTool, "name" | "description" | "requires_approval">> {
    return [...this.tools.values()].map(({ name, description, requires_approval }) => ({
      name,
      description,
      requires_approval: Boolean(requires_approval),
    }));
  }
}
