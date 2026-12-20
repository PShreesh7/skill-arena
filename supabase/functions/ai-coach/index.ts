import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface AIProviderConfig {
  url: string;
  apiKey: string;
  models: string[];
}

function resolveAIProvider(): AIProviderConfig {
  const customKey = Deno.env.get("AI_API_KEY");
  if (customKey) {
    return {
      url: Deno.env.get("AI_BASE_URL") ?? "https://api.openai.com/v1/chat/completions",
      apiKey: customKey,
      models: [Deno.env.get("AI_MODEL") ?? "gpt-4o-mini"],
    };
  }
  const openaiKey = Deno.env.get("OPENAI_API_KEY");
  if (openaiKey) {
    return {
      url: "https://api.openai.com/v1/chat/completions",
      apiKey: openaiKey,
      models: [Deno.env.get("OPENAI_MODEL") ?? "gpt-4o-mini"],
    };
  }
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (geminiKey) {
    const primary = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
    return {
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      apiKey: geminiKey,
      models: primary === "gemini-3.5-flash-lite"
        ? ["gemini-3.5-flash-lite", "gemini-3.8-flash"]
        : [primary, "gemini-3.5-flash-lite"],
    };
  }
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  if (lovableKey) {
    return {
      url: "https://ai.gateway.lovable.dev/v1/chat/completions",
      apiKey: lovableKey,
      models: ["google/gemini-3-flash-preview"],
    };
  }
  throw new Error("No AI provider key configured (set AI_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, or LOVABLE_API_KEY)");
}

async function callWithFallback(
  provider: AIProviderConfig,
  payload: Record<string, unknown>,
  timeoutMs = 25000
): Promise<Response> {
  let lastResponse: Response | null = null;
  let lastError: unknown = null;

  for (const model of provider.models) {
    try {
      const response = await fetch(provider.url, {
        method: "POST",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Authorization: `Bearer ${provider.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...payload, model }),
      });

      if (response.ok) return response;
      lastResponse = response;

      if (response.status !== 503 && response.status !== 429 && response.status !== 504) {
        return response;
      }
      console.warn(`AI model ${model} returned ${response.status}, trying fallback...`);
    } catch (err) {
      lastError = err;
      console.warn(`AI model ${model} failed/timed out:`, err);
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError instanceof Error ? lastError : new Error("AI request timed out");
}

const CHAT_SYSTEM_PROMPT = `You are an expert AI coding coach. You help users with:
- Data Structures & Algorithms (DSA)
- System Design
- Code Reviews
- Career guidance in tech
- Programming concepts (Java, Python, JavaScript, C++, etc.)
- Frameworks like Spring Boot, React, Django, etc.
- Machine Learning, Data Analysis, and more

Be concise, helpful, and encouraging. Use markdown formatting for code snippets and explanations. When explaining code, provide examples.`;

const CODE_ANALYSIS_SYSTEM_PROMPT = `You are an expert code reviewer and analyzer. When given code, you must:
1. Identify bugs, mistakes, and potential issues
2. Suggest optimizations for time/space complexity
3. Recommend best practices and cleaner patterns
4. Point out edge cases not handled
5. Provide an improved version of the code

Format your response in clear sections using markdown:
## Issues Found
## Optimizations
## Tips & Best Practices
## Improved Code

Be specific and actionable in your feedback.`;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: userData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { messages, mode } = body as { messages?: unknown; mode?: string };

    const validModes = ["chat", "code-analysis"];
    if (mode && !validModes.includes(mode)) {
      return new Response(JSON.stringify({ error: "Invalid mode" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: "Messages must be a non-empty array" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (messages.length > 50) {
      return new Response(JSON.stringify({ error: "Too many messages (max 50)" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const validRoles = ["user", "assistant"];
    for (const msg of messages) {
      if (!msg || typeof msg !== "object") {
        return new Response(JSON.stringify({ error: "Invalid message format" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const m = msg as { role?: unknown; content?: unknown };
      if (typeof m.role !== "string" || typeof m.content !== "string") {
        return new Response(JSON.stringify({ error: "Invalid message format" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (!validRoles.includes(m.role)) {
        return new Response(JSON.stringify({ error: "Invalid message role" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (m.content.length > 10000) {
        return new Response(JSON.stringify({ error: "Message too long (max 10KB)" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const provider = resolveAIProvider();
    const systemPrompt = mode === "code-analysis" ? CODE_ANALYSIS_SYSTEM_PROMPT : CHAT_SYSTEM_PROMPT;

    const response = await callWithFallback(provider, {
      messages: [
        { role: "system", content: systemPrompt },
        ...messages,
      ],
      stream: true,
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI credits exhausted. Please add credits." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 503 || response.status === 504) {
        return new Response(JSON.stringify({ error: "AI service is temporarily busy. Please try again in a few seconds." }), {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const errText = await response.text();
      console.error("AI provider error:", response.status, errText);
      return new Response(JSON.stringify({ error: "AI service error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    console.error("ai-coach error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
