export default {
  async fetch(request, env) {

    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.ALLOWED_ORIGIN || "";

    const originAllowed =
      origin === allowedOrigin && allowedOrigin !== "";

    const corsHeaders = {
      "Access-Control-Allow-Origin": originAllowed
        ? allowedOrigin
        : "null",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };

    function json(data, status = 200) {
      return new Response(JSON.stringify(data), {
        status,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Cache-Control": "no-store"
        }
      });
    }

    if (request.method === "OPTIONS") {
      if (!originAllowed) {
        return new Response(null, { status: 403 });
      }

      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    const url = new URL(request.url);

    if (url.pathname !== "/describe" || request.method !== "POST") {
      return json({ error: "Endpoint not found." }, 404);
    }

    if (!originAllowed) {
      return json({ error: "Website origin not allowed." }, 403);
    }

    if (!env.GEMINI_API_KEY) {
      return json({ error: "Gemini API key is missing." }, 500);
    }

    try {

      const body = await request.json();

      const {
        imageBase64,
        mimeType,
        question,
        language
      } = body;

      if (
        typeof imageBase64 !== "string" ||
        imageBase64.length < 100
      ) {
        return json({ error: "Please provide a valid image." }, 400);
      }

      if (imageBase64.length > 8000000) {
        return json({ error: "Image is too large." }, 413);
      }

      const supportedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
      ];

      if (!supportedTypes.includes(mimeType)) {
        return json({ error: "Unsupported image format." }, 400);
      }

      const languageNames = {
        "en-IN": "English",
        "hi-IN": "Hindi",
        "kn-IN": "Kannada",
        "te-IN": "Telugu",
        "ta-IN": "Tamil"
      };

      const selectedLanguage =
        languageNames[language] || "English";

      const safeQuestion =
        typeof question === "string"
          ? question.slice(0, 500)
          : "Describe this image.";

      const prompt = `
You are SUNO, an AI visual assistance companion
for blind and visually impaired people in India.

Respond in ${selectedLanguage}.

The user's question is:
${safeQuestion}

YOUR TASK:

1. Describe the surroundings clearly.
2. Identify visible everyday objects.
3. Read visible text when requested.
4. Describe object positions only when visually supported.
5. Use simple, natural and friendly language.
6. Keep the answer concise and suitable for spoken playback.
7. Never invent objects or details.
8. If an image is blurry or unclear, explain that.
9. Never claim that an environment or route is safe.
10. Never give instructions for crossing roads or navigating hazards.

SAFETY:
You are an experimental AI assistant.
Your visual descriptions may be inaccurate.
Encourage users to continue using their mobility aids
and verify important information.
`;

      const model =
        env.GEMINI_MODEL || "gemini-2.5-flash";

      const apiUrl =
        "https://generativelanguage.googleapis.com/v1beta/models/" +
        model +
        ":generateContent";

      const geminiResponse = await fetch(apiUrl, {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY
        },

        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: mimeType,
                    data: imageBase64
                  }
                },
                {
                  text: prompt
                }
              ]
            }
          ],

          generationConfig: {
            temperature: 0.25,
            maxOutputTokens: 450
          }
        })
      });

      const result = await geminiResponse.json();

      if (!geminiResponse.ok) {
        console.error("Gemini error:", result);

        return json({
          error:
            result?.error?.message ||
            "Gemini could not process the image."
        }, 502);
      }

      const answer = (
        result?.candidates?.[0]?.content?.parts || []
      )
        .map(part => part.text || "")
        .join(" ")
        .trim();

      if (!answer) {
        return json({
          error: "No readable answer was received."
        }, 502);
      }

      return json({
        answer: answer
      });

    } catch (error) {

      console.error("SUNO error:", error);

      return json({
        error: "Something went wrong. Please try again."
      }, 500);

    }
  }
};
