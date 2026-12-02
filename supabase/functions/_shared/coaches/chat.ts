// One run of a coach: the model reads the rules, the context and the conversation, calls tools
// (the code runs them on the session) and then writes its message, which streams out as it is
// written. At most MAX_TOOL_ROUNDS rounds of tool calls; after that it has to write with what it
// has. The same loop as Kai's (coach/chat.ts), with tools that wait for the database.
import type { CoachCall, CoachUsage } from '../coach/chat.ts';
import { type OutputItem, type ResponseUsage, respondStream } from '../openai.ts';
import { INSTRUCTIONS } from './prompt.ts';
import { COACH_TOOLS, type CoachSession, runCoachTool } from './tools.ts';

const MAX_TOOL_ROUNDS = 4;
/** Reasoning and the message of one request; the messages are a few sentences. */
const MAX_OUTPUT_TOKENS = 4000;

/** What the app shows while the answer comes. */
export type CoachStreamEvent =
  /** More of the answer's text. */
  | { type: 'text'; text: string }
  /** The text so far led into tool calls and isn't the answer: the app drops it. */
  | { type: 'reset' };

export interface CoachRunRequest {
  session: CoachSession;
  /** contextText() of the run. */
  context: string;
  /** The conversation as Responses API input, the newest message last. */
  input: unknown[];
  model: string;
  /** Reasoning effort (e.g. "low"); null leaves the model's default. */
  effort: string | null;
  fast?: boolean;
  /** false: the model only writes (a check-in). */
  tools?: boolean;
  timeoutMs: number;
  signal?: AbortSignal;
  onEvent?: (event: CoachStreamEvent) => void;
}

export type CoachRunReply =
  | { answer: string; calls: CoachCall[]; usage: CoachUsage }
  | {
      /** upstream: OpenAI rejected a request (`usage.requests` says whether one went through). */
      error: 'upstream' | 'refused' | 'no_answer';
      detail?: string;
      calls: CoachCall[];
      usage: CoachUsage;
    };

/** The message text of the output, or a refusal. */
function answerOf(output: OutputItem[]) {
  let text = '';
  for (const item of output) {
    if (item.type !== 'message') continue;
    for (const part of (item.content ?? []) as { type: string; text?: string }[]) {
      if (part.type === 'refusal') return { refused: true as const };
      if (part.type === 'output_text' && part.text) text += part.text;
    }
  }
  return { text: text.trim() };
}

function parseArgs(json: unknown) {
  try {
    return JSON.parse(String(json)) as unknown;
  } catch {
    return null;
  }
}

function addUsage(
  total: CoachUsage,
  reply: { usage: ResponseUsage; tier: string | null; processingMs: number | null },
  ms: number,
) {
  total.requests += 1;
  total.input += reply.usage.input_tokens ?? 0;
  total.cached += reply.usage.input_tokens_details?.cached_tokens ?? 0;
  total.output += reply.usage.output_tokens ?? 0;
  total.reasoning += reply.usage.output_tokens_details?.reasoning_tokens ?? 0;
  if (reply.tier === 'fast') total.fast += 1;
  total.waits.push({ ms: Math.round(ms), openAiMs: reply.processingMs });
}

export async function runCoach(req: CoachRunRequest): Promise<CoachRunReply> {
  const input = [...req.input];
  const calls: CoachCall[] = [];
  const usage: CoachUsage = {
    requests: 0,
    input: 0,
    cached: 0,
    output: 0,
    reasoning: 0,
    fast: 0,
    waits: [],
  };
  const withTools = req.tools !== false;

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    let streamed = false;
    const started = performance.now();
    const reply = await respondStream(
      {
        model: req.model,
        // Rules first, then the run's context: the rules are cached across all coaches.
        instructions: `${INSTRUCTIONS}\n\n${req.context}`,
        input,
        ...(withTools
          ? { tools: COACH_TOOLS, tool_choice: round === MAX_TOOL_ROUNDS ? 'none' : 'auto' }
          : {}),
        // Without storage on OpenAI's side, the reasoning travels along between tool rounds.
        include: ['reasoning.encrypted_content'],
        max_output_tokens: MAX_OUTPUT_TOKENS,
        ...(req.effort ? { reasoning: { effort: req.effort } } : {}),
        ...(req.fast ? { service_tier: 'fast' } : {}),
      },
      {
        timeoutMs: req.timeoutMs,
        signal: req.signal,
        onText: (text) => {
          streamed = true;
          req.onEvent?.({ type: 'text', text });
        },
      },
    );
    if ('upstream' in reply) {
      return { error: 'upstream', detail: `${reply.upstream} ${reply.error}`, calls, usage };
    }
    addUsage(usage, reply, performance.now() - started);
    // Cut off (a token limit, a filter) or failed: what came is no answer, nor are half calls.
    if (reply.status !== 'completed') {
      return { error: 'no_answer', detail: reply.status, calls, usage };
    }

    const toolCalls = reply.output.filter((item) => item.type === 'function_call');
    if (!toolCalls.length) {
      const answer = answerOf(reply.output);
      if ('refused' in answer) return { error: 'refused', calls, usage };
      if (!answer.text) return { error: 'no_answer', detail: reply.status, calls, usage };
      return { answer: answer.text, calls, usage };
    }

    if (streamed) req.onEvent?.({ type: 'reset' });
    input.push(...reply.output);
    for (const call of toolCalls) {
      const args = parseArgs(call.arguments);
      const result = await runCoachTool(String(call.name), args, req.session);
      calls.push({ name: String(call.name), args, result });
      input.push({
        type: 'function_call_output',
        call_id: call.call_id,
        output: JSON.stringify(result),
      });
    }
  }
  return { error: 'no_answer', detail: 'tool rounds', calls, usage };
}
