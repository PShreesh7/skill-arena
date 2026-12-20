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

interface GeneratedQuestion {
  question: string;
  code?: string;
  topic: string;
  difficulty: "easy" | "medium" | "hard";
  options: string[];
  correctIndex: number;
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

function getDifficultyFromElo(elo: number): { level: string; description: string } {
  if (elo < 600) return { level: "beginner", description: "basic syntax, simple loops, variable types, and fundamental concepts" };
  if (elo < 900) return { level: "easy", description: "arrays, strings, basic data structures, simple algorithms, and common patterns" };
  if (elo < 1200) return { level: "intermediate", description: "recursion, hash maps, stacks, queues, sorting algorithms, and two-pointer techniques" };
  if (elo < 1500) return { level: "advanced", description: "dynamic programming, graphs, trees, backtracking, and binary search variations" };
  if (elo < 1800) return { level: "expert", description: "advanced graph algorithms, segment trees, tries, complex DP, and system design concepts" };
  return { level: "master", description: "competitive programming problems, advanced data structures, NP-hard approximations, and distributed system design" };
}

const TOPICS = [
  "Arrays & Strings", "Linked Lists", "Stacks & Queues", "Hash Maps",
  "Binary Search", "Sorting", "Recursion", "Trees & BST",
  "Graphs", "Dynamic Programming", "Greedy Algorithms", "Backtracking",
  "Bit Manipulation", "System Design", "OOP Concepts", "Database Concepts",
];

function isValidQuestion(q: unknown): q is GeneratedQuestion {
  if (!q || typeof q !== "object") return false;
  const item = q as Record<string, unknown>;
  return (
    typeof item.question === "string" &&
    Array.isArray(item.options) &&
    item.options.length === 4 &&
    item.options.every((opt) => typeof opt === "string") &&
    typeof item.correctIndex === "number" &&
    item.correctIndex >= 0 &&
    item.correctIndex <= 3
  );
}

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
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = userData.user.id;
    const { data: profile } = await supabase
      .from("profiles")
      .select("username, elo")
      .eq("user_id", userId)
      .maybeSingle();

    const elo = Math.max(0, Math.min(5000, profile?.elo ?? 800));
    const username = profile?.username ?? "Player";

    const body = await req.json().catch(() => ({}));
    const {
      questionCount,
      topic,
      roomId,
      mode = "battle",
      matchType = "battle",
    } = body as {
      questionCount?: number;
      topic?: string;
      roomId?: string;
      mode?: "battle" | "practice";
      matchType?: "battle" | "room" | "invite" | "tournament";
    };

    const admin = serviceRoleKey ? createClient(supabaseUrl, serviceRoleKey) : null;

    if (mode === "battle" && roomId && admin) {
      const { data: existingMatch } = await admin
        .from("matches")
        .select("*")
        .eq("room_id", roomId)
        .in("status", ["waiting", "in_progress"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingMatch) {
        const isP1 = existingMatch.player1_id === userId;
        return new Response(
          JSON.stringify({
            matchId: existingMatch.id,
            questions: existingMatch.questions_public,
            opponent: {
              username: isP1 ? existingMatch.player2_username : existingMatch.player1_username,
              elo: isP1 ? existingMatch.player2_elo : existingMatch.player1_elo,
            },
            difficulty: existingMatch.difficulty,
            isAiOpponent: existingMatch.is_ai_opponent,
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    const count = Math.min(Math.max(Number(questionCount) || 5, 3), 7);
    const { level, description } = getDifficultyFromElo(elo);
    const cleanTopic = typeof topic === "string" ? topic.trim().slice(0, 80) : "";

    const selectedTopics = cleanTopic
      ? Array(count).fill(cleanTopic)
      : [...TOPICS].sort(() => Math.random() - 0.5).slice(0, count);

    const provider = resolveAIProvider();
    const systemPrompt = `You are a competitive programming question generator for a coding platform. Generate exactly ${count} multiple-choice questions appropriate for a player with ELO rating ${elo} (${level} level).

The questions should test: ${cleanTopic ? `${cleanTopic} (${description})` : description}.
Topics to cover: ${selectedTopics.join(", ")}

CRITICAL RULES:
- Each question must have exactly 4 options
- Exactly one option must be correct
- Questions must be fair and unambiguous
- Include code snippets when relevant
- Make options plausible (no obvious wrong answers)

You MUST respond using the generate_questions tool.`;

    const response = await callWithFallback(provider, {
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: cleanTopic
            ? `Generate ${count} coding practice questions strictly focused on "${cleanTopic}" for ELO ${elo} (${level} level).`
            : `Generate ${count} battle questions for ELO ${elo} (${level} level). Topics: ${selectedTopics.join(", ")}`,
        },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "generate_questions",
            description: "Generate coding questions",
            parameters: {
              type: "object",
              properties: {
                questions: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      question: { type: "string" },
                      code: { type: "string" },
                      topic: { type: "string" },
                      difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
                      options: { type: "array", items: { type: "string" } },
                      correctIndex: { type: "number" },
                    },
                    required: ["question", "topic", "difficulty", "options", "correctIndex"],
                    additionalProperties: false,
                  },
                },
              },
              required: ["questions"],
              additionalProperties: false,
            },
          },
        },
      ],
      tool_choice: { type: "function", function: { name: "generate_questions" } },
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI credits exhausted." }), {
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
      return new Response(JSON.stringify({ error: "Failed to generate questions" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const result = await response.json();
    const toolCall = result.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall?.function?.arguments) {
      return new Response(JSON.stringify({ error: "Failed to parse questions" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const parsed = JSON.parse(toolCall.function.arguments) as { questions?: unknown[] };
    const validQuestions = (parsed.questions ?? []).filter(isValidQuestion).slice(0, count);

    if (validQuestions.length === 0) {
      return new Response(JSON.stringify({ error: "Question validation failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (mode === "practice") {
      return new Response(
        JSON.stringify({ questions: validQuestions, difficulty: level, topic: cleanTopic || "Mixed" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const publicQuestions = validQuestions.map(({ correctIndex: _hidden, ...rest }) => rest);

    const eloVariance = Math.floor(Math.random() * 200) - 100;
    const botNames = [
      "ByteStorm", "AlgoQueen", "NeonCoder", "StackHero", "CodeNinja",
      "DevWizard", "BugHunter", "SyntaxSage", "LogicLord", "DataDruid",
    ];
    let opponent = {
      id: null as string | null,
      username: botNames[Math.floor(Math.random() * botNames.length)],
      elo: Math.max(0, elo + eloVariance),
      isAi: true,
    };

    if (admin && roomId) {
      const { data: participants } = await admin
        .from("room_participants")
        .select("user_id, username, elo")
        .eq("room_id", roomId);

      const other = (participants ?? []).find((p) => p.user_id !== userId);
      if (other) {
        opponent = { id: other.user_id, username: other.username, elo: other.elo, isAi: false };
      }
    }

    let matchId: string | null = null;
    if (admin) {
      const { data: matchRow, error: matchErr } = await admin
        .from("matches")
        .insert({
          room_id: roomId ?? null,
          match_type: matchType,
          difficulty: level,
          topic: cleanTopic || selectedTopics[0] || "Mixed DSA",
          status: "in_progress",
          is_ai_opponent: opponent.isAi,
          questions_public: publicQuestions,
          player1_id: userId,
          player1_username: username,
          player1_elo: elo,
          player2_id: opponent.id,
          player2_username: opponent.username,
          player2_elo: opponent.elo,
        })
        .select("id")
        .single();

      if (matchErr) {
        console.error("Failed to persist match:", matchErr);
      } else if (matchRow) {
        matchId = matchRow.id;
        await admin.from("match_answer_keys").insert(
          validQuestions.map((q, idx) => ({
            match_id: matchRow.id,
            question_index: idx,
            correct_index: q.correctIndex,
          }))
        );
      }
    }

    return new Response(
      JSON.stringify({
        matchId,
        questions: publicQuestions,
        opponent: { username: opponent.username, elo: opponent.elo },
        difficulty: level,
        isAiOpponent: opponent.isAi,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("battle-questions error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
