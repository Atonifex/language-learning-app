export const runtime = 'nodejs'
import { NextResponse } from "next/server"
import type { AssessRequest, AssessResponse } from "@/lib/types"

export async function POST(request: Request) {
	const apiKey = process.env.OPENAI_API_KEY
	if (!apiKey) return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 })

	const body = (await request.json().catch(() => ({}))) as Partial<AssessRequest>
	const {
		type = "grammar",
		text,
		tags = [],
		level = "B1",
		locale = "es-ES",
		attempt = 1,
		maxAttempts = 3,
		successThreshold = 70,
		instructions = "",
		context = {},
	} = body

	if (!text) return NextResponse.json({ error: "Missing text" }, { status: 400 })
	const attemptsRemaining = Math.max(0, maxAttempts - attempt)

	const system = `You are a concise Spanish tutor and evaluator.
Return STRICT JSON matching:
{"ok": boolean, "score": number, "feedback": string, "correct": string, "incorrect": string, "rule": string, "retry_prompt": string, "attemptsRemaining": number, "next_hint": string, "type": string, "level": string}
- Keep feedback warm and short.
- "score" is 0-100. ok = score >= ${successThreshold}.
- "correct" must be a natural, native phrasing for the user's level.
- "retry_prompt" should be a targeted instruction for the next attempt.
- "incorrect" should reflect the user's text or the most likely error.
- Spanish examples; brief English allowed for rule clarity.
- Type: ${type}, Level: ${level}, Locale: ${locale}.
${instructions ? `- Extra rubric: ${instructions}` : ""}`

	const user = {
		task: "assess",
		type,
		text,
		tags,
		level,
		locale,
		attempt,
		maxAttempts,
		successThreshold,
		context,
	}

	try {
		const res = await fetch("https://api.openai.com/v1/chat/completions", {
			method: "POST",
			headers: {
				"Authorization": `Bearer ${apiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				model: "gpt-4o-mini",
				temperature: 0.2,
				max_tokens: 180,
				response_format: { type: "json_object" },
				messages: [
					{ role: "system", content: system },
					{ role: "user", content: JSON.stringify(user) },
				],
			}),
		})
		if (!res.ok) {
			const t = await res.text()
			return NextResponse.json({ error: "assess api failed", details: t }, { status: 500 })
		}
		const data = await res.json()
		const content = data?.choices?.[0]?.message?.content
		const parsed = JSON.parse(content ?? "{}") as Partial<AssessResponse>

		const result: AssessResponse = {
			ok: !!parsed.ok,
			score: Math.max(0, Math.min(100, Number(parsed.score ?? 0))),
			feedback: parsed.feedback ?? "",
			correct: parsed.correct ?? "",
			incorrect: parsed.incorrect ?? text,
			rule: parsed.rule ?? "",
			retry_prompt: parsed.retry_prompt ?? "",
			attemptsRemaining,
			next_hint: parsed.next_hint ?? "",
			type,
			level,
		}
		return NextResponse.json(result)
	} catch (e: unknown) {
		const message = e instanceof Error ? e.message : "Unknown error"
		return NextResponse.json({ error: message }, { status: 500 })
	}
} 