export async function POST(request: Request) {
  const encoder = new TextEncoder()

  // Decision: MVP streams back the posted prompt in 5 chunks to demo UI streaming
  const { prompt } = await request.json().catch(() => ({ prompt: "" }))
  const words = (prompt || "Hola, cuéntame de ti. ").split(" ")

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (let i = 0; i < words.length; i++) {
        const chunk = words[i] + (i < words.length - 1 ? " " : "")
        controller.enqueue(encoder.encode(chunk))
        await new Promise((r) => setTimeout(r, 60)) //60 second delay between chunks - is this too long?
      }
      controller.close()
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  })
} 